/**
 * Runtime helpers used by generated schema modules. This module contains no
 * source generator or dynamic function construction. Generated modules must
 * use the same Effect version as their generator.
 *
 * @stability unstable
 * @since 4.0.0
 */
import * as InternalRecord from "../../internal/record.ts";
import {
    lazyParser,
    type Resolve,
    resolve,
    setCompiler,
    setCompilerDependency,
    withDecode,
} from "../../internal/schema/compilerRegistry.ts";
import * as Interpreter from "../../internal/schema/interpreter.ts";
import * as Kernel from "../../internal/schema/kernel.ts";
import { nodeSlots } from "../../internal/schema/nodeSlots.ts";
import * as InternalParser from "../../internal/schema/parser.ts";
import * as SchemaAST from "../../SchemaAST.ts";
import * as SchemaIssue from "../../SchemaIssue.ts";
import { type Decode, invalid } from "../SchemaCompiler.ts";

type Parser = InternalParser.Parser;
type Step = InternalParser.Step;
type GenerateObject = (context: {
    readonly ast: SchemaAST.Objects;
    readonly getProperties: () => ReadonlyArray<Kernel.ParsedProperty>;
    readonly fallback: Parser;
    readonly resume: (
        state: Kernel.ObjectParserState,
        index: number,
        pending: InternalParser.Deferred,
    ) => Step;
    readonly step: typeof Kernel.stepProperty;
}) => Parser;
type GenerateArray = (context: {
    readonly getElement: () => Parser;
    readonly step: typeof Kernel.stepArray;
    readonly resume: (
        state: Kernel.ArrayParserState,
        item: unknown,
        index: number,
        pending: InternalParser.Deferred,
        end: number,
    ) => Step;
}) => (
    state: Kernel.ArrayParserState,
    items: ReadonlyArray<unknown>,
    start?: number,
    end?: number,
) => Step | undefined;

const makeObjectBase = (
    ast: SchemaAST.Objects,
    compile: Kernel.Compiler,
    compileField: Kernel.Compiler,
    generate: GenerateObject,
): Parser => {
    let properties: Array<Kernel.ParsedProperty> | undefined;
    const getProperties = (): Array<Kernel.ParsedProperty> => {
        if (properties !== undefined) return properties;
        const parsers = new Map<SchemaAST.AST, Parser>();
        return (properties = ast.propertySignatures.map(property => {
            let parser = parsers.get(property.type);
            if (parser === undefined) {
                parser = compileField(property.type);
                parsers.set(property.type, parser);
            }
            return {
                parser,
                name: property.name,
                type: property.type,
                ownOnly: SchemaAST.requiresOwnProperty(property.name),
            };
        }));
    };
    let fallback: Parser | undefined;
    const runFallback: Parser = (input, options) =>
        (fallback ??= Kernel.compileNode(ast, compile, compileField))(input, options);
    // `errors: "all"` is routed to the fallback before a property can suspend, so the snapshot
    // `resumeProperties` copies has no issues yet.
    const resume = (
        snapshot: Kernel.ObjectParserState,
        index: number,
        pending: InternalParser.Deferred,
    ): Step => Kernel.resumeProperties(properties!, snapshot, index, pending);
    return generate({
        ast,
        getProperties,
        fallback: runFallback,
        resume,
        step: Kernel.stepProperty,
    });
};

const makeArrayBase = (
    ast: SchemaAST.Arrays,
    compile: Kernel.Compiler,
    compileField: Kernel.Compiler,
    generate: GenerateArray,
): Parser => {
    let element: { readonly ast: SchemaAST.AST; readonly parser: Parser } | undefined;
    const getElement = () =>
        (element ??= {
            ast: ast.rest[0],
            parser: compileField(ast.rest[0]),
        });
    let fallback: Parser | undefined;
    const runFallback: Parser = (input, options) =>
        (fallback ??= Kernel.compileNode(ast, compile, compileField))(input, options);
    const run = generate({
        getElement: () => getElement().parser,
        step: Kernel.stepArray,
        resume: (state, item, index, pending, end) =>
            InternalParser.withAdapter(adapter =>
                adapter.flatMapResult(
                    pending,
                    result =>
                        Kernel.stepArray(state, item, result, index) ??
                        Kernel.iterate(
                            Kernel.parseArrayOptions,
                            state,
                            state.input,
                            index + 1,
                            end,
                        ) ??
                        InternalParser.voidResult,
                ),
            ),
    });
    function* specialized(
        input: unknown,
        options: SchemaAST.ParseOptions,
    ): Generator<Step, unknown, unknown> {
        if (input === InternalParser.missing) return InternalParser.missing;
        if (!Array.isArray(input)) {
            return yield InternalParser.fail(new SchemaIssue.InvalidType(ast, input, options));
        }
        const descriptor = getElement();
        const len = input.length;
        const state: Kernel.ArrayParserState = {
            ast,
            getParser: () => descriptor,
            input,
            len,
            tailThreshold: len,
            output: new globalThis.Array(len),
            issues: undefined,
            options,
        };
        const step = run(state, input, 0, len);
        if (step) yield step;
        if (state.issues) {
            return yield InternalParser.fail(
                new SchemaIssue.Composite(ast, state.issues, input, options),
            );
        }
        return state.output;
    }
    return (input, options) =>
        Kernel.resolveConcurrency(options.concurrency) !== 1
            ? runFallback(input, options)
            : Kernel.runIterator(() => specialized(input, options));
};

