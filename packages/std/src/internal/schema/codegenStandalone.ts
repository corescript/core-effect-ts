// Source generation for standalone codec modules (CS-0002 Layer 4, departure 3): every parse
// operation of a schema becomes plain JavaScript that imports only
// schema/SchemaCompiler/standalone. The generated code follows the sync kernel (kernel.ts and
// interpreter.ts) step by step, so values, issue trees and messages are the interpreter's.
import * as SchemaAST from "../../SchemaAST.ts";
import * as InternalAnnotations from "./annotations.ts";
import * as InternalTransformation from "./transformation.ts";

/** @internal */
export type Operation =
    | "decodeUnknownSync"
    | "decodeSync"
    | "decodeUnknownResult"
    | "decodeResult"
    | "decodeUnknownOption"
    | "decodeOption"
    | "encodeUnknownSync"
    | "encodeSync"
    | "encodeUnknownResult"
    | "encodeResult"
    | "encodeUnknownOption"
    | "encodeOption"
    | "is"
    | "asserts";

/** @internal */
export interface Entry {
    readonly ast: SchemaAST.AST;
    readonly operation: Operation;
    readonly source?: { readonly module: string; readonly export: string } | undefined;
}

/** @internal */
export interface Fallback {
    readonly name: string;
    readonly operation: Operation;
    readonly reason: string;
}

/** @internal */
export interface GeneratedModule {
    readonly source: string;
    readonly fallbacks: ReadonlyArray<Fallback>;
}

const runtimeSpecifier = "@corescript/std/schema/SchemaCompiler/standalone";

type Direction = "decode" | "encode" | "type";
type Wrapper = "sync" | "toResult" | "toOption" | "guard" | "asserts";

interface Plan {
    readonly direction: Direction;
    readonly wrapper: Wrapper;
    /** The JSDoc type of the export, given the schema's type expression. */
    readonly type: (schema: string | undefined) => string;
}

const sideOf = (schema: string | undefined, side: "Type" | "Encoded"): string =>
    schema === undefined ? "unknown" : `(typeof ${schema})[${JSON.stringify(side)}]`;

const runtimeType = (name: string, ...parameters: ReadonlyArray<string>): string =>
    `import(${JSON.stringify(runtimeSpecifier)}).${name}<${parameters.join(", ")}>`;

const plan = (
    direction: Direction,
    wrapper: Wrapper,
    type: (schema: string | undefined) => string,
): Plan => ({ direction, wrapper, type });

const plans: Readonly<Record<Operation, Plan>> = {
    decodeUnknownSync: plan("decode", "sync", s => runtimeType("Sync", sideOf(s, "Type"))),
    decodeSync: plan("decode", "sync", s =>
        runtimeType("Sync", sideOf(s, "Type"), sideOf(s, "Encoded")),
    ),
    decodeUnknownResult: plan("decode", "toResult", s =>
        runtimeType("ToResult", sideOf(s, "Type")),
    ),
    decodeResult: plan("decode", "toResult", s =>
        runtimeType("ToResult", sideOf(s, "Type"), sideOf(s, "Encoded")),
    ),
    decodeUnknownOption: plan("decode", "toOption", s =>
        runtimeType("ToOption", sideOf(s, "Type")),
    ),
    decodeOption: plan("decode", "toOption", s =>
        runtimeType("ToOption", sideOf(s, "Type"), sideOf(s, "Encoded")),
    ),
    encodeUnknownSync: plan("encode", "sync", s => runtimeType("Sync", sideOf(s, "Encoded"))),
    encodeSync: plan("encode", "sync", s =>
        runtimeType("Sync", sideOf(s, "Encoded"), sideOf(s, "Type")),
    ),
    encodeUnknownResult: plan("encode", "toResult", s =>
        runtimeType("ToResult", sideOf(s, "Encoded")),
    ),
    encodeResult: plan("encode", "toResult", s =>
        runtimeType("ToResult", sideOf(s, "Encoded"), sideOf(s, "Type")),
    ),
    encodeUnknownOption: plan("encode", "toOption", s =>
        runtimeType("ToOption", sideOf(s, "Encoded")),
    ),
    encodeOption: plan("encode", "toOption", s =>
        runtimeType("ToOption", sideOf(s, "Encoded"), sideOf(s, "Type")),
    ),
    is: plan("type", "guard", s => runtimeType("Guard", sideOf(s, "Type"))),
    asserts: plan("type", "asserts", s => runtimeType("Asserts", sideOf(s, "Type"))),
};

/** Why a schema cannot be specialized; the entry falls back to the interpreter. */
class Unsupported extends Error {}

const unsupported = (reason: string): never => {
    throw new Unsupported(reason);
};

// -----------------------------------------------------------------------------
// Literals
// -----------------------------------------------------------------------------

const numberLiteral = (value: number): string =>
    Object.is(value, -0) ? "-0" : globalThis.String(value);

const isPlainObject = (value: object): boolean => {
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
};

// `__proto__:` in an object literal sets the prototype; a computed key defines the own property
// the schema's data has.
const objectKey = (key: string): string =>
    key === "__proto__" ? `[${JSON.stringify(key)}]` : JSON.stringify(key);

