import type { Alias } from "vite";
import type { TestProjectInlineConfiguration } from "vitest/config";

import { readFileSync } from "node:fs";
import { relative } from "node:path";
import { configDefaults, defineConfig } from "vitest/config";

import {
    browserBuiltins,
    browserExclusionsPath,
    browserSkipped,
    chromium,
    hostSkipped,
    selectBrowserTests,
} from "./browser.ts";
import { deferMissingModules, provideRequire, tolerateMissingExports } from "./browserHarness.ts";
import { runtime } from "./manifest.ts";
import { trimTestModules } from "./selection.ts";
import nodeConfig from "./vitest.config.ts";

/**
 * Runs the Node oracle's test files in headless Chromium through Vitest's browser mode, with the
 * same checkout, target, aliases, setup and skips (`vitest.config.ts`). What a browser lacks is
 * decided by reading the tests (`browser.ts`, `selection.ts`), never by running them, and the run
 * stops unless `browser-exclusions.json` lists exactly what that leaves out. `browserSkipped` adds
 * the tests found to assert how Node itself behaves, and `hostSkipped` those whose timing the host
 * cannot give Chromium.
 */
const checkout = nodeConfig.root as string;
const { selection, excluded, exclusions } = selectBrowserTests(checkout);

const committed: unknown = JSON.parse(readFileSync(browserExclusionsPath, "utf8"));
if (JSON.stringify(committed) !== JSON.stringify(exclusions)) {
    throw new Error(
        `${browserExclusionsPath} no longer matches what the browser run leaves out; run \`mise run oracle:browser:exclusions\` and review the change.`,
    );
}

/** Runs every test whose full name neither is nor starts below a skipped name, as `vitest.config.ts` does. */
const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const skippedNames = [...runtime.skipped, ...browserSkipped, ...hostSkipped].map(([, name]) =>
    escapeRegExp(name),
);
const testNamePattern = new RegExp(`^(?!(?:${skippedNames.join("|")})(?: > |$))`);

const builtinAliases: Array<Alias> = Object.entries(browserBuiltins).map(([specifier, port]) => ({
    find: new RegExp(`^${specifier}$`),
    replacement: port,
}));

/** The Node oracle's projects, less the files a browser cannot load. */
const projects = (nodeConfig.test?.projects ?? []).map(project => {
    if (typeof project !== "object" || project instanceof Promise) {
        throw new Error("The Node oracle's projects are expected to be inline configurations.");
    }
    const test = (project as TestProjectInlineConfiguration).test ?? {};
    const base = test.dir ?? checkout;
    const unloadable = excluded
        .map(file => relative(base, file))
        .filter(file => !file.startsWith(".."));
    return {
        ...project,
        test: { ...test, exclude: [...(test.exclude ?? configDefaults.exclude), ...unloadable] },
    } satisfies TestProjectInlineConfiguration;
});

export default defineConfig({
    root: checkout,
    cacheDir: new URL("./node_modules/.vite-browser", import.meta.url).pathname,
    resolve: { alias: [...builtinAliases, ...((nodeConfig.resolve?.alias ?? []) as Array<Alias>)] },
    plugins: [
        trimTestModules(selection),
        provideRequire(selection),
        tolerateMissingExports(selection),
        deferMissingModules(selection),
    ],
    server: {
        // Cross-origin isolation gives the page SharedArrayBuffer, which upstream's Equal tests use.
        headers: {
            "Cross-Origin-Opener-Policy": "same-origin",
            "Cross-Origin-Embedder-Policy": "require-corp",
        },
    },
    // The Node oracle's setup and sequencing, with the browser's skips and projects.
    test: { ...nodeConfig.test, testNamePattern, browser: chromium(), projects },
});
