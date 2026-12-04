/**
 * The named top-level declarations of an original source file, so a position the source map names
 * can be attributed to `file#Name`.
 */
import { parseSync, type BindingPattern, type Program } from "oxc-parser";

interface NamedRange {
    readonly name: string;
    readonly start: number;
    readonly end: number;
}

/** A parsed source: where each line starts, and its declarations in source order. */
export interface DeclarationIndex {
    readonly lineStarts: ReadonlyArray<number>;
    readonly declarations: ReadonlyArray<NamedRange>;
}

type TopLevel = Program["body"][number];

const boundNames = (pattern: BindingPattern): Array<string> => {
    switch (pattern.type) {
        case "Identifier":
            return [pattern.name];
        case "AssignmentPattern":
            return boundNames(pattern.left);
        case "ArrayPattern":
            return pattern.elements.flatMap(element => {
                if (element === null) return [];
                return boundNames(element.type === "RestElement" ? element.argument : element);
            });
        case "ObjectPattern":
            return pattern.properties.flatMap(property =>
                boundNames(property.type === "RestElement" ? property.argument : property.value),
            );
    }
};

/** `outer` is the `export` statement around `node`, when there is one, so its bytes count too. */
const declared = (node: TopLevel, outer: { start: number; end: number }): Array<NamedRange> => {
    const { start, end } = outer;
    switch (node.type) {
        case "VariableDeclaration": {
            const [only, ...others] = node.declarations;
            if (only !== undefined && others.length === 0) {
                return [{ name: boundNames(only.id).join(","), start, end }];
            }
            return node.declarations.map(declarator => ({
                name: boundNames(declarator.id).join(","),
                start: declarator.start,
                end: declarator.end,
            }));
        }
        case "FunctionDeclaration":
        case "ClassDeclaration":
        case "TSEnumDeclaration":
            return node.id === null ? [] : [{ name: node.id.name, start, end }];
        case "TSModuleDeclaration":
            return node.id.type === "Identifier" ? [{ name: node.id.name, start, end }] : [];
        case "ExportNamedDeclaration":
            return node.declaration === null ? [] : declared(node.declaration, node);
        case "ExportDefaultDeclaration":
            return [{ name: "default", start, end }];
        default:
            return [];
    }
};

const lineStartsOf = (text: string): Array<number> => {
    const starts = [0];
    for (let index = text.indexOf("\n"); index !== -1; index = text.indexOf("\n", index + 1)) {
        starts.push(index + 1);
    }
    return starts;
};

export const indexDeclarations = (file: string, text: string): DeclarationIndex => {
    const { program, errors } = parseSync(file, text);
    if (errors.length > 0) {
        throw new Error(
            `Could not parse ${file}: ${errors.map(error => error.message).join("; ")}`,
        );
    }
    return {
        lineStarts: lineStartsOf(text),
        declarations: program.body.flatMap(statement => declared(statement, statement)),
    };
};

/** The declaration around a zero-based line and UTF-16 column, as source maps count them. */
export const declarationAt = (
    index: DeclarationIndex,
    line: number,
    column: number,
): string | undefined => {
    const offset = (index.lineStarts[line] ?? Number.POSITIVE_INFINITY) + column;
    const { declarations } = index;
    // The last declaration starting at or before the offset; declarations never overlap.
    let low = 0;
    let high = declarations.length;
    while (low < high) {
        const middle = (low + high) >>> 1;
        if ((declarations[middle]?.start ?? 0) <= offset) low = middle + 1;
        else high = middle;
    }
    const candidate = declarations[low - 1];
    return candidate !== undefined && offset < candidate.end ? candidate.name : undefined;
};
