// The parsers of the sync Schema kernel (CS-0002 Layer 4, departure 1): one per AST node kind,
// returning `InternalParser.Step`s. A deferred step (an `Effect` user code produced) is continued
// through the Effect adapter, with the continuation written here, once.
import type * as Arr from "../../Array.ts";

import * as Predicate from "../../Predicate.ts";
import * as SchemaAST from "../../SchemaAST.ts";
import * as SchemaIssue from "../../SchemaIssue.ts";
import * as InternalRecord from "../record.ts";
import { indexSignatureSupport, type NodeParser, nodeSlots } from "./nodeSlots.ts";
import * as InternalParser from "./parser.ts";
import { partFromString, templateLiteralTransformation } from "./templateLiteral.ts";

type Parser = InternalParser.Parser;
type Step = InternalParser.Step;
type Result = InternalParser.Result;

/** @internal */
export type Compiler = (ast: SchemaAST.AST) => Parser;

const { missing } = InternalParser;

/**
 * The parser of `ast`'s own node, without its checks and encoding. `compileField` is set when
 * constructing, and compiles the fields of products. The rarely used node kinds are parsed by the
 * parser their constructor installed in `nodeSlots`.
 *
 * @internal
 */
export function compileNode(
    ast: SchemaAST.AST,
    compile: Compiler,
    compileField?: Compiler,
): Parser {
    switch (ast._tag) {
        case "Null":
            return fromConst(ast, null);
        case "Undefined":
            return fromConst(ast, undefined);
        case "Void":
            return voidParser;
        case "Never":
            return fromRefinement(ast, Predicate.isNever);
        case "Any":
        case "Unknown":
            return fromRefinement(ast, Predicate.isUnknown);
        case "ObjectKeyword":
            return fromRefinement(ast, Predicate.isObjectKeyword);
        case "UniqueSymbol":
            return fromConst(ast, ast.symbol);
        case "Literal":
            return fromConst(ast, ast.literal);
        case "String":
            return fromRefinement(ast, Predicate.isString);
        case "Number":
            return fromRefinement(ast, Predicate.isNumber);
        case "Boolean":
            return fromRefinement(ast, Predicate.isBoolean);
        case "Symbol":
            return fromRefinement(ast, Predicate.isSymbol);
        case "BigInt":
            return fromRefinement(ast, Predicate.isBigInt);
        case "Arrays":
            return arrays(ast, compile, compileField);
        case "Objects":
            return objects(ast, compile, compileField);
        default:
            return (nodeSlots[ast._tag] as NodeParser<typeof ast>)(ast, compile, compileField);
    }
}

// -----------------------------------------------------------------------------
// Iteration
// -----------------------------------------------------------------------------

/**
 * Parses `items[start..end)` in order, as long as each item completes synchronously; the first
 * deferred item hands the rest to the Effect adapter, sequentially or with `concurrency`. Returns
 * a failure that ends the iteration, the deferred remainder, or `undefined`.
 *
 * @internal
 */
export function iterate<S, A>(
    options: InternalParser.IterateOptions<S, A>,
    state: S,
    items: ReadonlyArray<A>,
    start = 0,
    end = items.length,
    concurrency = 1,
): Step | undefined {
    for (let index = start; index < end; index++) {
        const item = items[index];
        const step = options.onItem(state, item, index);
        if (!InternalParser.isResult(step)) {
            return InternalParser.withAdapter(adapter =>
                concurrency === 1
                    ? adapter.flatMapResult(
                          step,
                          result =>
                              options.step(state, item, result, index) ??
                              iterate(options, state, items, index + 1, end) ??
                              InternalParser.voidResult,
                      )
                    : (adapter.iterateConcurrent(
                          options,
                          state,
                          items,
                          index,
                          end,
                          concurrency,
                          step,
                      ) ?? InternalParser.voidResult),
            );
        }
        const terminal = options.step(state, item, step, index);
        if (terminal) return terminal._tag === "Failure" ? terminal : undefined;
    }
}

/**
 * Runs a generator that yields steps, synchronously while they complete synchronously, like
 * upstream's `Effect.fnUntracedEager`. A yielded failure ends it; its first deferred step hands the
 * iterator to the Effect adapter, which reruns `evaluate` on later executions.
 *
 * @internal
 */
