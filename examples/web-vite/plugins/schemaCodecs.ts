import type { Plugin } from "vite";

import { Schema } from "@corescript/std";
import { SchemaAOTCompiler } from "@corescript/std/schema";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const id = "virtual:schema-codecs";

/**
 * Compiles the decoder of every Schema that `schemaModule` exports ahead of time.
 * `import "virtual:schema-codecs"` loads a generated module that installs those decoders, so the
 * app's `Schema.decode*` calls run generated code instead of interpreting each schema's AST.
 */
export const schemaCodecs = (schemaModule: string): Plugin => {
    let file = schemaModule;
    return {
        name: "schema-codecs",
        configResolved(config) {
            file = resolve(config.root, schemaModule);
        },
        resolveId: source => (source === id ? `\0${id}` : undefined),
        async load(resolvedId) {
            if (resolvedId !== `\0${id}`) return undefined;
            // Node evaluates the schemas to read their ASTs; a fresh URL picks up edits in dev.
            const namespace: Record<string, unknown> = await import(
                `${pathToFileURL(file).href}?${Date.now()}`
            );
            const schemas = Object.entries(namespace).filter(
                (entry): entry is [string, Schema.Top] => Schema.isSchema(entry[1]),
            );
            const source = SchemaAOTCompiler.compile(
                schemas.map(([, schema]) => ({ ast: schema.ast, operations: ["decode"] })),
            );
            // Installation takes the app's own ASTs, in the order they were compiled.
            const asts = schemas.map(([name]) => `schemas.${name}.ast`).join(", ");
            return [
                `import * as schemas from ${JSON.stringify(file)};`,
                source,
                `install([${asts}]);`,
            ].join("\n");
        },
        hotUpdate({ file: changed }) {
            if (changed !== file) return;
            // Vite would keep serving the generated module after an edit to the schemas it imports.
            const codecs = this.environment.moduleGraph.getModuleById(`\0${id}`);
            if (codecs !== undefined) this.environment.moduleGraph.invalidateModule(codecs);
        },
    };
};
