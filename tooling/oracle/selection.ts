import type { Plugin } from "vite";

import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { parseSync } from "vite";

import {
    type AstNode,
    type ModuleReferences,
    type Reference,
    type Scope,
    child,
    children,
    collectReferences,
    declaredNames,
    isAstNode,
    unwrapExport,
} from "./references.ts";

/**
 * Selects which of upstream's tests can run on a runtime that lacks some of Node's facilities, by
 * reading the test modules rather than by running them. A test that uses a facility the runtime
 * lacks, directly or through a declaration or a local helper module that does, is removed from its
 * file before the file runs. A file that needs one while it loads or collects its tests, outside
 * any test or `describe` that can be removed whole, cannot run at all. Removal blanks the source
 * text, so every remaining line and column, and every stack trace, stays where upstream wrote it.
 */

/** A runtime facility a test module can use. */
export type Facility =
    | {
          readonly kind: "module";
          readonly specifier: string;
          /** The export read, or `undefined` for the module itself. */
          readonly name: string | undefined;
          /** The properties read from that export, `vi.resetModules` reading `["resetModules"]`. */
          readonly members: ReadonlyArray<string>;
      }
    | {
          readonly kind: "global";
          readonly name: string;
          /** The properties read from it, `process.env.TZ` reading `["env", "TZ"]`. */
          readonly members: ReadonlyArray<string>;
          /** The string literal it is called with first: `"ajv"` for `require("ajv")`. */
          readonly argument: string | undefined;
      }
    | { readonly kind: "import.meta"; readonly name: string };

/** Whether the runtime a selection is for lacks a facility. `name: undefined` asks for a module. */
export type IsUnavailable = (facility: Facility) => boolean;

export interface RemovedTest {
    /** Its describe titles and its own, joined with " > " as Vitest names tests. */
    readonly name: string;
    readonly line: number;
    readonly uses: ReadonlyArray<string>;
}

export interface ModulePlan {
    /** Why the module cannot load on the runtime; empty when it can. */
    readonly blockers: ReadonlyArray<string>;
    /** Source ranges blanked before the module runs. */
    readonly removals: ReadonlyArray<readonly [start: number, end: number]>;
    readonly removedTests: ReadonlyArray<RemovedTest>;
    /** Exports that use an unavailable facility, and which ones. */
    readonly unavailableExports: ReadonlyMap<string, ReadonlySet<string>>;
}

const label = (facility: Facility): string => {
    switch (facility.kind) {
        case "module":
            return facility.name === undefined
                ? facility.specifier
                : `${facility.specifier} ${[facility.name, ...facility.members].join(".")}`;
        case "global": {
            const read = [facility.name, ...facility.members].join(".");
            return facility.argument === undefined
                ? read
                : `${read}(${JSON.stringify(facility.argument)})`;
        }
        case "import.meta":
            return `import.meta.${facility.name}`;
    }
};

const isRelative = (specifier: string): boolean => /^\.\.?\//.test(specifier);

const withoutQuery = (specifier: string): string => specifier.replace(/\?.*$/, "");

/** Upstream's sources sit in `src` directories; the selection reads and trims only test code. */
const isTestCode = (file: string): boolean =>
    /\.[cm]?[jt]sx?$/.test(file) && !/[/\\]src[/\\]/.test(file) && existsSync(file);

const testCallKinds: Record<string, "test" | "describe"> = {
    it: "test",
    test: "test",
    layer: "test",
    describe: "describe",
    suite: "describe",
};

const declarationTypes: Record<string, true> = {
    VariableDeclaration: true,
    FunctionDeclaration: true,
    ClassDeclaration: true,
    TSEnumDeclaration: true,
    TSModuleDeclaration: true,
};

const isDeclaration = (statement: AstNode): boolean =>
    declarationTypes[unwrapExport(statement).type] === true;

