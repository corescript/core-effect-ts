import type { StaticExport, StaticImport } from "oxc-parser";

import { readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path/posix";
import { parseSync } from "oxc-parser";

import { sourceDirectory } from "./paths.ts";

export interface ModuleImports {
    /** The modules this one imports a value from. */
    readonly values: ReadonlyArray<string>;
    /** Imports the check cannot follow, each a complete message. */
    readonly problems: ReadonlyArray<string>;
}

const stringLiteral = /^(["'])(.*)\1$/s;

// The compiler erases type-only imports and exports, so they cost zero bytes. An `import` that
// binds nothing still evaluates the module.
const importsValue = (statement: StaticImport): boolean =>
    statement.entries.length === 0 || statement.entries.some(entry => !entry.isType);

const reExportedValues = (statement: StaticExport): Array<string> =>
    statement.entries.flatMap(entry =>
        entry.moduleRequest !== null && !entry.isType ? [entry.moduleRequest.value] : [],
    );

/**
 * The modules `module` imports values from, through `import`, `export … from` and `import()`,
 * given the set of every module that exists.
 */
export const moduleImports = (module: string, modules: ReadonlySet<string>): ModuleImports => {
    const source = readFileSync(join(sourceDirectory, module), "utf8");
    const parsed = parseSync(module, source);
    if (parsed.errors.length > 0) {
        return { values: [], problems: [`${module} does not parse: ${parsed.errors[0]?.message}`] };
    }
    const values = new Set<string>();
    const problems: Array<string> = [];
    const follow = (specifier: string): void => {
        const target = specifier.startsWith(".") ? normalize(join(dirname(module), specifier)) : "";
        if (modules.has(target)) values.add(target);
        else problems.push(`${module} imports "${specifier}", which is not a module of std's src`);
    };
    const { staticImports, staticExports, dynamicImports } = parsed.module;
    staticImports.filter(importsValue).forEach(statement => follow(statement.moduleRequest.value));
    staticExports.flatMap(reExportedValues).forEach(follow);
    for (const { moduleRequest } of dynamicImports) {
        const text = source.slice(moduleRequest.start, moduleRequest.end);
        const literal = stringLiteral.exec(text);
        if (literal === null) {
            problems.push(`${module} imports ${text}, which the check cannot follow`);
        } else {
            follow(literal[2] ?? "");
        }
    }
    return { values: [...values].sort(), problems };
};
