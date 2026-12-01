/**
 * One emitted declaration file: what each scope (the module, each namespace) declares and exports.
 * Every construct tsrs emits is handled; anything else fails the run rather than going uncompared.
 */
import {
    parseSync,
    type Comment,
    type Declaration as DeclarationNode,
    type Directive,
    type ModuleExportName,
    type ObjectPattern,
    type Statement,
    type VariableDeclaration,
} from "oxc-parser";

interface Span {
    readonly start: number;
    readonly end: number;
}

/**
 * One name bound by `declare const { a, b }: { readonly a: A; readonly b: B }`, as tsc emits a
 * destructured export: its property of the annotation, so each name compares on its own type.
 */
interface DestructuredBinding {
    readonly type: "DestructuredBinding";
    readonly kind: VariableDeclaration["kind"];
    readonly property: string;
    readonly annotation: unknown;
}

/** A declaration of a name, with the source range that shows it. */
export interface Declaration {
    readonly node: DeclarationNode | DestructuredBinding;
    readonly range: Span;
    /** A namespace's members, compared one by one. */
    readonly members?: Scope;
}

export type Binding =
    | { readonly kind: "local"; readonly local: string }
    /** `export { imported as name } from "specifier"`; `imported` is `*` for `export * as name`. */
    | { readonly kind: "reexport"; readonly specifier: string; readonly imported: string };

export interface Scope {
    readonly declarations: Map<string, Array<Declaration>>;
    readonly exports: Map<string, Binding>;
    /** The local names `exports` binds, which are compared under their own export names. */
    readonly exportedLocals: Set<string>;
    readonly parent: Scope | undefined;
}

export interface Import {
    readonly specifier: string;
    /** `*` for a namespace import. */
    readonly imported: string;
}

export interface ParsedModule {
    readonly id: string;
    readonly text: string;
    readonly comments: ReadonlyArray<Comment>;
    readonly scope: Scope;
    readonly imports: Map<string, Import>;
    /** The specifiers of `export * from` statements. */
    readonly starExports: ReadonlyArray<string>;
}

/** The name a `declare global` augmentation is compared under. */
export const globalAugmentation = "declare global";

type TopLevel = Statement | Directive;

const nameOf = (name: ModuleExportName): string =>
    name.type === "Literal" ? name.value : name.name;

const unsupported = (id: string, node: { readonly type: string } & Span): Error =>
    new Error(`${id}.d.ts: unsupported ${node.type} at offset ${node.start}`);

const destructured = (
    id: string,
    node: VariableDeclaration,
    pattern: ObjectPattern,
    statement: TopLevel,
): Array<readonly [string, Declaration]> => {
    const annotation = pattern.typeAnnotation?.typeAnnotation;
    const members = annotation?.type === "TSTypeLiteral" ? annotation.members : [];
    return pattern.properties.map(property => {
        if (
            property.type !== "Property" ||
            property.key.type !== "Identifier" ||
            property.value.type !== "Identifier"
        ) {
            throw unsupported(id, property);
        }
        const key = property.key.name;
        const member = members.find(
            signature =>
                signature.type === "TSPropertySignature" &&
                signature.key.type === "Identifier" &&
                signature.key.name === key,
        );
        const binding: DestructuredBinding = {
            type: "DestructuredBinding",
            kind: node.kind,
            property: key,
            annotation: member ?? annotation ?? null,
        };
        return [property.value.name, { node: binding, range: member ?? statement }] as const;
    });
};

