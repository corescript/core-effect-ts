/**
 * One declaration file, parsed: what each scope (the module, each namespace) declares, imports and
 * exports, with every TSDoc comment. A construct the checks do not understand fails the run rather
 * than going unchecked.
 */
import {
    parseSync,
    type Comment,
    type Declaration as DeclarationNode,
    type Directive,
    type ModuleExportName,
    type Statement,
} from "oxc-parser";

export interface Span {
    readonly start: number;
    readonly end: number;
}

/** A declaration of a name: its syntax, and the statement that carries its TSDoc. */
export interface Declaration {
    readonly name: string;
    readonly node: { readonly type: string } & Span;
    readonly statement: Span;
    readonly scope: Scope;
    /** A namespace's members. */
    readonly members?: Scope;
}

export type Binding =
    | { readonly kind: "local"; readonly local: string }
    /** `export { imported as name } from "specifier"`; `imported` is `*` for `export * as name`. */
    | {
          readonly kind: "reexport";
          readonly specifier: string;
          readonly imported: string;
          readonly statement: Span;
      };

export interface Scope {
    readonly module: DeclarationModule;
    readonly parent: Scope | undefined;
    readonly declarations: Map<string, Array<Declaration>>;
    readonly exports: Map<string, Binding>;
}

export interface Import {
    readonly specifier: string;
    /** `*` for a namespace import. */
    readonly imported: string;
}

export interface DeclarationModule {
    /** The file, relative to the package. */
    readonly file: string;
    readonly text: string;
    readonly comments: ReadonlyArray<Comment>;
    readonly scope: Scope;
    readonly imports: Map<string, Import>;
    /** The specifiers of `export * from` statements. */
    readonly starExports: Array<string>;
}

type TopLevel = Statement | Directive;

const nameOf = (name: ModuleExportName): string =>
    name.type === "Literal" ? name.value : name.name;

const unsupported = (file: string, node: { readonly type: string } & Span): Error =>
    new Error(
        `${file}: the documentation checks do not support ${node.type} (offset ${node.start})`,
    );

const declare = (
    scope: Scope,
    node: DeclarationNode,
    statement: TopLevel,
    exported: boolean,
): void => {
    const add = (name: string, declaration: Omit<Declaration, "name" | "scope">): void => {
        const declarations = scope.declarations.get(name) ?? [];
        declarations.push({ name, scope, ...declaration });
        scope.declarations.set(name, declarations);
        if (exported) scope.exports.set(name, { kind: "local", local: name });
    };
    const { file } = scope.module;
    switch (node.type) {
        case "VariableDeclaration":
            for (const declarator of node.declarations) {
                if (declarator.id.type !== "Identifier") throw unsupported(file, declarator.id);
                add(declarator.id.name, { node: declarator, statement });
            }
            return;
        case "TSModuleDeclaration": {
            if (node.global || node.id.type !== "Identifier" || node.body === null) {
                throw unsupported(file, node);
            }
            const members = collect(scope.module, scope, node.body.body);
            add(node.id.name, { node, statement, members });
            return;
        }
        case "TSImportEqualsDeclaration":
            throw unsupported(file, node);
        default:
            if (node.id === null) throw unsupported(file, node);
            add(node.id.name, { node, statement });
    }
};

/**
 * In a declaration file, every declaration of a scope is exported unless the scope has an export
 * list (`export {}` is how tsc marks the others private), as TypeScript's binder decides.
 */
