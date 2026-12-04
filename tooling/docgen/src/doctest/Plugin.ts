/**
 * The Vite plugin that runs marked JSDoc examples as Vitest tests. List the documented sources in
 * Vitest's `includeSource`: each one is collected through a generated collector module instead of
 * being executed, and each of its examples runs as a module of its own, whose imports resolve
 * relative to the source file. Ported from `@effect/doctest` 4.1.7
 * (`packages/tools/doctest/src/Plugin.ts`, MIT; see THIRD_PARTY_NOTICES.md), with skipped examples
 * and the `assertions` plugin added.
 */
import type { Plugin } from "vite";
import type { TestUserConfig } from "vitest/config";

import { fileURLToPath } from "node:url";
import { normalizePath } from "vite";

import * as Protocol from "./Protocol.ts";
import * as Source from "./Source.ts";
import { runtimeModule, transform } from "./Transform.ts";

const runner = fileURLToPath(new URL("./Runner.ts", import.meta.url));

export interface Options {
    /** The reason an example does not run, or `undefined` when it runs. */
    readonly skip?: (snippet: Source.Snippet) => string | undefined;
}

const collectorModule = (
    file: string,
    snippets: ReadonlyArray<Source.Snippet>,
    version: string | undefined,
    skip: Required<Options>["skip"],
): string => {
    const tests = snippets.map((snippet, index) => {
        const label = JSON.stringify(snippet.name ?? `line ${snippet.line}`);
        const reason = skip(snippet);
        if (reason !== undefined) {
            return `skip(${label}, ${JSON.stringify(reason)})`;
        }
        const id = JSON.stringify(Protocol.snippetId(file, index, version));
        return `test(${label}, () => import(${id}))`;
    });

    return `import { skip, test } from ${JSON.stringify(runtimeModule)}\n\n${tests.join("\n\n")}\n`;
};

export const plugin = (options: Options = {}): Plugin => {
    const skip = options.skip ?? (() => undefined);
    const store = new Map<string, ReadonlyArray<Source.Snippet>>();
    const cache = new Map<
        string,
        {
            readonly version: string | undefined;
            readonly value: Promise<ReadonlyArray<Source.Snippet>>;
        }
    >();

    const loadExamples = (
        file: string,
        version?: string | undefined,
    ): Promise<ReadonlyArray<Source.Snippet>> => {
        const cached = cache.get(file);
        if (cached !== undefined && cached.version === version) {
            return cached.value;
        }

        const loaded = Source.extractFile(file).then(snippets => {
            store.set(file, snippets);
            return snippets;
        });

        cache.set(file, { version, value: loaded });
        return loaded;
    };

    return {
        name: "effect-doctest",
        enforce: "pre",
        perEnvironmentWatchChangeDuringDev: true,
        config(config) {
            if (config.test?.runner !== undefined) {
                return undefined;
            }

            return { test: { runner } satisfies TestUserConfig };
        },
        resolveId(source, importer, options) {
            const collector = Protocol.request(Protocol.collectorPrefix, source);
            if (collector !== undefined) {
                return Protocol.resolvedId("collector", collector);
            }

            const snippet = Protocol.request(Protocol.snippetPrefix, source);
            if (snippet !== undefined && store.has(snippet.file)) {
                return Protocol.resolvedId("snippet", snippet);
            }

            const parent = importer === undefined ? undefined : Protocol.resolvedRequest(importer);
            if (parent?.kind !== "snippet") {
                return null;
            }

            return this.resolve(source, parent.file, { ...options, skipSelf: true });
        },
        load(id) {
            const loaded = Protocol.resolvedRequest(id);
            if (loaded === undefined) {
                return null;
            }

            this.addWatchFile(loaded.file);
            return loadExamples(loaded.file, loaded.version).then(snippets => {
                if (loaded.kind === "collector") {
                    return collectorModule(loaded.file, snippets, loaded.version, skip);
                }

                const snippet = loaded.index === undefined ? undefined : snippets[loaded.index];
                if (snippet === undefined) {
                    throw new Error(`Unknown documentation snippet module '${id}'`);
                }

                return transform(snippet.source, loaded.file, snippet.line);
            });
        },
        watchChange(id) {
            const normalized = normalizePath(id);
            for (const file of store.keys()) {
                if (normalizePath(file) === normalized) {
                    cache.delete(file);
                }
            }
        },
    };
};

/**
 * Rewrites the `// =>` markers of whole example modules (the LLMS.md topics) into assertions, as
 * `plugin` does for each JSDoc example.
 */
export const assertions = (include: (id: string) => boolean): Plugin => ({
    name: "effect-doctest-assertions",
    enforce: "pre",
    transform(code, id) {
        return include(id) ? transform(code, id, 0) : null;
    },
});
