/**
 * The Markdown rules (tooling/docgen/README.md): every fence in README.md and guides/*.md names its
 * language, and README.md installs the package and imports it.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import type { Problem } from "./problem.ts";

import { readManifest } from "./manifest.ts";
import { fences, isTypeScript } from "./markdown.ts";

/** The guides, as paths relative to the package, by file name. */
export const guideFiles = (directory: string): ReadonlyArray<string> => {
    const guides = join(directory, "guides");
    if (!existsSync(guides)) return [];
    return readdirSync(guides)
        .filter(file => file.endsWith(".md"))
        .sort()
        .map(file => `guides/${file}`);
};

/** README.md, if the package has one, then the guides. */
export const markdownFiles = (directory: string): ReadonlyArray<string> => [
    ...(existsSync(join(directory, "README.md")) ? ["README.md"] : []),
    ...guideFiles(directory),
];

const lines = (directory: string, file: string): ReadonlyArray<string> =>
    readFileSync(join(directory, file), "utf8").split("\n");

export const checkFences = (directory: string): ReadonlyArray<Problem> =>
    markdownFiles(directory).flatMap(file =>
        fences(lines(directory, file))
            .filter(fence => fence.language === "")
            .map(fence => ({
                file,
                line: fence.line,
                message: "This code fence names no language.",
            })),
    );

const installCommand =
    /^\s*(?:\$\s+)?(?:npm\s+(?:install|i|add)|pnpm\s+(?:add|install|i)|yarn\s+add|bun\s+(?:add|install|i))\s+(.*)$/;

/** Whether a command line installs `name`, with or without a version or range. */
const installs = (line: string, name: string): boolean =>
    (installCommand.exec(line)?.[1] ?? "")
        .split(/\s+/)
        .some(argument => argument === name || argument.startsWith(`${name}@`));

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const checkReadme = (directory: string): ReadonlyArray<Problem> => {
    if (!existsSync(join(directory, "README.md"))) {
        return [{ file: "README.md", line: undefined, message: "The package has no README.md." }];
    }
    const { name } = readManifest(directory);
    const found = fences(lines(directory, "README.md"));
    const importsPackage = new RegExp(
        `(?:\\bfrom|\\bimport)\\s*\\(?\\s*["']${escapeRegExp(name)}(?:/[^"']*)?["']`,
    );
    const problems: Array<Problem> = [];
    if (!found.some(fence => fence.code.split("\n").some(line => installs(line, name)))) {
        problems.push({
            file: "README.md",
            line: undefined,
            message: `No fenced command installs ${name}.`,
        });
    }
    if (!found.some(fence => isTypeScript(fence.language) && importsPackage.test(fence.code))) {
        problems.push({
            file: "README.md",
            line: undefined,
            message: `No TypeScript example imports from ${name}.`,
        });
    }
    return problems;
};
