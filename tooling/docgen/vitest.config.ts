/**
 * Runs every JSDoc example of @corescript/std and @corescript/vitest (```` ```ts import.meta.vitest
 * ```` fences) as a test of its own, and every LLMS.md topic in packages/std/ai-docs/src, against
 * the packages' sources. `DOCS_TARGET=effect` runs upstream's examples of the same modules against
 * upstream's own sources instead (see `src/targets.ts`).
 */
import { relative } from "node:path";
import { defineConfig } from "vitest/config";

import * as Doctest from "./src/doctest/Plugin.ts";
import { skipReason } from "./src/skipped.ts";
import {
    aiDocsDirectory,
    aliases,
    exampleFiles,
    isTestTopic,
    repositoryDirectory,
    target,
    topicFiles,
} from "./src/targets.ts";

const testTopics = target === "projection" ? topicFiles().filter(isTestTopic) : [];

export default defineConfig({
    root: repositoryDirectory,
    cacheDir: "tooling/docgen/node_modules/.vite",
    plugins: [
        Doctest.plugin({ skip: snippet => skipReason(snippet.source) }),
        Doctest.assertions(id => id.startsWith(`${aiDocsDirectory}/src/`)),
    ],
    resolve: { alias: [...aliases] },
    test: {
        // The first example of a file also pays for transforming the module graph it imports, which
        // on CI's runners takes more than 10 s for Effect.ts, Schema.ts and Stream.ts.
        testTimeout: 60_000,
        // An example's own logging is shown only when the example fails.
        silent: "passed-only",
        include:
            target === "projection"
                ? [
                      "tooling/docgen/llms.test.ts",
                      ...testTopics.map(file => relative(repositoryDirectory, file)),
                  ]
                : [],
        includeSource: [...exampleFiles()],
    },
});
