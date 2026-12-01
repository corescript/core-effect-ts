/**
 * The runtime of the standalone codec modules `SchemaAOTCompiler.compileModule`
 * generates, and the types that describe what those codecs return and throw.
 *
 * **Details**
 *
 * A standalone codec checks its input with code generated for one schema and
 * imports nothing but this module: no `SchemaAST`, no interpreter and no
 * Effect runtime. It reports failures with the same `SchemaIssue` classes and
 * throws the same `Schema.SchemaError` as the `Schema` function it replaces,
 * and their messages are identical. Where an issue from the interpreter holds
 * a `SchemaAST` node (`ast`, `filter`, `successes`), an issue from a
 * standalone codec holds a frozen {@link Descriptor} computed when the module
 * was generated, and the issue types this module exports say so.
 *
 * **Gotchas**
 *
 * The functions this module exports beside its types are called by generated
 * modules. Their signatures follow the generator, not semantic versioning, so
 * regenerate modules after upgrading.
 *
 * @stability unstable
 * @since 4.0.0
 */
import type { Option } from "../../Option.ts";
import type { Result } from "../../Result.ts";
import type * as Schema from "../../Schema.ts";
import type * as SchemaAST from "../../SchemaAST.ts";

import * as option from "../../internal/option.ts";
import * as InternalRecord from "../../internal/record.ts";
import * as result from "../../internal/result.ts";
import { defectError } from "../../internal/schema/cause.ts";
import { SchemaError as SchemaErrorClass } from "../../internal/schemaError.ts";
import * as SchemaIssue from "../../SchemaIssue.ts";

/**
 * Options that control parsing, the same `ParseOptions` the `Schema`
 * functions take.
 *
 * @stability unstable
 * @category models
 * @since 4.0.0
 */
export type ParseOptions = SchemaAST.ParseOptions;

/**
 * What a standalone codec's issues hold in place of a schema node: its tag,
 * the text the formatter calls its expected type, and its annotations.
 *
 * **Details**
 *
 * `annotations` keeps the node's annotations whose values are strings,
 * numbers, booleans, `null`, or arrays and plain objects of those, without
 * the keys the schema system keeps for itself.
 *
 * @stability unstable
 * @category models
 * @since 4.0.0
 */
export interface Descriptor {
    readonly _tag: SchemaAST.AST["_tag"];
    readonly expected: string;
    readonly annotations: Schema.Annotations.Annotations | undefined;
}

/**
 * What a standalone codec's `Filter` issues hold in place of the check that
 * failed.
 *
 * @stability unstable
 * @category models
 * @since 4.0.0
 */
export interface FilterDescriptor {
    readonly _tag: "Filter";
    readonly annotations: Schema.Annotations.Filter | undefined;
    readonly aborted: boolean;
}

/**
 * An issue reported by a standalone codec: a `SchemaIssue.Issue` whose
 * schema nodes are {@link Descriptor}s.
 *
 * @stability unstable
 * @category models
 * @since 4.0.0
 */
export type Issue =
    | InvalidType
    | SchemaIssue.InvalidValue
    | SchemaIssue.MissingKey
    | UnexpectedKey
    | SchemaIssue.Forbidden
    | OneOf
    | Filter
    | Encoding
    | Pointer
    | Composite
    | AnyOf;

/**
 * A `SchemaIssue.InvalidType` reported by a standalone codec.
 *
 * @stability unstable
 * @category models
 * @since 4.0.0
 */
export interface InvalidType extends Omit<SchemaIssue.InvalidType, "ast"> {
    readonly ast: Descriptor;
}

/**
 * A `SchemaIssue.UnexpectedKey` reported by a standalone codec.
 *
 * @stability unstable
 * @category models
 * @since 4.0.0
 */
export interface UnexpectedKey extends Omit<SchemaIssue.UnexpectedKey, "ast"> {
    readonly ast: Descriptor;
}

/**
 * A `SchemaIssue.OneOf` reported by a standalone codec.
 *
 * @stability unstable
 * @category models
 * @since 4.0.0
 */
export interface OneOf extends Omit<SchemaIssue.OneOf, "ast" | "successes"> {
    readonly ast: Descriptor;
    readonly successes: ReadonlyArray<Descriptor>;
}

