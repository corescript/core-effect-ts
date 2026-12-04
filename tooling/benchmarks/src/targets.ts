import { realpathSync } from "node:fs";
import { join } from "node:path";

import { benchmarksDirectory, outDirectory } from "./paths.ts";

export type TargetName = "effect" | "projection";

/** An implementation of `effect`'s public modules that the fixtures are bundled against. */
export interface Target {
    readonly name: TargetName;
    /** The package that a fixture's `effect` and `effect/<Module>` imports resolve to. */
    readonly packageName: string;
    readonly packageRoot: string;
    /** The original sources the package's maps point into; attribution is relative to it. */
    readonly sourceRoot: string;
    /** Where this target's bundles, source maps and generated modules are written. */
    readonly outDirectory: string;
}

const target = (name: TargetName, packageName: string): Target => {
    // Rollup resolves modules to their real paths, so the source maps name the real files too.
    const packageRoot = realpathSync(join(benchmarksDirectory, "node_modules", packageName));
    return {
        name,
        packageName,
        packageRoot,
        sourceRoot: join(packageRoot, "src"),
        outDirectory: join(outDirectory, name),
    };
};

export const targets: ReadonlyArray<Target> = [
    target("effect", "effect"),
    target("projection", "@corescript/std"),
];