export function runIterator(evaluate: () => Iterator<Step, unknown, unknown>): Step {
    try {
        const iterator = evaluate();
        let value: unknown = undefined;
        while (true) {
            const state = iterator.next(value);
            if (state.done) return InternalParser.succeed(state.value);
            const step = state.value;
            if (!InternalParser.isResult(step)) {
                return InternalParser.withAdapter(adapter =>
                    adapter.resumeIterator(step, iterator, evaluate),
                );
            }
            if (step._tag === "Failure") return step;
            value = step.value;
        }
    } catch (error) {
        return InternalParser.die(error);
    }
}

/** `self` continued with `f` on success; `self` itself on failure. @internal */
export const flatMap = (self: Step, f: (value: unknown) => Step): Step =>
    InternalParser.isResult(self)
        ? self._tag === "Success"
            ? f(self.value)
            : self
        : InternalParser.withAdapter(adapter => adapter.flatMap(self, f));

// -----------------------------------------------------------------------------
// Issues
// -----------------------------------------------------------------------------

type IssueState = {
    readonly input: unknown;
    readonly options: SchemaAST.ParseOptions;
    issues: Array<SchemaIssue.Issue> | undefined;
};

// Keeps `issue` when the parse collects every error. Otherwise returns the
// failure that ends the parse.
const addIssue = (
    s: IssueState,
    ast: SchemaAST.AST,
    issue: SchemaIssue.Issue,
): InternalParser.Failure | undefined => {
    if (s.options.errors !== "all") {
        return InternalParser.fail(new SchemaIssue.Composite(ast, [issue], s.input, s.options));
    }
    if (s.issues) s.issues.push(issue);
    else s.issues = [issue];
};

const wrapPropertyKeyIssue = (
    s: IssueState,
    ast: SchemaAST.AST,
    key: PropertyKey,
    failure: InternalParser.Failure,
): InternalParser.Failure | undefined => {
    if (InternalParser.isEmptyFailure(failure)) return failure;
    const issue = failure.issue;
    if (issue === undefined) {
        return InternalParser.mapIssues(
            failure,
            issue =>
                new SchemaIssue.Composite(
                    ast,
                    [new SchemaIssue.Pointer([key], issue)],
                    s.input,
                    s.options,
                ),
        );
    }
    return addIssue(s, ast, new SchemaIssue.Pointer([key], issue));
};

/** `Effect.forEach`'s reading of the `concurrency` option. @internal */
export const resolveConcurrency = (concurrency: SchemaAST.ParseOptions["concurrency"]): number =>
    concurrency === undefined || concurrency === 1
        ? 1
        : concurrency === "unbounded"
          ? globalThis.Number.POSITIVE_INFINITY
          : Math.max(1, concurrency);

// -----------------------------------------------------------------------------
// Leaves
// -----------------------------------------------------------------------------

function fromConst<const T>(ast: SchemaAST.AST, value: T): Parser {
    const success = value === 0 ? InternalParser.same : InternalParser.succeed(value);
    return (input, options) => {
        if (input === missing) return InternalParser.missingResult;
        if (input === value) return success;
        return InternalParser.fail(new SchemaIssue.InvalidType(ast, input, options));
    };
}

// The refinement of each parser built by `fromRefinement`. Such a parser
// returns a present input unchanged exactly when its refinement accepts it.
const refinements = new WeakMap<Parser, (input: unknown) => boolean>();

function fromRefinement<T>(ast: SchemaAST.AST, refinement: (input: unknown) => input is T): Parser {
    const parser: Parser = (input, options) => {
        if (input === missing) return InternalParser.missingResult;
        if (refinement(input)) return InternalParser.same;
        return InternalParser.fail(new SchemaIssue.InvalidType(ast, input, options));
    };
    refinements.set(parser, refinement);
    return parser;
}

const voidParser: Parser = input =>
    input === missing ? InternalParser.missingResult : InternalParser.voidResult;

