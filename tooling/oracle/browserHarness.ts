import type { Plugin } from "vite";

import { existsSync } from "node:fs";
import { parseSync } from "vite";

import type { TestSelection } from "./selection.ts";

import { isPackage } from "./browser.ts";
import { type AstNode, child, children, collectReferences, isAstNode } from "./references.ts";

/**
 * What Vitest's Node runner gives test modules and native ES modules in a browser do not, given
 * back to upstream's test code (the modules `selection` planned) and to nothing else.
 */

const parse = (id: string, code: string): AstNode =>
    // Oxc's ESTree nodes, read through the structural view `references.ts` needs.
    parseSync(id.replace(/\?.*$/, ""), code).program as unknown as AstNode;

interface Replacement {
    readonly start: number;
    readonly end: number;
    readonly replacement: string;
}

/** Replaces each span, the last first so the others keep their offsets. */
const replaceSpans = (code: string, spans: ReadonlyArray<Replacement>): string =>
    spans
        .toSorted((a, b) => b.start - a.start)
        .reduce(
            (text, { start, end, replacement }) =>
                text.slice(0, start) + replacement + text.slice(end),
            code,
        );

/**
 * The Node runner lets an ES test module call `require`; upstream's JSON Schema tests load Ajv that
 * way. Each package the module `require`s by name is imported instead, and `require` returns what
 * Node's would: a CommonJS package's `module.exports`, which Vite serves as the default export.
 * The additions go at the end, so every position before them stays put; imports and function
 * declarations hoist.
 */
export const provideRequire = (selection: TestSelection): Plugin => ({
    name: "oracle:provide-require",
    enforce: "pre",
    transform(code, id) {
        if (!selection.modules.has(id.replace(/\?.*$/, ""))) return null;
        const { references } = collectReferences(parse(id, code));
        const packages = [
            ...new Set(
                references.flatMap(({ name, scope, argument }) =>
                    name === "require" &&
                    scope === undefined &&
                    argument !== undefined &&
                    isPackage(argument)
                        ? [argument]
                        : [],
                ),
            ),
        ];
        if (packages.length === 0) return null;
        const imports = packages.map(
            (specifier, index) =>
                `import * as __oracleRequire${index} from ${JSON.stringify(specifier)};`,
        );
        const entries = packages.map(
            (specifier, index) =>
                `[${JSON.stringify(specifier)}, "default" in __oracleRequire${index} ? __oracleRequire${index}.default : __oracleRequire${index}]`,
        );
        const shim = `function require(specifier) { const module = new Map([${entries.join(", ")}]).get(specifier); if (module === undefined) throw new Error("The browser oracle provides require() only for packages a test module requires by name: " + specifier); return module; }`;
        return { code: `${code}\n${imports.join("\n")}\n${shim}\n`, map: { mappings: "" } };
    },
});

/** The packages the oracle aliases to its target's sources. */
const isTargetPackage = (specifier: string): boolean =>
    /^(?:effect|@effect\/vitest)(?:\/|$)/.test(specifier);

/**
 * Under the Node runner a named import the target does not export reads as `undefined`; a browser
 * refuses to link the module. The projection leaves out what CS-0002 defers (TxQueue, Trie,
 * SchemaJITCompiler, …), `manifest.ts` skips the tests that use those names, and the files that
 * import them must still load. Each named import from the target becomes a namespace import and
 * a destructuring of it, on the lines the import held, so later lines keep their positions.
 */
export const tolerateMissingExports = (selection: TestSelection): Plugin => ({
    name: "oracle:tolerate-missing-exports",
    enforce: "pre",
    transform(code, id) {
        if (!selection.modules.has(id.replace(/\?.*$/, ""))) return null;
        const rewrites = children(parse(id, code), "body").flatMap((statement, index) => {
            const source = child(statement, "source");
            const specifiers = children(statement, "specifiers");
            if (
                statement.type !== "ImportDeclaration" ||
                statement.importKind === "type" ||
                !isTargetPackage(String(source?.value)) ||
                specifiers.length === 0 ||
                specifiers.some(entry => entry.type !== "ImportSpecifier")
            ) {
                return [];
            }
            const namespace = `__oracleImport${index}`;
            const bindings = specifiers
                .filter(entry => entry.importKind !== "type")
                .map(entry => {
                    const imported = String(child(entry, "imported")?.name);
                    const local = String(child(entry, "local")?.name);
                    return imported === local ? local : `${imported}: ${local}`;
                });
            const original = code.slice(statement.start, statement.end);
            const lines = "\n".repeat(original.split("\n").length - 1);
            const replacement = `import * as ${namespace} from ${JSON.stringify(source?.value)}; const { ${bindings.join(", ")} } = ${namespace};${lines}`;
            return [{ start: statement.start, end: statement.end, replacement }];
        });
        if (rewrites.length === 0) return null;
        // Only the import lines change, and each keeps its line, so line positions are exact.
        return { code: replaceSpans(code, rewrites), map: { mappings: "" } };
    },
});

/**
 * Under the Node runner, `import("effect/…")` of a module the target does not have fails when it
 * runs; in a browser Vite cannot serve the importing module at all. The projection leaves out
 * SchemaJITCompiler (DEV-001), which a test `manifest.ts` skips imports dynamically, so each
 * such import becomes the rejection Node's would be, on the same line.
 */
export const deferMissingModules = (selection: TestSelection): Plugin => ({
    name: "oracle:defer-missing-modules",
    enforce: "pre",
    async transform(code, id) {
        if (!selection.modules.has(id.replace(/\?.*$/, ""))) return null;
        const imports: Array<{ start: number; end: number; specifier: string }> = [];
        const visit = (node: AstNode): void => {
            const source = node.type === "ImportExpression" ? child(node, "source") : undefined;
            if (source?.type === "Literal" && isTargetPackage(String(source.value))) {
                imports.push({ start: node.start, end: node.end, specifier: String(source.value) });
            }
            for (const value of Object.values(node)) {
                for (const item of Array.isArray(value) ? value : [value]) {
                    if (isAstNode(item)) visit(item);
                }
            }
        };
        visit(parse(id, code));
        const missing: Array<Replacement> = [];
        for (const { start, end, specifier } of imports) {
            // Vite's aliases name a file whether or not it exists.
            const resolved = await this.resolve(specifier, id);
            if (resolved !== null && existsSync(resolved.id.replace(/\?.*$/, ""))) continue;
            const error = JSON.stringify(`Cannot find module '${specifier}'`);
            missing.push({ start, end, replacement: `Promise.reject(new Error(${error}))` });
        }
        if (missing.length === 0) return null;
        return { code: replaceSpans(code, missing), map: { mappings: "" } };
    },
});