/** The call a statement makes to `it`, `describe` or one of their modifiers, if it makes one. */
const testCall = (statement: AstNode) => {
    const call =
        statement.type === "ExpressionStatement" ? child(statement, "expression") : undefined;
    if (call?.type !== "CallExpression") return undefined;
    let root = child(call, "callee");
    while (root?.type === "CallExpression" || root?.type === "MemberExpression") {
        root = child(root, root.type === "CallExpression" ? "callee" : "object");
    }
    const kind = root?.type === "Identifier" ? testCallKinds[String(root.name)] : undefined;
    if (kind === undefined) return undefined;
    const args = children(call, "arguments");
    const callback = args.at(-1);
    const body = callback === undefined ? undefined : child(callback, "body");
    const isCallback =
        (callback?.type === "ArrowFunctionExpression" || callback?.type === "FunctionExpression") &&
        body?.type === "BlockStatement";
    return { kind, title: args[0], callback: isCallback ? callback : undefined, body };
};

/** The index of the first item that starts at or after `offset`, in items ordered by start. */
const firstAtOrAfter = (
    items: ReadonlyArray<{ readonly start: number }>,
    offset: number,
): number => {
    let low = 0;
    let high = items.length;
    while (low < high) {
        const middle = (low + high) >>> 1;
        if ((items[middle]?.start ?? Infinity) < offset) low = middle + 1;
        else high = middle;
    }
    return low;
};

const loopTypes: Record<string, true> = {
    ForStatement: true,
    ForInStatement: true,
    ForOfStatement: true,
    WhileStatement: true,
    DoWhileStatement: true,
};

/** The braced body of a loop statement. */
const loopBody = (statement: AstNode): AstNode | undefined => {
    const body = loopTypes[statement.type] === true ? child(statement, "body") : undefined;
    return body?.type === "BlockStatement" ? body : undefined;
};

const importedName = (entry: AstNode): string => {
    const imported = child(entry, "imported");
    return String(imported?.type === "Identifier" ? imported.name : imported?.value);
};

class ModuleAnalysis {
    private readonly unavailable = new Map<Scope, Map<string, ReadonlySet<string>>>();
    /** Imports of available packages, by local name: each read is checked with its members. */
    private readonly packageImports = new Map<
        string,
        { specifier: string; name: string | undefined }
    >();
    private readonly removals: Array<readonly [number, number]> = [];
    private readonly removedTests: Array<RemovedTest> = [];
    private readonly blockers: Array<string> = [];
    private readonly unavailableExports = new Map<string, ReadonlySet<string>>();
    private readonly lineStarts: ReadonlyArray<{ readonly start: number }>;
    private readonly file: string;
    private readonly source: string;
    private readonly program: AstNode;
    private readonly references: ModuleReferences;
    private readonly selection: TestSelection;

    constructor(file: string, source: string, program: AstNode, selection: TestSelection) {
        this.file = file;
        this.source = source;
        this.program = program;
        this.references = collectReferences(program);
        this.selection = selection;
        const breaks = [...source.matchAll(/\n/g)].map(match => ({ start: match.index + 1 }));
        this.lineStarts = [{ start: 0 }, ...breaks];
    }

    run(): ModulePlan {
        const statements = children(this.program, "body");
        for (const statement of statements) this.importStatement(statement);
        const hadTests = this.keepsTests(statements, this.removals.length);
        this.trim(statements, this.references.moduleScope, [], true);
        if (hadTests && !this.keepsTests(statements, 0) && this.blockers.length === 0) {
            const uses = new Set(this.removedTests.flatMap(test => test.uses));
            this.blockers.push(`every test is removed: ${[...uses].join(", ")}`);
        }
        return {
            blockers: this.blockers,
            removals: this.removals,
            removedTests: this.removedTests,
            unavailableExports: this.unavailableExports,
        };
    }

    private importStatement(statement: AstNode): void {
        const source = child(statement, "source");
        if (
            source === undefined ||
            statement.importKind === "type" ||
            statement.exportKind === "type"
        ) {
            return;
        }
        const specifier = String(source.value);
        if (statement.type === "ImportDeclaration") {
            if (isRelative(specifier)) this.importHelper(statement, specifier);
            else this.importPackage(statement, specifier);
            return;
        }
        // A re-export needs whatever it re-exports.
        const uses = isRelative(specifier)
            ? this.helperUses(specifier)
            : this.isUnavailable({ kind: "module", specifier, name: undefined, members: [] })
              ? [specifier]
              : [];
        if (uses.length > 0) this.block(statement, uses);
    }

