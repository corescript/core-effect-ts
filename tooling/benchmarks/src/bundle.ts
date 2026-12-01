import { nodeResolve } from "@rollup/plugin-node-resolve";
/**
 * The pipeline CS-0002 pins: Rollup with `@rollup/plugin-node-resolve`, esbuild for TypeScript only,
 * ES module output, then terser's compress and mangle. The final source map is chained through every
 * step back to the original `.ts` sources the packages' own maps name.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { rollup, type OutputChunk, type Plugin, type RollupLog } from "rollup";
import esbuild from "rollup-plugin-esbuild";
import { minify } from "terser";

import type { Target } from "./targets.ts";

/** The parts of a version 3 source map that attribution reads. */
export interface SourceMap {
    readonly sourceRoot?: string;
    readonly sources: ReadonlyArray<string | null>;
    readonly sourcesContent?: ReadonlyArray<string | null>;
    readonly mappings: string;
}

export interface MinifiedBundle {
    readonly code: string;
    readonly map: SourceMap;
}

/** Resolves `effect` and `effect/<Module>` to the target's package. */
const aliasEffect = (target: Target): Plugin => ({
    name: "alias-effect",
    resolveId(source, importer, options) {
        const match = /^effect(\/.*)?$/.exec(source);
        if (match === null) return null;
        return this.resolve(`${target.packageName}${match[1] ?? ""}`, importer, {
            isEntry: options.isEntry,
            skipSelf: true,
        });
    },
});

/**
 * Rollup only reads the maps plugins return, so a package's compiled modules are loaded with their
 * own `.js.map` and the bundle's map reaches the sources those name.
 */
const inputSourceMaps: Plugin = {
    name: "input-source-maps",
    load(id) {
        if (id.startsWith("\0") || !id.endsWith(".js")) return null;
        const code = readFileSync(id, "utf8");
        const url = /\/\/# sourceMappingURL=(\S+)\s*$/.exec(code)?.[1];
        if (url === undefined) return code;
        return { code, map: readFileSync(resolve(dirname(id), url), "utf8") };
    },
};

/**
 * esbuild strips TypeScript syntax from the fixtures; everything else reaches terser as written.
 * Its plugin also resolves relative imports itself, ahead of node-resolve (whose hook runs last),
 * and the ids it returns carry no `moduleSideEffects`, so Rollup would ignore the packages'
 * `"sideEffects"` declarations that every consumer's bundler honors. Only its transform is used.
 */
const { resolveId: _resolveId, ...typescriptOnly }: Plugin = esbuild({
    include: /\.ts$/,
    target: "esnext",
    sourceMap: true,
});

const failOnWarning = (warning: RollupLog): void => {
    // Upstream's module graph has import cycles that are harmless at run time.
    if (warning.code === "CIRCULAR_DEPENDENCY") return;
    throw new Error(`Rollup: ${warning.message}`);
};

/** Bundles one entry against the target into a single ES module with its source map. */
export const bundle = async (
    input: string,
    target: Target,
    plugins: ReadonlyArray<Plugin> = [],
): Promise<OutputChunk> => {
    const build = await rollup({
        input,
        plugins: [aliasEffect(target), ...plugins, nodeResolve(), inputSourceMaps, typescriptOnly],
        onwarn: failOnWarning,
    });
    try {
        const { output } = await build.generate({
            format: "es",
            sourcemap: true,
            dir: target.outDirectory,
        });
        const [chunk, ...rest] = output.filter(file => file.type === "chunk");
        if (chunk === undefined || rest.length > 0) {
            throw new Error(`${input} must bundle into exactly one module`);
        }
        return chunk;
    } finally {
        await build.close();
    }
};

/** Compresses and mangles a bundle, chaining its source map. */
export const minifyBundle = async (chunk: OutputChunk): Promise<MinifiedBundle> => {
    if (chunk.map === null) throw new Error(`Rollup wrote no source map for ${chunk.fileName}`);
    const result = await minify(
        { [chunk.fileName]: chunk.code },
        {
            module: true,
            compress: true,
            mangle: true,
            sourceMap: { content: chunk.map.toString(), includeSources: true, asObject: true },
        },
    );
    if (result.code === undefined || result.map === undefined) {
        throw new Error(`terser returned no code or map for ${chunk.fileName}`);
    }
    // `asObject` makes terser return the map as an object rather than JSON text.
    const map: SourceMap = typeof result.map === "string" ? JSON.parse(result.map) : result.map;
    return { code: result.code, map };
};