/** JavaScript for a data value: primitives, registered symbols, arrays and plain objects. */
const dataLiteral = (value: unknown): string | undefined => {
    switch (typeof value) {
        case "string":
            return JSON.stringify(value);
        case "number":
            return numberLiteral(value);
        case "boolean":
            return globalThis.String(value);
        case "bigint":
            return `${value}n`;
        case "symbol": {
            const key = globalThis.Symbol.keyFor(value);
            return key === undefined ? undefined : `Symbol.for(${JSON.stringify(key)})`;
        }
        case "object": {
            if (value === null) return "null";
            if (Array.isArray(value)) {
                const items = value.map(dataLiteral);
                return items.every(item => item !== undefined) ? `[${items.join(",")}]` : undefined;
            }
            if (!isPlainObject(value)) return undefined;
            const fields: Array<string> = [];
            for (const key of Object.keys(value)) {
                const field = dataLiteral((value as Record<string, unknown>)[key]);
                if (field === undefined) return undefined;
                fields.push(`${objectKey(key)}:${field}`);
            }
            return `{${fields.join(",")}}`;
        }
        default:
            return undefined;
    }
};

/**
 * The annotations a descriptor keeps: the data-valued ones, without the keys the schema system
 * keeps for itself (CS-0002 standalone AOT codecs).
 */
const annotationsLiteral = (annotations: object | undefined): string => {
    if (annotations === undefined) return "undefined";
    const fields: Array<string> = [];
    for (const key of Object.keys(annotations)) {
        if (key.startsWith("~") || InternalAnnotations.annotationExcludedKeys.has(key)) continue;
        const field = dataLiteral((annotations as Record<string, unknown>)[key]);
        if (field !== undefined) fields.push(`${objectKey(key)}:${field}`);
    }
    return fields.length === 0 ? "undefined" : `{${fields.join(",")}}`;
};

const propertyKeyLiteral = (key: PropertyKey): string =>
    typeof key === "number"
        ? numberLiteral(key)
        : (dataLiteral(key) ?? unsupported("a property key that is an unregistered symbol"));

// -----------------------------------------------------------------------------
// Module state
// -----------------------------------------------------------------------------

type Kind =
    | "decode"
    | "local"
    | "own"
    | "checked"
    | "guard"
    | "guardOwn"
    | "descriptor"
    | "constant";

/**
 * The declarations generated so far. An entry that turns out unsupported is rolled back, so the
 * module keeps only what supported entries use.
 */
class ModuleState {
    readonly lines: Array<string> = [];
    private readonly names = new Map<Kind, Map<unknown, string>>();
    private journal: Array<readonly [Kind, unknown]> = [];
    private next = 0;

    name(kind: Kind, key: unknown): string | undefined {
        return this.names.get(kind)?.get(key);
    }

    /** Names `key`'s declaration; `declare` pushes it once its dependencies are declared. */
    define(kind: Kind, key: unknown, prefix: string, declare: (name: string) => void): string {
        const existing = this.name(kind, key);
        if (existing !== undefined) return existing;
        const name = `$${prefix}${this.next++}`;
        let byKey = this.names.get(kind);
        if (byKey === undefined) this.names.set(kind, (byKey = new Map()));
        byKey.set(key, name);
        this.journal.push([kind, key]);
        declare(name);
        return name;
    }

    /** A module-level constant, shared by every use of the same initializer. */
    constant(initializer: string): string {
        return this.define("constant", initializer, "K", name =>
            this.lines.push(`const ${name}=${initializer};`),
        );
    }

    transaction<A>(f: () => A): A {
        const lines = this.lines.length;
        const next = this.next;
        const journal = this.journal;
        this.journal = [];
        try {
            const result = f();
            this.journal = [...journal, ...this.journal];
            return result;
        } catch (error) {
            for (const [kind, key] of this.journal) this.names.get(kind)?.delete(key);
            this.lines.length = lines;
            this.next = next;
            this.journal = journal;
            throw error;
        }
    }
}

// -----------------------------------------------------------------------------
// Shared pieces
// -----------------------------------------------------------------------------

const F = "$.failed";

/** A module-level descriptor; nodes that describe themselves alike share one. */
const descriptorConstant = (state: ModuleState, initializer: string, prefix: string): string =>
    state.define("descriptor", initializer, prefix, name =>
        state.lines.push(`const ${name}=/*#__PURE__*/${initializer};`),
    );

const descriptor = (state: ModuleState, ast: SchemaAST.AST): string =>
    descriptorConstant(
        state,
        `$.descriptor(${JSON.stringify(ast._tag)},${JSON.stringify(
            InternalAnnotations.getExpected(ast),
        )},${annotationsLiteral(ast.annotations)})`,
        "D",
    );

const filterDescriptor = (state: ModuleState, filter: SchemaAST.Filter<unknown>): string =>
    descriptorConstant(
        state,
        `$.filterDescriptor(${annotationsLiteral(filter.annotations)},${filter.aborted})`,
        "C",
    );

