/**
 * Generates packages/ui-cell/INDEX.md (`mise run docs:ui-cell`); with `--check`, writes nothing and
 * fails on every problem of @corescript/ui-cell's installed documentation (`mise run docs:check`):
 * its TSDoc, code fences, README, INDEX.md and TypeScript examples, by the rules in README.md. Both
 * read the package's built declarations.
 */
import { writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import type { Problem } from "./src/installed/problem.ts";

import { checkExamples } from "./src/installed/examples.ts";
import { checkIndex, generateIndex } from "./src/installed/indexFile.ts";
import { checkFences, checkReadme } from "./src/installed/policies.ts";
import { checkTsdoc } from "./src/installed/tsdoc.ts";
import { repositoryDirectory } from "./src/targets.ts";

const packageDirectory = join(repositoryDirectory, "packages/ui-cell");
const command = "mise run docs:ui-cell";
const shown = (file: string): string =>
    relative(repositoryDirectory, resolve(packageDirectory, file));

if (!process.argv.includes("--check")) {
    writeFileSync(join(packageDirectory, "INDEX.md"), generateIndex(packageDirectory, command));
    console.log(`Wrote ${shown("INDEX.md")}.`);
} else {
    const examples = checkExamples(packageDirectory);
    const problems: ReadonlyArray<Problem> = [
        ...checkTsdoc(packageDirectory),
        ...checkFences(packageDirectory),
        ...checkReadme(packageDirectory),
        ...checkIndex(packageDirectory, command),
        ...examples.problems,
    ];
    for (const { file, line, message } of problems) {
        console.error(`${shown(file)}${line === undefined ? "" : `:${line}`} ${message}`);
    }
    if (problems.length > 0) {
        console.error(`\n${problems.length} problems in ${shown(".")}'s installed documentation.`);
        process.exit(1);
    }
    console.log(
        `${shown(".")}'s installed documentation holds; ${examples.checked} TypeScript examples type-check.`,
    );
}
