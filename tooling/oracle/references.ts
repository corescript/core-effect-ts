/**
 * Resolves every identifier a module reads to the scope that declares it, so a test-selection rule
 * can tell a read of Node's global `process` from a local that shadows it. Type positions are
 * skipped: they never run.
 */

export interface AstNode {
    readonly type: string;
    readonly start: number;
    readonly end: number;
    readonly [key: string]: unknown;
}

export interface Scope {
    readonly names: ReadonlySet<string>;
    readonly parent: Scope | undefined;
}

export interface Reference {
    readonly name: string;
    readonly start: number;
    /** The scope that declares the name; `undefined` for a global. */
    readonly scope: Scope | undefined;
    /** The properties read from it, `process.env.TZ` reading `["env", "TZ"]`. */
    readonly members: ReadonlyArray<string>;
    /** Read only by `typeof`, which detects a global rather than requiring it. */
    readonly guarded: boolean;
    /** The string literal it is called with first: `"ajv"` for `require("ajv")`. */
    readonly argument: string | undefined;
}

export interface ModuleReferences {
    readonly moduleScope: Scope;
    /** Ordered by position. */
    readonly references: ReadonlyArray<Reference>;
    readonly dynamicImports: ReadonlyArray<{ readonly specifier: string; readonly start: number }>;
    readonly importMetaReads: ReadonlyArray<{ readonly name: string; readonly start: number }>;
    /** The scope each function, for its parameters and body, and each other block declares in. */
    readonly scopes: ReadonlyMap<AstNode, Scope>;
}

export const isAstNode = (value: unknown): value is AstNode =>
    typeof value === "object" &&
    value !== null &&
    "type" in value &&
    typeof value.type === "string";

export const child = (node: AstNode, key: string): AstNode | undefined => {
    const value = node[key];
    return isAstNode(value) ? value : undefined;
};

export const children = (node: AstNode, key: string): ReadonlyArray<AstNode> => {
    const value = node[key];
    return Array.isArray(value) ? value.filter(isAstNode) : [];
};

/** Keys that hold TypeScript types, which are erased before the module runs. */
const typeKeys = new Set([
    "typeAnnotation",
    "typeArguments",
    "typeParameters",
    "returnType",
    "superTypeArguments",
    "implements",
]);

/** TypeScript nodes that wrap a runtime expression. */
const runtimeTypeScriptNodes = new Set([
    "TSAsExpression",
    "TSSatisfiesExpression",
    "TSNonNullExpression",
    "TSTypeAssertion",
    "TSInstantiationExpression",
]);

const functionTypes = new Set([
    "FunctionDeclaration",
    "FunctionExpression",
    "ArrowFunctionExpression",
]);

const addPatternNames = (pattern: AstNode | undefined, names: Set<string>): void => {
    if (pattern === undefined) return;
    switch (pattern.type) {
        case "Identifier":
            names.add(String(pattern.name));
            return;
        case "ObjectPattern":
            for (const property of children(pattern, "properties")) {
                addPatternNames(
                    child(property, property.type === "RestElement" ? "argument" : "value"),
                    names,
                );
            }
            return;
        case "ArrayPattern":
            for (const element of children(pattern, "elements")) addPatternNames(element, names);
            return;
        case "AssignmentPattern":
            addPatternNames(child(pattern, "left"), names);
            return;
        case "RestElement":
            addPatternNames(child(pattern, "argument"), names);
            return;
        case "TSParameterProperty":
            addPatternNames(child(pattern, "parameter"), names);
    }
};

/** The declaration an `export` statement wraps, or the statement itself. */
export const unwrapExport = (statement: AstNode): AstNode =>
    statement.type === "ExportNamedDeclaration" || statement.type === "ExportDefaultDeclaration"
        ? (child(statement, "declaration") ?? statement)
        : statement;

/** The names a statement declares in its own scope. */
export const declaredNames = (statements: ReadonlyArray<AstNode>): Set<string> => {
    const names = new Set<string>();
    for (const statement of statements.map(unwrapExport)) {
        switch (statement.type) {
            case "VariableDeclaration":
                for (const declarator of children(statement, "declarations")) {
                    addPatternNames(child(declarator, "id"), names);
                }
                break;
            case "ImportDeclaration":
                for (const specifier of children(statement, "specifiers")) {
                    addPatternNames(child(specifier, "local"), names);
                }
                break;
            case "FunctionDeclaration":
            case "ClassDeclaration":
            case "TSEnumDeclaration":
            case "TSModuleDeclaration":
                addPatternNames(child(statement, "id"), names);
        }
    }
    return names;
};