    private importPackage(statement: AstNode, specifier: string): void {
        const specifiers = children(statement, "specifiers");
        if (this.isUnavailable({ kind: "module", specifier, name: undefined, members: [] })) {
            for (const entry of specifiers) this.markImport(entry, new Set([specifier]));
            this.remove(statement);
            return;
        }
        for (const entry of specifiers) {
            // A default import of a CommonJS or built-in module is the module itself.
            const name = entry.type === "ImportSpecifier" ? importedName(entry) : undefined;
            this.packageImports.set(String(child(entry, "local")?.name), { specifier, name });
            const facility: Facility = { kind: "module", specifier, name, members: [] };
            if (name !== undefined && this.isUnavailable(facility)) {
                this.markImport(entry, new Set([label(facility)]));
            }
        }
    }

    private importHelper(statement: AstNode, specifier: string): void {
        const helper = this.helper(specifier);
        if (helper === undefined) return;
        if (helper.blockers.length > 0) {
            this.block(statement, [
                `${specifier}, which cannot load (${helper.blockers.join("; ")})`,
            ]);
            return;
        }
        const specifiers = children(statement, "specifiers");
        const unavailable = specifiers.filter(entry => {
            const uses = this.helperExportUses(helper, entry);
            if (uses.size > 0) {
                this.markImport(entry, new Set([...uses].map(use => `${use} (${specifier})`)));
            }
            return uses.size > 0;
        });
        if (unavailable.length === 0) return;
        // Dropping a default or namespace import alone would leave a stray comma; drop them all.
        if (
            unavailable.length === specifiers.length ||
            unavailable.some(entry => entry.type !== "ImportSpecifier")
        ) {
            for (const entry of specifiers) this.markImport(entry, new Set([specifier]));
            this.remove(statement);
            return;
        }
        for (const entry of unavailable) {
            const index = specifiers.indexOf(entry);
            const next = specifiers[index + 1];
            const previous = specifiers[index - 1];
            if (next !== undefined) this.removals.push([entry.start, next.start]);
            else if (previous !== undefined) this.removals.push([previous.end, entry.end]);
        }
    }

    private helperExportUses(helper: ModulePlan, entry: AstNode): ReadonlySet<string> {
        if (entry.type === "ImportNamespaceSpecifier") {
            return new Set([...helper.unavailableExports.values()].flatMap(uses => [...uses]));
        }
        const name = entry.type === "ImportDefaultSpecifier" ? "default" : importedName(entry);
        return helper.unavailableExports.get(name) ?? new Set();
    }

    private helper(specifier: string): ModulePlan | undefined {
        const path = resolve(dirname(this.file), withoutQuery(specifier));
        return isTestCode(path) ? this.selection.plan(path) : undefined;
    }

    private helperUses(specifier: string): ReadonlyArray<string> {
        const helper = this.helper(specifier);
        if (helper === undefined) return [];
        if (helper.blockers.length > 0) return [`${specifier}, which cannot load`];
        return helper.unavailableExports.size > 0 ? [specifier] : [];
    }

    private markImport(entry: AstNode, uses: ReadonlySet<string>): void {
        this.mark(this.references.moduleScope, String(child(entry, "local")?.name), uses);
    }

    private mark(scope: Scope, name: string, uses: ReadonlySet<string>): boolean {
        let names = this.unavailable.get(scope);
        if (names === undefined) {
            names = new Map();
            this.unavailable.set(scope, names);
        }
        if (names.has(name)) return false;
        names.set(name, uses);
        return true;
    }

