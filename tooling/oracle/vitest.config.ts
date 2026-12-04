import type { Alias } from "vite";
import type { TestProjectInlineConfiguration } from "vitest/config";

import { existsSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

import { runtime } from "./manifest.ts";

/**
 * Runs upstream Effect's tests against the projection, from the staged copy of upstream's checkout
 * whose `packages/effect/src` and `packages/vitest/src` link to `@corescript/std` and
 * `@corescript/vitest` (`mise run oracle:stage`). `ORACLE_TARGET=effect` runs them in the pristine
 * checkout against upstream's own sources at the pinned commit instead, which proves a test the
 * projection fails is a real difference rather than a broken harness. Sources sit where upstream's
 * do so the tests' subprocesses (`tsc`, `node`) resolve `effect` exactly as in-process imports do,
 * through the checkout's own `package.json` files.
 */
const target = process.env.ORACLE_TARGET === "effect" ? "effect" : "projection";
const checkout = fileURLToPath(
    new URL(target === "effect" ? "./upstream/" : "./projection/", import.meta.url),
);
const sources = {
    effect: join(checkout, "packages/effect/src"),
    vitest: join(checkout, "packages/vitest/src"),
};

/**
 * A directory with an `index.ts` is a barrel subpath (`effect/schema`); every other specifier names
 * one module file, as upstream's `./*` export does. A query (`effect/Metric?copy`, a second instance
 * of the module) stays after the file's extension.
 */
const packageAliases = (pattern: string, root: string): Array<Alias> => {
    const barrels = readdirSync(root, { withFileTypes: true })
        .filter(entry => entry.isDirectory() && existsSync(join(root, entry.name, "index.ts")))
        .map(entry => entry.name);
    return [
        { find: new RegExp(`^${pattern}$`), replacement: join(root, "index.ts") },
        ...barrels.map(barrel => ({
            find: new RegExp(`^${pattern}/${barrel}$`),
            replacement: join(root, barrel, "index.ts"),
        })),
        { find: new RegExp(`^${pattern}/([^?]*)(.*)$`), replacement: `${join(root, "$1.ts")}$2` },
    ];
};

const alias: Array<Alias> = [
    ...packageAliases("effect", sources.effect),
    ...packageAliases("@effect/vitest", sources.vitest),
    // @corescript/vitest's sources import the projection by its own name.
    ...packageAliases("@corescript/std", sources.effect),
];

const isolatedFiles = [...runtime.isolated];
const excludedFiles = Object.keys(runtime.excluded);
/** The projection runs the copies in `adapted/` of these instead; `effect` runs them. */
const replacedFiles = target === "projection" ? Object.keys(runtime.replaced) : [];
const replacements = Object.keys(runtime.replaced).map(file => basename(file));
const adaptedDirectory = fileURLToPath(new URL("./adapted/", import.meta.url));

/** Runs every test whose full name neither is nor starts below a skipped name. */
const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const skippedNames = runtime.skipped.map(([, name]) => escapeRegExp(name)).join("|");
const testNamePattern = new RegExp(`^(?!(?:${skippedNames})(?: > |$))`);

const project = (
    name: string,
    include: Array<string>,
    exclude: Array<string>,
    isolate: boolean,
): TestProjectInlineConfiguration => ({
    extends: true,
    test: { name, include, exclude, isolate },
});

/** Upstream test files trimmed of the cases that import deferred families (see `manifest.ts`). */
const adapted: TestProjectInlineConfiguration = {
    extends: true,
    test: {
        name: `${target}-adapted`,
        dir: adaptedDirectory,
        include: ["**/*.test.ts"],
        exclude: replacements,
        isolate: false,
    },
};

/** The copies of `runtime.replaced`, each in a module graph of its own like its original. */
const replaced: TestProjectInlineConfiguration = {
    extends: true,
    test: {
        name: `${target}-replaced`,
        dir: adaptedDirectory,
        include: replacements,
        isolate: true,
    },
};

export default defineConfig({
    root: checkout,
    // Kept out of the checkout, whose node_modules is a link to the oracle's.
    cacheDir: fileURLToPath(new URL("./node_modules/.vite", import.meta.url)),
    resolve: { alias },
    test: {
        setupFiles: [fileURLToPath(new URL("./setup.ts", import.meta.url))],
        testNamePattern,
        sequence: { concurrent: true },
        // The oracle judges behavior; speed is bench:perf's job. With every file's tests running
        // concurrently, CI's shared runners can stretch a heavy test past Vitest's default 5 s.
        testTimeout: 30_000,
        projects: [
            // Node reuses workers across test files, as upstream runs them.
            project(target, [...runtime.included], [...excludedFiles, ...isolatedFiles], false),
            project(
                `${target}-isolated`,
                isolatedFiles,
                [...excludedFiles, ...replacedFiles],
                true,
            ),
            adapted,
            ...(target === "projection" ? [replaced] : []),
        ],
    },
});
