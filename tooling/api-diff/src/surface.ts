/**
 * A side's public API: for each public module, every export name (namespace members as
 * `Namespace.member`) with its canonical declaration and the text that shows it.
 *
 * A declaration includes the module's private declarations it mentions (a class's `X_base`, a
 * helper type), so a change to one shows up on the exports that depend on it. A re-export of
 * another public module's declaration is compared as the re-export, since that module's own
 * comparison covers the declaration; one from a private module is compared as the declaration.
 */
import { readFileSync } from "node:fs";
import { join, posix } from "node:path";

import type { Side } from "./sides.ts";

import { canonical, mentionedNames } from "./canonical.ts";
import { declarationDirectory } from "./emit.ts";
import {
    declarationText,
    parseModule,
    type Binding,
    type Declaration,
    type ParsedModule,
    type Scope,
} from "./module.ts";
import { emittedModules, publicModules } from "./publicModules.ts";

export interface Entry {
    readonly canonical: string;
    readonly text: string;
}

export interface Surface {
    readonly publicModules: ReadonlyArray<string>;
    readonly isPublic: (module: string) => boolean;
    readonly entries: (module: string) => ReadonlyMap<string, Entry>;
}

type Origin =
    | { readonly kind: "declaration"; readonly module: ParsedModule; readonly local: string }
    | { readonly kind: "namespace"; readonly module: string }
    | { readonly kind: "external"; readonly specifier: string; readonly imported: string };

/** A declaration's shape without a namespace's members, which are compared one by one. */
const shapeOf = (declaration: Declaration): unknown =>
    declaration.members === undefined ? declaration.node : { ...declaration.node, body: null };

const scopeDeclaring = (scope: Scope | undefined, name: string): Scope | undefined => {
    for (let current = scope; current !== undefined; current = current.parent) {
        if (current.declarations.has(name)) return current;
    }
    return undefined;
};

/** The private declarations `declarations` depend on, transitively, sorted by name. */
const privateDependencies = (
    scope: Scope,
    name: string,
    declarations: ReadonlyArray<Declaration>,
): Array<readonly [string, ReadonlyArray<Declaration>]> => {
    const found = new Map<string, ReadonlyArray<Declaration>>();
    const pending = declarations.map(declaration => ({
        scope,
        shape: shapeOf(declaration),
    }));
    for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
        for (const mentioned of mentionedNames(next.shape)) {
            if (mentioned === name || found.has(mentioned)) continue;
            const owner = scopeDeclaring(next.scope, mentioned);
            if (owner === undefined || owner.exportedLocals.has(mentioned)) continue;
            const dependencies = owner.declarations.get(mentioned) ?? [];
            found.set(mentioned, dependencies);
            for (const dependency of dependencies)
                pending.push({ scope: owner, shape: dependency.node });
        }
    }
    return [...found].sort(([a], [b]) => a.localeCompare(b));
};

