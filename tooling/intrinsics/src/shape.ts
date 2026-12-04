/**
 * What a declared name is, read from the emitted declaration file a native backend binds to: a
 * class, a callable value with its call signatures in declaration order, another value, a type or
 * a namespace. Type references and `typeof` queries are followed across modules; a value whose
 * type cannot be followed to call or construct signatures is a `value`.
 */
import type {
    Function,
    ParamPattern,
    TSCallSignatureDeclaration,
    TSConstructSignatureDeclaration,
    TSConstructorType,
    TSFunctionType,
    TSSignature,
    TSType,
    TSTypeName,
    TSTypeQuery,
} from "oxc-parser";

import type { Declared, Program, Resolved } from "./program.ts";
import type { Declaration, Scope, SourceModule } from "./source.ts";

export interface Parameter {
    /** Undefined for a destructured parameter. */
    readonly name: string | undefined;
    readonly optional: boolean;
    readonly rest: boolean;
}

export interface Signature {
    /** Without a `this` parameter. */
    readonly parameters: ReadonlyArray<Parameter>;
    /** Whether the return type is callable, as a data-last overload's is. */
    readonly returnsFunction: boolean;
    /** Whether the return type is callable with `self`, upstream's name for the data, first. */
    readonly returnsFunctionOfSelf: boolean;
}

export type ValueShape =
    | { readonly kind: "function"; readonly signatures: ReadonlyArray<Signature> }
    | { readonly kind: "class" }
    | { readonly kind: "value" };

export interface Shape {
    /** The value meaning, if the name has one. */
    readonly value: ValueShape | undefined;
    /** Whether the name declares an interface or a type alias. */
    readonly declaresType: boolean;
    /** The members of each namespace the name declares. */
    readonly namespaces: ReadonlyArray<Scope>;
}

export interface Shapes {
    readonly shapeOf: (declared: Declared) => Shape;
}

interface Context {
    readonly module: SourceModule;
    readonly scope: Scope;
}

interface TypeShape {
    readonly signatures: ReadonlyArray<Signature>;
    readonly constructible: boolean;
}

const noShape: TypeShape = { signatures: [], constructible: false };

const parameterOf = (parameter: ParamPattern): Parameter => {
    switch (parameter.type) {
        case "RestElement": {
            const { argument } = parameter;
            return {
                name: argument.type === "Identifier" ? argument.name : undefined,
                optional: true,
                rest: true,
            };
        }
        case "AssignmentPattern": {
            const { left } = parameter;
            return {
                name: left.type === "Identifier" ? left.name : undefined,
                optional: true,
                rest: false,
            };
        }
        case "Identifier":
            // oxc types a parameter's `optional` as false, but a signature's `x?: T` sets it.
            return { name: parameter.name, optional: Boolean(parameter.optional), rest: false };
        default:
            return { name: undefined, optional: false, rest: false };
    }
};

/** `new (_: never)`, which upstream declares on `Context.Reference` and no call can satisfy. */
const isConstructible = ({
    params,
}: TSConstructSignatureDeclaration | TSConstructorType): boolean => {
    const [only, ...others] = params;
    const type = only?.type === "Identifier" ? only.typeAnnotation?.typeAnnotation : undefined;
    return others.length > 0 || type?.type !== "TSNeverKeyword";
};

