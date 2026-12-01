/**
 * Which exports are implemented with `Function.dual`, read from the sources through the
 * re-assignments upstream uses (`export const map: { … } = internal.map`, where internal/effect.ts
 * declares `map = dual(2, …)`).
 */
import type { Expression } from "oxc-parser";

import type { Declared, Program, Resolved } from "./program.ts";
import type { Scope, SourceModule } from "./source.ts";

/** `dual(arity, body)`; `arity` is null for `dual(isDataFirst, body)`. */
export interface DualImplementation {
    readonly arity: number | null;
}

interface Context {
    readonly module: SourceModule;
    readonly scope: Scope;
}

const unwrap = (expression: Expression): Expression => {
    switch (expression.type) {
        case "ParenthesizedExpression":
        case "TSNonNullExpression":
        case "TSSatisfiesExpression":
        case "TSAsExpression":
        case "TSTypeAssertion":
            return unwrap(expression.expression);
        default:
            return expression;
    }
};

const isDual = (resolved: Resolved | undefined): boolean =>
    resolved?.kind === "declared" &&
    resolved.module.path === "Function.ts" &&
    resolved.declarations.some(
        ({ node }) =>
            node.type === "VariableDeclarator" &&
            node.id.type === "Identifier" &&
            node.id.name === "dual",
    );

const initializerOf = ({ declarations }: Declared): Expression | undefined => {
    for (const { node } of declarations) {
        if (node.type === "VariableDeclarator" && node.init !== null) return node.init;
    }
    return undefined;
};

/** The `dual` implementing a declared value of the sources, if one does. */
export type DualFinder = (declared: Declared) => DualImplementation | undefined;

export const createDualFinder = (program: Program): DualFinder => {
    const resolveValue = (context: Context, expression: Expression): Resolved | undefined => {
        if (expression.type === "Identifier") {
            return program.lookup(context.module, context.scope, expression.name);
        }
        if (expression.type !== "MemberExpression" || expression.computed) return undefined;
        if (expression.property.type !== "Identifier") return undefined;
        const object = resolveValue(context, unwrap(expression.object));
        return program.member(object, expression.property.name);
    };

    const dualOf = (
        context: Context,
        expression: Expression,
        seen: Set<Expression>,
    ): DualImplementation | undefined => {
        const value = unwrap(expression);
        if (seen.has(value)) return undefined;
        seen.add(value);
        if (value.type === "CallExpression") {
            if (!isDual(resolveValue(context, unwrap(value.callee)))) return undefined;
            const [arity] = value.arguments;
            const isNumber = arity?.type === "Literal" && typeof arity.value === "number";
            return { arity: isNumber ? Number(arity.value) : null };
        }
        const resolved = resolveValue(context, value);
        if (resolved?.kind !== "declared") return undefined;
        const initializer = initializerOf(resolved);
        if (initializer === undefined) return undefined;
        return dualOf({ module: resolved.module, scope: resolved.scope }, initializer, seen);
    };

    return declared => {
        const initializer = initializerOf(declared);
        if (initializer === undefined) return undefined;
        return dualOf({ module: declared.module, scope: declared.scope }, initializer, new Set());
    };
};