/** @internal */
export function declaration(ast: SchemaAST.Declaration): Parser {
    let run: ReturnType<SchemaAST.Declaration["run"]>;
    return (input, options) => {
        if (input === missing) return InternalParser.missingResult;
        // Keep this declaration's initialization errors outside its callback catch.
        run ??= ast.run(ast.typeParameters);
        try {
            return InternalParser.fromEffect(run(input, ast, options));
        } catch (error) {
            return InternalParser.die(error);
        }
    };
}

/** @internal */
export function enums(ast: SchemaAST.Enum): Parser {
    const values = new Set<unknown>(ast.enums.map(([, v]) => v));
    return fromRefinement(ast, (input): input is string | number => values.has(input));
}

/** @internal */
export function suspend(ast: SchemaAST.Suspend, compile: Compiler): Parser {
    let parser: Parser;
    return (input, options) => (parser ??= compile(ast.thunk()))(input, options);
}

/** @internal */
export function templateLiteral(ast: SchemaAST.TemplateLiteral, compile: Compiler): Parser {
    const tuple = new SchemaAST.Arrays(false, ast.parts.map(partFromString), []);
    const parser = compile(
        SchemaAST.decodeTo(SchemaAST.string, tuple, templateLiteralTransformation(ast)),
    );
    return (input, options) => {
        if (input === missing) return InternalParser.missingResult;
        const step = parser(input, options);
        const onFailure = (issue: SchemaIssue.Issue) =>
            new SchemaIssue.Composite(ast, [issue], input, options);
        if (!InternalParser.isResult(step)) {
            return InternalParser.withAdapter(adapter =>
                adapter.mapBoth(step, () => input, onFailure),
            );
        }
        return step._tag === "Success"
            ? InternalParser.same
            : InternalParser.mapIssues(step, onFailure);
    };
}

// -----------------------------------------------------------------------------
// Arrays
// -----------------------------------------------------------------------------

type ElementParser = { readonly ast: SchemaAST.AST; readonly parser: Parser };

/** @internal */
export type ArrayParserState = {
    readonly ast: SchemaAST.AST;
    readonly input: ReadonlyArray<unknown>;
    readonly len: number;
    readonly getParser: (tailThreshold: number, index: number) => ElementParser;
    readonly tailThreshold: number;
    readonly options: SchemaAST.ParseOptions;
    readonly output: Array<unknown>;
    issues: Arr.NonEmptyArray<SchemaIssue.Issue> | undefined;
};

/** @internal */
export function stepArray(
    s: ArrayParserState,
    item: unknown,
    result: Result,
    i: number,
): InternalParser.Failure | undefined {
    if (result._tag === "Failure") {
        return wrapPropertyKeyIssue(s, s.ast, i, result);
    }
    const value = InternalParser.isSame(result) ? item : result.value;
    if (value !== missing) {
        s.output[i] = value;
    } else {
        const p = s.getParser(s.tailThreshold, i);
        if (SchemaAST.isOptional(p.ast)) return;
        return addIssue(
            s,
            s.ast,
            new SchemaIssue.Pointer([i], new SchemaIssue.MissingKey(p.ast.context?.annotations)),
        );
    }
}

/** @internal */
export const parseArrayOptions: InternalParser.IterateOptions<ArrayParserState, unknown> = {
    onItem(s, item, i) {
        const value = i < s.len ? item : missing;
        return s.getParser(s.tailThreshold, i).parser(value, s.options);
    },
    step: stepArray,
};

