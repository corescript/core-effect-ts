import type { Plugin } from "rollup";

/**
 * Ahead-of-time Schema codecs, generated per target by that target's own `SchemaAOTCompiler`. A
 * fixture that imports `./<module>.codec.js` gets a module exporting `decode<Name>`, which behaves
 * as `Schema.decodeUnknownSync(<Name>)`, for every Schema `./<module>.ts` exports:
 *
 * - `projection`: the standalone module `SchemaAOTCompiler.compileModule` writes. It imports only
 *   the standalone runtime, never `./<module>.ts`; a Schema it cannot specialize fails the run.
 * - `effect`: upstream has no standalone modules, so the module is what its
 *   `SchemaAOTCompiler/Build` writes for `./<module>.ts`, which imports the module and installs a
 *   decoder for each Schema, followed by the `Schema.decodeUnknownSync` exports.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";

import type { Target } from "./targets.ts";

import { bundle } from "./bundle.ts";
import { runModule } from "./node.ts";

const codecSuffix = ".codec.js";
const generatorId = "\0codec-generator";

interface Generated {
    /** The Schema exports compiled, sorted. */
    readonly exports: ReadonlyArray<string>;
    readonly source: string;
    /** The exports `compileModule` could not specialize, with the reason. */
    readonly fallbacks: ReadonlyArray<{ readonly name: string; readonly reason: string }>;
}

const schemaExports = (schemaModule: string): string => `
import { isSchema } from "effect/Schema";
import * as schemas from ${JSON.stringify(schemaModule)};
const exports = Object.keys(schemas).filter((name) => isSchema(schemas[name])).sort();
`;

// Each runs inside a generator bundle, against the target's own `effect`.
const generatorSources: Readonly<Record<Target["name"], (schemaModule: string) => string>> = {
    projection: schemaModule => `
import { compileModule } from "effect/schema/SchemaAOTCompiler";
${schemaExports(schemaModule)}
const { source, fallbacks } = compileModule(Object.fromEntries(exports.map((name) => [
    "decode" + name,
    { ast: schemas[name].ast, operation: "decodeUnknownSync", source: { module: ${JSON.stringify(schemaModule)}, export: name } },
])));
process.stdout.write(JSON.stringify({ exports, source, fallbacks }));
`,
    effect: schemaModule => `
import { compile } from "effect/schema/SchemaAOTCompiler";
${schemaExports(schemaModule)}
const source = compile(exports.map((name) => ({ ast: schemas[name].ast, operations: ["decode"] })));
process.stdout.write(JSON.stringify({ exports, source, fallbacks: [] }));
`,
};

const compileSchemas = async (
    schemaModule: string,
    target: Target,
    file: string,
): Promise<Generated> => {
    const generator: Plugin = {
        name: "codec-generator",
        resolveId: source => (source === generatorId ? generatorId : null),
        load: id => (id === generatorId ? generatorSources[target.name](schemaModule) : null),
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

const installedCodecs = (file: string, schemaModule: string, generated: Generated): string => {
    const asts = generated.exports.map(name => `m0[${JSON.stringify(name)}].ast`).join(",");
    return [
        `import * as m0 from ${JSON.stringify(importSpecifier(file, schemaModule))};`,
        `import { Schema } from "effect";`,
        generated.source,
        `install([${asts}]);`,
        ...generated.exports.map(
            name => `export const decode${name} = Schema.decodeUnknownSync(m0.${name});`,
        ),
        "",
    ].join("\n");
};

/** Writes the codec module for one schema module and returns its path. */
const generate = async (schemaModule: string, target: Target): Promise<string> => {
    const directory = join(target.outDirectory, "generated");
    const name = basename(schemaModule, ".ts");
    const file = join(directory, `${name}${codecSuffix}`);
    mkdirSync(directory, { recursive: true });
    const generated = await compileSchemas(
        schemaModule,
        target,
        join(directory, `${name}.generator.js`),
    );
    if (generated.fallbacks.length > 0) {
        const reasons = generated.fallbacks.map(({ name, reason }) => `${name}: ${reason}`);
        throw new Error(`compileModule fell back to the interpreter for ${reasons.join("; ")}`);
    }
    const module =
        target.name === "projection"
            ? generated.source
            : installedCodecs(file, schemaModule, generated);
    writeFileSync(file, module);
    return file;
};

/** Resolves a fixture's `./<module>.codec.js` import to the target's generated codecs. */
export const aheadOfTimeSchemas = (target: Target): Plugin => ({
    name: "aot-codecs",
    async resolveId(source, importer) {
        if (!source.endsWith(codecSuffix) || importer === undefined) return null;
        const schemaModule = resolve(
            dirname(importer),
            `${source.slice(0, -codecSuffix.length)}.ts`,
        );
        return { id: await generate(schemaModule, target), moduleSideEffects: true };
    },
});