const encodingChecksOf = (ast: SchemaAST.AST): SchemaAST.Checks | undefined =>
    "encodingChecks" in ast ? ast.encodingChecks : undefined;

const flattenChecks = (
    checks: ReadonlyArray<SchemaAST.Check<unknown>>,
): Array<SchemaAST.Filter<unknown>> =>
    checks.flatMap(check => (check._tag === "Filter" ? [check] : flattenChecks(check.checks)));

const finiteNumber = (payload: Record<string, unknown>, key: string): string => {
    const value = payload[key];
    return typeof value === "number" && globalThis.Number.isFinite(value)
        ? numberLiteral(value)
        : unsupported(`a check with a ${key} that is not a finite number`);
};

const stringPayload = (payload: Record<string, unknown>, key: string): string => {
    const value = payload[key];
    return typeof value === "string"
        ? JSON.stringify(value)
        : unsupported(`a check without its ${key}`);
};

/**
 * The condition a built-in check tests, recognized by its `representation` annotation as
 * SchemaRepresentation recognizes it. `Order.Number` ranks NaN below every number, so the upper
 * bounds accept NaN.
 */
const checkCondition = (
    state: ModuleState,
    filter: SchemaAST.Filter<unknown>,
    x: string,
): string => {
    const representation = filter.annotations?.representation as
        | { readonly id?: unknown; readonly payload?: unknown }
        | undefined;
    const payload = (
        typeof representation?.payload === "object" && representation.payload !== null
            ? representation.payload
            : {}
    ) as Record<string, unknown>;
    const atMost = (maximum: string, exclusive: boolean) =>
        `(${x}${exclusive ? "<" : "<="}${maximum}||${x}!==${x})`;
    switch (representation?.id) {
        case "effect/schema/isMinLength":
            return `${x}.length>=${finiteNumber(payload, "minLength")}`;
        case "effect/schema/isMaxLength":
            return `${x}.length<=${finiteNumber(payload, "maxLength")}`;
        case "effect/schema/isBetweenLength":
            return `${x}.length>=${finiteNumber(payload, "minimum")}&&${x}.length<=${finiteNumber(payload, "maximum")}`;
        case "effect/schema/isGreaterThan":
            return `${x}>${finiteNumber(payload, "exclusiveMinimum")}`;
        case "effect/schema/isGreaterThanOrEqualTo":
            return `${x}>=${finiteNumber(payload, "minimum")}`;
        case "effect/schema/isLessThan":
            return atMost(finiteNumber(payload, "exclusiveMaximum"), true);
        case "effect/schema/isLessThanOrEqualTo":
            return atMost(finiteNumber(payload, "maximum"), false);
        case "effect/schema/isBetween":
            return `${x}${payload.exclusiveMinimum === true ? ">" : ">="}${finiteNumber(payload, "minimum")}&&${atMost(
                finiteNumber(payload, "maximum"),
                payload.exclusiveMaximum === true,
            )}`;
        case "effect/schema/isInt":
            return `Number.isSafeInteger(${x})`;
        case "effect/schema/isFinite":
            return `Number.isFinite(${x})`;
        case "effect/schema/isStartingWith":
            return `${x}.startsWith(${stringPayload(payload, "startsWith")})`;
        case "effect/schema/isEndingWith":
            return `${x}.endsWith(${stringPayload(payload, "endsWith")})`;
        case "effect/schema/isIncluding":
            return `${x}.includes(${stringPayload(payload, "includes")})`;
        case "effect/schema/isPattern": {
            const pattern = state.constant(
                `/*#__PURE__*/new RegExp(${stringPayload(payload, "source")},${stringPayload(payload, "flags")})`,
            );
            return `(${pattern}.lastIndex=0,${pattern}.test(${x}))`;
        }
        default:
            return unsupported(
                `a check that is not a built-in (${JSON.stringify(filter.annotations?.expected ?? "<filter>")})`,
            );
    }
};

/** The decoding getter of a transformation, applied to `x`, for the built-in getters. */
const transformExpression = (link: SchemaAST.Link, x: string): string => {
    const transformation = link.transformation;
    if (transformation._tag !== "Transformation") return unsupported("a middleware transformation");
    const getter = transformation.decode;
    switch (getter._tag) {
        case "Passthrough":
            return x;
        case "Transform":
            if (getter.transform === globalThis.Number) return `Number(${x})`;
            if (getter.transform === globalThis.String) return `String(${x})`;
            if (getter === InternalTransformation.numberFromString.encode) {
                return `(Object.is(${x},-0)?"-0":String(${x}))`;
            }
            return unsupported("a transformation that is not a built-in");
        default:
            return unsupported(`a transformation with a ${getter._tag} getter`);
    }
};

/**
 * The literals of a union whose members are all plain literals, which accepts exactly the inputs
 * equal to one of them and otherwise reports that no member applies: its candidate index finds no
 * member. NaN never equals its candidate, and a `oneOf` union with a repeated literal fails.
 */