function arrays(
    ast: SchemaAST.Arrays,
    compile: Compiler,
    compileField: Compiler = compile,
): Parser {
    let elements: Array<ElementParser> | undefined;
    let rest: Array<ElementParser> | undefined;
    // Set when every item is checked by one refinement, as in `Array(String)`
    let itemRefinement: ((input: unknown) => boolean) | undefined;
    const elementLen = ast.elements.length;
    const tailLen = Math.max(0, ast.rest.length - 1);

    function getParser(tailThreshold: number, index: number): ElementParser {
        if (index < elementLen) {
            return elements![index];
        } else if (index >= tailThreshold) {
            return rest![index - tailThreshold + 1];
        }
        return rest![0];
    }

    const finish = (state: ArrayParserState): Result => {
        const { input, len, options } = state;
        if (ast.rest.length === 0 && len > elementLen) {
            for (let i = elementLen; i < len; i++) {
                const unexpected = new SchemaIssue.UnexpectedKey(ast, input[i], options);
                const failure = addIssue(state, ast, new SchemaIssue.Pointer([i], unexpected));
                if (failure) return failure;
            }
        }
        if (state.issues) {
            return InternalParser.fail(
                new SchemaIssue.Composite(ast, state.issues, input, options),
            );
        }
        return InternalParser.succeed(state.output);
    };

    const parse = (input: ReadonlyArray<unknown>, options: SchemaAST.ParseOptions): Step => {
        const len = input.length;
        const concurrency = resolveConcurrency(options.concurrency);
        const output: Array<unknown> = [];
        const refinement = concurrency === 1 ? itemRefinement : undefined;
        let start = 0;
        let item: unknown;
        if (refinement !== undefined) {
            // Leading items the refinement accepts are copied without a parser call
            while (start < len && refinement((item = input[start]))) output[start++] = item;
            if (start === len) return InternalParser.succeed(output);
        }
        const state: ArrayParserState = {
            ast,
            getParser,
            input,
            len,
            tailThreshold: Math.max(elementLen, len - tailLen),
            output,
            issues: undefined,
            options,
        };
        if (refinement !== undefined) {
            // The rejected item goes to its parser here, so that it is read once
            const result = rest![0].parser(item, options) as Result;
            const terminal = stepArray(state, item, result, start++);
            if (terminal) return terminal;
        }
        const end = ast.rest.length === 0 ? elementLen : Math.max(len, elementLen + tailLen);
        const step = iterate(parseArrayOptions, state, input, start, end, concurrency);
        if (step === undefined) return finish(state);
        if (InternalParser.isResult(step)) {
            return step._tag === "Failure" ? step : finish(state);
        }
        // Reparse on later runs to avoid reusing mutable traversal state.
        let first = true;
        return InternalParser.withAdapter(adapter =>
            adapter.suspend(() => {
                if (!first) return parse(input, options);
                first = false;
                return adapter.flatMap(step, () => finish(state));
            }),
        );
    };

    return (input, options) => {
        if (input === missing) return InternalParser.missingResult;
        try {
            if (!Array.isArray(input)) {
                return InternalParser.fail(new SchemaIssue.InvalidType(ast, input, options));
            }
            if (!elements) {
                elements = ast.elements.map(ast => ({ ast, parser: compileField(ast) }));
                rest = ast.rest.map(ast => ({ ast, parser: compileField(ast) }));
                if (elementLen === 0 && rest.length === 1)
                    itemRefinement = refinements.get(rest[0].parser);
            }
            return parse(input, options);
        } catch (error) {
            return InternalParser.die(error);
        }
    };
}

// -----------------------------------------------------------------------------
// Objects
// -----------------------------------------------------------------------------

/** @internal */
export type ObjectParserState = {
    readonly ast: SchemaAST.Objects;
    readonly input: Record<PropertyKey, unknown>;
    readonly options: SchemaAST.ParseOptions;
    readonly out: Record<PropertyKey, unknown>;
    issues: Arr.NonEmptyArray<SchemaIssue.Issue> | undefined;
};

/** @internal */
export type ParsedProperty = {
    readonly parser: Parser;
    readonly name: PropertyKey;
    readonly type: SchemaAST.AST;
    readonly ownOnly: boolean;
};

/** @internal */
export function stepProperty(
    s: ObjectParserState,
    p: ParsedProperty,
    result: Result,
): InternalParser.Failure | undefined {
    if (result._tag === "Failure") {
        return wrapPropertyKeyIssue(s, s.ast, p.name, result);
    }
    if (InternalParser.isSame(result)) return;
    const value = result.value;
    if (value !== missing) {
        InternalRecord.assignProperty(s.out, p.name, value);
        return;
    }
    delete s.out[p.name];
    if (!SchemaAST.isOptional(p.type)) {
        return addIssue(
            s,
            s.ast,
            new SchemaIssue.Pointer(
                [p.name],
                new SchemaIssue.MissingKey(p.type.context?.annotations),
            ),
        );
    }
}

/** @internal */
export const parsePropertiesOptions: InternalParser.IterateOptions<
    ObjectParserState,
    ParsedProperty
