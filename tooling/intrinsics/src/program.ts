/**
 * One tree of @corescript/std's modules, parsed on demand, and name resolution across it: an
 * export through its re-exports to its declarations, a name in a scope through its imports, a
 * member of a namespace. The tree is either the sources (src/, for implementations and JSDoc) or
 * the emitted declarations (dist/esm/, the types a native backend binds to); both name a module by
 * its source path (`Effect.ts`), as their import specifiers do.
 */
import { existsSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";

import {
    parseSourceModule,
    type Binding,
    type Declaration,
    type Scope,
    type SourceModule,
} from "./source.ts";

export interface Tree {
    readonly directory: string;
    readonly lang: "ts" | "dts";
}

export interface Declared {
    readonly kind: "declared";
    readonly module: SourceModule;
    readonly scope: Scope;
    readonly declarations: ReadonlyArray<Declaration>;
}

export type Resolved =
    | Declared
    /** A whole module, bound by `import * as` or `export * as`. */
    | { readonly kind: "namespace"; readonly path: string };

/** A module export a resolution passed through, in order. */
export interface Hop {
    readonly path: string;
    readonly name: string;
}

export interface Program {
    readonly module: (path: string) => SourceModule;
    /** A module's export, through re-exports and `export *`; undefined when it has none. */
    readonly exportOf: (path: string, name: string, trail?: Array<Hop>) => Resolved | undefined;
    /** Every name a module exports, `export *` included; own exports first. */
    readonly exportNames: (path: string) => ReadonlyArray<string>;
    readonly resolveBinding: (
        module: SourceModule,
        scope: Scope,
        binding: Binding,
        trail?: Array<Hop>,
    ) => Resolved | undefined;
    /** A name as `scope` sees it; undefined for a global such as `globalThis`. */
    readonly lookup: (
        module: SourceModule,
        scope: Scope,
        name: string,
        trail?: Array<Hop>,
    ) => Resolved | undefined;
    /** `left.name`, where `left` is a module namespace or a declared namespace. */
    readonly member: (left: Resolved | undefined, name: string) => Resolved | undefined;
}

export const createProgram = ({ directory, lang }: Tree): Program => {
    const modules = new Map<string, SourceModule>();
    const fileOf = (path: string): string =>
        join(directory, lang === "dts" ? path.replace(/\.ts$/, ".d.ts") : path);

    const module = (path: string): SourceModule => {
        let parsed = modules.get(path);
        if (parsed === undefined) {
            parsed = parseSourceModule(path, readFileSync(fileOf(path), "utf8"), lang);
            modules.set(path, parsed);
        }
        return parsed;
    };

    const resolveSpecifier = (from: string, specifier: string): string => {
        const path = posix.join(posix.dirname(from), specifier);
        if (!specifier.startsWith(".") || !existsSync(fileOf(path))) {
            throw new Error(`${fileOf(from)}: cannot resolve "${specifier}" within ${directory}`);
        }
        return path;
    };

    const imported = (
        from: string,
        specifier: string,
        name: string,
        trail: Array<Hop>,
    ): Resolved | undefined => {
        const path = resolveSpecifier(from, specifier);
        return name === "*" ? { kind: "namespace", path } : exportOf(path, name, trail);
    };

    const lookup = (
        from: SourceModule,
        scope: Scope,
        name: string,
        trail: Array<Hop> = [],
    ): Resolved | undefined => {
        for (let current: Scope | undefined = scope; current; current = current.parent) {
            const declarations = current.declarations.get(name);
            if (declarations !== undefined) {
                return { kind: "declared", module: from, scope: current, declarations };
            }
        }
        const anImport = from.imports.get(name);
        if (anImport === undefined) return undefined;
        return imported(from.path, anImport.specifier, anImport.imported, trail);
    };

    const resolveBinding = (
        from: SourceModule,
        scope: Scope,
        binding: Binding,
        trail: Array<Hop> = [],
    ): Resolved | undefined =>
        binding.kind === "local"
            ? lookup(from, scope, binding.local, trail)
            : imported(from.path, binding.specifier, binding.imported, trail);

    const exportOf = (
        path: string,
        name: string,
        trail: Array<Hop> = [],
        visiting: Set<string> = new Set(),
    ): Resolved | undefined => {
        const target = module(path);
        const binding = target.scope.exports.get(name);
        if (binding !== undefined) {
            trail.push({ path, name });
            return resolveBinding(target, target.scope, binding, trail);
        }
        visiting.add(path);
        for (const specifier of target.starExports) {
            const next = resolveSpecifier(path, specifier);
            if (visiting.has(next)) continue;
            const found = exportOf(next, name, trail, visiting);
            if (found !== undefined) return found;
        }
        return undefined;
    };

    const exportNames = (path: string, visiting: Set<string> = new Set()): Array<string> => {
        visiting.add(path);
        const target = module(path);
        const names = new Set(target.scope.exports.keys());
        for (const specifier of target.starExports) {
            const next = resolveSpecifier(path, specifier);
            if (visiting.has(next)) continue;
            for (const name of exportNames(next, visiting)) if (name !== "default") names.add(name);
        }
        return [...names];
    };

    const member = (left: Resolved | undefined, name: string): Resolved | undefined => {
        if (left === undefined) return undefined;
        if (left.kind === "namespace") return exportOf(left.path, name);
        for (const { members } of left.declarations) {
            const binding = members?.exports.get(name);
            if (members !== undefined && binding !== undefined) {
                return resolveBinding(left.module, members, binding);
            }
        }
        return undefined;
    };

    return { module, exportOf, exportNames, resolveBinding, lookup, member };
};