export const loadSurface = (side: Side): Surface => {
    const directory = declarationDirectory(side);
    const emitted = emittedModules(directory);
    const known = new Set(emitted);
    const published = publicModules(side, emitted);
    const publicSet = new Set(published);
    const parsed = new Map<string, ParsedModule>();
    const described = new Map<string, ReadonlyMap<string, Entry>>();

    const module = (id: string): ParsedModule => {
        let result = parsed.get(id);
        if (result === undefined) {
            result = parseModule(id, readFileSync(join(directory, `${id}.d.ts`), "utf8"));
            parsed.set(id, result);
        }
        return result;
    };

    /** A relative specifier's module on this side; undefined for another package. */
    const resolve = (from: string, specifier: string): string | undefined => {
        if (!specifier.startsWith(".")) return undefined;
        const path = posix.join(posix.dirname(from), specifier).replace(/(\.d)?\.(ts|js)$/, "");
        if (known.has(path)) return path;
        if (known.has(`${path}/index`)) return `${path}/index`;
        throw new Error(`${from}.d.ts: cannot resolve ${specifier}`);
    };

    /** A module's export bindings, `export *` included; own exports take precedence. */
    const bindingsOf = (id: string, visiting: Set<string> = new Set()): Map<string, Binding> => {
        const { scope, starExports } = module(id);
        const bindings = new Map(scope.exports);
        visiting.add(id);
        for (const specifier of starExports) {
            const target = resolve(id, specifier);
            if (target === undefined) throw new Error(`${id}.d.ts: export * from ${specifier}`);
            if (visiting.has(target)) continue;
            for (const name of bindingsOf(target, visiting).keys()) {
                if (name !== "default" && !bindings.has(name)) {
                    bindings.set(name, { kind: "reexport", specifier, imported: name });
                }
            }
        }
        return bindings;
    };

    const originOf = (from: ParsedModule, binding: Binding): Origin => {
        let specifier: string;
        let imported: string;
        if (binding.kind === "local") {
            if (from.scope.declarations.has(binding.local)) {
                return { kind: "declaration", module: from, local: binding.local };
            }
            const anImport = from.imports.get(binding.local);
            if (anImport === undefined) {
                throw new Error(
                    `${from.id}.d.ts exports ${binding.local}, which it does not declare`,
                );
            }
            ({ specifier, imported } = anImport);
        } else {
            ({ specifier, imported } = binding);
        }
        const target = resolve(from.id, specifier);
        if (target === undefined) return { kind: "external", specifier, imported };
        if (imported === "*") return { kind: "namespace", module: target };
        const next = bindingsOf(target).get(imported);
        if (next === undefined) throw new Error(`${target}.d.ts does not export ${imported}`);
        return originOf(module(target), next);
    };

    const describeLocal = (
        from: ParsedModule,
        scope: Scope,
        local: string,
        name: string,
        into: Map<string, Entry>,
    ): void => {
        const declared = scope.declarations.get(local);
        if (declared === undefined) throw new Error(`${from.id}.d.ts: ${name} has no declaration`);
        // Merged declarations of different kinds may come in any order; overloads keep theirs.
        const declarations = declared.toSorted((a, b) => a.node.type.localeCompare(b.node.type));
        const dependencies = privateDependencies(scope, local, declarations);
        const shapes = declarations.map(declaration => canonical(shapeOf(declaration)));
        const texts = declarations.map(declaration => declarationText(from, declaration, true));
        for (const [dependency, dependencyDeclarations] of dependencies) {
            for (const declaration of dependencyDeclarations) {
                shapes.push(`${dependency}=${canonical(declaration.node)}`);
                texts.push(declarationText(from, declaration, false));
            }
        }
        into.set(name, { canonical: shapes.join("\n"), text: texts.join("\n") });
        for (const { members } of declarations) {
            if (members === undefined) continue;
            for (const [member, binding] of members.exports) {
                if (binding.kind !== "local")
                    throw new Error(`${from.id}.d.ts: re-export in ${name}`);
                describeLocal(from, members, binding.local, `${name}.${member}`, into);
            }
        }
    };

    const describe = (
        from: ParsedModule,
        binding: Binding,
        name: string,
        into: Map<string, Entry>,
    ) => {
        const origin = originOf(from, binding);
        switch (origin.kind) {
            case "external":
                into.set(name, {
                    canonical: `reexport ${origin.specifier}#${origin.imported}`,
                    text: `re-export of ${origin.imported} from ${origin.specifier}`,
                });
                return;
            case "namespace":
                into.set(name, {
                    canonical: `namespace ${origin.module}`,
                    text: `re-export of module ${origin.module} as a namespace`,
                });
                if (publicSet.has(origin.module)) return;
                for (const [member, entry] of entries(origin.module))
                    into.set(`${name}.${member}`, entry);
                return;
            case "declaration":
                if (origin.module !== from && publicSet.has(origin.module.id)) {
                    into.set(name, {
                        canonical: `reexport ${origin.module.id}#${origin.local}`,
                        text: `re-export of ${origin.local} from module ${origin.module.id}`,
                    });
                    return;
                }
                describeLocal(origin.module, origin.module.scope, origin.local, name, into);
        }
    };

    const entries = (id: string): ReadonlyMap<string, Entry> => {
        let result = described.get(id);
        if (result === undefined) {
            const into = new Map<string, Entry>();
            for (const [name, binding] of bindingsOf(id)) describe(module(id), binding, name, into);
            result = into;
            described.set(id, result);
        }
        return result;
    };

    return { publicModules: published, isPublic: id => publicSet.has(id), entries };
};