const unionLiterals = (ast: SchemaAST.Union): ReadonlyArray<SchemaAST.LiteralValue> | undefined => {
    const literals: Array<SchemaAST.LiteralValue> = [];
    for (const member of ast.types) {
        if (
            !SchemaAST.isLiteral(member) ||
            member.encoding !== undefined ||
            member.checks !== undefined ||
            (typeof member.literal === "number" && globalThis.Number.isNaN(member.literal))
        ) {
            return undefined;
        }
        literals.push(member.literal);
    }
    const distinct = new Set(literals).size === literals.length;
    return literals.length > 0 && (distinct || ast.options?.mode !== "oneOf")
        ? literals
        : undefined;
};

const isLeaf = (ast: SchemaAST.AST): boolean => {
    switch (ast._tag) {
        case "Declaration":
        case "TemplateLiteral":
        case "Arrays":
        case "Suspend":
            return false;
        case "Union":
            return unionLiterals(ast) !== undefined;
        case "Objects":
            return ast.propertySignatures.length === 0 && ast.indexSignatures.length === 0;
        default:
            return true;
    }
};

const hasChecks = (ast: SchemaAST.AST): boolean =>
    ast.checks !== undefined || encodingChecksOf(ast) !== undefined;

/** The condition a leaf node accepts `x` under, `undefined` for one that accepts everything. */
const leafCondition = (ast: SchemaAST.AST, x: string): string | undefined => {
    switch (ast._tag) {
        case "Null":
            return `${x}===null`;
        case "Undefined":
            return `${x}===undefined`;
        case "Void":
        case "Any":
        case "Unknown":
            return undefined;
        case "Never":
            return "false";
        case "ObjectKeyword":
            return `(typeof ${x}==="object"&&${x}!==null||typeof ${x}==="function")`;
        case "Enum":
            return `(${ast.enums
                .map(([, value]) =>
                    typeof value === "number" && globalThis.Number.isNaN(value)
                        ? `${x}!==${x}`
                        : `${x}===${dataLiteral(value)}`,
                )
                .join("||")})`;
        case "UniqueSymbol":
            return `${x}===${dataLiteral(ast.symbol) ?? unsupported("an unregistered unique symbol")}`;
        case "Literal":
            return `${x}===${dataLiteral(ast.literal)}`;
        case "String":
            return `typeof ${x}==="string"`;
        case "Number":
            return `typeof ${x}==="number"`;
        case "Boolean":
            return `typeof ${x}==="boolean"`;
        case "Symbol":
            return `typeof ${x}==="symbol"`;
        case "BigInt":
            return `typeof ${x}==="bigint"`;
        case "Objects":
            return `${x}!=null`;
        case "Union":
            return `(${unionLiterals(ast)!
                .map(literal => `${x}===${dataLiteral(literal)}`)
                .join("||")})`;
        default:
            return unsupported(`a ${ast._tag} schema`);
    }
};

const presence = (name: PropertyKey, key: string, input: string): string =>
    SchemaAST.requiresOwnProperty(name) ? `Object.hasOwn(${input},${key})` : `${key} in ${input}`;

const assignment = (name: PropertyKey, key: string, value: string): string =>
    name === "__proto__" ? `$.assign(out,${key},${value})` : `out[${key}]=${value}`;

const declaredKeys = (ast: SchemaAST.Objects): ReadonlyArray<PropertyKey> =>
    ast.propertySignatures.map(p =>
        typeof p.name === "number" ? globalThis.String(p.name) : p.name,
    );

const stringIndex = (ast: SchemaAST.Objects): SchemaAST.IndexSignature | undefined => {
    if (ast.indexSignatures.length === 0) return undefined;
    const [index, ...more] = ast.indexSignatures;
    return more.length === 0 && index.parameter === SchemaAST.string
        ? index
        : unsupported("an index signature whose keys are not plain strings");
};

// -----------------------------------------------------------------------------
// Union candidates (SchemaAST.getCandidateIndex, decided when generating)
// -----------------------------------------------------------------------------

type RuntimeType =
    | "null"
    | "array"
    | "object"
    | "string"
    | "number"
    | "boolean"
    | "symbol"
    | "undefined"
    | "bigint"
    | "function";

const allTypes: ReadonlyArray<RuntimeType> = [
    "null",
    "undefined",
    "string",
    "number",
    "boolean",
    "symbol",
    "bigint",
    "object",
    "array",
    "function",
];

const candidateTypes = (ast: SchemaAST.AST): ReadonlyArray<RuntimeType> => {
    switch (ast._tag) {
        case "Null":
            return ["null"];
        case "Undefined":
            return ["undefined"];
        case "String":
        case "TemplateLiteral":
            return ["string"];
        case "Number":
            return ["number"];
        case "Boolean":
            return ["boolean"];
        case "Symbol":
        case "UniqueSymbol":
            return ["symbol"];
        case "BigInt":
            return ["bigint"];
        case "Arrays":
            return ["array"];
        case "ObjectKeyword":
            return ["object", "array", "function"];
        case "Objects":
            return ast.propertySignatures.length || ast.indexSignatures.length
                ? ["object"]
                : [
                      "string",
                      "number",
                      "boolean",
                      "symbol",
                      "bigint",
                      "object",
                      "array",
                      "function",
                  ];
        case "Enum":
            return Array.from(new Set(ast.enums.map(([, v]) => typeof v as RuntimeType)));
        case "Literal":
            return [typeof ast.literal as RuntimeType];
        case "Union":
            return Array.from(new Set(ast.types.flatMap(candidateTypes)));
        default:
            return allTypes;
    }
};