    /**
     * Removes what in `statements` uses an unavailable facility. Returns false, inside a
     * `describe`, when something that runs while it collects its tests uses one: only removing
     * the whole `describe` avoids that. At the top level the same thing blocks the file.
     */
    private trim(
        statements: ReadonlyArray<AstNode>,
        scope: Scope,
        names: ReadonlyArray<string>,
        topLevel: boolean,
    ): boolean {
        this.markDeclarations(statements, scope);
        for (const statement of statements) {
            if (statement.type === "ImportDeclaration") continue;
            const uses = this.usesIn(statement.start, statement.end);
            if (uses.size === 0) continue;
            if (isDeclaration(statement)) {
                if (topLevel) this.recordExport(statement, uses);
                this.remove(statement);
                continue;
            }
            const call = testCall(statement);
            if (call === undefined) {
                const block = statement.type === "BlockStatement" ? statement : loopBody(statement);
                if (block !== undefined && this.trimWithin(statement, block, block, names))
                    continue;
                if (!topLevel) return false;
                this.block(statement, [...uses]);
                continue;
            }
            const name = [...names, this.title(call.title)];
            const { callback, body } = call;
            if (
                call.kind === "describe" &&
                callback !== undefined &&
                body !== undefined &&
                this.trimWithin(statement, body, callback, name)
            ) {
                continue;
            }
            this.remove(statement);
            this.removedTests.push({
                name: name.join(" > "),
                line: this.line(statement.start),
                uses: [...uses],
            });
        }
        return true;
    }

    /**
     * Trims, in place, a block `statement` runs while tests are collected: a `describe` callback's
     * body, or a loop or block that registers tests. Reports false when `statement` must be removed
     * whole instead. `scopeOwner` is the node whose scope the block's declarations belong to.
     */
    private trimWithin(
        statement: AstNode,
        block: AstNode,
        scopeOwner: AstNode,
        names: ReadonlyArray<string>,
    ): boolean {
        const outside = [
            ...this.usesIn(statement.start, block.start),
            ...this.usesIn(block.end, statement.end),
        ];
        const scope = this.references.scopes.get(scopeOwner);
        if (outside.length > 0 || scope === undefined) return false;
        const isDescribe = testCall(statement)?.kind === "describe";
        const removals = this.removals.length;
        const removedTests = this.removedTests.length;
        const body = children(block, "body");
        // Vitest rejects a describe left with no tests, so one that would be is removed whole.
        if (
            this.trim(body, scope, names, false) &&
            (!isDescribe || this.keepsTests(body, removals))
        ) {
            return true;
        }
        this.removals.length = removals;
        this.removedTests.length = removedTests;
        return false;
    }

    /** Whether any test or describe call in `nodes` survives the removals made since `since`. */
    private keepsTests(nodes: ReadonlyArray<AstNode>, since: number): boolean {
        const removed = this.removals.slice(since);
        const keeps = (node: AstNode): boolean => {
            if (removed.some(([start, end]) => start <= node.start && node.end <= end))
                return false;
            if (testCall(node) !== undefined) return true;
            return Object.values(node).some(value =>
                Array.isArray(value)
                    ? value.some(item => isAstNode(item) && keeps(item))
                    : isAstNode(value) && keeps(value),
            );
        };
        return nodes.some(keeps);
    }

    /** A declaration that uses an unavailable facility makes every name it declares unavailable. */
    private markDeclarations(statements: ReadonlyArray<AstNode>, scope: Scope): void {
        const declarations = statements.filter(isDeclaration);
        let changed = true;
        while (changed) {
            changed = false;
            for (const declaration of declarations) {
                const uses = this.usesIn(declaration.start, declaration.end);
                if (uses.size === 0) continue;
                for (const name of declaredNames([declaration])) {
                    changed = this.mark(scope, name, uses) || changed;
                }
            }
        }
    }

    private recordExport(statement: AstNode, uses: ReadonlySet<string>): void {
        if (statement.type === "ExportDefaultDeclaration") {
            this.unavailableExports.set("default", uses);
        } else if (statement.type === "ExportNamedDeclaration") {
            for (const name of declaredNames([statement])) this.unavailableExports.set(name, uses);
        }
    }

    private usesIn(start: number, end: number): Set<string> {
        const uses = new Set<string>();
        const { references, dynamicImports, importMetaReads } = this.references;
        for (let index = firstAtOrAfter(references, start); index < references.length; index++) {
            const reference = references[index];
            if (reference === undefined || reference.start >= end) break;
            for (const use of this.usesOf(reference)) uses.add(use);
        }
        for (const { specifier, start: at } of dynamicImports) {
            const facility: Facility = { kind: "module", specifier, name: undefined, members: [] };
            if (at >= start && at < end && !isRelative(specifier) && this.isUnavailable(facility)) {
                uses.add(specifier);
            }
        }
        for (const { name, start: at } of importMetaReads) {
            const facility: Facility = { kind: "import.meta", name };
            if (at >= start && at < end && this.isUnavailable(facility)) uses.add(label(facility));
        }
        return uses;
    }

