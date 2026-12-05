/**
 * A package's manifest and its public modules: the declaration files its `exports` resolve a
 * subpath to, by Node's rules.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, posix } from "node:path";

type ExportsTarget = string | null | { readonly [condition: string]: ExportsTarget };
type ExportsMap = Readonly<Record<string, ExportsTarget>>;

export interface Manifest {
    readonly name: string;
    readonly version: string;
    readonly description: string | undefined;
    readonly peerDependencies: Readonly<Record<string, string>>;
    readonly exports: ExportsMap;
}

/** A public module: a declaration file (relative to the package) and the subpaths reaching it. */
export interface PublicModule {
    readonly file: string;
    readonly subpaths: ReadonlyArray<string>;
}

export const readManifest = (directory: string): Manifest => {
    const file = join(directory, "package.json");
    const { name, version, description, peerDependencies, exports } = JSON.parse(
        readFileSync(file, "utf8"),
    ) as Partial<Record<keyof Manifest, unknown>>;
    if (typeof name !== "string" || typeof version !== "string") {
        throw new Error(`${file} has no string "name" and "version"`);
    }
    if (typeof exports !== "object" || exports === null) {
        throw new Error(`${file} has no "exports" map`);
    }
    return {
        name,
        version,
        description: typeof description === "string" ? description : undefined,
        peerDependencies: (peerDependencies ?? {}) as Record<string, string>,
        exports: exports as ExportsMap,
    };
};

/** The declaration file a target names, its `*` replaced by `match`; null when blocked. */
const declarationTarget = (target: ExportsTarget | undefined, match: string): string | null => {
    if (target === undefined || target === null) return null;
    if (typeof target === "string") {
        return target.endsWith(".d.ts") ? target.replaceAll("*", match) : null;
    }
    const condition = ["types", "import", "default"].find(name => name in target);
    return condition === undefined ? null : declarationTarget(target[condition], match);
};

/** Node's PATTERN_KEY_COMPARE: the longer prefix before `*` wins, then the longer key. */
const isMorePrecise = (key: string, than: string): boolean => {
    const keyPrefix = key.indexOf("*");
    const thanPrefix = than.indexOf("*");
    return keyPrefix === thanPrefix ? key.length > than.length : keyPrefix > thanPrefix;
};

/** The declaration file `subpath` resolves to, as Node resolves it; null when none or blocked. */
const resolveSubpath = (exports: ExportsMap, subpath: string): string | null => {
    if (Object.hasOwn(exports, subpath)) return declarationTarget(exports[subpath], "");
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
    return best === undefined ? null : declarationTarget(exports[best.key], best.match);
};

const normalize = (target: string): string => posix.normalize(target);

/** The files under `directory/relative` (a directory that must exist), relative to `directory`. */
const filesUnder = (directory: string, relative: string): ReadonlyArray<string> => {
    const root = join(directory, relative);
    if (!existsSync(root)) {
        throw new Error(`${root} does not exist: build the package first`);
    }
    return readdirSync(root, { recursive: true, encoding: "utf8" }).map(file =>
        posix.join(relative, file.replaceAll("\\", "/")),
    );
};

/** Each subpath an `exports` key could resolve to a declaration file, with that file. */
const candidates = (
    directory: string,
    key: string,
    target: string,
): ReadonlyArray<readonly [string, string]> => {
    const keyStar = key.indexOf("*");
    if (keyStar === -1) return [[key, normalize(target)]];
    const targetStar = target.indexOf("*");
    const prefix = normalize(target.slice(0, targetStar));
    const suffix = target.slice(targetStar + 1);
    const directoryOfPrefix = prefix.endsWith("/") ? prefix : posix.dirname(prefix);
    return filesUnder(directory, directoryOfPrefix)
        .filter(file => file.startsWith(prefix) && file.endsWith(suffix))
        .map(file => {
            const match = file.slice(prefix.length, file.length - suffix.length);
            return [`${key.slice(0, keyStar)}${match}${key.slice(keyStar + 1)}`, file] as const;
        });
};

/** The public modules, each once, ordered by their first subpath (`.` first). */
export const publicModules = (
    directory: string,
    manifest: Manifest,
): ReadonlyArray<PublicModule> => {
    const subpathsOf = new Map<string, Set<string>>();
    for (const [key, value] of Object.entries(manifest.exports)) {
        const target = declarationTarget(value, "*");
        if (target === null) continue;
        for (const [subpath, file] of candidates(directory, key, target)) {
            const resolved = resolveSubpath(manifest.exports, subpath);
            if (resolved === null || normalize(resolved) !== file) continue;
            if (!existsSync(join(directory, file))) {
                throw new Error(`${manifest.name}: ${subpath} names ${file}, which does not exist`);
            }
            subpathsOf.set(file, (subpathsOf.get(file) ?? new Set()).add(subpath));
        }
    }
    return [...subpathsOf]
        .map(([file, subpaths]) => ({ file, subpaths: [...subpaths].sort() }))
        .sort((a, b) => ((a.subpaths[0] ?? "") < (b.subpaths[0] ?? "") ? -1 : 1));
};

/** The import path a subpath gives: the package name for `.`, `name/x` for `./x`. */
export const importPath = (manifest: Manifest, subpath: string): string =>
    subpath === "." ? manifest.name : `${manifest.name}${subpath.slice(1)}`;
