/**
 * The parts of Markdown the installed-documentation checks read: fenced code blocks, as CommonMark
 * delimits them, front matter and a document's first paragraph.
 */

/** A fenced code block. Lines count from the first line given to `fences`. */
export interface Fence {
    /** The line of the opening fence. */
    readonly line: number;
    /** The line of the closing fence, or of the last line when the fence is never closed. */
    readonly endLine: number;
    /** The first word of the info string, lowercased; empty when the fence names no language. */
    readonly language: string;
    /** The content, less the opening fence's indentation. */
    readonly code: string;
    /** The line of the content's first line. */
    readonly codeLine: number;
}

const opening = /^([ \t]*)(`{3,}|~{3,})(.*)$/;

const unindent = (line: string, width: number): string =>
    line.replace(new RegExp(`^[ \\t]{0,${width}}`), "");

/** The fenced code blocks of `lines`, the first of which is line `firstLine`. */
export const fences = (lines: ReadonlyArray<string>, firstLine = 1): ReadonlyArray<Fence> => {
    const found: Array<Fence> = [];
    for (let index = 0; index < lines.length; index++) {
        const match = opening.exec(lines[index] ?? "");
        if (match === null) continue;
        const [, indent = "", marker = "", info = ""] = match;
        const character = marker.charAt(0);
        // A backtick fence's info string cannot contain a backtick: such a line is inline code.
        if (character === "`" && info.includes("`")) continue;
        const closing = new RegExp(`^[ \\t]*\\${character}{${marker.length},}[ \\t]*$`);
        let end = index + 1;
        while (end < lines.length && !closing.test(lines[end] ?? "")) end++;
        found.push({
            line: firstLine + index,
            endLine: firstLine + Math.min(end, lines.length - 1),
            language: (info.trim().split(/\s+/)[0] ?? "").toLowerCase(),
            code: lines
                .slice(index + 1, end)
                .map(line => unindent(line, indent.length))
                .join("\n"),
            codeLine: firstLine + index + 1,
        });
        index = end;
    }
    return found;
};

/** Whether a fence's language is TypeScript, whose examples are type-checked. */
export const isTypeScript = (language: string): boolean =>
    language === "ts" || language === "typescript";

const frontMatterPattern = /^---\n([\s\S]*?)\n---(?:\n|$)/;

/** The `key: value` lines of a document's leading front matter. */
export const frontMatter = (text: string): ReadonlyMap<string, string> => {
    const block = frontMatterPattern.exec(text)?.[1] ?? "";
    const fields = new Map<string, string>();
    for (const line of block.split("\n")) {
        const field = /^([\w-]+):\s*(.*)$/.exec(line);
        if (field !== null) fields.set(field[1] ?? "", (field[2] ?? "").trim());
    }
    return fields;
};

/**
 * The first paragraph of a document's text, its lines joined: the first run of lines that are
 * neither blank, headings nor HTML comments, after any front matter.
 */
export const firstParagraph = (text: string): string | undefined => {
    const paragraph: Array<string> = [];
    for (const line of text.replace(frontMatterPattern, "").split("\n")) {
        const trimmed = line.trim();
        const isText = trimmed !== "" && !trimmed.startsWith("#") && !trimmed.startsWith("<!--");
        if (isText) paragraph.push(trimmed);
        else if (paragraph.length > 0) break;
    }
    return paragraph.length > 0 ? paragraph.join(" ") : undefined;
};
