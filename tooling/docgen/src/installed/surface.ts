/**
 * A package's built declarations as its consumers see them: which modules are public, what each
 * exports, and what a name in a declaration refers to, followed through imports and re-exports.
 * Declarations of other packages are `external`: their own packages document them.
 */
import { existsSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";

import type { Manifest, PublicModule } from "./manifest.ts";

import {
    parseDeclarations,
    type Binding,
    type Declaration,
    type DeclarationModule,
    type Scope,
} from "./declarations.ts";
import { publicModules } from "./manifest.ts";

export type Target =
    | { readonly kind: "declarations"; readonly declarations: ReadonlyArray<Declaration> }
    | { readonly kind: "module"; readonly module: DeclarationModule }
    | { readonly kind: "external" };

export interface Surface {
    readonly publicModules: ReadonlyArray<PublicModule>;
    readonly module: (file: string) => DeclarationModule;
    /** Every name `scope` exports, its own first, then those of its `export *` modules. */
    readonly exportNames: (scope: Scope) => ReadonlyArray<string>;
    /** The binding that exports `name` from `scope`, with the scope that holds it. */
    readonly exportedBinding: (
        scope: Scope,
        name: string,
    ) => { readonly scope: Scope; readonly binding: Binding };
    /** What `name`, exported from `scope`, is. */
    readonly exported: (scope: Scope, name: string) => Target;
    /** What `path` (`A.B.C`) names from `scope`; undefined for a global. */
    readonly resolve: (scope: Scope, path: ReadonlyArray<string>) => Target | undefined;
    /** What `import("specifier").path` names from `module`. */
    readonly resolveImport: (
        module: DeclarationModule,
        specifier: string,
        path: ReadonlyArray<string>,
    ) => Target;
}

export const loadSurface = (directory: string, manifest: Manifest): Surface => {
    const parsed = new Map<string, DeclarationModule>();

    const module = (file: string): DeclarationModule => {
        let found = parsed.get(file);
        if (found === undefined) {
            found = parseDeclarations(file, readFileSync(join(directory, file), "utf8"));
            parsed.set(file, found);
        }
        return found;
    };

    /** The declaration file a relative specifier names; undefined for another package. */
    const resolveSpecifier = (from: string, specifier: string): string | undefined => {
        if (!specifier.startsWith(".")) return undefined;
        const base = posix
            .join(posix.dirname(from), specifier)
            .replace(/(\.d)?\.(ts|js|mts|mjs)$/, "");
        const file = [`${base}.d.ts`, `${base}/index.d.ts`].find(candidate =>
            existsSync(join(directory, candidate)),
        );
        if (file === undefined) throw new Error(`${from}: cannot resolve ${specifier}`);
        return file;
    };

    const starModules = (scope: Scope): ReadonlyArray<DeclarationModule> =>
        scope.parent === undefined
            ? scope.module.starExports.map(specifier => {
                  const file = resolveSpecifier(scope.module.file, specifier);
                  if (file === undefined) {
                      throw new Error(
                          `${scope.module.file}: cannot list export * from ${specifier}`,
                      );
                  }
                  return module(file);
              })
            : [];

    const exportNames = (scope: Scope, visiting = new Set<Scope>()): ReadonlyArray<string> => {
        visiting.add(scope);
        const names = new Set(scope.exports.keys());
        for (const target of starModules(scope)) {
            if (visiting.has(target.scope)) continue;
            for (const name of exportNames(target.scope, visiting)) {
                if (name !== "default") names.add(name);
            }
        }
        return [...names];
    };

    const findBinding = (
        scope: Scope,
        name: string,
        visiting: Set<Scope>,
    ): { readonly scope: Scope; readonly binding: Binding } | undefined => {
        visiting.add(scope);
        const binding = scope.exports.get(name);
        if (binding !== undefined) return { scope, binding };
        for (const target of starModules(scope)) {
            if (visiting.has(target.scope)) continue;
            const found = findBinding(target.scope, name, visiting);
            if (found !== undefined) return found;
        }
        return undefined;
    };

    const exportedBinding = (scope: Scope, name: string) => {
        const found = findBinding(scope, name, new Set());
        if (found === undefined) throw new Error(`${scope.module.file} does not export ${name}`);
        return found;
    };

    const exported = (scope: Scope, name: string): Target => {
        const found = exportedBinding(scope, name);
        return bindingTarget(found.scope, found.binding);
    };

    const imported = (from: DeclarationModule, specifier: string, name: string): Target => {
        const file = resolveSpecifier(from.file, specifier);
        if (file === undefined) return { kind: "external" };
        const target = module(file);
        return name === "*" ? { kind: "module", module: target } : exported(target.scope, name);
    };

    const bindingTarget = (scope: Scope, binding: Binding): Target => {
        if (binding.kind === "reexport") {
            return imported(scope.module, binding.specifier, binding.imported);
        }
        const declarations = scope.declarations.get(binding.local);
        if (declarations !== undefined) return { kind: "declarations", declarations };
        const anImport = scope.module.imports.get(binding.local);
        if (anImport === undefined) {
            throw new Error(
                `${scope.module.file} exports ${binding.local}, which it does not declare`,
            );
        }
        return imported(scope.module, anImport.specifier, anImport.imported);
    };

    /** Follows the rest of a qualified name into a module or a namespace. */
    const member = (target: Target, path: ReadonlyArray<string>): Target => {
        let current = target;
        for (const name of path) {
            if (current.kind === "external") return current;
            if (current.kind === "module") {
                current = exported(current.module.scope, name);
                continue;
            }
            const namespace = current.declarations.find(declaration => declaration.members);
            // `typeof Status.Type` names a property of `Status`, which is what it references.
            if (namespace?.members === undefined) return current;
            current = exported(namespace.members, name);
        }
        return current;
    };

    const resolve = (scope: Scope, path: ReadonlyArray<string>): Target | undefined => {
        const [first = "", ...rest] = path;
        for (
            let current: Scope | undefined = scope;
            current !== undefined;
            current = current.parent
        ) {
            const declarations = current.declarations.get(first);
            if (declarations !== undefined) {
                return member({ kind: "declarations", declarations }, rest);
            }
        }
        const anImport = scope.module.imports.get(first);
        if (anImport === undefined) return undefined;
        return member(imported(scope.module, anImport.specifier, anImport.imported), rest);
    };

    return {
        publicModules: publicModules(directory, manifest),
        module,
        exportNames: scope => exportNames(scope),
        exportedBinding,
        exported,
        resolve,
        resolveImport: (from, specifier, path) => {
            const [first, ...rest] = path;
            return first === undefined
                ? imported(from, specifier, "*")
                : member(imported(from, specifier, first), rest);
        },
    };
};
