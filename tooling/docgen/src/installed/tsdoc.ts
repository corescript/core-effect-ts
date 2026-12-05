/**
 * The TSDoc rule (tooling/docgen/README.md): every declaration of a public name has a summary, and
 * every declaration of the package that a public declaration references, directly or through
 * others, is exported by a public module.
 */
import type { Problem } from "./problem.ts";
import type { Surface, Target } from "./surface.ts";

import {
    docComment,
    lineAt,
    summaryOf,
    type Declaration,
    type DeclarationModule,
    type Scope,
    type Span,
} from "./declarations.ts";
import { readManifest } from "./manifest.ts";
import { references } from "./references.ts";
import { loadSurface } from "./surface.ts";

interface NamespaceExport {
    readonly name: string;
    readonly module: DeclarationModule;
    readonly statement: Span;
}

interface PublicSurface {
    /** Each public declaration, with the first public name that reaches it. */
    readonly names: ReadonlyMap<Declaration, string>;
    /** Each `export * as name` statement a public scope exports through. */
    readonly namespaceExports: ReadonlyArray<NamespaceExport>;
    readonly scopes: ReadonlySet<Scope>;
}

/** Walks every public module's exports, namespaces included, from the package root down. */
const publicSurface = (surface: Surface): PublicSurface => {
    const names = new Map<Declaration, string>();
    const namespaceExports: Array<NamespaceExport> = [];
    const scopes = new Set<Scope>();
    const visit = (scope: Scope, prefix: string): void => {
        if (scopes.has(scope)) return;
        scopes.add(scope);
        for (const name of surface.exportNames(scope)) {
            const publicName = `${prefix}${name}`;
            const owner = surface.exportedBinding(scope, name);
            if (owner.binding.kind === "reexport" && owner.binding.imported === "*") {
                const { module } = owner.scope;
                namespaceExports.push({
                    name: publicName,
                    module,
                    statement: owner.binding.statement,
                });
            }
            const target = surface.exported(scope, name);
            if (target.kind === "module") visit(target.module.scope, `${publicName}.`);
            if (target.kind !== "declarations") continue;
            for (const declaration of target.declarations) {
                if (!names.has(declaration)) names.set(declaration, publicName);
                if (declaration.members !== undefined) visit(declaration.members, `${publicName}.`);
            }
        }
    };
    for (const { file } of surface.publicModules) visit(surface.module(file).scope, "");
    return { names, namespaceExports, scopes };
};

const problemAt = (module: DeclarationModule, statement: Span, message: string): Problem => ({
    file: module.file,
    line: lineAt(module.text, statement.start),
    message,
});

const isDocumented = (module: DeclarationModule, statement: Span): boolean => {
    const comment = docComment(module, statement);
    return comment !== undefined && summaryOf(comment) !== "";
};

const undocumented = ({ names, namespaceExports }: PublicSurface): ReadonlyArray<Problem> => [
    ...[...names]
        .filter(([declaration]) => !isDocumented(declaration.scope.module, declaration.statement))
        .map(([declaration, name]) =>
            problemAt(
                declaration.scope.module,
                declaration.statement,
                `${name} has no TSDoc summary.`,
            ),
        ),
    ...namespaceExports
        .filter(({ module, statement }) => !isDocumented(module, statement))
        .map(({ name, module, statement }) =>
            problemAt(module, statement, `${name} has no TSDoc summary.`),
        ),
];

const referenced = (
    surface: Surface,
    declaration: Declaration,
): ReadonlyArray<{
    readonly target: Target;
    readonly heritage: boolean;
}> => {
    // A namespace's members are declarations of their own, resolved in the namespace's scope.
    if (declaration.members !== undefined) return [];
    const found: Array<{ readonly target: Target; readonly heritage: boolean }> = [];
    references(declaration.node, reference => {
        const target =
            reference.importSpecifier === undefined
                ? surface.resolve(declaration.scope, reference.path)
                : surface.resolveImport(
                      declaration.scope.module,
                      reference.importSpecifier,
                      reference.path,
                  );
        if (target !== undefined) found.push({ target, heritage: reference.kind === "heritage" });
    });
    return found;
};

/**
 * Every private declaration a public one reaches, named by the first declaration that referenced
 * it. A class's emitted base constant is passed through: its references count as the class's.
 */
const unexported = (surface: Surface, publicOnes: PublicSurface): ReadonlyArray<Problem> => {
    const problems: Array<Problem> = [];
    const queue = [...publicOnes.names].map(([declaration, label]) => ({ declaration, label }));
    const walked = new Set<Declaration>();
    const flagged = new Set<unknown>();
    // Iterating the queue also visits what this loop appends to it.
    for (const { declaration, label } of queue) {
        if (walked.has(declaration)) continue;
        walked.add(declaration);
        for (const { target, heritage } of referenced(surface, declaration)) {
            if (target.kind === "external") continue;
            if (target.kind === "module") {
                if (publicOnes.scopes.has(target.module.scope) || flagged.has(target.module))
                    continue;
                flagged.add(target.module);
                problems.push({
                    file: target.module.file,
                    line: undefined,
                    message: `${target.module.file} is referenced by ${label}, but it is not a public module.`,
                });
                continue;
            }
            for (const other of target.declarations) {
                if (publicOnes.names.has(other)) continue;
                if (heritage && other.node.type === "VariableDeclarator") {
                    queue.push({ declaration: other, label });
                    continue;
                }
                if (flagged.has(other)) continue;
                flagged.add(other);
                queue.push({ declaration: other, label: other.name });
                problems.push(
                    problemAt(
                        other.scope.module,
                        other.statement,
                        `${other.name} is referenced by ${label}, but no public module exports it.`,
                    ),
                );
            }
        }
    }
    return problems;
};

const byLocation = (a: Problem, b: Problem): number =>
    a.file !== b.file ? (a.file < b.file ? -1 : 1) : (a.line ?? 0) - (b.line ?? 0);

/** The TSDoc rule's problems for the package in `directory`, from its built declarations. */
export const checkTsdoc = (directory: string): ReadonlyArray<Problem> => {
    const surface = loadSurface(directory, readManifest(directory));
    const publicOnes = publicSurface(surface);
    return [...undocumented(publicOnes), ...unexported(surface, publicOnes)].sort(byLocation);
};