> = {
    onItem(s, p) {
        if (!(p.ownOnly ? Object.hasOwn(s.input, p.name) : p.name in s.input)) {
            return p.parser(missing, s.options);
        }
        const value = s.input[p.name];
        InternalRecord.assignProperty(s.out, p.name, value);
        return p.parser(value, s.options);
    },
    step: stepProperty,
};

/**
 * Parses the properties after `index`, whose parser returned `pending`, once it completes. Each
 * execution starts from a copy of the parsed prefix, so reruns cannot overwrite earlier results.
 *
 * @internal
 */
export function resumeProperties(
    properties: ReadonlyArray<ParsedProperty>,
    snapshot: ObjectParserState,
    index: number,
    pending: InternalParser.Deferred,
): Step {
    const property = properties[index];
    return InternalParser.withAdapter(adapter =>
        adapter.flatMapResult(pending, result => {
            const state: ObjectParserState = { ...snapshot, out: { ...snapshot.out } };
            const terminal = stepProperty(state, property, result);
            if (terminal) return terminal;
            const rest = iterate(parsePropertiesOptions, state, properties.slice(index + 1));
            return rest === undefined
                ? InternalParser.succeed(state.out)
                : flatMap(rest, () => InternalParser.succeed(state.out));
        }),
    );
}

/**
 * The index signature part of an `Objects` parser, which only `IndexSignature`'s constructor
 * makes reachable.
 *
 * @internal
 */
export interface IndexSignaturesParser {
    /** Compiles the key and value parsers; the objects parser calls it after its properties. */
    readonly compile: () => void;
    /** The keys of `record` each index signature matches, for `onExcessProperty: "error"`. */
    readonly keys: (
        record: Record<PropertyKey, unknown>,
        options: SchemaAST.ParseOptions,
    ) => Array<ReadonlyArray<PropertyKey>>;
    /** Parses the entries the index signatures match into `state.out`. */
    readonly parse: (
        state: ObjectParserState,
        indexKeys: Array<ReadonlyArray<PropertyKey>> | undefined,
        concurrency: number,
    ) => Generator<Step, unknown, unknown>;
}

type IndexParser = {
    readonly is: SchemaAST.IndexSignature;
    readonly parserKey: Parser;
    readonly parserValue: Parser;
};

