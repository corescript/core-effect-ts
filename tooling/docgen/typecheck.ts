/**
 * Type-checks every JSDoc example of @corescript/std and @corescript/vitest and every LLMS.md
 * topic with tsrs. Each example is written to out/<target>/ as a module of its own and checked
 * under the repository's strict settings, less the ones that hold its own code to a style rather
 * than an API to its types: an example may bind a value only to show it, declare parameter
 * properties, or override a member without `override`. A diagnostic is reported at the documented
 * line. `DOCS_TARGET=effect` checks upstream's examples of the same modules instead (see
 * `src/targets.ts`).
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

import { extract } from "./src/doctest/Source.ts";
import { skipReason } from "./src/skipped.ts";
import {
    aiDocsDirectory,
    docgenDirectory,
    exampleFiles,
    paths,
    repositoryDirectory,
    target,
} from "./src/targets.ts";

interface Example {
    readonly file: string;
    readonly line: number;
}

/** A tsrs error, at a line of a file or (for a configuration error) at none. */
type Diagnostic = { file: string; line: number; text: string } | { file: undefined; text: string };

const outDirectory = join(docgenDirectory, "out", target);
rmSync(outDirectory, { recursive: true, force: true });

const examples = new Map<string, Example>();
const skipped = new Map<string, number>();
for (const file of exampleFiles()) {
    for (const snippet of extract(readFileSync(join(repositoryDirectory, file), "utf8"))) {
        const reason = skipReason(snippet.source);
        if (reason !== undefined) {
            skipped.set(reason, (skipped.get(reason) ?? 0) + 1);
            continue;
        }
        const written = join(outDirectory, file.replace(/\.ts$/, ""), `line-${snippet.line}.ts`);
        mkdirSync(dirname(written), { recursive: true });
        writeFileSync(written, `${snippet.source}\n`);
        examples.set(written, { file, line: snippet.line });
    }
}

writeFileSync(
    join(outDirectory, "tsconfig.json"),
    `${JSON.stringify(
        {
            extends: join(repositoryDirectory, "tsconfig.base.json"),
            compilerOptions: {
                // Array.fromAsync, which every host CS-0002 targets provides.
                lib: ["es2023", "es2026.array", "dom"],
                noUnusedLocals: false,
                noUnusedParameters: false,
                erasableSyntaxOnly: false,
                noImplicitOverride: false,
                paths,
            },
            include: ["**/*.ts"],
        },
        null,
        4,
    )}\n`,
);

const diagnosticPattern = /^(.+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/;

/** Runs tsrs on a project; returns its diagnostics, each with its continuation lines. */
const check = (project: string): ReadonlyArray<Diagnostic> => {
    const result = spawnSync("tsrs", ["--project", project, "--pretty", "false"], {
        cwd: repositoryDirectory,
        encoding: "utf8",
    });
    if (result.error !== undefined) throw result.error;
    const diagnostics: Array<Diagnostic> = [];
    for (const line of result.stdout.split("\n")) {
        const match = diagnosticPattern.exec(line);
        const last = diagnostics.at(-1);
        if (match !== null) {
            const [, file = "", at = "0", , code, message] = match;
            diagnostics.push({
                file: resolve(repositoryDirectory, file),
                line: Number(at),
                text: `${code}: ${message}`,
            });
        } else if (line.startsWith(" ") && last !== undefined) {
            last.text += `\n${line}`;
        } else if (line.trim() !== "") {
            diagnostics.push({ file: undefined, text: line });
        }
    }
    if (result.status !== 0 && diagnostics.length === 0) {
        diagnostics.push({
            file: undefined,
            text: result.stderr || `tsrs exited ${result.status}`,
        });
    }
    return diagnostics;
};

const failures: Array<string> = [];
for (const diagnostic of check(join(outDirectory, "tsconfig.json"))) {
    if (diagnostic.file === undefined) {
        failures.push(diagnostic.text);
        continue;
    }
    // The sources the examples import are checked by `mise run typecheck`, not here.
    const example = examples.get(diagnostic.file);
    if (example !== undefined) {
        failures.push(`${example.file}:${example.line + diagnostic.line} ${diagnostic.text}`);
    }
}
if (target === "projection") {
    for (const diagnostic of check(aiDocsDirectory)) {
        failures.push(
            diagnostic.file === undefined
                ? diagnostic.text
                : `${relative(repositoryDirectory, diagnostic.file)}:${diagnostic.line} ${diagnostic.text}`,
        );
    }
}

const skippedCount = [...skipped.values()].reduce((sum, count) => sum + count, 0);
console.log(
    `Type-checked ${examples.size} JSDoc examples (${target}); ${skippedCount} skipped:` +
        [...skipped].map(([reason, count]) => `\n  ${count} ${reason}`).join(""),
);
if (failures.length > 0) {
    console.error(`\n${failures.join("\n")}\n\n${failures.length} type errors in examples.`);
    process.exit(1);
}