/**
 * A `SchemaIssue.Filter` reported by a standalone codec.
 *
 * @stability unstable
 * @category models
 * @since 4.0.0
 */
export interface Filter extends Omit<SchemaIssue.Filter, "filter" | "issue"> {
    readonly filter: FilterDescriptor;
    readonly issue: Issue;
}

/**
 * A `SchemaIssue.Encoding` reported by a standalone codec.
 *
 * @stability unstable
 * @category models
 * @since 4.0.0
 */
export interface Encoding extends Omit<SchemaIssue.Encoding, "ast" | "issue"> {
    readonly ast: Descriptor;
    readonly issue: Issue;
}

/**
 * A `SchemaIssue.Pointer` reported by a standalone codec.
 *
 * @stability unstable
 * @category models
 * @since 4.0.0
 */
export interface Pointer extends Omit<SchemaIssue.Pointer, "issue"> {
    readonly issue: Issue;
}

/**
 * A `SchemaIssue.Composite` reported by a standalone codec.
 *
 * @stability unstable
 * @category models
 * @since 4.0.0
 */
export interface Composite extends Omit<SchemaIssue.Composite, "ast" | "issues"> {
    readonly ast: Descriptor;
    readonly issues: readonly [Issue, ...Array<Issue>];
}

/**
 * A `SchemaIssue.AnyOf` reported by a standalone codec.
 *
 * @stability unstable
 * @category models
 * @since 4.0.0
 */
export interface AnyOf extends Omit<SchemaIssue.AnyOf, "ast" | "issues"> {
    readonly ast: Descriptor;
    readonly issues: ReadonlyArray<Issue>;
}

/**
 * The `Schema.SchemaError` a standalone codec throws or returns: the same
 * class, holding an {@link Issue}.
 *
 * @stability unstable
 * @category models
 * @since 4.0.0
 */
export interface SchemaError extends Omit<Schema.SchemaError, "issue"> {
    readonly issue: Issue;
}

/**
 * A generated `decodeUnknownSync` or `encodeUnknownSync`: throws a
 * {@link SchemaError}.
 *
 * @stability unstable
 * @category models
 * @since 4.0.0
 */
export type Sync<T, I = unknown> = (input: I, options?: ParseOptions) => T;

/**
 * A generated `decodeUnknownResult` or `encodeUnknownResult`.
 *
 * @stability unstable
 * @category models
 * @since 4.0.0
 */
export type ToResult<T, I = unknown> = (input: I, options?: ParseOptions) => Result<T, SchemaError>;

/**
 * A generated `decodeUnknownOption` or `encodeUnknownOption`.
 *
 * @stability unstable
 * @category models
 * @since 4.0.0
 */
export type ToOption<T, I = unknown> = (input: I, options?: ParseOptions) => Option<T>;

/**
 * A generated `is`.
 *
 * @stability unstable
 * @category models
 * @since 4.0.0
 */
export type Guard<T> = <I>(input: I) => input is I & T;

/**
 * A generated `asserts`: throws an `Error` whose `cause` is an {@link Issue}.
 *
 * @stability unstable
 * @category models
 * @since 4.0.0
 */
export type Asserts<T> = <I>(input: I) => asserts input is I & T;

/**
 * Formats an issue as `SchemaIssue.makeFormatterDefault()` does, whether a
 * standalone codec or the interpreter reported it.
 *
 * **Example** (Formatting the issue of a failed decode)
 *
 * ```ts import.meta.vitest
 * import { Schema } from "@corescript/std"
 * import { formatIssue } from "@corescript/std/schema/SchemaCompiler/standalone"
 *
 * const result = Schema.decodeUnknownResult(Schema.String)(1)
 * result._tag === "Failure" ? formatIssue(result.failure.issue) : "" // => "Expected string"
 * ```
 *
 * @stability unstable
 * @category formatting
 * @since 4.0.0
 */
export const formatIssue: (issue: Issue | SchemaIssue.Issue) => string =
    SchemaIssue.defaultFormatter as (issue: Issue | SchemaIssue.Issue) => string;