/** @internal */
export function indexSignatures(
    ast: SchemaAST.Objects,
    compile: Compiler,
    compileField: Compiler,
    expectedKeys: ReadonlySet<PropertyKey>,
): IndexSignaturesParser {
    const hasProperties = ast.propertySignatures.length;
    const indexCount = ast.indexSignatures.length;
    let indexes: Array<IndexParser>;
    const finishIndex = (
        s: ObjectParserState,
        key: PropertyKey,
        k2: PropertyKey | typeof missing,
        inputValue: unknown,
        result: Result,
    ): Result | undefined => {
        if (result._tag === "Failure") {
            return wrapPropertyKeyIssue(s, ast, key, result) ?? InternalParser.voidResult;
        }
        const value = InternalParser.isSame(result) ? inputValue : result.value;
        if (k2 !== missing && value !== missing) {
            if (
                hasProperties &&
                (expectedKeys.has(key) ||
                    expectedKeys.has(typeof k2 === "number" ? globalThis.String(k2) : k2))
            )
                return InternalParser.voidResult;
            InternalRecord.assignProperty(s.out, k2, value);
        }
        return InternalParser.voidResult;
    };
    const finishIndexValue = (
        s: ObjectParserState,
        key: PropertyKey,
        k2: PropertyKey,
        index: IndexParser,
    ): Step => {
        const inputValue = s.input[key];
        const step = index.parserValue(inputValue, s.options);
        return InternalParser.isResult(step)
            ? finishIndex(s, key, k2, inputValue, step)!
            : InternalParser.withAdapter(adapter =>
                  adapter.flatMapResult(step, result =>
                      finishIndex(s, key, k2, inputValue, result)!,
                  ),
              );
    };
    const parseIndex = (s: ObjectParserState, key: PropertyKey, index: IndexParser): Step => {
        const keyStep = index.parserKey(key, s.options);
        const withKey = (result: Result): Step => {
            if (result._tag === "Failure") {
                return wrapPropertyKeyIssue(s, ast, key, result) ?? InternalParser.voidResult;
            }
            const k2 = InternalParser.isSame(result) ? key : (result.value as PropertyKey);
            return finishIndexValue(s, key, k2, index);
        };
        return InternalParser.isResult(keyStep)
            ? withKey(keyStep)
            : InternalParser.withAdapter(adapter => adapter.flatMapResult(keyStep, withKey));
    };
    const parseStringIndex = (s: ObjectParserState, key: PropertyKey, index: IndexParser): Step =>
        finishIndexValue(s, key, key, index);
    const parseIndexes: InternalParser.IterateOptions<
        ObjectParserState,
        readonly [key: PropertyKey, index: IndexParser]
    > = {
        onItem: (s, [key, index]) =>
            index.is.parameter === SchemaAST.string
                ? parseStringIndex(s, key, index)
                : parseIndex(s, key, index),
        step: (_s, _item, result) => (result._tag === "Failure" ? result : undefined),
    };
    const keysOf = (
        record: Record<PropertyKey, unknown>,
        index: IndexParser,
        options: SchemaAST.ParseOptions,
    ): ReadonlyArray<PropertyKey> =>
        index.is.parameter === SchemaAST.string
            ? Object.keys(record)
            : SchemaAST.getIndexSignatureKeys(record, index.is.parameter, options);
    return {
        compile() {
            indexes = ast.indexSignatures.map(is => ({
                is,
                parserKey: compile(SchemaAST.parameterFromPropertyKey(is.parameter)),
                parserValue: compileField(is.type),
            }));
        },
        keys: (record, options) =>
            ast.indexSignatures.map(index =>
                SchemaAST.getIndexSignatureKeys(record, index.parameter, options),
            ),
        *parse(state, indexKeys, concurrency) {
            const record = state.input;
            if (concurrency === 1) {
                for (let i = 0; i < indexCount; i++) {
                    const index = indexes[i];
                    const parse =
                        index.is.parameter === SchemaAST.string ? parseStringIndex : parseIndex;
                    const keys = indexKeys?.[i] ?? keysOf(record, index, state.options);
                    for (let j = 0; j < keys.length; j++) {
                        const step = parse(state, keys[j], index);
                        if (!InternalParser.isResult(step)) yield step;
                        else if (step._tag === "Failure") return yield step;
                    }
                }
                return;
            }
            const keyPairs: Array<readonly [PropertyKey, IndexParser]> = [];
            for (let i = 0; i < indexCount; i++) {
                const index = indexes[i];
                const keys = indexKeys?.[i] ?? keysOf(record, index, state.options);
                for (let j = 0; j < keys.length; j++) {
                    keyPairs.push([keys[j], index]);
                }
            }
            const step = iterate(parseIndexes, state, keyPairs, 0, keyPairs.length, concurrency);
            if (step) yield step;
        },
    };
}

const objectsFallback = (
    ast: SchemaAST.Objects,
    expectedKeys: Set<PropertyKey>,
    compileMembers: () => Array<ParsedProperty>,
    indexes: IndexSignaturesParser | undefined,
): Parser => {
    const hasProperties = ast.propertySignatures.length;
    return (input, options) =>
        runIterator(function* () {
            if (input === missing) {
                return missing;
            }

            // If the input is not a record, return early with an error
            if (!(typeof input === "object" && input !== null && !Array.isArray(input))) {
                return yield InternalParser.fail(new SchemaIssue.InvalidType(ast, input, options));
            }
            const properties = compileMembers();

            const record = input as Record<PropertyKey, unknown>;
            const out: Record<PropertyKey, unknown> = {};
            const state: ObjectParserState = {
                ast,
                input: record,
                out,
                issues: undefined,
                options,
            };
            const onExcessPropertyError = options.onExcessProperty === "error";
            const concurrency = resolveConcurrency(options.concurrency);

            // ---------------------------------------------
            // handle excess properties
            // ---------------------------------------------
            const indexKeys =
                indexes && onExcessPropertyError ? indexes.keys(record, options) : undefined;
            if (onExcessPropertyError) {
                const coveredKeys = indexKeys ? new Set(expectedKeys) : expectedKeys;
                if (indexKeys) {
                    for (const keys of indexKeys) {
                        for (const key of keys) coveredKeys.add(key);
                    }
                }
                // Only enumerable own properties can be excess. Declared fields are
                // parsed separately, regardless of their enumerability.
                const inputKeys = InternalRecord.ownEnumerableKeys(record);
                for (let i = 0; i < inputKeys.length; i++) {
                    const key = inputKeys[i];
                    if (!coveredKeys.has(key)) {
                        // key is unexpected
                        const unexpected = new SchemaIssue.UnexpectedKey(ast, record[key], options);
                        const failure = addIssue(
                            state,
                            ast,
                            new SchemaIssue.Pointer([key], unexpected),
                        );
                        if (failure) return yield failure;
                    }
                }
            }

            // ---------------------------------------------
            // handle property signatures
            // ---------------------------------------------
            if (hasProperties) {
                const step = iterate(
                    parsePropertiesOptions,
                    state,
                    properties,
                    0,
                    properties.length,
                    concurrency,
                );
                if (step) yield step;
            }

            // ---------------------------------------------
            // handle index signatures
            // ---------------------------------------------
            if (indexes) yield* indexes.parse(state, indexKeys, concurrency);

            if (state.issues) {
                return yield InternalParser.fail(
                    new SchemaIssue.Composite(ast, state.issues, input, options),
                );
            }
            return out;
        });
};