const declarationsOf = (
    id: string,
    node: DeclarationNode,
    statement: TopLevel,
    scope: Scope,
): Array<readonly [string, Declaration]> => {
    switch (node.type) {
        case "VariableDeclaration":
            return node.declarations.flatMap(declarator => {
                if (declarator.id.type === "ObjectPattern") {
                    return destructured(id, node, declarator.id, statement);
                }
                if (declarator.id.type !== "Identifier") throw unsupported(id, declarator.id);
                // One declaration per name, so a multi-name statement compares name by name.
                const single = { ...node, declarations: [declarator] };
                return [[declarator.id.name, { node: single, range: statement }] as const];
            });
        case "TSModuleDeclaration": {
            if (node.global) return [[globalAugmentation, { node, range: statement }]];
            if (node.id.type !== "Identifier" || node.body === null) throw unsupported(id, node);
            const members = collectScope(id, node.body.body, scope).scope;
            return [[node.id.name, { node, range: statement, members }]];
        }
        case "TSImportEqualsDeclaration":
            throw unsupported(id, node);
        default:
            if (node.id === null) throw unsupported(id, node);
            return [[node.id.name, { node, range: statement }]];
    }
};

interface CollectedScope {
    readonly scope: Scope;
    readonly imports: Map<string, Import>;
    readonly starExports: Array<string>;
}

/**
 * In a declaration file, every declaration of a scope is exported unless the scope has an export
 * list or assignment (`export {}` is how tsc marks the others private), as TypeScript's binder
 * decides.
 */
const collectScope = (
    id: string,
    statements: ReadonlyArray<TopLevel>,
    parent: Scope | undefined,
): CollectedScope => {
    const scope: Scope = {
        declarations: new Map(),
        exports: new Map(),
        exportedLocals: new Set(),
        parent,
    };
    const imports = new Map<string, Import>();
    const starExports: Array<string> = [];
    let hasExportList = false;
    const declare = (node: DeclarationNode, statement: TopLevel, exported: boolean): void => {
        for (const [name, declaration] of declarationsOf(id, node, statement, scope)) {
            const declarations = scope.declarations.get(name) ?? [];
            declarations.push(declaration);
            scope.declarations.set(name, declarations);
            if (exported || name === globalAugmentation) {
                scope.exports.set(name, { kind: "local", local: name });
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
                    declare(statement.declaration, statement, true);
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
                    });
                }
                break;
            case "ExportDefaultDeclaration":
                if (statement.declaration.type !== "Identifier") throw unsupported(id, statement);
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
                declare(statement, statement, false);
                break;
            default:
                throw unsupported(id, statement);
        }
    }
    if (!hasExportList) {
        for (const name of scope.declarations.keys()) {
            scope.exports.set(name, { kind: "local", local: name });
        }
    }
    for (const binding of scope.exports.values()) {
        if (binding.kind === "local") scope.exportedLocals.add(binding.local);
    }
    return { scope, imports, starExports };
};

export const parseModule = (id: string, text: string): ParsedModule => {
    const { program, comments, errors } = parseSync(`${id}.d.ts`, text, {
        lang: "dts",
        preserveParens: false,
    });
    if (errors.length > 0) {
        const messages = errors.map(error => error.message).join("; ");
        throw new Error(`Could not parse ${id}.d.ts: ${messages}`);
    }
    return { id, text, comments, ...collectScope(id, program.body, undefined) };
};

/**
 * A declaration's source text without comments or blank lines. With `elideMembers`, a namespace's
 * body is elided: its members are shown, and compared, one by one.
 */
export const declarationText = (
    module: ParsedModule,
    declaration: Declaration,
    elideMembers: boolean,
): string => {
    const { node, range } = declaration;
    const body = node.type === "TSModuleDeclaration" ? node.body : null;
    const elided = elideMembers && declaration.members !== undefined && body !== null;
    const end = elided ? body.start : range.end;
    let text = "";
    let at = range.start;
    for (const comment of module.comments) {
        if (comment.end <= at) continue;
        if (comment.start >= end) break;
        text += module.text.slice(at, comment.start);
        at = comment.end;
    }
    text += module.text.slice(at, end);
    const lines = text.split("\n").filter(line => line.trim() !== "");
    return elided ? `${lines.join("\n").trimEnd()} { … }` : lines.join("\n");
};