const indexArray = (indexes: Iterable<number>): string => `[${Array.from(indexes).join(",")}]`;

const literalMap = (state: ModuleState, byValue: ReadonlyMap<unknown, Iterable<number>>): string =>
    state.constant(
        `/*#__PURE__*/new Map([${Array.from(byValue, ([literal, indexes]) => {
            const key =
                dataLiteral(literal) ??
                unsupported("a union member that is an unregistered symbol");
            return `[${key},${indexArray(indexes)}]`;
        }).join(",")}])`,
    );

/** The expression for the indexes of the members to try for `x`. */
const candidates = (state: ModuleState, ast: SchemaAST.Union, x: string): string => {
    let bySentinel: Map<PropertyKey, Map<unknown, Set<number>>> | undefined;
    let otherwise: Partial<Record<RuntimeType, Array<number>>> | undefined;
    let literalCandidates: Map<unknown, Array<number>> | undefined;
    let onlyLiterals = true;
    const literalOf = new Map<number, unknown>();
    ast.types.forEach((member, index) => {
        const encoded = SchemaAST.toCandidate(member);
        if (SchemaAST.isNever(encoded)) return;
        if (SchemaAST.isLiteral(encoded) || SchemaAST.isUniqueSymbol(encoded)) {
            const literal = SchemaAST.isLiteral(encoded) ? encoded.literal : encoded.symbol;
            literalCandidates ??= new Map();
            literalOf.set(index, literal);
            const indexes = literalCandidates.get(literal) ?? [];
            literalCandidates.set(literal, [...indexes, index]);
        } else {
            onlyLiterals = false;
        }
        const sentinels = SchemaAST.collectSentinels(encoded);
        if (sentinels.length > 0) {
            bySentinel ??= new Map();
            for (const { key, literal } of sentinels) {
                let byValue = bySentinel.get(key);
                if (byValue === undefined) bySentinel.set(key, (byValue = new Map()));
                let indexes = byValue.get(literal);
                if (indexes === undefined) byValue.set(literal, (indexes = new Set()));
                indexes.add(index);
            }
        } else {
            otherwise ??= {};
            for (const type of candidateTypes(encoded)) (otherwise[type] ??= []).push(index);
        }
    });
    if (onlyLiterals && literalCandidates !== undefined) {
        return `(${literalMap(state, literalCandidates)}.get(${x})??$.noCandidates)`;
    }
    if (bySentinel?.size === 1 && otherwise === undefined) {
        const [[key, byValue]] = bySentinel;
        return `$.candidatesByTag(${literalMap(state, byValue)},${propertyKeyLiteral(key)},${SchemaAST.requiresOwnProperty(key)},${x})`;
    }
    if (bySentinel !== undefined) return unsupported("a union discriminated by several keys");
    const table = state.constant(
        `{${Object.entries(otherwise ?? {})
            .map(([type, indexes]) => `${type}:${indexArray(indexes)}`)
            .join(",")}}`,
    );
    const literals =
        literalCandidates === undefined
            ? "undefined"
            : state.constant(
                  `{${Array.from(
                      literalOf,
                      ([index, literal]) =>
                          `${index}:${dataLiteral(literal) ?? unsupported("a union member that is an unregistered symbol")}`,
                  ).join(",")}}`,
              );
    return `$.candidatesByType(${table},${literals},${x})`;
};

// -----------------------------------------------------------------------------
// Decoding
// -----------------------------------------------------------------------------

/** `x` decoded by `ast`: the value, or `$.failed` after recording the issue. */
const decodeExpression = (state: ModuleState, ast: SchemaAST.AST, x: string): string =>
    ast.encoding !== undefined
        ? `${encodingFunction(state, ast, ast.encoding)}(${x},o)`
        : localExpression(state, ast, x);

/** `ast`'s own parser with its checks, without its encoding. */
const localExpression = (state: ModuleState, ast: SchemaAST.AST, x: string): string =>
    hasChecks(ast)
        ? `${checkedFunction(state, ast)}(${x},o)`
        : isLeaf(ast)
          ? leafExpression(state, ast, x)
          : `${ownFunction(state, ast)}(${x},o)`;

const leafExpression = (state: ModuleState, ast: SchemaAST.AST, x: string): string => {
    if (ast._tag === "Void") return "undefined";
    const condition = leafCondition(ast, x);
    if (condition === undefined) return x;
    const failure = ast._tag === "Union" ? "$.noMember" : "$.invalidType";
    return `(${condition}?${x}:${failure}(${descriptor(state, ast)},${x},o))`;
};

/** The name of a function decoding with `ast`. */
const decodeFunction = (state: ModuleState, ast: SchemaAST.AST): string => {
    if (ast.encoding !== undefined) return encodingFunction(state, ast, ast.encoding);
    if (hasChecks(ast)) return checkedFunction(state, ast);
    if (!isLeaf(ast)) return ownFunction(state, ast);
    return state.define("decode", ast, "d", name =>
        state.lines.push(`function ${name}(i,o){return ${leafExpression(state, ast, "i")}}`),
    );
};

