/**
 * @corescript/std's public modules, as its published `exports` and barrels define them. Each
 * barrel (`.`, `./schema`, `./testing`) re-exports modules as namespaces (`export * as Effect`),
 * and that namespace name is the module's name in every intrinsic ID.
 */
import { readFileSync } from "node:fs";
import { posix } from "node:path";

import type { Program } from "./program.ts";

import { packageManifestFile } from "./paths.ts";

export interface PublicModule {
    /** The namespace its barrel exports it as: `Effect`, `TestClock`. */
    readonly name: string;
    /** Relative to packages/std/src: `Effect.ts`, `testing/TestClock.ts`. */
    readonly path: string;
    /** Its own subpath: `@corescript/std/Effect`. */
    readonly specifier: string;
    /** The barrel that exports it as a namespace: `@corescript/std`, `@corescript/std/testing`. */
    readonly barrel: string;
}

/** A barrel's own named export of a module's export: `export { pipe } from "./Function.ts"`. */
export interface BarrelExport {
    readonly barrel: string;
    readonly name: string;
    readonly path: string;
    readonly imported: string;
}

export interface PublicSurface {
    readonly packageName: string;
    readonly version: string;
    readonly modules: ReadonlyArray<PublicModule>;
    readonly barrelExports: ReadonlyArray<BarrelExport>;
    readonly problems: ReadonlyArray<string>;
}

type ExportsTarget = string | null | { readonly [condition: string]: ExportsTarget };

interface PackageManifest {
    readonly name: string;
    readonly version: string;
    readonly exports: Readonly<Record<string, ExportsTarget>>;
}

const builtModule = /^\.\/dist\/esm\/(.+)\.js$/;

const defaultTarget = (target: ExportsTarget | undefined): string | null | undefined =>
    target === undefined || target === null || typeof target === "string"
        ? target
        : defaultTarget(target["default"]);

/**
 * A subpath's target through `exports`, as Node resolves it: an exact key, else the pattern with
 * the longest prefix, then the longest key.
 */
const resolveSubpath = (
    exports: PackageManifest["exports"],
    subpath: string,
): string | null | undefined => {
    if (Object.hasOwn(exports, subpath)) return defaultTarget(exports[subpath]);
    let best: { readonly key: string; readonly match: string } | undefined;
    for (const key of Object.keys(exports)) {
        const [prefix = "", suffix, extra] = key.split("*");
        if (suffix === undefined || extra !== undefined) continue;
        if (!subpath.startsWith(prefix) || !subpath.endsWith(suffix)) continue;
        if (subpath.length < key.length) continue;
        if (best !== undefined) {
            const bestPrefix = best.key.indexOf("*");
            if (prefix.length < bestPrefix) continue;
            if (prefix.length === bestPrefix && key.length <= best.key.length) continue;
        }
        best = { key, match: subpath.slice(prefix.length, subpath.length - suffix.length) };
    }
    if (best === undefined) return undefined;
    return defaultTarget(exports[best.key])?.replaceAll("*", best.match) ?? null;
};

export const loadPublicSurface = (program: Program): PublicSurface => {
    const manifest = JSON.parse(readFileSync(packageManifestFile, "utf8")) as PackageManifest;
    const modules: Array<PublicModule> = [];
    const barrelExports: Array<BarrelExport> = [];
    const problems: Array<string> = [];
    for (const [subpath, target] of Object.entries(manifest.exports)) {
        const built = builtModule.exec(defaultTarget(target) ?? "");
        if (subpath.includes("*") || built?.[1]?.endsWith("index") !== true) continue;
        const barrelPath = `${built[1]}.ts`;
        const barrel = posix.join(manifest.name, subpath);
        for (const [name, binding] of program.module(barrelPath).scope.exports) {
            if (binding.kind !== "reexport") {
                problems.push(`${barrelPath} exports ${name}, which is not a re-export`);
                continue;
            }
            const path = posix.join(posix.dirname(barrelPath), binding.specifier);
            if (binding.imported !== "*") {
                barrelExports.push({ barrel, name, path, imported: binding.imported });
                continue;
            }
            const modulePath = path.slice(0, -".ts".length);
            const resolved = resolveSubpath(manifest.exports, `./${modulePath}`);
            if (resolved !== `./dist/esm/${modulePath}.js`) {
                problems.push(
                    `${barrel} re-exports ${name}, but package.json does not export ./${modulePath}`,
                );
            }
            modules.push({ name, path, specifier: `${manifest.name}/${modulePath}`, barrel });
        }
    }
    const byName = new Map<string, PublicModule>();
    for (const module of modules) {
        const other = byName.get(module.name);
        if (other !== undefined) {
            problems.push(
                `${other.barrel} and ${module.barrel} both export a module ${module.name}`,
            );
        }
        byName.set(module.name, module);
    }
    modules.sort((a, b) => (a.name < b.name ? -1 : 1));
    return {
        packageName: manifest.name,
        version: manifest.version,
        modules,
        barrelExports,
        problems,
    };
};
