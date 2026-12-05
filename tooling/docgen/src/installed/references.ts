/**
 * The names a declaration refers to: type references, `typeof` queries, `import("…")` types,
 * heritage clauses and computed member names. Type parameters are bound where TypeScript binds
 * them, so a reference to one is not a reference to a declaration of the same name.
 */

/** A referenced name: `A.B.C` as `["A", "B", "C"]`, through `import("specifier")` when given. */
export interface Reference {
    readonly path: ReadonlyArray<string>;
    readonly importSpecifier?: string;
    /** `heritage`: the expression a class extends, such as the base constant tsc emits. */
    readonly kind: "type" | "value" | "heritage";
}

interface Node {
    readonly type: string;
    readonly [field: string]: unknown;
}

const isNode = (value: unknown): value is Node =>
    typeof value === "object" &&
    value !== null &&
    "type" in value &&
    typeof value.type === "string";

const nameOf = (value: unknown): string | undefined =>
    isNode(value) && typeof value.name === "string" ? value.name : undefined;

/** `A.B` as a path; undefined for anything else (`this`, a call). */
const pathOf = (value: unknown): ReadonlyArray<string> | undefined => {
    if (!isNode(value)) return undefined;
    switch (value.type) {
        case "Identifier": {
            const name = nameOf(value);
            return name === undefined ? undefined : [name];
        }
        case "TSQualifiedName": {
            const left = pathOf(value.left);
            const right = nameOf(value.right);
            return left === undefined || right === undefined ? undefined : [...left, right];
        }
        case "MemberExpression": {
            const object = pathOf(value.object);
            const property = nameOf(value.property);
            return value.computed === true || object === undefined || property === undefined
                ? undefined
                : [...object, property];
        }
        default:
            return undefined;
    }
};

const typeParameterNames = (declaration: unknown): ReadonlyArray<string> =>
    isNode(declaration) && Array.isArray(declaration.params)
        ? declaration.params.flatMap(parameter =>
              isNode(parameter) ? [nameOf(parameter.name) ?? ""] : [],
          )
        : [];

/** The names `infer X` binds in a conditional type's `extends` clause. */
const inferNames = (node: unknown, names: Array<string> = []): Array<string> => {
    if (Array.isArray(node)) {
        for (const item of node) inferNames(item, names);
    } else if (isNode(node)) {
        if (node.type === "TSInferType" && isNode(node.typeParameter)) {
            names.push(nameOf(node.typeParameter.name) ?? "");
        }
        for (const [key, value] of Object.entries(node)) {
            if (key !== "parent") inferNames(value, names);
        }
    }
    return names;
};

const bind = (bound: ReadonlySet<string>, names: ReadonlyArray<string>): ReadonlySet<string> =>
    names.length === 0 ? bound : new Set([...bound, ...names]);

/** Calls `visit` with every reference in `node`, a declaration's syntax. */
export const references = (node: unknown, visit: (reference: Reference) => void): void => {
    const refer = (
        path: ReadonlyArray<string> | undefined,
        kind: Reference["kind"],
        bound: ReadonlySet<string>,
    ): void => {
        if (path === undefined || (kind === "type" && bound.has(path[0] ?? ""))) return;
        visit({ path, kind });
    };

    const walkFields = (node: Node, bound: ReadonlySet<string>, skip?: string) => {
        for (const [key, value] of Object.entries(node)) {
            if (key !== "parent" && key !== skip) walk(value, bound);
        }
    };

    const walk = (value: unknown, outer: ReadonlySet<string>): void => {
        if (Array.isArray(value)) {
            for (const item of value) walk(item, outer);
            return;
        }
        if (!isNode(value)) return;
        const bound = bind(outer, typeParameterNames(value.typeParameters));
        switch (value.type) {
            case "TSTypeReference":
                refer(pathOf(value.typeName), "type", bound);
                walk(value.typeArguments, bound);
                return;
            case "TSTypeQuery":
                if (isNode(value.exprName) && value.exprName.type === "TSImportType") {
                    walk(value.exprName, bound);
                } else {
                    refer(pathOf(value.exprName), "value", bound);
                }
                walk(value.typeArguments, bound);
                return;
            case "TSImportType": {
                const source = isNode(value.source) ? value.source.value : undefined;
                if (typeof source === "string") {
                    visit({
                        path: value.qualifier === null ? [] : (pathOf(value.qualifier) ?? []),
                        importSpecifier: source,
                        kind: "type",
                    });
                }
                walk(value.typeArguments, bound);
                return;
            }
            case "TSInterfaceHeritage":
            case "TSClassImplements":
                refer(pathOf(value.expression), "type", bound);
                walk(value.typeArguments, bound);
                return;
            case "ClassDeclaration":
            case "ClassExpression":
                refer(pathOf(value.superClass), "heritage", bound);
                walkFields(value, bound, "superClass");
                return;
            case "TSMappedType": {
                walk(value.constraint, bound);
                const withKey = bind(bound, [nameOf(value.key) ?? ""]);
                walk(value.nameType, withKey);
                walk(value.typeAnnotation, withKey);
                return;
            }
            case "TSConditionalType": {
                const withInfers = bind(bound, inferNames(value.extendsType));
                walk(value.checkType, bound);
                walk(value.extendsType, withInfers);
                walk(value.trueType, withInfers);
                walk(value.falseType, bound);
                return;
            }
        }
        if (value.computed === true && "key" in value) refer(pathOf(value.key), "value", bound);
        walkFields(value, bound);
    };

    walk(node, new Set());
};
