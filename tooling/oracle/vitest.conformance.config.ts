import type { Alias, Plugin } from "vite";

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { defineConfig } from "vitest/config";

import { buildSchema } from "./conformanceSchemas.ts";

/**
 * Runs the shared conformance suite (`mise run oracle:conformance:fetch` checks out the commit
 * `conformance.json` pins) with its own TypeScript runner, `effect` aliased to the projection's
 * sources. `ORACLE_TARGET=effect` runs it against upstream's sources at the pinned commit instead,
 * the same check the suite's own repository makes against the published effect@4.2.0.
 *
 * Against the projection, conformanceStandalone.test.ts also runs every schema-json vector through
 * a standalone module `SchemaAOTCompiler.compileModule` generated when the run starts, in Node,
 * from a separate copy of the sources (`virtual:standalone-codecs`).
 */
const target = process.env.ORACLE_TARGET === "effect" ? "effect" : "projection";
const effectSources = fileURLToPath(
    new URL(
        target === "effect" ? "./upstream/packages/effect/src/" : "../../packages/std/src/",
        import.meta.url,
    ),
);
const oracle = fileURLToPath(new URL(".", import.meta.url));
const suite = join(oracle, "conformance");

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
        // What generated standalone codecs import.
        { find: /^@corescript\/std\/(.*)$/, replacement: join(root, "$1.ts") },
    ];
};

const standaloneCodecs = "virtual:standalone-codecs";

/**
 * For schema-json vector `n`: `decode<n>` and `encode<n>` (Result) and `is<n>`; and
 * `protoAnnotated`, a string schema whose annotations hold a `"__proto__"` key as data.
 */
const standaloneCodecsPlugin = (): Plugin => ({
    name: "standalone-codecs",
    resolveId: id => (id === standaloneCodecs ? `\0${standaloneCodecs}` : undefined),
    async load(id) {
        if (id !== `\0${standaloneCodecs}`) return undefined;
        if (target === "effect") return "export const vectors = []; export const codecs = {};";
        // The sources depend on ORACLE_TARGET, and the compiler must run on its own copy of them.
        const module = (path: string) => import(pathToFileURL(join(effectSources, path)).href);
        const Schema = await module("Schema.ts");
        const { compileModule } = await module("schema/SchemaAOTCompiler.ts");
        const vectors = JSON.parse(readFileSync(join(suite, "vectors/schema-json.json"), "utf8"));
        const entries: Record<string, unknown> = {};
        vectors.cases.forEach((vector: { schema: never }, n: number) => {
            const ast = buildSchema(Schema, vector.schema).ast;
            entries[`decode${n}`] = { ast, operation: "decodeUnknownResult" };
            entries[`encode${n}`] = { ast, operation: "encodeUnknownResult" };
            entries[`is${n}`] = { ast, operation: "is" };
        });
        const protoAnnotated = Schema.String.annotate(
            JSON.parse('{"__proto__":{"message":"forged"}}'),
        );
        entries.protoAnnotated = { ast: protoAnnotated.ast, operation: "decodeUnknownResult" };
        return [
            compileModule(entries).source.replace(/^export const /gm, "const "),
            `export const vectors = ${JSON.stringify(vectors.cases)};`,
            `export const codecs = { ${Object.keys(entries).join(", ")} };`,
        ].join("\n");
    },
});

export default defineConfig({
    root: oracle,
    cacheDir: fileURLToPath(new URL("./node_modules/.vite-conformance", import.meta.url)),
    resolve: { alias: effectAliases(effectSources) },
    plugins: [standaloneCodecsPlugin()],
    test: {
        name: `conformance-${target}`,
        include: [
            "conformance/oracle-effect-4/test/conformance.test.ts",
            "conformanceStandalone.test.ts",
        ],
    },
});
