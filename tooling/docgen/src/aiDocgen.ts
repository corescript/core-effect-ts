/**
 * Renders a directory of LLMS.md topics as Markdown. Ported from `@effect/ai-docgen` 4.1.7
 * (`packages/tools/ai-docgen/src/main.ts`, MIT; see THIRD_PARTY_NOTICES.md) onto `node:fs`, with
 * the entries of each directory sorted so every platform renders the same document.
 *
 * Each directory's `index.md` comes first. A topic file whose name starts with `0` is rendered in
 * full, after its leading JSDoc block's `@title` and description; any other topic is linked, with
 * its description. Subdirectories follow in order, and `fixtures` directories are left out.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { basename, extname, join, relative } from "node:path";

interface Metadata {
    readonly title: string;
    readonly description: string | undefined;
    readonly content: string;
    readonly name: string;
}

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const topicMetadata = (file: string): Metadata => {
    let content = readFileSync(file, "utf8");
    const name = basename(file, extname(file));
    let title = capitalize(name.replaceAll(/^\d+/g, "").replaceAll(/[-_]/g, " ").trim());

    const docStart = content.indexOf("/**");
    if (docStart === -1) {
        return { title, description: undefined, content, name };
    }

    const lines = content.slice(docStart).split("\n");
    let description = "";
    for (let index = 1; index < lines.length; index++) {
        const line = lines[index] ?? "";
        if (!line.startsWith(" *")) break;
        if (line.endsWith(" */")) {
            content = lines
                .slice(index + 1)
                .join("\n")
                .trim();
            break;
        }
        const text = line.replace(/^ \*\s?/, "");
        if (text.startsWith("@title")) {
            title = text.replace("@title", "").trim();
            continue;
        }
        description += `${text}\n`;
    }

    return { title, description: description.trim() || undefined, content, name };
};

const isTopic = (file: string): boolean => /\.tsx?$/.test(file);

/** Renders `directory`, linking topics relative to `linkBase` (the directory of the document). */
export const directoryToMarkdown = (directory: string, linkBase: string): string => {
    const indexFile = join(directory, "index.md");
    const index = readdirSync(directory).includes("index.md")
        ? readFileSync(indexFile, "utf8").trim()
        : null;

    const entries = readdirSync(directory).toSorted();
    const hasInlineTopics = entries.some(entry => entry.startsWith("0") && isTopic(entry));

    const sections = entries.flatMap(entry => {
        const path = join(directory, entry);
        if (statSync(path).isDirectory()) {
            return entry === "fixtures" ? [] : [`${directoryToMarkdown(path, linkBase)}\n`];
        }
        if (!isTopic(entry)) return [];

        const topic = topicMetadata(path);
        if (topic.name.startsWith("0")) {
            return [
                `### ${topic.title}\n\n${topic.description ?? ""}\n\n\`\`\`ts\n${topic.content}\n\`\`\`\n`,
            ];
        }

        let item = hasInlineTopics && topic.name.startsWith("10") ? "### More examples\n\n" : "";
        item += `- **[${topic.title}](./${relative(linkBase, path)})**`;
        if (topic.description?.includes("\n")) {
            const indented = topic.description
                .split("\n")
                .map(line => `  ${line}`)
                .join("\n");
            item += `:\n${indented}`;
        } else if (topic.description !== undefined) {
            item += `: ${topic.description}`;
        }
        return [item];
    });

    const content = sections
        .filter(section => section.trim() !== "")
        .join("\n")
        .trim();
    return index === null ? content : `${index}\n\n${content}`;
};