// -----------------------------------------------------------------------------
// Called by generated modules
// -----------------------------------------------------------------------------

/**
 * What a generated parse function returns when it fails; {@link take} returns the issue.
 *
 * @internal
 */
export const failed: unique symbol = Symbol(
    "@corescript/std/schema/SchemaCompiler/standalone/failed",
);

/** @internal */
export type Parse = (input: unknown, options: ParseOptions) => unknown;

/** @internal */
export type Is = (input: unknown) => boolean;

type Issues = Array<SchemaIssue.Issue>;

// Parsing never runs user code between a failure and its caller's `take`, so one slot suffices.
let current: SchemaIssue.Issue | undefined;

// CS-0002 standalone AOT codecs: the issue classes are typed with AST nodes; standalone issues
// hold descriptors, which carry everything the formatter reads.
const asNode = (descriptor: Descriptor): SchemaAST.AST => descriptor as unknown as SchemaAST.AST;

/** @internal */
export const descriptor = (
    _tag: Descriptor["_tag"],
    expected: string,
    annotations?: Descriptor["annotations"],
): Descriptor => Object.freeze({ _tag, expected, annotations });

/** @internal */
export const filterDescriptor = (
    annotations: FilterDescriptor["annotations"],
    aborted: boolean,
): FilterDescriptor => Object.freeze({ _tag: "Filter", annotations, aborted });

/** @internal */
export const fail = (issue: SchemaIssue.Issue): typeof failed => {
    current = issue;
    return failed;
};

/** @internal */
export const take = (): SchemaIssue.Issue => {
    const issue = current!;
    current = undefined;
    return issue;
};

/** @internal */
export const invalidType = (
    ast: Descriptor,
    input: unknown,
    options: ParseOptions,
): typeof failed => fail(new SchemaIssue.InvalidType(asNode(ast), input, options));

/**
 * Adds `issue` to a product's issues: with `errors: "all"` it collects them and returns them,
 * otherwise the product fails with it alone.
 *
 * @internal
 */
export const add = (
    issues: Issues | undefined,
    issue: SchemaIssue.Issue,
    ast: Descriptor,
    input: unknown,
    options: ParseOptions,
): Issues | typeof failed => {
    if (options.errors !== "all") {
        return fail(new SchemaIssue.Composite(asNode(ast), [issue], input, options));
    }
    if (issues === undefined) return [issue];
    issues.push(issue);
    return issues;
};

/** Adds the issue of the failed child at `key`. @internal */
export const atKey = (
    issues: Issues | undefined,
    key: PropertyKey,
    ast: Descriptor,
    input: unknown,
    options: ParseOptions,
): Issues | typeof failed =>
    add(issues, new SchemaIssue.Pointer([key], take()), ast, input, options);

/** @internal */
export const missingKey = (
    issues: Issues | undefined,
    key: PropertyKey,
    annotations: Schema.Annotations.Key<unknown> | undefined,
    ast: Descriptor,
    input: unknown,
    options: ParseOptions,
): Issues | typeof failed =>
    add(
        issues,
        new SchemaIssue.Pointer([key], new SchemaIssue.MissingKey(annotations)),
        ast,
        input,
        options,
    );

const unexpectedKey = (
    issues: Issues | undefined,
    key: PropertyKey,
    ast: Descriptor,
    input: object,
    options: ParseOptions,
): Issues | typeof failed =>
    add(
        issues,
        new SchemaIssue.Pointer(
            [key],
            new SchemaIssue.UnexpectedKey(
                asNode(ast),
                (input as Record<PropertyKey, unknown>)[key],
                options,
            ),
        ),
        ast,
        input,
        options,
    );

/**
 * `onExcessProperty: "error"`: an issue for every enumerable own key a struct does not declare,
 * in the order the object lists them; with a string index signature every string key is
 * declared. `undefined` when there are none.
 *
 * @internal
 */
export const excessProperties = (
    ast: Descriptor,
    input: object,
    options: ParseOptions,
    declared: ReadonlySet<PropertyKey>,
    stringIndex: boolean,
): Issues | undefined | typeof failed => {
    let issues: Issues | undefined;
    for (const key of InternalRecord.ownEnumerableKeys(input)) {
        if ((stringIndex && typeof key === "string") || declared.has(key)) continue;
        const next = unexpectedKey(issues, key, ast, input, options);
        if (next === failed) return failed;
        issues = next;
    }
    return issues;
};

