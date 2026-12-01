import type { Alias } from "vite";

import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * Runs the shared conformance suite (`mise run oracle:conformance:fetch` checks out the commit
 * `conformance.json` pins) with its own TypeScript runner, `effect` aliased to the projection's
 * sources. `ORACLE_TARGET=effect` runs it against upstream's sources at the pinned commit instead,
 * the same check the suite's own repository makes against the published effect@4.1.7.
 */
const target = process.env.ORACLE_TARGET === "effect" ? "effect" : "projection";
const effectSources = fileURLToPath(
    new URL(
        target === "effect" ? "./upstream/packages/effect/src/" : "../../packages/std/src/",
        import.meta.url,
    ),
);
const suite = fileURLToPath(new URL("./conformance/", import.meta.url));

/** `effect` is the barrel, a directory with an `index.ts` a barrel subpath, anything else a module. */
const effectAliases = (root: string): Array<Alias> => {
    const barrels = readdirSync(root, { withFileTypes: true })
        .filter(entry => entry.isDirectory() && existsSync(join(root, entry.name, "index.ts")))
        .map(entry => entry.name);
    return [
        { find: /^effect$/, replacement: join(root, "index.ts") },
        ...barrels.map(barrel => ({
            find: new RegExp(`^effect/${barrel}$`),
            replacement: join(root, barrel, "index.ts"),
        })),
        { find: /^effect\/(.*)$/, replacement: join(root, "$1.ts") },
    ];
};

export default defineConfig({
    root: suite,
    cacheDir: fileURLToPath(new URL("./node_modules/.vite-conformance", import.meta.url)),
    resolve: { alias: effectAliases(effectSources) },
    test: {
        name: `conformance-${target}`,
        include: ["oracle-effect-4/test/conformance.test.ts"],
    },
});
