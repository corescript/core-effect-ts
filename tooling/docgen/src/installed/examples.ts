/**
 * The examples rule (tooling/docgen/README.md): every TypeScript fence in README.md and
 * guides/*.md, and every one inside a JSDoc `@example` tag in src/**\/*.ts, type-checks as a
 * module of its own against the built declarations. Examples resolve what a consumer installs, the
 * package through its `exports` and its peer dependencies, through links in the node_modules/ of
 * a temporary directory outside the repository, so no package of the workspace is in reach.
 */
import { spawnSync } from "node:child_process";
import {
    existsSync,
    globSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    realpathSync,
    rmSync,
    symlinkSync,
    writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { parseSync } from "oxc-parser";

import type { Problem } from "./problem.ts";

import { repositoryDirectory } from "../targets.ts";
import { lineAt } from "./declarations.ts";
import { readManifest } from "./manifest.ts";
import { fences, isTypeScript, type Fence } from "./markdown.ts";
import { markdownFiles } from "./policies.ts";

/** An example: its code, and where its first line is documented. */
interface Example {
    readonly file: string;
    readonly line: number;
    readonly code: string;
}

const typeScriptFences = (file: string, found: ReadonlyArray<Fence>): ReadonlyArray<Example> =>
    found
        .filter(fence => isTypeScript(fence.language))
        .map(fence => ({ file, line: fence.codeLine, code: fence.code }));

const markdownExamples = (directory: string): ReadonlyArray<Example> =>
    markdownFiles(directory).flatMap(file =>
        typeScriptFences(file, fences(readFileSync(join(directory, file), "utf8").split("\n"))),
    );

/** The fences inside the `@example` tags of a JSDoc comment whose text starts on `firstLine`. */
const exampleFences = (comment: string, firstLine: number): ReadonlyArray<Fence> => {
    const lines = comment.split("\n").map(line => line.replace(/^\s*\*\s?/, ""));
    const found = fences(lines, firstLine);
    let tag: string | undefined;
    let next = 0;
    const tagOfFence = new Map<Fence, string | undefined>();
    for (let index = 0; index < lines.length; index++) {
        const fence = found[next];
        if (fence !== undefined && firstLine + index === fence.line) {
            tagOfFence.set(fence, tag);
            index = fence.endLine - firstLine;
            next++;
            continue;
        }
        tag = /^@(\w+)/.exec((lines[index] ?? "").trimStart())?.[1] ?? tag;
    }
    return found.filter(fence => tagOfFence.get(fence) === "example");
};

const jsdocExamples = (directory: string): ReadonlyArray<Example> =>
    globSync("src/**/*.ts", { cwd: directory })
        .map(file => file.replaceAll("\\", "/"))
        .sort()
        .flatMap(file => {
            const text = readFileSync(join(directory, file), "utf8");
            const { comments, errors } = parseSync(file, text, { lang: "ts" });
            if (errors.length > 0) {
                throw new Error(`${file}: ${errors.map(error => error.message).join("; ")}`);
            }
            return comments
                .filter(comment => comment.type === "Block" && comment.value.startsWith("*"))
                .flatMap(comment =>
                    typeScriptFences(
                        file,
                        exampleFences(comment.value, lineAt(text, comment.start)),
                    ),
                );
        });

/** Links the package and each of its peer dependencies into `outDirectory`/node_modules. */
const linkInstalled = (directory: string, outDirectory: string): void => {
    const { name, peerDependencies } = readManifest(directory);
    const link = (packageName: string, target: string): void => {
        const path = join(outDirectory, "node_modules", packageName);
        mkdirSync(dirname(path), { recursive: true });
        symlinkSync(target, path, "dir");
    };
    link(name, resolve(directory));
    for (const peer of Object.keys(peerDependencies)) {
        const installed = join(directory, "node_modules", peer);
        if (!existsSync(installed)) {
            throw new Error(
                `${peer}, a peer dependency of ${name}, is not installed in ${installed}`,
            );
        }
        link(peer, realpathSync(installed));
    }
};

const diagnosticPattern = /^(.+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/;

interface Diagnostic {
    readonly file: string | undefined;
    readonly line: number;
    text: string;
}

/** Runs tsrs on a project; returns its errors, each with its continuation lines. */
const typeCheck = (project: string): ReadonlyArray<Diagnostic> => {
    const result = spawnSync("tsrs", ["--project", project, "--pretty", "false"], {
        cwd: dirname(project),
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
                file: resolve(dirname(project), file),
                line: Number(at),
                text: `${code}: ${message}`,
            });
        } else if (line.startsWith(" ") && last !== undefined) {
            last.text += `\n${line}`;
        } else if (line.trim() !== "") {
            diagnostics.push({ file: undefined, line: 0, text: line });
        }
    }
    if (result.status !== 0 && diagnostics.length === 0) {
        diagnostics.push({
            file: undefined,
            line: 0,
            text: result.stderr || `tsrs exited ${result.status}`,
        });
    }
    return diagnostics;
};

/** Writes each example to `outDirectory` as a module, type-checks them, and maps each error back. */
const typeCheckExamples = (
    directory: string,
    outDirectory: string,
    examples: ReadonlyArray<Example>,
): ReadonlyArray<Problem> => {
    linkInstalled(directory, outDirectory);
    const written = new Map<string, Example>();
    for (const example of examples) {
        const file = join(
            outDirectory,
            "examples",
            example.file.replace(/\.(md|ts)$/, ""),
            `line-${example.line}.ts`,
        );
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, `${example.code}\n`);
        written.set(file, example);
    }
    const project = join(outDirectory, "tsconfig.json");
    const config = {
        extends: join(repositoryDirectory, "tsconfig.base.json"),
        // An example may bind a value only to show it.
        compilerOptions: { noUnusedLocals: false, noUnusedParameters: false },
        include: ["examples/**/*.ts"],
    };
    writeFileSync(project, `${JSON.stringify(config, null, 4)}\n`);
    return typeCheck(project).map((diagnostic): Problem => {
        const example = diagnostic.file === undefined ? undefined : written.get(diagnostic.file);
        if (example === undefined) {
            return {
                file: diagnostic.file ?? project,
                line: diagnostic.file === undefined ? undefined : diagnostic.line,
                message: diagnostic.text,
            };
        }
        return {
            file: example.file,
            line: example.line + diagnostic.line - 1,
            message: diagnostic.text,
        };
    });
};

/**
 * Type-checks the package's examples; `checked` counts them. A diagnostic outside an example is a
 * problem too, reported at its own file.
 */
export const checkExamples = (
    directory: string,
): { readonly problems: ReadonlyArray<Problem>; readonly checked: number } => {
    const examples = [...markdownExamples(directory), ...jsdocExamples(directory)];
    if (examples.length === 0) return { problems: [], checked: 0 };
    const outDirectory = realpathSync(mkdtempSync(join(tmpdir(), "installed-docs-examples-")));
    try {
        return {
            problems: typeCheckExamples(directory, outDirectory, examples),
            checked: examples.length,
        };
    } finally {
        rmSync(outDirectory, { recursive: true, force: true });
    }
};