const decode = (
    ast: SchemaAST.AST,
    resolve: Resolve,
    generate?: GenerateObject,
    detailed = false,
    makeDecode?: () => Decode,
    generateArray?: GenerateArray,
): Parser => {
    const child = (ast: SchemaAST.AST) =>
        lazyParser(resolve, ast, detailed ? "decodeEffect" : "parser");
    const localChild =
        makeDecode === undefined
            ? child
            : (ast: SchemaAST.AST) => lazyParser(resolve, ast, "decodeEffect");
    const base =
        ast._tag === "Objects" && generate !== undefined
            ? makeObjectBase(ast, localChild, localChild, generate)
            : ast._tag === "Arrays" && generateArray !== undefined
              ? makeArrayBase(ast, localChild, localChild, generateArray)
              : makeDecode !== undefined
                ? Kernel.compileNode(ast, localChild)
                : undefined;
    const specialize =
        makeDecode === undefined
            ? undefined
            : (local: Parser): Parser => {
                  try {
                      return withDecode(makeDecode(), () => local);
                  } catch {
                      // Initialization failure selects the local interpreter, without parsing again.
                      return local;
                  }
              };
    return Interpreter.compile(ast, child, undefined, base, specialize);
};

const make = (
    ast: SchemaAST.AST,
    resolve: Resolve,
    generate?: GenerateObject,
    generateArray?: GenerateArray,
): Parser => {
    const child = (ast: SchemaAST.AST) => lazyParser(resolve, ast, "makeEffect");
    const field = (ast: SchemaAST.AST) => Interpreter.compileField(ast, child);
    const base =
        generate !== undefined && ast._tag === "Objects"
            ? makeObjectBase(ast, child, field, generate)
            : generateArray !== undefined && ast._tag === "Arrays"
              ? makeArrayBase(ast, child, field, generateArray)
              : undefined;
    return Interpreter.compile(ast, child, field, base);
};

const getCheckIssues = (
    ast: SchemaAST.AST,
    value: unknown,
    encoded: boolean,
    options: SchemaAST.ParseOptions,
): ReturnType<typeof SchemaAST.collectIssues> => {
    const checks = encoded
        ? "encodingChecks" in ast
            ? ast.encodingChecks
            : undefined
        : ast.checks;
    return !options.disableChecks && checks !== undefined
        ? SchemaAST.collectIssues(checks, value, undefined, ast, options)
        : undefined;
};

const check = (
    ast: SchemaAST.AST,
    value: unknown,
    options: SchemaAST.ParseOptions,
): InternalParser.Result => {
    const issues = getCheckIssues(ast, value, false, options);
    return issues === undefined
        ? InternalParser.succeed(value)
        : InternalParser.fail(new SchemaIssue.Composite(ast, issues, value, options));
};

const hasExcessProperties = (
    ast: SchemaAST.Objects,
    input: Record<PropertyKey, unknown>,
    indexKeys?: ReadonlyArray<ReadonlyArray<PropertyKey>>,
): boolean => {
    const covered = new Set<PropertyKey>(
        ast.propertySignatures.map(p => (typeof p.name === "number" ? String(p.name) : p.name)),
    );
    if (indexKeys) {
        for (const keys of indexKeys) {
            for (const key of keys) covered.add(key);
        }
    }
    return InternalRecord.ownEnumerableKeys(input).some(key => !covered.has(key));
};

const invalidType = (
    ast: SchemaAST.AST,
    input: unknown,
    options: SchemaAST.ParseOptions,
): InternalParser.Failure => InternalParser.fail(new SchemaIssue.InvalidType(ast, input, options));

const invalidEncoding = (
    ast: SchemaAST.AST & { readonly encoding: SchemaAST.Encoding },
    index: number,
    input: unknown,
    value: unknown,
    options: SchemaAST.ParseOptions,
): Step =>
    index === 0
        ? invalidType(ast, value, options)
        : Interpreter.wrapEncoding(
              ast,
              input,
              options,
              invalidType(ast.encoding[index - 1].to, value, options),
          );

const invalidEncodingChecks = (
    ast: SchemaAST.AST & { readonly encoding: SchemaAST.Encoding },
    input: unknown,
    issues: readonly [SchemaIssue.Issue, ...Array<SchemaIssue.Issue>],
    options: SchemaAST.ParseOptions,
): Step => {
    const source = ast.encoding[ast.encoding.length - 1].to;
    return Interpreter.wrapEncoding(
        ast,
        input,
        options,
        InternalParser.fail(new SchemaIssue.Composite(source, issues, input, options)),
    );
};

/**
 * @internal
 */
export const runtime = {
    decode,
    make,
    resolve,
    setCompiler,
    setCompilerDependency,
    invalid,
    missing: InternalParser.missing,
    missingResult: InternalParser.missingResult,
    same: InternalParser.same,
    isResult: InternalParser.isResult,
    succeed: InternalParser.succeed,
    die: InternalParser.die,
    invalidType,
    invalidEncoding,
    invalidEncodingChecks,
    getCheckIssues,
    check,
    getExpectedKeys: (ast: SchemaAST.Objects) =>
        ast.propertySignatures.map(p => (typeof p.name === "number" ? String(p.name) : p.name)),
    hasExcessProperties,
    // The template literal's constructor filled the slot.
    matchesTemplateLiteral: (
        ast: SchemaAST.TemplateLiteral,
        input: unknown,
        options: SchemaAST.ParseOptions,
    ) =>
        typeof input === "string" &&
        nodeSlots.segmentTemplateLiteral!(ast, input, options) !== undefined,
    getCandidateIndex: SchemaAST.getCandidateIndex,
    getIndexSignatureKeys: SchemaAST.getIndexSignatureKeys,
    parameterFromPropertyKey: SchemaAST.parameterFromPropertyKey,
    getConstructorDescriptor: SchemaAST.getConstructorDescriptor,
    defaultParseOptions: SchemaAST.defaultParseOptions,
};
