import { mkdirSync, writeFileSync } from "node:fs";
import { isAbsolute, join, relative } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

import type { Fixture } from "./fixtures.ts";
import type { Target, TargetName } from "./targets.ts";

import { aheadOfTimeSchemas } from "./aot.ts";
import { attribute, type Attribution } from "./attribution.ts";
import { bundle, minifyBundle } from "./bundle.ts";
import { runModule } from "./node.ts";
import { benchmarksDirectory } from "./paths.ts";

export interface Sizes {
    readonly minified: number;
    readonly gzip: number;
    readonly brotli: number;
}

export interface Measurement {
    readonly fixture: string;
    readonly target: TargetName;
    readonly bytes: Sizes;
    readonly attribution: Attribution;
}

const sizes = (code: string): Sizes => {
    const bytes = Buffer.from(code);
    return {
        minified: bytes.length,
        gzip: gzipSync(bytes, { level: 9 }).length,
        brotli: brotliCompressSync(bytes, {
            params: {
                [constants.BROTLI_PARAM_QUALITY]: 11,
                [constants.BROTLI_PARAM_SIZE_HINT]: bytes.length,
            },
        }).length,
    };
};

const inside = (directory: string, path: string): string | undefined => {
    const fromDirectory = relative(directory, path);
    return fromDirectory.startsWith("..") || isAbsolute(fromDirectory) ? undefined : fromDirectory;
};

/**
 * Names an original file alike for both targets: package sources relative to the package's `src`,
 * its other files (such as bundler runtime helpers) under the package's name, generated modules
 * relative to the target's output, and fixtures relative to this tool.
 */
const labelFor = (target: Target) => {
    const inPackage = (path: string) => {
        const fromPackage = inside(target.packageRoot, path);
        return fromPackage === undefined ? undefined : `${target.packageName}/${fromPackage}`;
    };
    return (path: string): string =>
        inside(target.sourceRoot, path) ??
        inPackage(path) ??
        inside(target.outDirectory, path) ??
        relative(benchmarksDirectory, path);
};

/**
 * Bundles and minifies a fixture against a target, writes the bundle and its final source map,
 * runs it and checks its stdout, then measures and attributes it.
 */
export const measure = async (fixture: Fixture, target: Target): Promise<Measurement> => {
    mkdirSync(target.outDirectory, { recursive: true });
    const chunk = await bundle(fixture.file, target, [aheadOfTimeSchemas(target)]);
    const { code, map } = await minifyBundle(chunk);
    const file = join(target.outDirectory, `${fixture.name}.js`);
    writeFileSync(file, code);
    writeFileSync(`${file}.map`, JSON.stringify(map));

    const stdout = runModule(file).trimEnd();
    if (stdout !== fixture.expected) {
        throw new Error(
            `printed ${JSON.stringify(stdout)}, expected ${JSON.stringify(fixture.expected)}`,
        );
    }
    return {
        fixture: fixture.name,
        target: target.name,
        bytes: sizes(code),
        attribution: attribute(code, map, target.outDirectory, labelFor(target)),
    };
};