const encodingFunction = (
    state: ModuleState,
    ast: SchemaAST.AST,
    links: SchemaAST.Encoding,
): string =>
    state.define("local", ast, "e", name => {
        const self = descriptor(state, ast);
        const statements: Array<string> = [];
        for (let index = links.length - 1; index >= 0; index--) {
            const link = links[index];
            const parsed = decodeExpression(state, link.to, index === links.length - 1 ? "i" : "v");
            statements.push(`v=${parsed};if(v===${F})return $.encoding(${self},i,o);`);
            const transformed = transformExpression(link, "v");
            if (transformed !== "v") statements.push(`v=${transformed};`);
        }
        const local = localExpression(state, ast, "v");
        state.lines.push(`function ${name}(i,o){let v;${statements.join("")}return ${local}}`);
    });

const checkStatements = (
    state: ModuleState,
    checks: SchemaAST.Checks,
    self: string,
    x: string,
): string =>
    flattenChecks(checks)
        .map(
            filter =>
                `if(!(${checkCondition(state, filter, x)})&&(c=$.check(c,${filterDescriptor(state, filter)},${x},o,${self}))===${F})return ${F};`,
        )
        .join("");

const checkedFunction = (state: ModuleState, ast: SchemaAST.AST): string =>
    state.define("checked", ast, "k", name => {
        const self = descriptor(state, ast);
        const own = isLeaf(ast)
            ? leafExpression(state, ast, "i")
            : `${ownFunction(state, ast)}(i,o)`;
        const encodingChecks = encodingChecksOf(ast);
        const parts = [`const v=${own};if(v===${F}||o.disableChecks)return v;let c;`];
        if (encodingChecks !== undefined) {
            parts.push(
                checkStatements(state, encodingChecks, self, "i"),
                `if(c!==undefined)return $.composite(c,${self},i,o);`,
            );
        }
        if (ast.checks !== undefined) {
            parts.push(
                checkStatements(state, ast.checks, self, "v"),
                `if(c!==undefined)return $.composite(c,${self},v,o);`,
            );
        }
        state.lines.push(`function ${name}(i,o){${parts.join("")}return v}`);
    });

/** Adds the failure of the child at `key` (an expression) to the product's issues. */
const childFailure = (key: string, self: string): string =>
    `if((e=$.atKey(e,${key},${self},i,o))===${F})return ${F}`;

const missing = (state: ModuleState, key: string, type: SchemaAST.AST, self: string): string => {
    const annotations = annotationsLiteral(type.context?.annotations);
    const constant = annotations === "undefined" ? "undefined" : state.constant(annotations);
    return `if((e=$.missingKey(e,${key},${constant},${self},i,o))===${F})return ${F};`;
};

const objectsBody = (state: ModuleState, ast: SchemaAST.Objects): string => {
    const self = descriptor(state, ast);
    const index = stringIndex(ast);
    const keys = state.constant(
        `/*#__PURE__*/new Set([${declaredKeys(ast).map(propertyKeyLiteral).join(",")}])`,
    );
    // A struct whose keys are all present when it succeeds builds its output in one literal, in
    // the order the interpreter assigns them.
    const literal =
        index === undefined &&
        ast.propertySignatures.every(
            property => !SchemaAST.isOptional(property.type) && property.name !== "__proto__",
        );
    const parts = [
        `if(typeof i!=="object"||i===null||Array.isArray(i))return $.invalidType(${self},i,o);`,
        `let e,x,v${literal ? "" : ",out={}"};`,
        `if(o.onExcessProperty==="error"&&(e=$.excessProperties(${self},i,o,${keys},${index !== undefined}))===${F})return ${F};`,
    ];
    const fields: Array<string> = [];
    ast.propertySignatures.forEach((property, position) => {
        const key = propertyKeyLiteral(property.name);
        const value = decodeExpression(state, property.type, "x");
        const absent = SchemaAST.isOptional(property.type)
            ? ""
            : `else ${missing(state, key, property.type, self)}`;
        const target = literal ? `v${position}` : "v";
        const store = literal ? "" : `else ${assignment(property.name, key, "v")}`;
        if (literal) {
            parts.push(`let v${position};`);
            fields.push(`${typeof property.name === "symbol" ? `[${key}]` : key}:v${position}`);
        }
        parts.push(
            `if(${presence(property.name, key, "i")}){x=i[${key}];${target}=${value};if(${target}===${F}){${childFailure(key, self)}}${store}}${absent}`,
        );
    });
    if (index !== undefined) {
        const value = decodeExpression(state, index.type, "x");
        const skip = ast.propertySignatures.length > 0 ? `else if(!${keys}.has(k))` : "else ";
        parts.push(
            `for(const k of Object.keys(i)){x=i[k];v=${value};if(v===${F}){${childFailure("k", self)}}${skip}$.assign(out,k,v)}`,
        );
    }
    parts.push(
        `return e===undefined?${literal ? `{${fields.join(",")}}` : "out"}:$.composite(e,${self},i,o)`,
    );
    return parts.join("");
};

