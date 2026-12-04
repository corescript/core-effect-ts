import { decode } from "@jridgewell/sourcemap-codec";
/**
 * Attributes every byte of a minified bundle to the original source its final source map names.
 * A mapping segment owns the bytes from its column to the next segment's; bytes before a line's
 * first segment, in segments without a source, and the newlines between lines are unmapped.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { SourceMap } from "./bundle.ts";

import { declarationAt, indexDeclarations, type DeclarationIndex } from "./declarations.ts";

export const unmapped = "(unmapped)";

export interface Attribution {
    /** Minified bytes per original module, largest first. */
    readonly modules: Readonly<Record<string, number>>;
    /** Minified bytes inside each named top-level declaration (`file#Name`), largest first. */
    readonly declarations: Readonly<Record<string, number>>;
}

interface Source {
    readonly label: string;
    /** Parsed on first use: most sources of a bundle contribute only a few declarations. */
    readonly index: () => DeclarationIndex;
}

const loadSource = (path: string, content: string | null | undefined, label: string): Source => {
    let index: DeclarationIndex | undefined;
    return {
        label,
        index: () => {
            if (index !== undefined) return index;
            const text = existsSync(path) ? readFileSync(path, "utf8") : content;
            if (typeof text !== "string") throw new Error(`No source text for ${path}`);
            index = indexDeclarations(path, text);
            return index;
        },
    };
};

const largestFirst = (counts: ReadonlyMap<string, number>): Record<string, number> =>
    Object.fromEntries([...counts].toSorted(([, a], [, b]) => b - a));

/**
 * @param mapDirectory The directory the map's relative `sources` are resolved against.
 * @param label Names an original file in the report.
 */
export const attribute = (
    code: string,
    map: SourceMap,
    mapDirectory: string,
    label: (path: string) => string,
): Attribution => {
    const sources = map.sources.map((source, index) => {
        const path = resolve(mapDirectory, map.sourceRoot ?? "", source ?? "");
        return loadSource(path, map.sourcesContent?.[index], label(path));
    });
    const modules = new Map<string, number>();
    const declarations = new Map<string, number>();
    const add = (counts: Map<string, number>, key: string, bytes: number) =>
        counts.set(key, (counts.get(key) ?? 0) + bytes);

    const lines = code.split("\n");
    const mappings = decode(map.mappings);
    lines.forEach((line, lineIndex) => {
        if (lineIndex > 0) add(modules, unmapped, 1);
        const segments = mappings[lineIndex] ?? [];
        add(modules, unmapped, Buffer.byteLength(line.slice(0, segments[0]?.[0] ?? line.length)));
        segments.forEach((segment, segmentIndex) => {
            const end = segments[segmentIndex + 1]?.[0] ?? line.length;
            const bytes = Buffer.byteLength(line.slice(segment[0], end));
            if (segment.length === 1) {
                add(modules, unmapped, bytes);
                return;
            }
            const source = sources[segment[1]];
            if (source === undefined)
                throw new Error(`A mapping names missing source ${segment[1]}`);
            add(modules, source.label, bytes);
            const name = declarationAt(source.index(), segment[2], segment[3]);
            if (name !== undefined) add(declarations, `${source.label}#${name}`, bytes);
        });
    });

    const attributed = [...modules.values()].reduce((sum, bytes) => sum + bytes, 0);
    if (attributed !== Buffer.byteLength(code)) {
        throw new Error(
            `Attributed ${attributed} bytes of a ${Buffer.byteLength(code)}-byte bundle`,
        );
    }
    return { modules: largestFirst(modules), declarations: largestFirst(declarations) };
};