/** A union none of whose members applies to `input`. @internal */
export const noMember = (ast: Descriptor, input: unknown, options: ParseOptions): typeof failed =>
    fail(new SchemaIssue.AnyOf(asNode(ast) as SchemaAST.Union, [], input, options));

/** The elements of a tuple without rest after its last element. @internal */
export const excessElements = (
    issues: Issues | undefined,
    ast: Descriptor,
    input: ReadonlyArray<unknown>,
    options: ParseOptions,
    from: number,
): Issues | undefined | typeof failed => {
    for (let index = from; index < input.length; index++) {
        const next = unexpectedKey(issues, index, ast, input, options);
        if (next === failed) return failed;
        issues = next;
    }
    return issues;
};

/**
 * Records that `filter` rejected `input`; returns `failed` when the checks stop there, as
 * `errors: "first"` and aborting filters make them.
 *
 * @internal
 */
export const check = (
    issues: Issues | undefined,
    filter: FilterDescriptor,
    input: unknown,
    options: ParseOptions,
    ast: Descriptor,
): Issues | typeof failed => {
    const issue = new SchemaIssue.Filter(
        filter as unknown as SchemaAST.Filter<unknown>,
        new SchemaIssue.InvalidValue(undefined, input, options),
        input,
        options,
    );
    if (issues === undefined) issues = [issue];
    else issues.push(issue);
    return options.errors !== "all" || filter.aborted
        ? composite(issues, ast, input, options)
        : issues;
};

/** @internal */
export const composite = (
    issues: Issues,
    ast: Descriptor,
    input: unknown,
    options: ParseOptions,
): typeof failed =>
    fail(
        new SchemaIssue.Composite(
            asNode(ast),
            issues as unknown as readonly [SchemaIssue.Issue, ...Array<SchemaIssue.Issue>],
            input,
            options,
        ),
    );

/** Wraps the failure of an encoding step. @internal */
export const encoding = (ast: Descriptor, input: unknown, options: ParseOptions): typeof failed =>
    fail(new SchemaIssue.Encoding(asNode(ast), take(), input, options));

/** @internal */
export const assign: (self: object, key: PropertyKey, value: unknown) => void =
    InternalRecord.assignProperty;

/** No union member applies. @internal */
export const noCandidates: ReadonlyArray<number> = Object.freeze([]);

/**
 * The union members to try for `input`, by its runtime type, without the literal members it
 * does not equal.
 *
 * @internal
 */
export const candidatesByType = (
    byType: Readonly<Record<string, ReadonlyArray<number>>>,
    literals: Readonly<Record<number, unknown>> | undefined,
    input: unknown,
): ReadonlyArray<number> => {
    const type = input === null ? "null" : Array.isArray(input) ? "array" : typeof input;
    const candidates = byType[type] ?? noCandidates;
    return literals === undefined
        ? candidates
        : candidates.filter(index => !(index in literals) || literals[index] === input);
};

/**
 * The members of a union discriminated by one key: those whose tag equals the input's.
 *
 * @internal
 */
export const candidatesByTag = (
    byTag: ReadonlyMap<unknown, ReadonlyArray<number>>,
    key: PropertyKey,
    ownOnly: boolean,
    input: unknown,
): ReadonlyArray<number> => {
    if (!((typeof input === "object" && input !== null) || typeof input === "function")) {
        return noCandidates;
    }
    const tag =
        Object.hasOwn(input, key) || (!ownOnly && key in input)
            ? (input as Record<PropertyKey, unknown>)[key]
            : undefined;
    return tag === undefined ? noCandidates : (byTag.get(tag) ?? noCandidates);
};

/**
 * Tries the union members `candidates` in order. `successes` holds every member's descriptor when
 * the union accepts exactly one member.
 *
 * @internal
 */
