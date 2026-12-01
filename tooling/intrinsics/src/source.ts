/**
 * One module of @corescript/std, its source or its emitted declaration file, parsed with
 * oxc-parser: what each scope (the module, each namespace) declares and exports, the module's
 * imports, and the JSDoc comment on each export.
 */
import {
    parseSync,
    type BindingPattern,
    type BindingRestElement,
    type Class,
    type Comment,
    type Declaration as StatementDeclaration,
    type Directive,
    type Function,
    type ModuleExportName,
    type Statement,
    type TSEnumDeclaration,
    type TSInterfaceDeclaration,
    type TSModuleDeclaration,
    type TSTypeAliasDeclaration,
    type VariableDeclarator,
} from "oxc-parser";

/** One declaration of a name: a variable's declarator, or the whole declaration otherwise. */
export type DeclarationNode =
    | VariableDeclarator
    | Function
    | Class
    | TSInterfaceDeclaration
    | TSTypeAliasDeclaration
    | TSModuleDeclaration
    | TSEnumDeclaration;

export interface Declaration {
    readonly node: DeclarationNode;
    /** A namespace's own scope. */
    readonly members?: Scope;
}

/** What an export name binds, with the JSDoc comment at its export site. */
export type Binding =
    | { readonly kind: "local"; readonly local: string; readonly doc: string | undefined }
    | {
          readonly kind: "reexport";
          /** `export { imported as name } from "specifier"`; `*` for `export * as name`. */
          readonly specifier: string;
          readonly imported: string;
          readonly doc: string | undefined;
      };

export interface Scope {
    readonly declarations: Map<string, Array<Declaration>>;
    readonly exports: Map<string, Binding>;
    readonly parent: Scope | undefined;
}

export interface Import {
    readonly specifier: string;
    /** `*` for a namespace import. */
    readonly imported: string;
}

export interface SourceModule {
    /** Relative to packages/std/src: `Effect.ts`, `internal/effect.ts`. */
    readonly path: string;
    readonly scope: Scope;
    readonly imports: ReadonlyMap<string, Import>;
    /** The specifiers of `export * from` statements. */
    readonly starExports: ReadonlyArray<string>;
}

type TopLevel = Statement | Directive;

const nameOf = (name: ModuleExportName): string =>
    name.type === "Literal" ? name.value : name.name;

const unsupported = (path: string, node: { readonly type: string; readonly start: number }) =>
    new Error(`${path}: unsupported ${node.type} at offset ${node.start}`);

/** Each JSDoc comment's text, keyed by the offset of the code that follows it. */
const jsDocByOffset = (text: string, comments: ReadonlyArray<Comment>): Map<number, string> => {
    const docs = new Map<number, string>();
    for (const comment of comments) {
        if (comment.type !== "Block" || !comment.value.startsWith("*")) continue;
        let offset = comment.end;
        while (/\s/.test(text.charAt(offset))) offset += 1;
        docs.set(offset, comment.value);
    }
    return docs;
};

/** The names a binding pattern binds; a destructured name shares its declarator. */
const boundNames = (pattern: BindingPattern | BindingRestElement): Array<string> => {
    switch (pattern.type) {
        case "Identifier":
            return [pattern.name];
        case "ObjectPattern":
            return pattern.properties.flatMap(property =>
                boundNames(property.type === "RestElement" ? property : property.value),
            );
        case "ArrayPattern":
            return pattern.elements.flatMap(element =>
                element === null ? [] : boundNames(element),
            );
        case "AssignmentPattern":
            return boundNames(pattern.left);
        case "RestElement":
            return boundNames(pattern.argument);
    }
};

const declarationsOf = (
    path: string,
    node: StatementDeclaration,
    scope: Scope,
    ambient: boolean,
): Array<readonly [string, Declaration]> => {
    switch (node.type) {
        case "VariableDeclaration":
            return node.declarations.flatMap(declarator =>
                boundNames(declarator.id).map(name => [name, { node: declarator }] as const),
            );
        case "TSModuleDeclaration": {
            if (node.global) return [];
            if (node.id.type !== "Identifier" || node.body === null) throw unsupported(path, node);
            const members = collectScope(path, node.body.body, scope, ambient || node.declare);
            return [[node.id.name, { node, members: members.scope }]];
        }
        case "TSImportEqualsDeclaration":
            throw unsupported(path, node);
        default:
            if (node.id === null) throw unsupported(path, node);
            return [[node.id.name, { node }]];
    }
};