const arraysBody = (state: ModuleState, ast: SchemaAST.Arrays): string => {
    if (ast.rest.length > 1) return unsupported("a tuple with elements after its rest");
    const self = descriptor(state, ast);
    const parts = [
        `if(!Array.isArray(i))return $.invalidType(${self},i,o);`,
        `const n=i.length,out=[];let e,x,v;`,
    ];
    ast.elements.forEach((element, index) => {
        const value = decodeExpression(state, element, "x");
        const absent = SchemaAST.isOptional(element)
            ? ""
            : `else ${missing(state, globalThis.String(index), element, self)}`;
        parts.push(
            `if(${index}<n){x=i[${index}];v=${value};if(v===${F}){${childFailure(globalThis.String(index), self)}}else out[${index}]=v}${absent}`,
        );
    });
    const [rest] = ast.rest;
    if (rest === undefined) {
        parts.push(
            `if(n>${ast.elements.length}&&(e=$.excessElements(e,${self},i,o,${ast.elements.length}))===${F})return ${F};`,
        );
    } else {
        const value = decodeExpression(state, rest, "x");
        parts.push(
            `for(let j=${ast.elements.length};j<n;j++){x=i[j];v=${value};if(v===${F}){${childFailure("j", self)}}else out[j]=v}`,
        );
    }
    parts.push(`return e===undefined?out:$.composite(e,${self},i,o)`);
    return parts.join("");
};

const unionBody = (state: ModuleState, ast: SchemaAST.Union): string => {
    const members = state.constant(
        `[${ast.types.map(member => decodeFunction(state, member)).join(",")}]`,
    );
    const successes =
        ast.options?.mode === "oneOf"
            ? state.constant(`[${ast.types.map(member => descriptor(state, member)).join(",")}]`)
            : "undefined";
    const selected = candidates(state, ast, "i");
    return `return $.union(${descriptor(state, ast)},${members},${successes},${selected},i,o)`;
};

/** The parser of `ast`'s own node, for the nodes that are not leaves. */
const ownFunction = (state: ModuleState, ast: SchemaAST.AST): string =>
    state.define("own", ast, "p", name => {
        let body: string;
        switch (ast._tag) {
            case "Objects":
                body = objectsBody(state, ast);
                break;
            case "Arrays":
                body = arraysBody(state, ast);
                break;
            case "Union":
                body = unionBody(state, ast);
                break;
            case "Suspend":
                body = `return ${decodeExpression(state, ast.thunk(), "i")}`;
                break;
            default:
                body = unsupported(`a ${ast._tag} schema`);
        }
        state.lines.push(`function ${name}(i,o){${body}}`);
    });

// -----------------------------------------------------------------------------
// Guards (`is`): decoding with the default options succeeds
// -----------------------------------------------------------------------------

const guardExpression = (state: ModuleState, ast: SchemaAST.AST, x: string): string => {
    if (ast.encoding !== undefined) return unsupported("an encoding on the type side");
    if (!hasChecks(ast) && isLeaf(ast)) return leafCondition(ast, x) ?? "true";
    return `${guardFunction(state, ast)}(${x})`;
};

const guardFunction = (state: ModuleState, ast: SchemaAST.AST): string => {
    if (ast.encoding !== undefined) return unsupported("an encoding on the type side");
    if (!hasChecks(ast) && !isLeaf(ast)) return guardOwnFunction(state, ast);
    return state.define("guard", ast, "g", name => {
        const conditions: Array<string> = [];
        if (isLeaf(ast)) {
            const own = leafCondition(ast, "i");
            if (own !== undefined) conditions.push(own);
        } else {
            conditions.push(`${guardOwnFunction(state, ast)}(i)`);
        }
        const checks = [...(encodingChecksOf(ast) ?? []), ...(ast.checks ?? [])];
        for (const filter of flattenChecks(checks)) {
            conditions.push(`(${checkCondition(state, filter, "i")})`);
        }
        state.lines.push(
            `function ${name}(i){return ${conditions.length === 0 ? "true" : conditions.join("&&")}}`,
        );
    });
};

