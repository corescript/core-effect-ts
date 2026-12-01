import type { Plugin } from "vite";

import { Schema } from "@corescript/std";
import { SchemaAOTCompiler } from "@corescript/std/schema";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const suffix = ".codecs.js";
const prefix = "\0schema-codecs:";

/**
 * Generates `<module>.codecs.js` for a `<module>.ts` that exports schemas: for each Schema `X`, it
 * exports `decodeX`, which behaves as `Schema.decodeUnknownResult(X)`. The functions are written by
 * `SchemaAOTCompiler.compileModule` and import neither the schemas nor the interpreter, except for
 * a schema the compiler cannot generate, which the build output reports.
 */
export const schemaCodecs = (): Plugin => ({
    name: "schema-codecs",
    resolveId(source, importer) {
        if (!source.endsWith(suffix) || importer === undefined) return undefined;
        return `${prefix}${resolve(dirname(importer), source.slice(0, -suffix.length))}.ts`;
    },
    async load(id) {
        if (!id.startsWith(prefix)) return undefined;
        const schemaModule = id.slice(prefix.length);
        // Node evaluates the schemas to read their ASTs; a fresh URL picks up edits in dev.
        const namespace: Record<string, unknown> = await import(
            `${pathToFileURL(schemaModule).href}?${Date.now()}`
        );
        this.addWatchFile(schemaModule);

        const entries: Record<string, SchemaAOTCompiler.ModuleEntry> = {};
        for (const [name, value] of Object.entries(namespace)) {
            if (!Schema.isSchema(value)) continue;
            entries[`decode${name}`] = {
                ast: value.ast,
                operation: "decodeUnknownResult",
                source: { module: schemaModule, export: name },
            };
        }
        const { source, fallbacks } = SchemaAOTCompiler.compileModule(entries);
        for (const { name, reason } of fallbacks) {
            this.warn(`${name} calls the interpreter: it uses ${reason}.`);
        }
        return source;
    },
});