const stringValue = (node: AstNode | undefined): string | undefined => {
    if (node === undefined) return undefined;
    if (runtimeTypeScriptNodes.has(node.type)) return stringValue(child(node, "expression"));
    return node.type === "Literal" && typeof node.value === "string" ? node.value : undefined;
};

class Collector {
    readonly references: Array<Reference> = [];
    readonly dynamicImports: Array<{ specifier: string; start: number }> = [];
    readonly importMetaReads: Array<{ name: string; start: number }> = [];
    readonly scopes = new Map<AstNode, Scope>();

    visit(node: AstNode, scope: Scope): void {
        switch (node.type) {
            case "Identifier":
                return this.reference(node, scope);
            case "UnaryExpression": {
                const argument = child(node, "argument");
                if (node.operator === "typeof" && argument?.type === "Identifier") {
                    return this.reference(argument, scope, { guarded: true });
                }
                break;
            }
            case "CallExpression": {
                const callee = child(node, "callee");
                if (callee?.type !== "Identifier") break;
                const args = children(node, "arguments");
                this.reference(callee, scope, { argument: stringValue(args[0]) });
                for (const argument of args) this.visit(argument, scope);
                return;
            }
            case "MemberExpression":
                return this.visitMember(node, scope);
            case "Property":
            case "MethodDefinition":
            case "PropertyDefinition":
            case "AccessorProperty":
                if (node.computed === true) this.visitChild(node, "key", scope);
                this.visitChild(node, "value", scope);
                for (const decorator of children(node, "decorators")) this.visit(decorator, scope);
                return;
            case "LabeledStatement":
                return this.visitChild(node, "body", scope);
            case "BreakStatement":
            case "ContinueStatement":
            case "MetaProperty":
            case "ImportDeclaration":
            case "ExportAllDeclaration":
                return;
            case "ExportNamedDeclaration":
                this.visitChild(node, "declaration", scope);
                if (child(node, "source") === undefined) {
                    for (const specifier of children(node, "specifiers")) {
                        this.visitChild(specifier, "local", scope);
                    }
                }
                return;
            case "ImportExpression": {
                const specifier = stringValue(child(node, "source"));
                if (specifier !== undefined)
                    this.dynamicImports.push({ specifier, start: node.start });
                break;
            }
            case "VariableDeclarator":
                this.visitPattern(child(node, "id"), scope);
                return this.visitChild(node, "init", scope);
            case "BlockStatement":
            case "StaticBlock": {
                const statements = children(node, "body");
                const inner = newScope(declaredNames(statements), scope);
                this.scopes.set(node, inner);
                for (const statement of statements) this.visit(statement, inner);
                return;
            }
            case "ForStatement":
            case "ForInStatement":
            case "ForOfStatement": {
                const head = child(node, node.type === "ForStatement" ? "init" : "left");
                return this.visitChildren(node, newScope(declaredNames(head ? [head] : []), scope));
            }
            case "CatchClause": {
                const names = new Set<string>();
                addPatternNames(child(node, "param"), names);
                const inner = newScope(names, scope);
                this.visitPattern(child(node, "param"), inner);
                return this.visitChild(node, "body", inner);
            }
            case "SwitchStatement": {
                this.visitChild(node, "discriminant", scope);
                const cases = children(node, "cases");
                const inner = newScope(
                    declaredNames(cases.flatMap(entry => children(entry, "consequent"))),
                    scope,
                );
                for (const entry of cases) this.visitChildren(entry, inner);
                return;
            }
            case "ClassDeclaration":
            case "ClassExpression":
                return this.visitClass(node, scope);
        }
        if (functionTypes.has(node.type)) return this.visitFunction(node, scope);
        if (node.type.startsWith("TS") && !runtimeTypeScriptNodes.has(node.type)) return;
        this.visitChildren(node, scope);
    }

    private reference(
        node: AstNode,
        scope: Scope,
        read: Partial<Pick<Reference, "members" | "guarded" | "argument">> = {},
    ): void {
        const name = String(node.name);
        this.references.push({
            name,
            start: node.start,
            scope: resolve(scope, name),
            members: read.members ?? [],
            guarded: read.guarded ?? false,
            argument: read.argument,
        });
    }