    private usesOf(reference: Reference): Iterable<string> {
        const { name, scope, members, argument } = reference;
        if (scope === undefined) {
            const facility: Facility = { kind: "global", name, members, argument };
            return !reference.guarded && this.isUnavailable(facility) ? [label(facility)] : [];
        }
        const marked = this.unavailable.get(scope)?.get(name);
        if (marked !== undefined) return marked;
        const binding =
            scope === this.references.moduleScope ? this.packageImports.get(name) : undefined;
        if (binding === undefined) return [];
        const [first, ...rest] = members;
        const facility: Facility =
            binding.name === undefined
                ? { kind: "module", specifier: binding.specifier, name: first, members: rest }
                : { kind: "module", specifier: binding.specifier, name: binding.name, members };
        return this.isUnavailable(facility) ? [label(facility)] : [];
    }

    private isUnavailable(facility: Facility): boolean {
        return this.selection.isUnavailable(facility);
    }

    private remove(statement: AstNode): void {
        this.removals.push([statement.start, statement.end]);
    }

    private block(statement: AstNode, uses: ReadonlyArray<string>): void {
        this.blockers.push(`line ${this.line(statement.start)}: ${uses.join(", ")}`);
    }

    private title(node: AstNode | undefined): string {
        if (node === undefined) return "";
        if (node.type === "Literal" && typeof node.value === "string") return node.value;
        const [quasi, ...rest] = node.type === "TemplateLiteral" ? children(node, "quasis") : [];
        const value = quasi?.value;
        if (rest.length === 0 && typeof value === "object" && value !== null && "cooked" in value) {
            return String(value.cooked);
        }
        return this.source.slice(node.start, node.end);
    }

    private line(offset: number): number {
        return firstAtOrAfter(this.lineStarts, offset + 1);
    }
}

/** The plan for every test module and each local helper module it imports, keyed by real path. */
export class TestSelection {
    private readonly plans = new Map<string, ModulePlan>();
    private readonly pending = new Set<string>();

    readonly isUnavailable: IsUnavailable;

    constructor(isUnavailable: IsUnavailable) {
        this.isUnavailable = isUnavailable;
    }

    get modules(): ReadonlyMap<string, ModulePlan> {
        return this.plans;
    }

    plan(file: string): ModulePlan {
        const path = realpathSync(file);
        const known = this.plans.get(path);
        if (known !== undefined) return known;
        if (this.pending.has(path))
            throw new Error(`Test modules import each other in a cycle: ${path}`);
        this.pending.add(path);
        const source = readFileSync(path, "utf8");
        const parsed = parseSync(path, source);
        if (parsed.errors.length > 0) {
            throw new Error(
                `Cannot parse ${path}: ${parsed.errors.map(error => error.message).join("; ")}`,
            );
        }
        // Oxc's ESTree nodes, read through the structural view the analysis needs.
        const program = parsed.program as unknown as AstNode;
        const plan = new ModuleAnalysis(path, source, program, this).run();
        this.pending.delete(path);
        this.plans.set(path, plan);
        return plan;
    }
}

/** Blanks each removed range, keeping line breaks so every position after it stays put. */
const blank = (source: string, removals: ModulePlan["removals"]): string => {
    const units = source.split("");
    for (const [start, end] of removals) {
        for (let index = start; index < end; index++) {
            if (units[index] !== "\n" && units[index] !== "\r") units[index] = " ";
        }
    }
    return units.join("");
};

/** Applies a selection's removals to the test modules Vite serves. */
export const trimTestModules = (selection: TestSelection): Plugin => ({
    name: "oracle:trim-test-modules",
    enforce: "pre",
    transform(code, id) {
        const plan = selection.modules.get(withoutQuery(id));
        if (plan === undefined || plan.removals.length === 0) return null;
        // Positions are unchanged, so the identity source map is exact.
        return { code: blank(code, plan.removals), map: { mappings: "" } };
    },
});