export const createShapes = (program: Program): Shapes => {
    const resolveTypeName = (context: Context, name: TSTypeName): Resolved | undefined => {
        if (name.type === "Identifier") {
            return program.lookup(context.module, context.scope, name.name);
        }
        if (name.type !== "TSQualifiedName") return undefined;
        return program.member(resolveTypeName(context, name.left), name.right.name);
    };

    const signatureOf = (
        context: Context,
        node: TSFunctionType | TSCallSignatureDeclaration | Function,
        seen: Set<object>,
    ): Signature => {
        const returnType = node.returnType?.typeAnnotation;
        const returned =
            returnType === undefined ? [] : typeShape(context, returnType, seen).signatures;
        return {
            parameters: node.params.map(parameterOf).filter(parameter => parameter.name !== "this"),
            returnsFunction: returned.length > 0,
            returnsFunctionOfSelf: returned.some(
                signature => signature.parameters[0]?.name === "self",
            ),
        };
    };

    const membersShape = (
        context: Context,
        members: ReadonlyArray<TSSignature>,
        seen: Set<object>,
    ): TypeShape => ({
        signatures: members.flatMap(member =>
            member.type === "TSCallSignatureDeclaration"
                ? [signatureOf(context, member, seen)]
                : [],
        ),
        constructible: members.some(
            member => member.type === "TSConstructSignatureDeclaration" && isConstructible(member),
        ),
    });

    const typeShape = (context: Context, type: TSType, seen: Set<object>): TypeShape => {
        if (seen.has(type)) return noShape;
        seen.add(type);
        switch (type.type) {
            case "TSFunctionType":
                return { signatures: [signatureOf(context, type, seen)], constructible: false };
            case "TSConstructorType":
                return { signatures: [], constructible: isConstructible(type) };
            case "TSTypeLiteral":
                return membersShape(context, type.members, seen);
            case "TSParenthesizedType":
                return typeShape(context, type.typeAnnotation, seen);
            case "TSIntersectionType": {
                const parts = type.types.map(part => typeShape(context, part, seen));
                return {
                    signatures: parts.flatMap(part => part.signatures),
                    constructible: parts.some(part => part.constructible),
                };
            }
            case "TSTypeReference":
                return referencedShape(resolveTypeName(context, type.typeName), seen);
            case "TSTypeQuery":
                return queriedShape(context, type, seen);
            default:
                return noShape;
        }
    };

    const referencedShape = (resolved: Resolved | undefined, seen: Set<object>): TypeShape => {
        if (resolved?.kind !== "declared") return noShape;
        const context = { module: resolved.module, scope: resolved.scope };
        for (const { node } of resolved.declarations) {
            if (node.type === "TSTypeAliasDeclaration") {
                return typeShape(context, node.typeAnnotation, seen);
            }
            if (node.type === "TSInterfaceDeclaration") {
                return membersShape(context, node.body.body, seen);
            }
        }
        return noShape;
    };

    const queriedShape = (context: Context, query: TSTypeQuery, seen: Set<object>): TypeShape => {
        if (query.exprName.type === "TSImportType") return noShape;
        const resolved = resolveTypeName(context, query.exprName);
        const value =
            resolved?.kind === "declared"
                ? valueShape(resolved.module, resolved.scope, resolved.declarations, seen)
                : undefined;
        if (value?.kind === "function")
            return { signatures: value.signatures, constructible: false };
        return { signatures: [], constructible: value?.kind === "class" };
    };

    const valueShape = (
        module: SourceModule,
        scope: Scope,
        declarations: ReadonlyArray<Declaration>,
        seen: Set<object>,
    ): ValueShape | undefined => {
        const context = { module, scope };
        const functions: Array<Function> = [];
        for (const { node } of declarations) {
            switch (node.type) {
                case "ClassDeclaration":
                    return { kind: "class" };
                case "TSEnumDeclaration":
                    return { kind: "value" };
                case "VariableDeclarator": {
                    const annotation =
                        node.id.type === "Identifier"
                            ? node.id.typeAnnotation?.typeAnnotation
                            : undefined;
                    if (annotation === undefined) return { kind: "value" };
                    const shape = typeShape(context, annotation, seen);
                    if (shape.signatures.length > 0) {
                        return { kind: "function", signatures: shape.signatures };
                    }
                    return shape.constructible ? { kind: "class" } : { kind: "value" };
                }
                case "FunctionDeclaration":
                case "TSDeclareFunction":
                    functions.push(node);
                    break;
                default:
                    break;
            }
        }
        if (functions.length === 0) return undefined;
        // Overloads hide the implementation's signature.
        const overloads = functions.filter(node => node.body === null);
        const declared = overloads.length > 0 ? overloads : functions;
        return {
            kind: "function",
            signatures: declared.map(node => signatureOf(context, node, seen)),
        };
    };

    return {
        shapeOf: ({ module, scope, declarations }) => ({
            value: valueShape(module, scope, declarations, new Set()),
            declaresType: declarations.some(
                ({ node }) =>
                    node.type === "TSInterfaceDeclaration" ||
                    node.type === "TSTypeAliasDeclaration",
            ),
            namespaces: declarations.flatMap(({ members }) =>
                members === undefined ? [] : [members],
            ),
        }),
    };
};