interface CollectedScope {
    readonly scope: Scope;
    readonly imports: Map<string, Import>;
    readonly starExports: Array<string>;
}

/**
 * A scope's declarations and exports. In an ambient scope (a declaration file, a `declare
 * namespace`) without an export list, TypeScript exports every declaration; tsc emits `export {}`
 * into a declaration file whose module keeps some private.
 */
const collectScope = (
    path: string,
    statements: ReadonlyArray<TopLevel>,
    parent: Scope | undefined,
    ambient: boolean,
    docs: ReadonlyMap<number, string> = new Map(),
): CollectedScope => {
    const scope: Scope = { declarations: new Map(), exports: new Map(), parent };
    const imports = new Map<string, Import>();
    const starExports: Array<string> = [];
    let hasExportList = false;
    const declare = (node: StatementDeclaration, doc: string | undefined, exported: boolean) => {
        for (const [name, declaration] of declarationsOf(path, node, scope, ambient)) {
            const declarations = scope.declarations.get(name) ?? [];
            declarations.push(declaration);
            scope.declarations.set(name, declarations);
            // An overloaded function's first signature carries its documentation.
            if (exported && !scope.exports.has(name)) {
                scope.exports.set(name, { kind: "local", local: name, doc });
            }
        }
    };
    for (const statement of statements) {
        switch (statement.type) {
            case "ImportDeclaration":
                for (const specifier of statement.specifiers) {
                    const imported =
                        specifier.type === "ImportSpecifier"
                            ? nameOf(specifier.imported)
                            : specifier.type === "ImportDefaultSpecifier"
                              ? "default"
                              : "*";
                    imports.set(specifier.local.name, {
                        specifier: statement.source.value,
                        imported,
                    });
                }
                break;
            case "ExportNamedDeclaration":
                if (statement.declaration !== null) {
                    declare(statement.declaration, docs.get(statement.start), true);
                    break;
                }
                hasExportList = true;
                for (const specifier of statement.specifiers) {
                    const local = nameOf(specifier.local);
                    const doc = docs.get(specifier.start) ?? docs.get(statement.start);
                    scope.exports.set(
                        nameOf(specifier.exported),
                        statement.source === null
                            ? { kind: "local", local, doc }
                            : {
                                  kind: "reexport",
                                  specifier: statement.source.value,
                                  imported: local,
                                  doc,
                              },
                    );
                }
                break;
            case "ExportAllDeclaration":
                hasExportList = true;
                if (statement.exported === null) starExports.push(statement.source.value);
                else {
                    scope.exports.set(nameOf(statement.exported), {
                        kind: "reexport",
                        specifier: statement.source.value,
                        imported: "*",
                        doc: docs.get(statement.start),
                    });
                }
                break;
            case "ExportDefaultDeclaration":
                throw unsupported(path, statement);
            case "VariableDeclaration":
            case "FunctionDeclaration":
            case "TSDeclareFunction":
            case "ClassDeclaration":
            case "TSTypeAliasDeclaration":
            case "TSInterfaceDeclaration":
            case "TSEnumDeclaration":
            case "TSModuleDeclaration":
                declare(statement, undefined, false);
                break;
            default:
                // Statements that declare nothing: the implementation's own code.
                break;
        }
    }
    if (ambient && !hasExportList) {
        for (const name of scope.declarations.keys()) {
            if (!scope.exports.has(name)) {
                scope.exports.set(name, { kind: "local", local: name, doc: undefined });
            }
        }
    }
    return { scope, imports, starExports };
};

export const parseSourceModule = (path: string, text: string, lang: "ts" | "dts"): SourceModule => {
    const { program, comments, errors } = parseSync(path, text, { lang });
    if (errors.length > 0) {
        throw new Error(`Could not parse ${path}: ${errors.map(e => e.message).join("; ")}`);
    }
    const docs = jsDocByOffset(text, comments);
    const { scope, imports, starExports } = collectScope(
        path,
        program.body,
        undefined,
        lang === "dts",
        docs,
    );
    return { path, scope, imports, starExports };
};
