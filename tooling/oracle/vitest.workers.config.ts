import type { TestProjectInlineConfiguration } from "vitest/config";

import { readFileSync } from "node:fs";
import { relative } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

import { runtime } from "./manifest.ts";
import { trimTestModules } from "./selection.ts";
import nodeConfig from "./vitest.config.ts";
import {
    selectWorkerdTests,
    workerdExclusionsPath,
    workerdPlugin,
    workerdSkipped,
} from "./workerd.ts";

/**
 * Runs the Node oracle's test files, against the same target (`ORACLE_TARGET`), inside workerd.
 * The tests that use a facility workerd lacks are removed from their files before they run, and a
 * file that cannot load without one is left out (`workerd.ts`); `workerd-exclusions.json` records
 * both, so a change in what the run leaves out shows in review.
 */
const checkout = String(nodeConfig.root);
const { selection, excluded, exclusions } = selectWorkerdTests(checkout);
if (readFileSync(workerdExclusionsPath, "utf8") !== `${JSON.stringify(exclusions, null, 4)}\n`) {
    throw new Error(
        `${workerdExclusionsPath} does not match what workerd.ts selects; run \`mise run oracle:workers:exclusions\` and review the change.`,
    );
}

const projects = (nodeConfig.test?.projects ?? []).map(project => {
    if (
        typeof project !== "object" ||
        !("test" in project) ||
        typeof project.test?.name !== "string"
    ) {
        throw new Error("Expected the Node oracle's projects to be named inline configurations.");
    }
    const { test } = project;
    const dir = test.dir ?? checkout;
    return {
        ...project,
        test: {
            ...test,
            name: `workers-${project.test.name}`,
            exclude: [
                ...(test.exclude ?? []),
                ...excluded.map(file => relative(dir, file)).filter(file => !file.startsWith("..")),
            ],
        },
    } satisfies TestProjectInlineConfiguration;
});

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const skippedNames = [...runtime.skipped, ...workerdSkipped]
    .map(([, name]) => escapeRegExp(name))
    .join("|");

export default defineConfig({
    ...nodeConfig,
    cacheDir: fileURLToPath(new URL("./node_modules/.vite-workers", import.meta.url)),
    plugins: [trimTestModules(selection), workerdPlugin()],
    test: {
        ...nodeConfig.test,
        testNamePattern: new RegExp(`^(?!(?:${skippedNames})(?: > |$))`),
        // A macrotask round trip (setImmediate, setTimeout(0)) takes about 0.2 ms in workerd, two
        // orders of magnitude more than in Node, so the tests that yield to the scheduler thousands
        // of times need more than Vitest's default 5 s.
        testTimeout: 30_000,
        projects,
    },
});
