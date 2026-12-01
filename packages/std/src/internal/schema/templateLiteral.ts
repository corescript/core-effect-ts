// Template literal matching and the string codec of a template literal's parts, shared by the
// TemplateLiteral AST node and the kernel's template literal parser.
import * as SchemaAST from "../../SchemaAST.ts";
import * as SchemaIssue from "../../SchemaIssue.ts";
import * as InternalCodecs from "./codecs.ts";
import * as InternalGetter from "./getter.ts";
import * as InternalParser from "./parser.ts";
import { Transformation } from "./transformation.ts";

/** @internal */
export function segmentTemplateLiteralParts(
    ast: SchemaAST.TemplateLiteral,
    input: string,
    options: SchemaAST.ParseOptions,
): Array<string> | undefined {
    const parts = ast.encodedParts;
    const literals = ast.literals;
    const inputLength = input.length;
    for (let i = 0; i < literals.length; i++) {
        const literal = literals[i];
        if (literal && !input.includes(literal)) return undefined;
    }
    if (ast.suffixLengths[0] > inputLength) return undefined;

    const out = new Array<string>(parts.length);
    let failures: Set<number> | undefined;
    function go(i: number, pos: number): boolean {
        if (i === parts.length) return pos === inputLength;
        if (failures?.has(i * (inputLength + 1) + pos)) return false;
        const part = parts[i];
        if (i === parts.length - 1) {
            const s = input.slice(pos);
            if (part.matchPart(s, options) !== undefined) {
                out[i] = s;
                return true;
            }
        } else if (part._tag === "Literal") {
            const s = literals[i]!;
            if (input.startsWith(s, pos) && go(i + 1, pos + s.length)) {
                out[i] = s;
                return true;
            }
        } else {
            const maximumEnd = inputLength - ast.suffixLengths[i + 1];
            // Splits preceding a literal only need to consider occurrences of that literal.
            const anchor = literals[i + 1];
            let end = anchor === undefined ? maximumEnd : input.lastIndexOf(anchor, maximumEnd);
            while (end >= pos) {
                const s = input.slice(pos, end);
                if (part.matchPart(s, options) !== undefined && go(i + 1, end)) {
                    out[i] = s;
                    return true;
                }
                if (end === 0) break;
                end = anchor === undefined ? end - 1 : input.lastIndexOf(anchor, end - 1);
            }
        }
        failures ??= new Set();
        failures.add(i * (inputLength + 1) + pos);
        return false;
    }
    return go(0, 0) ? out : undefined;
}

/** @internal */
export function templateLiteralTransformation(template: SchemaAST.TemplateLiteral) {
    return new Transformation(
        InternalGetter.transformEffect((s: string, options: SchemaAST.ParseOptions) => {
            const segments = segmentTemplateLiteralParts(template, s, options);
            return InternalParser.effectResult(
                segments
                    ? InternalParser.succeed(segments)
                    : InternalParser.fail(
                          new SchemaIssue.InvalidValue(
                              { expected: "a string matching template literal parts" },
                              s,
                              options,
                          ),
                      ),
            );
        }),
        InternalGetter.transform((parts: ReadonlyArray<string>) => parts.join("")),
    );
}

let partFromStringMemo: ((ast: SchemaAST.AST) => SchemaAST.AST) | undefined;

/** The string codec of a template literal part. @internal */
export function partFromString(ast: SchemaAST.AST): SchemaAST.AST {
    partFromStringMemo ??= SchemaAST.applyToSelfOrLastLinkEncodingIdempotent(ast => {
        switch (ast._tag) {
            default:
                return ast;
            case "Number":
            case "Literal":
            case "Enum":
            case "BigInt":
                return InternalCodecs.toCodecStringTree(ast);
            case "Union":
                return ast.recur(partFromString);
        }
    });
    return partFromStringMemo(ast);
}
