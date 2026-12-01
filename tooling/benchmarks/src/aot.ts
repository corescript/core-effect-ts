import type { Plugin } from "rollup";

/**
 * Ahead-of-time Schema decoders, generated per target by that target's own `SchemaAOTCompiler`. A
 * fixture that imports `./<module>.aot.js` gets the module upstream's `SchemaAOTCompiler/Build`
 * would write for `./<module>.ts`: it imports the module and installs a decoder for every Schema it
 * exports.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";

import type { Target } from "./targets.ts";

import { bundle } from "./bundle.ts";
import { runModule } from "./node.ts";

const aotSuffix = ".aot.js";
const generatorId = "\0aot-generator";

interface Generated {
    /** The Schema exports compiled, in installation order. */
    readonly exports: ReadonlyArray<string>;
    /** `SchemaAOTCompiler.compile`'s module, exporting `install(asts)`. */
    readonly source: string;
}

// Runs inside the generator bundle, against the target's own `effect`.
const generatorSource = (schemaModule: string): string => `
import { compile } from "effect/schema/SchemaAOTCompiler";
import { isSchema } from "effect/Schema";
import * as schemas from ${JSON.stringify(schemaModule)};
const exports = Object.keys(schemas).filter((name) => isSchema(schemas[name])).sort();
const source = compile(exports.map((name) => ({ ast: schemas[name].ast, operations: ["decode"] })));
process.stdout.write(JSON.stringify({ exports, source }));
`;

const compileSchemas = async (
    schemaModule: string,
    target: Target,
    file: string,
): Promise<Generated> => {
    const generator: Plugin = {
        name: "aot-generator",
        resolveId: source => (source === generatorId ? generatorId : null),
        load: id => (id === generatorId ? generatorSource(schemaModule) : null),
    };
    const chunk = await bundle(generatorId, target, [generator]);
    writeFileSync(file, chunk.code);
    // The generator prints exactly one `Generated` value as JSON.
    const generated: Generated = JSON.parse(runModule(file));
    return generated;
};

const importSpecifier = (from: string, to: string): string => {
    const path = relative(dirname(from), to);
    return path.startsWith(".") ? path : `./${path}`;
};

/** Writes the self-installing decoder module for one schema module and returns its path. */
const generate = async (schemaModule: string, target: Target): Promise<string> => {
    const directory = join(target.outDirectory, "generated");
    const name = basename(schemaModule, ".ts");
    const file = join(directory, `${name}${aotSuffix}`);
    mkdirSync(directory, { recursive: true });
    const { exports, source } = await compileSchemas(
        schemaModule,
        target,
        join(directory, `${name}.generator.js`),
    );
    const asts = exports.map(name => `m0[${JSON.stringify(name)}].ast`).join(",");
    const module = [
        `import * as m0 from ${JSON.stringify(importSpecifier(file, schemaModule))};`,
        source,
        `install([${asts}]);`,
        "",
    ];
    writeFileSync(file, module.join("\n"));
    return file;
};

/** Resolves a fixture's `./<module>.aot.js` import to the target's generated decoders. */
export const aheadOfTimeSchemas = (target: Target): Plugin => ({
    name: "aot-schemas",
    async resolveId(source, importer) {
        if (!source.endsWith(aotSuffix) || importer === undefined) return null;
        const schemaModule = resolve(dirname(importer), `${source.slice(0, -aotSuffix.length)}.ts`);
        return { id: await generate(schemaModule, target), moduleSideEffects: true };
    },
});
