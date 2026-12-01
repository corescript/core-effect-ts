// The code only some AST nodes need (CS-0002 Layer 4, departure 1): the parsers of the rarely used
// node kinds, template literal segmentation, and the index signature support of `Objects`. The
// constructor of each such node (`IndexSignature` for the latter) fills its slots, so a bundle that
// never builds the node keeps none of that code. This module imports no values, so a constructor
// that runs while SchemaAST.ts loads finds the slots initialized.
import type * as SchemaAST from "../../SchemaAST.ts";
import type { Compiler, IndexSignaturesParser } from "./kernel.ts";
import type { Parser } from "./parser.ts";

/** @internal */
export type SlotNode =
    | SchemaAST.Declaration
    | SchemaAST.Enum
    | SchemaAST.TemplateLiteral
    | SchemaAST.Union
    | SchemaAST.Suspend;

/** @internal */
export type NodeParser<A extends SlotNode> = (
    ast: A,
    compile: Compiler,
    compileField?: Compiler,
) => Parser;

/** @internal */
export type NodeSlots = {
    -readonly [K in SlotNode["_tag"]]?: NodeParser<Extract<SlotNode, { readonly _tag: K }>>;
} & {
    /** The segmentation generated codecs match a template literal with */
    segmentTemplateLiteral?: (
        ast: SchemaAST.TemplateLiteral,
        input: string,
        options: SchemaAST.ParseOptions,
    ) => Array<string> | undefined;
    /** `Objects#recur` for the index signatures */
    recurIndexSignatures?: (
        indexSignatures: ReadonlyArray<SchemaAST.IndexSignature>,
        recur: (ast: SchemaAST.AST) => SchemaAST.AST,
        recurParameter: (ast: SchemaAST.AST) => SchemaAST.AST,
    ) => ReadonlyArray<SchemaAST.IndexSignature>;
    /** The index signature part of an `Objects` parser */
    indexSignatures?: (
        ast: SchemaAST.Objects,
        compile: Compiler,
        compileField: Compiler,
        expectedKeys: ReadonlySet<PropertyKey>,
    ) => IndexSignaturesParser;
};

/** @internal */
export const nodeSlots: NodeSlots = {};

/**
 * The index signature support `IndexSignature`'s constructor installs. Only an `Objects` node with
 * an index signature that is not an `IndexSignature` can find it missing (CS-0002 DEV-004).
 *
 * @internal
 */
export function indexSignatureSupport<K extends "recurIndexSignatures" | "indexSignatures">(
    slot: K,
): NonNullable<NodeSlots[K]> {
    const support = nodeSlots[slot];
    if (support === undefined) {
        throw new Error(
            "Index signatures need the SchemaAST.IndexSignature constructor, which this program never calls",
        );
    }
    return support;
}
