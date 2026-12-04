/**
 * Extracts the runnable examples (```` ```ts import.meta.vitest ```` fences) from JSDoc comments.
 * Ported from `@effect/doctest` 4.1.7 (`packages/tools/doctest/src/Source.ts`, MIT; see
 * THIRD_PARTY_NOTICES.md), without its Markdown sources, which nothing here documents with.
 */
import { readFile } from "node:fs/promises";

/** One runnable example: its code, the line of its opening fence and its optional `name="..."`. */
export interface Snippet {
    readonly source: string;
    readonly line: number;
    readonly name: string | undefined;
}

const jsdocPattern = /\/\*\*[\s\S]*?\*\//g;
const fencePattern = /(?:```|~~~)(.*?)\n([\s\S]*?)(?:(?:```|~~~)|$)/g;
const runnableMarker = "import.meta.vitest";
const namePattern = /(?:^|\s)name=(?:"([^"]+)"|'([^']+)'|(\S+))/;

const lineNumberAt = (source: string): ((offset: number) => number) => {
    const starts = [0];
    for (let index = 0; index < source.length; index++) {
        if (source.charCodeAt(index) === 10) starts.push(index + 1);
    }

    return offset => {
        let low = 0;
        let high = starts.length;
        while (low < high) {
            const middle = (low + high) >>> 1;
            if ((starts[middle] ?? 0) <= offset) low = middle + 1;
            else high = middle;
        }
        return low;
    };
};

const snippets = (
    comment: string,
    offset: number,
    lineAt: (offset: number) => number,
): ReadonlyArray<Snippet> =>
    Array.from(comment.matchAll(fencePattern)).flatMap(match => {
        const info = match[1] ?? "";
        const metadata = info.toLowerCase();
        if (
            (!metadata.startsWith("ts") && !metadata.startsWith("typescript")) ||
            !metadata.includes(runnableMarker)
        ) {
            return [];
        }

        const name = namePattern.exec(info);
        return [
            {
                source: (match[2] ?? "").replace(/^[ \t]*\* ?/gm, "").trim(),
                line: lineAt(offset + match.index),
                name: name?.[1] ?? name?.[2] ?? name?.[3],
            },
        ];
    });

/**
 * Extracts the marked snippets of every JSDoc comment with an ordered text scan; the containing
 * source file is not parsed.
 */
export const extract = (source: string): ReadonlyArray<Snippet> => {
    if (!source.includes(runnableMarker)) {
        return [];
    }

    const lineAt = lineNumberAt(source);
    return Array.from(source.matchAll(jsdocPattern)).flatMap(match =>
        snippets(match[0], match.index, lineAt),
    );
};

export const extractFile = (file: string): Promise<ReadonlyArray<Snippet>> =>
    readFile(file, "utf8").then(extract);