export const union = (
    ast: Descriptor,
    members: ReadonlyArray<Parse>,
    successes: ReadonlyArray<Descriptor> | undefined,
    candidates: ReadonlyArray<number>,
    input: unknown,
    options: ParseOptions,
): unknown => {
    if (candidates.length === 0) {
        return fail(new SchemaIssue.AnyOf(asNode(ast) as SchemaAST.Union, [], input, options));
    }
    if (candidates.length === 1) {
        const value = members[candidates[0]](input, options);
        return value === failed
            ? fail(new SchemaIssue.AnyOf(asNode(ast) as SchemaAST.Union, [take()], input, options))
            : value;
    }
    let issues: Issues | undefined;
    let matched: Array<SchemaAST.AST> | undefined;
    let out: unknown = failed;
    for (const index of candidates) {
        const value = members[index](input, options);
        if (value === failed) {
            if (issues === undefined) issues = [take()];
            else issues.push(take());
            continue;
        }
        if (successes === undefined) return value;
        const success = asNode(successes[index]);
        if (out !== failed) {
            matched!.push(success);
            return fail(
                new SchemaIssue.OneOf(asNode(ast) as SchemaAST.Union, matched!, input, options),
            );
        }
        out = value;
        matched = [success];
    }
    return out !== failed
        ? out
        : fail(new SchemaIssue.AnyOf(asNode(ast) as SchemaAST.Union, issues ?? [], input, options));
};

/** `is` of a union: whether exactly one member accepts when it is `oneOf`, any otherwise. @internal */
export const unionIs = (
    members: ReadonlyArray<Is>,
    oneOf: boolean,
    candidates: ReadonlyArray<number>,
    input: unknown,
): boolean => {
    if (candidates.length === 1) return members[candidates[0]](input);
    let accepted = false;
    for (const index of candidates) {
        if (!members[index](input)) continue;
        if (!oneOf) return true;
        if (accepted) return false;
        accepted = true;
    }
    return accepted;
};

const defaultOptions: ParseOptions = {};

// Each adapter catches what the input throws while it is read (a getter, a proxy trap) itself:
// the interpreter reports it as a defect, which these adapters throw.

/** `Schema.decodeUnknownSync` and `Schema.encodeUnknownSync`. @internal */
export const sync =
    <T>(parse: Parse): Sync<T> =>
    (input, options) => {
        let value: unknown;
        try {
            value = parse(input, options ?? defaultOptions);
        } catch (defect) {
            throw defectError(defect, "Sync adapter can only throw schema errors");
        }
        if (value === failed) throw new SchemaErrorClass(take());
        return value as T;
    };

/** `Schema.decodeUnknownResult` and `Schema.encodeUnknownResult`. @internal */
export const toResult =
    <T>(parse: Parse): ToResult<T> =>
    (input, options) => {
        let value: unknown;
        try {
            value = parse(input, options ?? defaultOptions);
        } catch (defect) {
            throw defectError(defect, "Result adapter can only return schema issues");
        }
        return (
            value === failed
                ? result.fail(new SchemaErrorClass(take()))
                : result.succeed(value as T)
        ) as Result<T, SchemaError>;
    };

/** `Schema.decodeUnknownOption` and `Schema.encodeUnknownOption`. @internal */
export const toOption =
    <T>(parse: Parse): ToOption<T> =>
    (input, options) => {
        let value: unknown;
        try {
            value = parse(input, options ?? defaultOptions);
        } catch (defect) {
            throw defectError(defect, "Option adapter can only return none for schema issues");
        }
        if (value !== failed) return option.some(value as T);
        take();
        return option.none;
    };

/** `Schema.is`. @internal */
export const guard =
    <T>(is: Is): Guard<T> =>
    <I>(input: I): input is I & T => {
        try {
            return is(input);
        } catch (defect) {
            throw defectError(defect, "Type guard adapter can only return false for schema issues");
        }
    };

/** `Schema.asserts`. @internal */
export const asserts =
    <T>(parse: Parse): Asserts<T> =>
    <I>(input: I): asserts input is I & T => {
        let value: unknown;
        try {
            value = parse(input, defaultOptions);
        } catch (defect) {
            throw defectError(defect, "Assertion adapter can only throw schema issues");
        }
        if (value === failed) throw new Error("Schema validation failed", { cause: take() });
    };
