/**
 * Which emitted modules a side publishes: the ones its package's published `exports` resolve a
 * subpath to, outside `internal/`. A module the sources contain but `exports` blocks (the
 * projection's deferred families, for example) is not public.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { Side } from "./sides.ts";

type ExportsTarget = string | null | { readonly [condition: string]: ExportsTarget };
type ExportsMap = Readonly<Record<string, ExportsTarget>>;

interface Manifest {
    readonly exports: ExportsMap;
    readonly publishConfig?: { readonly exports?: ExportsMap };
}

/** The condition whose target names the declarations, then the module itself. */
const conditions = ["types", "import", "default"];

const targetOf = (target: ExportsTarget | undefined, match: string): string | null => {
    if (target === undefined || target === null) return null;
    if (typeof target === "string") return target.replaceAll("*", match);
    const condition = conditions.find(name => name in target);
    return condition === undefined ? null : targetOf(target[condition], match);
};

/** Node's PATTERN_KEY_COMPARE: the longer prefix before `*` wins, then the longer key. */
const isMorePrecise = (key: string, than: string): boolean => {
    const keyPrefix = key.indexOf("*");
    const thanPrefix = than.indexOf("*");
    return keyPrefix === thanPrefix ? key.length > than.length : keyPrefix > thanPrefix;
};

/** Resolves a subpath (`./Effect`) through an `exports` map as Node does; null when blocked. */
const resolveSubpath = (exports: ExportsMap, subpath: string): string | null => {
    if (Object.hasOwn(exports, subpath)) return targetOf(exports[subpath], "");
    let best: { readonly key: string; readonly match: string } | undefined;
    for (const key of Object.keys(exports)) {
        const star = key.indexOf("*");
        if (star === -1) continue;
        const prefix = key.slice(0, star);
        const suffix = key.slice(star + 1);
        const matches =
            subpath.startsWith(prefix) &&
            subpath.endsWith(suffix) &&
            subpath.length >= key.length &&
            subpath !== prefix;
        if (!matches || (best !== undefined && !isMorePrecise(key, best.key))) continue;
        best = { key, match: subpath.slice(prefix.length, subpath.length - suffix.length) };
    }
    return best === undefined ? null : targetOf(exports[best.key], best.match);
};

/** The subpaths that could name a module: `index` is the package root, `x/index` is `./x`. */
const subpathsOf = (module: string): Array<string> => {
    if (module === "index") return ["."];
    if (module.endsWith("/index")) return [`./${module.slice(0, -"/index".length)}`, `./${module}`];
    return [`./${module}`];
};

const moduleOfTarget = (side: Side, target: string): string | undefined => {
    if (!target.startsWith(side.exportsRoot)) return undefined;
    return target.slice(side.exportsRoot.length).replace(/(\.d)?\.(ts|js)$/, "");
};

/** Every module emitted into a declaration directory, as its path without `.d.ts`. */
export const emittedModules = (directory: string): Array<string> =>
    readdirSync(directory, { recursive: true, encoding: "utf8" })
        .filter(file => file.endsWith(".d.ts"))
        .map(file => file.replaceAll("\\", "/").slice(0, -".d.ts".length))
        .sort();

export const publicModules = (side: Side, modules: ReadonlyArray<string>): Array<string> => {
    const manifest = JSON.parse(
        readFileSync(join(side.packageDirectory, "package.json"), "utf8"),
    ) as Manifest;
    // effect publishes `publishConfig.exports`; its development `exports` point into src/.
    const exports = manifest.publishConfig?.exports ?? manifest.exports;
    return modules.filter(
        module =>
            !module.split("/").includes("internal") &&
            subpathsOf(module).some(subpath => {
                const target = resolveSubpath(exports, subpath);
                return target !== null && moduleOfTarget(side, target) === module;
            }),
    );
};
