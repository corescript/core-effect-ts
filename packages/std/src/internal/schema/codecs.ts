// The JSON and string-tree codecs of the AST's leaf nodes (formerly their toCodecJson and
// toCodecStringTree methods, CS-0002 DEV-004). Each link is built once, on first use, so a program
// that never derives a codec carries none of them.
import * as SchemaAST from "../../SchemaAST.ts";
import * as SchemaIssue from "../../SchemaIssue.ts";
import * as InternalGetter from "./getter.ts";
import * as InternalParser from "./parser.ts";
import * as InternalTransformation from "./transformation.ts";

const once = <A>(f: () => A): (() => A) => {
    let a: A | undefined;
    return () => (a ??= f());
};

const undefinedToNull = once(
    () =>
        new SchemaAST.Link(
            SchemaAST.null,
            new InternalTransformation.Transformation(
                InternalGetter.transform(() => undefined),
                InternalGetter.transform(() => null),
            ),
        ),
);

const nonFiniteLiterals = once(
    () =>
        new SchemaAST.Union([
            new SchemaAST.Literal("Infinity"),
            new SchemaAST.Literal("-Infinity"),
            new SchemaAST.Literal("NaN"),
        ]),
);

const numberToJson = once(
    () =>
        new SchemaAST.Link(
            new SchemaAST.Union([SchemaAST.finite, nonFiniteLiterals()]),
            new InternalTransformation.Transformation(
                InternalGetter.Number(),
                InternalGetter.transform(n =>
                    globalThis.Number.isFinite(n) ? n : globalThis.String(n),
                ),
            ),
        ),
);

const finiteString = once(() =>
    SchemaAST.appendChecks(SchemaAST.string, [SchemaAST.isStringFinite()]),
);

const finiteToString = once(
    () => new SchemaAST.Link(finiteString(), InternalTransformation.numberFromString),
);

const numberToString = once(
    () =>
        new SchemaAST.Link(
            new SchemaAST.Union([finiteString(), nonFiniteLiterals()]),
            InternalTransformation.numberFromString,
        ),
);

const bigIntToString = once(
    () => new SchemaAST.Link(SchemaAST.bigIntString, InternalTransformation.bigintFromString),
);

const isStringSymbolRegExp = /^Symbol\(([\s\S]*)\)$/;

// To distinguish between Symbol and String, the string keyword carries a check.
const symbolToString = once(
    () =>
        new SchemaAST.Link(
            SchemaAST.symbolString,
            new InternalTransformation.Transformation(
                InternalGetter.transform(description =>
                    globalThis.Symbol.for(isStringSymbolRegExp.exec(description)![1]),
                ),
                InternalGetter.transformEffect((sym: symbol, options: SchemaAST.ParseOptions) => {
                    const key = globalThis.Symbol.keyFor(sym);
                    return InternalParser.effectResult(
                        key !== undefined
                            ? InternalParser.succeed(globalThis.String(sym))
                            : InternalParser.fail(
                                  new SchemaIssue.Forbidden(
                                      {
                                          message:
                                              "cannot serialize to string, Symbol is not registered",
                                      },
                                      sym,
                                      options,
                                  ),
                              ),
                    );
                }),
            ),
        ),
);

function literalToString(ast: SchemaAST.Literal): SchemaAST.Literal {
    const literalAsString = globalThis.String(ast.literal);
    return SchemaAST.replaceEncoding(ast, [
        new SchemaAST.Link(
            new SchemaAST.Literal(literalAsString),
            new InternalTransformation.Transformation(
                InternalGetter.transform(() => ast.literal),
                InternalGetter.transform(() => literalAsString),
            ),
        ),
    ]);
}

function hasCheck(checks: ReadonlyArray<SchemaAST.Check<unknown>>, id: string): boolean {
    return checks.some(
        check =>
            check.annotations?.representation?.id === id ||
            (check._tag === "FilterGroup" && hasCheck(check.checks, id)),
    );
}

const isFiniteNumber = (ast: SchemaAST.Number): boolean =>
    ast.checks !== undefined &&
    (hasCheck(ast.checks, "effect/schema/isFinite") || hasCheck(ast.checks, "effect/schema/isInt"));

/** The string codec of a number: record keys and template literal parts use it. @internal */
export const numberToStringTree = (ast: SchemaAST.Number): SchemaAST.AST =>
    SchemaAST.replaceEncoding(ast, [isFiniteNumber(ast) ? finiteToString() : numberToString()]);

/** @internal */
export function toCodecJson(
    ast: SchemaAST.Undefined | SchemaAST.Void | SchemaAST.Literal | SchemaAST.Number,
): SchemaAST.AST {
    switch (ast._tag) {
        case "Undefined":
        case "Void":
            return SchemaAST.replaceEncoding(ast, [undefinedToNull()]);
        case "Literal":
            return typeof ast.literal === "bigint" ? literalToString(ast) : ast;
        case "Number":
            return isFiniteNumber(ast) ? ast : SchemaAST.replaceEncoding(ast, [numberToJson()]);
    }
}

/** @internal */
export function toCodecStringTree(
    ast:
        | SchemaAST.Enum
        | SchemaAST.Number
        | SchemaAST.Literal
        | SchemaAST.UniqueSymbol
        | SchemaAST.Symbol
        | SchemaAST.BigInt,
): SchemaAST.AST {
    switch (ast._tag) {
        case "Enum": {
            if (ast.enums.some(([_, v]) => typeof v === "number")) {
                const coercions = Object.fromEntries(
                    ast.enums.map(([_, v]) => [globalThis.String(v), v]),
                );
                return SchemaAST.replaceEncoding(ast, [
                    new SchemaAST.Link(
                        new SchemaAST.Union(
                            Object.keys(coercions).map(k => new SchemaAST.Literal(k)),
                        ),
                        new InternalTransformation.Transformation(
                            InternalGetter.transform(s => coercions[s]),
                            InternalGetter.String(),
                        ),
                    ),
                ]);
            }
            return ast;
        }
        case "Number":
            return numberToStringTree(ast);
        case "Literal":
            return typeof ast.literal === "string" ? ast : literalToString(ast);
        case "UniqueSymbol": {
            const key = globalThis.Symbol.keyFor(ast.symbol);
            return SchemaAST.replaceEncoding(ast, [
                new SchemaAST.Link(
                    key === undefined
                        ? SchemaAST.never
                        : new SchemaAST.Literal(globalThis.String(ast.symbol)),
                    symbolToString().transformation,
                ),
            ]);
        }
        case "Symbol":
            return SchemaAST.replaceEncoding(ast, [symbolToString()]);
        case "BigInt":
            return SchemaAST.replaceEncoding(ast, [bigIntToString()]);
    }
}