const collect = (
    module: DeclarationModule,
    parent: Scope | undefined,
    statements: ReadonlyArray<TopLevel>,
): Scope => {
    const scope: Scope = { module, parent, declarations: new Map(), exports: new Map() };
    let hasExportList = false;
    for (const statement of statements) {
        switch (statement.type) {
            case "ImportDeclaration":
                if (parent !== undefined) throw unsupported(module.file, statement);
                for (const specifier of statement.specifiers) {
                    module.imports.set(specifier.local.name, {
                        specifier: statement.source.value,
                        imported:
                            specifier.type === "ImportSpecifier"
                                ? nameOf(specifier.imported)
                                : specifier.type === "ImportDefaultSpecifier"
                                  ? "default"
                                  : "*",
                    });
                }
                break;
            case "ExportNamedDeclaration":
                if (statement.declaration !== null) {
                    declare(scope, statement.declaration, statement, true);
                    break;
                }
                hasExportList = true;
                for (const specifier of statement.specifiers) {
                    const local = nameOf(specifier.local);
                    scope.exports.set(
                        nameOf(specifier.exported),
                        statement.source === null
                            ? { kind: "local", local }
                            : {
                                  kind: "reexport",
                                  specifier: statement.source.value,
                                  imported: local,
                                  statement,
                              },
                    );
                }
                break;
            case "ExportAllDeclaration":
                hasExportList = true;
                if (statement.exported === null) {
                    if (parent !== undefined) throw unsupported(module.file, statement);
                    module.starExports.push(statement.source.value);
                } else {
                    scope.exports.set(nameOf(statement.exported), {
                        kind: "reexport",
                        specifier: statement.source.value,
                        imported: "*",
                        statement,
                    });
                }
                break;
            case "ExportDefaultDeclaration":
                if (statement.declaration.type !== "Identifier") {
                    throw unsupported(module.file, statement);
                }
                hasExportList = true;
                scope.exports.set("default", { kind: "local", local: statement.declaration.name });
                break;
            case "EmptyStatement":
                break;
            case "VariableDeclaration":
            case "FunctionDeclaration":
            case "TSDeclareFunction":
            case "ClassDeclaration":
            case "TSTypeAliasDeclaration":
            case "TSInterfaceDeclaration":
            case "TSEnumDeclaration":
            case "TSModuleDeclaration":
                declare(scope, statement, statement, false);
                break;
            default:
                throw unsupported(module.file, statement);
        }
    }
    if (!hasExportList) {
        for (const name of scope.declarations.keys()) {
            scope.exports.set(name, { kind: "local", local: name });
        }
    }
    return scope;
};

/** Parses `text`, the declaration file `file` (relative to its package). */
export const parseDeclarations = (file: string, text: string): DeclarationModule => {
    const { program, comments, errors } = parseSync(file, text, { lang: "dts" });
    if (errors.length > 0) {
        throw new Error(`${file}: ${errors.map(error => error.message).join("; ")}`);
    }
    const module: DeclarationModule = {
        file,
        text,
        comments,
        imports: new Map(),
        starExports: [],
        get scope() {
            return scope;
        },
    };
    const scope = collect(module, undefined, program.body);
    return module;
};

/** The line `offset` is on, counting from 1. */
export const lineAt = (text: string, offset: number): number => {
    let line = 1;
    for (
        let index = text.indexOf("\n");
        index !== -1 && index < offset;
        index = text.indexOf("\n", index + 1)
    ) {
        line++;
    }
    return line;
};

/** The TSDoc comment directly above `statement`, if any. */
export const docComment = (module: DeclarationModule, statement: Span): Comment | undefined => {
    let before: Comment | undefined;
    for (const comment of module.comments) {
        if (comment.end > statement.start) break;
        before = comment;
    }
    if (before === undefined || before.type !== "Block" || !before.value.startsWith("*")) {
        return undefined;
    }
    return module.text.slice(before.end, statement.start).trim() === "" ? before : undefined;
};

/** A TSDoc comment's summary: its text before the first block tag. */
export const summaryOf = (comment: Comment): string => {
    const text: Array<string> = [];
    for (const line of comment.value.split("\n")) {
        const content = line.replace(/^\s*\*?\s?/, "");
        if (content.trimStart().startsWith("@")) break;
        text.push(content);
    }
    return text.join(" ").trim();
};