function objects(
    ast: SchemaAST.Objects,
    compile: Compiler,
    compileField: Compiler = compile,
): Parser {
    const hasProperties = ast.propertySignatures.length;
    const indexCount = ast.indexSignatures.length;
    // ---------------------------------------------
    // handle empty struct
    // ---------------------------------------------
    if (!hasProperties && !indexCount) {
        return fromRefinement(ast, Predicate.isNotNullish);
    }

    const expectedKeys = new Set<PropertyKey>(
        ast.propertySignatures.map(ps =>
            typeof ps.name === "number" ? globalThis.String(ps.name) : ps.name,
        ),
    );
    const indexes = indexCount
        ? indexSignatureSupport("indexSignatures")(ast, compile, compileField, expectedKeys)
        : undefined;
    let properties: Array<ParsedProperty> | undefined;
    const compileMembers = (): Array<ParsedProperty> => {
        if (!properties) {
            properties = ast.propertySignatures.map(ps => ({
                parser: compileField(ps.type),
                name: ps.name,
                type: ps.type,
                ownOnly: SchemaAST.requiresOwnProperty(ps.name),
            }));
            indexes?.compile();
        }
        return properties;
    };
    const fallback = objectsFallback(ast, expectedKeys, compileMembers, indexes);
    if (indexes) return fallback;

    // Fast path: a struct without index signatures, under the default parse
    // options, needs none of the generator the fallback runs per value.
    return (input, options) => {
        if (input === missing) return InternalParser.missingResult;
        if (
            options.errors === "all" ||
            options.onExcessProperty !== undefined ||
            resolveConcurrency(options.concurrency) !== 1
        ) {
            return fallback(input, options);
        }
        if (!(typeof input === "object" && input !== null && !Array.isArray(input))) {
            return InternalParser.fail(new SchemaIssue.InvalidType(ast, input, options));
        }
        const props = compileMembers();
        const record = input as Record<PropertyKey, unknown>;
        const out: Record<PropertyKey, unknown> = {};
        const state: ObjectParserState = {
            ast,
            input: record,
            out,
            issues: undefined,
            options,
        };
        try {
            for (let index = 0; index < props.length; index++) {
                const property = props[index];
                const name = property.name;
                const hasKey = property.ownOnly ? Object.hasOwn(record, name) : name in record;
                const value = hasKey ? record[name] : missing;
                const step = property.parser(value, options);
                if (!InternalParser.isResult(step)) {
                    return resumeProperties(props, state, index, step);
                }
                if (InternalParser.isSame(step)) {
                    if (hasKey) InternalRecord.assignProperty(out, name, value);
                    continue;
                }
                const terminal = stepProperty(state, property, step);
                if (terminal) return terminal;
            }
        } catch (error) {
            return InternalParser.die(error);
        }
        return InternalParser.succeed(out);
    };
}

// -----------------------------------------------------------------------------
// Union
// -----------------------------------------------------------------------------