const guardOwnFunction = (state: ModuleState, ast: SchemaAST.AST): string =>
    state.define("guardOwn", ast, "q", name => {
        let body: string;
        switch (ast._tag) {
            case "Objects": {
                const index = stringIndex(ast);
                const parts = [
                    `if(typeof i!=="object"||i===null||Array.isArray(i))return false;let x;`,
                ];
                for (const property of ast.propertySignatures) {
                    const key = propertyKeyLiteral(property.name);
                    const absent = SchemaAST.isOptional(property.type) ? "" : "else return false;";
                    parts.push(
                        `if(${presence(property.name, key, "i")}){x=i[${key}];if(!(${guardExpression(state, property.type, "x")}))return false}${absent}`,
                    );
                }
                if (index !== undefined) {
                    parts.push(
                        `for(const k of Object.keys(i)){x=i[k];if(!(${guardExpression(state, index.type, "x")}))return false}`,
                    );
                }
                body = `${parts.join("")}return true`;
                break;
            }
            case "Arrays": {
                if (ast.rest.length > 1) return unsupported("a tuple with elements after its rest");
                const parts = [`if(!Array.isArray(i))return false;const n=i.length;let x;`];
                ast.elements.forEach((element, index) => {
                    const absent = SchemaAST.isOptional(element) ? "" : "else return false;";
                    parts.push(
                        `if(${index}<n){x=i[${index}];if(!(${guardExpression(state, element, "x")}))return false}${absent}`,
                    );
                });
                const [rest] = ast.rest;
                body =
                    rest === undefined
                        ? `${parts.join("")}return n<=${ast.elements.length}`
                        : `${parts.join("")}for(let j=${ast.elements.length};j<n;j++){x=i[j];if(!(${guardExpression(state, rest, "x")}))return false}return true`;
                break;
            }
            case "Union": {
                const members = state.constant(
                    `[${ast.types.map(member => guardFunction(state, member)).join(",")}]`,
                );
                body = `return $.unionIs(${members},${ast.options?.mode === "oneOf"},${candidates(state, ast, "i")},i)`;
                break;
            }
            case "Suspend":
                body = `return ${guardExpression(state, ast.thunk(), "i")}`;
                break;
            default:
                body = unsupported(`a ${ast._tag} schema`);
        }
        state.lines.push(`function ${name}(i){${body}}`);
    });

// -----------------------------------------------------------------------------
// The module
// -----------------------------------------------------------------------------

const identifier = /^[A-Za-z_][A-Za-z0-9_]*$/;

// Module code is strict, so these cannot name the `const` an export is declared with.
const reservedWords = new Set(
    (
        "arguments await break case catch class const continue debugger default delete do else enum " +
        "eval export extends false finally for function if implements import in instanceof interface " +
        "let new null package private protected public return static super switch this throw true try " +
        "typeof var void while with yield"
    ).split(" "),
);

const sourceExport = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

const isSourceExport = (name: string): boolean =>
    sourceExport.test(name) && (name === "default" || !reservedWords.has(name));

const operand = (state: ModuleState, entry: Entry, direction: Direction, wrapper: Wrapper) => {
    const ast =
        direction === "decode"
            ? entry.ast
            : direction === "encode"
              ? SchemaAST.flip(entry.ast)
              : SchemaAST.toType(entry.ast);
    return wrapper === "guard" ? guardFunction(state, ast) : decodeFunction(state, ast);
};

const interpreted = (operation: Operation, schema: string): string =>
    operation === "asserts"
        ? `(input)=>Schema.asserts(${schema},input)`
        : `/*#__PURE__*/Schema.${operation}(${schema})`;

/** @internal */
export const generateModule = (entries: Readonly<Record<string, Entry>>): GeneratedModule => {
    const state = new ModuleState();
    const exports: Array<string> = [];
    const imports: Array<string> = [];
    const fallbacks: Array<Fallback> = [];
    const failures: Array<string> = [];
    for (const [name, entry] of Object.entries(entries)) {
        if (!identifier.test(name) || reservedWords.has(name)) {
            throw new Error(
                `SchemaAOTCompiler.compileModule: export names are identifiers without "$" that are not reserved words; got ${JSON.stringify(name)}`,
            );
        }
        if (entry.source !== undefined && !isSourceExport(entry.source.export)) {
            throw new Error(
                `SchemaAOTCompiler.compileModule: a source export is an identifier or "default"; got ${JSON.stringify(entry.source.export)}`,
            );
        }
        const { direction, wrapper, type } = plans[entry.operation];
        const schema =
            entry.source === undefined
                ? undefined
                : `import(${JSON.stringify(entry.source.module)}).${entry.source.export}`;
        let value: string;
        try {
            value = `/*#__PURE__*/$.${wrapper}(${state.transaction(() => operand(state, entry, direction, wrapper))})`;
        } catch (error) {
            if (!(error instanceof Unsupported)) throw error;
            if (entry.source === undefined) {
                failures.push(`${name} (${error.message})`);
                continue;
            }
            fallbacks.push({ name, operation: entry.operation, reason: error.message });
            const local = `$s${imports.length}`;
            imports.push(
                `import { ${entry.source.export} as ${local} } from ${JSON.stringify(entry.source.module)};`,
            );
            value = interpreted(entry.operation, local);
        }
        exports.push(`/** @type {${type(schema)}} */`, `export const ${name}=${value};`);
    }
    if (failures.length > 0) {
        throw new Error(
            `SchemaAOTCompiler.compileModule cannot specialize ${failures.join(", ")}; give these entries a source to fall back to the interpreter`,
        );
    }
    const header = [
        "// Generated by SchemaAOTCompiler.compileModule. Regenerate after schema or @corescript/std changes.",
        `import * as $ from ${JSON.stringify(runtimeSpecifier)};`,
    ];
    if (imports.length > 0) header.push(`import * as Schema from "@corescript/std/Schema";`);
    return {
        source: [...header, ...imports, ...state.lines, ...exports, ""].join("\n"),
        fallbacks,
    };
};
