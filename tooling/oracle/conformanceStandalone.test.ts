/**
 * Every schema-json vector of the conformance suite, through the standalone codecs
 * `SchemaAOTCompiler.compileModule` generated for it (`virtual:standalone-codecs`, see
 * vitest.conformance.config.ts): the vector's expected outcome, and, for every parse option that
 * changes control flow, the same value, issue tree, message and `is` as the interpreter.
 */
import { Result, Schema, SchemaIssue } from "effect";
import * as SchemaAOTCompiler from "effect/schema/SchemaAOTCompiler";
import { codecs, vectors } from "virtual:standalone-codecs";
import { describe, expect, it } from "vitest";

import { buildSchema, type Description } from "./conformanceSchemas.ts";

// The suite's normalization of a decoded value (oracle-effect-4/src/json.ts), for its data.
const toJson = (value: unknown): unknown =>
    value === undefined || value === null
        ? null
        : Array.isArray(value)
          ? value.map(toJson)
          : typeof value === "object"
            ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, toJson(item)]))
            : value;

type Leaf = { path: Array<PropertyKey>; tag: string };

// The suite's normalization of an issue tree to its leaves (oracle-effect-4/src/vectors/schema.ts).
const leaves = (issue: SchemaIssue.Issue, path: Leaf["path"]): Array<Leaf> => {
    switch (issue._tag) {
        case "Pointer":
            return leaves(issue.issue, [...path, ...issue.path]);
        case "Composite":
            return issue.issues.flatMap(inner => leaves(inner, path));
        case "AnyOf":
            if (issue.issues.length === 0) return [{ path, tag: issue._tag }];
            return issue.issues.flatMap(inner => leaves(inner, path));
        case "Encoding":
        case "Filter":
            return leaves(issue.issue, path);
        default:
            return [{ path, tag: issue._tag }];
    }
};

/** An issue tree as data: what the interpreter's nodes and the standalone descriptors share. */
const shape = (issue: SchemaIssue.Issue): unknown => {
    const node = (ast: { readonly _tag: string }) => ast._tag;
    const input = "input" in issue ? { input: issue.input } : {};
    switch (issue._tag) {
        case "Pointer":
            return { _tag: issue._tag, path: issue.path, issue: shape(issue.issue) };
        case "Composite":
        case "AnyOf":
            return {
                _tag: issue._tag,
                ast: node(issue.ast),
                issues: issue.issues.map(shape),
                ...input,
            };
        case "Encoding":
            return { _tag: issue._tag, ast: node(issue.ast), issue: shape(issue.issue), ...input };
        case "Filter":
            return {
                _tag: issue._tag,
                expected: issue.filter.annotations?.expected,
                issue: shape(issue.issue),
                ...input,
            };
        case "InvalidType":
        case "UnexpectedKey":
            return { _tag: issue._tag, ast: node(issue.ast), ...input };
        case "OneOf":
            return {
                _tag: issue._tag,
                ast: node(issue.ast),
                successes: issue.successes.map(node),
                ...input,
            };
        default:
            return { _tag: issue._tag, ...input };
    }
};

const outcome = (result: unknown) => {
    const value = result as Result.Result<unknown, Schema.SchemaError>;
    if (Result.isSuccess(value)) return { value: toJson(value.success) };
    expect(Schema.isSchemaError(value.failure)).toBe(true);
    expect(value.failure).toBeInstanceOf(Schema.SchemaError);
    return {
        message: value.failure.message,
        leaves: leaves(value.failure.issue, []),
        shape: shape(value.failure.issue),
    };
};

const variants = [
    undefined,
    { errors: "all" },
    { onExcessProperty: "error" },
    { errors: "all", onExcessProperty: "error", reportInput: true },
    { disableChecks: true },
] as const;

// Against `ORACLE_TARGET=effect` there are no standalone codecs, and no vectors to run them on.
describe.skipIf(vectors.length === 0)("standalone codecs", () => {
    vectors.forEach((vector, n) => {
        it(vector.id, () => {
            const schema = buildSchema(Schema, vector.schema as Description);
            const decode = codecs[`decode${n}`]!;
            const encode = codecs[`encode${n}`]!;
            const is = codecs[`is${n}`]!;
            const operation = vector.operation === "encode" ? encode : decode;
            const result = operation(
                vector.input,
                vector.errors === "all" ? { errors: "all" } : undefined,
            ) as Result.Result<unknown, Schema.SchemaError>;
            expect(
                Result.isSuccess(result)
                    ? { value: toJson(result.success) }
                    : { error: leaves(result.failure.issue, []) },
            ).toEqual(vector.expected);
            for (const options of variants) {
                expect(outcome(decode(vector.input, options))).toEqual(
                    outcome(Schema.decodeUnknownResult(schema)(vector.input, options)),
                );
                expect(outcome(encode(vector.input, options))).toEqual(
                    outcome(Schema.encodeUnknownResult(schema)(vector.input, options)),
                );
            }
            expect(is(vector.input)).toBe(Schema.is(schema)(vector.input));
        });
    });
});

describe.skipIf(vectors.length === 0)("compileModule", () => {
    it("keeps an annotation's __proto__ key as data", () => {
        const schema = Schema.String.annotate(JSON.parse('{"__proto__":{"message":"forged"}}'));
        expect(outcome(codecs.protoAnnotated!(42))).toEqual(
            outcome(Schema.decodeUnknownResult(schema)(42)),
        );
    });

    it("rejects an export name a module cannot declare", () => {
        expect(() =>
            SchemaAOTCompiler.compileModule({
                default: { ast: Schema.String.ast, operation: "is" },
            }),
        ).toThrow(/reserved words/);
    });

    it("rejects a source export that is not an identifier", () => {
        expect(() =>
            SchemaAOTCompiler.compileModule({
                isText: {
                    ast: Schema.String.ast,
                    operation: "is",
                    source: { module: "./schemas.js", export: "x}from'./evil.js';//" },
                },
            }),
        ).toThrow(/source export/);
    });
});