function failSingleUnionCandidate(
    ast: SchemaAST.Union,
    failure: InternalParser.Failure,
    input: unknown,
    options: SchemaAST.ParseOptions,
): InternalParser.Failure {
    const issue = failure.issue;
    if (!issue) return failure;
    return InternalParser.fail(new SchemaIssue.AnyOf(ast, [issue], input, options));
}

type UnionParserState = {
    readonly parser: (i: number) => Parser;
    readonly ast: SchemaAST.Union;
    readonly input: unknown;
    readonly options: SchemaAST.ParseOptions;
    out: InternalParser.Success | undefined;
    readonly successes: Array<SchemaAST.AST> | undefined;
    issues: Array<SchemaIssue.Issue> | undefined;
};

const parseUnionOptions: InternalParser.IterateOptions<UnionParserState, number> = {
    onItem(s, i) {
        return s.parser(i)(s.input, s.options);
    },
    step(s, i, result) {
        if (result._tag === "Failure") {
            const issue = result.issue;
            if (issue === undefined) {
                return result;
            }
            if (s.issues) s.issues.push(issue);
            else s.issues = [issue];
        } else {
            if (s.out && s.successes) {
                s.successes.push(s.ast.types[i]);
                return InternalParser.fail(
                    new SchemaIssue.OneOf(s.ast, s.successes, s.input, s.options),
                );
            }
            s.out = result;
            if (s.successes) {
                s.successes.push(s.ast.types[i]);
            } else {
                return InternalParser.voidResult;
            }
        }
    },
};

const unionResult = (state: UnionParserState): Result => {
    if (state.out) {
        return InternalParser.isSame(state.out) ? InternalParser.succeed(state.input) : state.out;
    }
    return InternalParser.fail(
        new SchemaIssue.AnyOf(state.ast, state.issues ?? [], state.input, state.options),
    );
};

function parseUnionCandidates(
    ast: SchemaAST.Union,
    parser: (i: number) => Parser,
    candidates: ReadonlyArray<number>,
    input: unknown,
    options: SchemaAST.ParseOptions,
): Step {
    const state: UnionParserState = {
        ast,
        parser,
        input,
        out: undefined,
        successes: ast.options?.mode === "oneOf" ? [] : undefined,
        issues: undefined,
        options,
    };
    const step = iterate(parseUnionOptions, state, candidates);
    if (!step) {
        if (state.out) return state.out;
        return InternalParser.fail(new SchemaIssue.AnyOf(ast, state.issues ?? [], input, options));
    }
    if (InternalParser.isResult(step)) {
        return step._tag === "Failure" ? step : unionResult(state);
    }
    // Reparse on later runs to avoid reusing mutable traversal state.
    let first = true;
    return InternalParser.withAdapter(adapter =>
        adapter.suspend(() => {
            if (!first) return parseUnionCandidates(ast, parser, candidates, input, options);
            first = false;
            return adapter.flatMap(step, () => unionResult(state));
        }),
    );
}

/** @internal */
export function union(ast: SchemaAST.Union, compile: Compiler, compileField?: Compiler): Parser {
    const isConstructor = compileField !== undefined;
    const parsers: Array<Parser> = [];
    const parser = (i: number): Parser => (parsers[i] ??= compile(ast.types[i]));
    let index: SchemaAST.CandidateIndex | undefined;

    return (input, options) => {
        if (input === missing) {
            return InternalParser.missingResult;
        }
        const candidates = (index ??= SchemaAST.getCandidateIndex(ast.types))(input, isConstructor);

        if (candidates.length === 0) {
            return InternalParser.fail(new SchemaIssue.AnyOf(ast, [], input, options));
        }
        if (candidates.length === 1) {
            const step = parser(candidates[0])(input, options);
            if (!InternalParser.isResult(step)) {
                return InternalParser.withAdapter(adapter =>
                    adapter.catchFailure(step, failure =>
                        failSingleUnionCandidate(ast, failure, input, options),
                    ),
                );
            }
            return step._tag === "Success"
                ? step
                : failSingleUnionCandidate(ast, step, input, options);
        }
        return parseUnionCandidates(ast, parser, candidates, input, options);
    };
}