    /** Reads `a.b.c` as one reference to `a` with its static property names. */
    private visitMember(node: AstNode, scope: Scope): void {
        let members: Array<string> = [];
        let base: AstNode | undefined = node;
        while (base?.type === "MemberExpression") {
            const property = child(base, "property");
            if (base.computed === true) {
                if (property !== undefined) this.visit(property, scope);
                members = [];
            } else {
                members.unshift(String(property?.name));
            }
            base = child(base, "object");
        }
        if (base === undefined) return;
        if (base.type === "Identifier") return this.reference(base, scope, { members });
        if (base.type === "MetaProperty" && members[0] !== undefined) {
            this.importMetaReads.push({ name: members[0], start: base.start });
            return;
        }
        this.visit(base, scope);
    }

    private visitFunction(node: AstNode, scope: Scope): void {
        const names = new Set<string>();
        if (node.type === "FunctionExpression") addPatternNames(child(node, "id"), names);
        for (const parameter of children(node, "params")) addPatternNames(parameter, names);
        const body = child(node, "body");
        const statements = body?.type === "BlockStatement" ? children(body, "body") : undefined;
        for (const name of declaredNames(statements ?? [])) names.add(name);
        const inner = newScope(names, scope);
        this.scopes.set(node, inner);
        for (const parameter of children(node, "params")) this.visitPattern(parameter, inner);
        if (statements === undefined) {
            if (body !== undefined) this.visit(body, inner);
        } else {
            for (const statement of statements) this.visit(statement, inner);
        }
    }

    private visitClass(node: AstNode, scope: Scope): void {
        this.visitChild(node, "superClass", scope);
        for (const decorator of children(node, "decorators")) this.visit(decorator, scope);
        const names = new Set<string>();
        if (node.type === "ClassExpression") addPatternNames(child(node, "id"), names);
        this.visitChild(node, "body", names.size === 0 ? scope : newScope(names, scope));
    }

    /** Visits what a binding pattern reads: defaults and computed keys, never the bound names. */
    private visitPattern(pattern: AstNode | undefined, scope: Scope): void {
        if (pattern === undefined) return;
        switch (pattern.type) {
            case "Identifier":
                return;
            case "ObjectPattern":
                for (const property of children(pattern, "properties")) {
                    if (property.type === "RestElement") {
                        this.visitPattern(child(property, "argument"), scope);
                        continue;
                    }
                    if (property.computed === true) this.visitChild(property, "key", scope);
                    this.visitPattern(child(property, "value"), scope);
                }
                return;
            case "ArrayPattern":
                for (const element of children(pattern, "elements"))
                    this.visitPattern(element, scope);
                return;
            case "AssignmentPattern":
                this.visitPattern(child(pattern, "left"), scope);
                return this.visitChild(pattern, "right", scope);
            case "RestElement":
                return this.visitPattern(child(pattern, "argument"), scope);
            case "TSParameterProperty":
                return this.visitPattern(child(pattern, "parameter"), scope);
        }
        this.visit(pattern, scope);
    }

    private visitChild(node: AstNode, key: string, scope: Scope): void {
        const value = child(node, key);
        if (value !== undefined) this.visit(value, scope);
    }

    private visitChildren(node: AstNode, scope: Scope): void {
        for (const [key, value] of Object.entries(node)) {
            if (typeKeys.has(key)) continue;
            if (Array.isArray(value)) {
                for (const item of value) if (isAstNode(item)) this.visit(item, scope);
            } else if (isAstNode(value)) {
                this.visit(value, scope);
            }
        }
    }
}

const newScope = (names: ReadonlySet<string>, parent: Scope | undefined): Scope => ({
    names,
    parent,
});

const resolve = (scope: Scope | undefined, name: string): Scope | undefined => {
    for (let current = scope; current !== undefined; current = current.parent) {
        if (current.names.has(name)) return current;
    }
    return undefined;
};

export const collectReferences = (program: AstNode): ModuleReferences => {
    const collector = new Collector();
    const statements = children(program, "body");
    const moduleScope = newScope(declaredNames(statements), undefined);
    for (const statement of statements) collector.visit(statement, moduleScope);
    return {
        moduleScope,
        references: collector.references.toSorted((a, b) => a.start - b.start),
        dynamicImports: collector.dynamicImports,
        importMetaReads: collector.importMetaReads,
        scopes: collector.scopes,
    };
};
