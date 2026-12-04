/**
 * CS-0002 Part A item 3: a `dual` export either declares data-first and data-last overloads, and
 * the manifest records which is which, or declares exactly one generic signature that serves both
 * forms by the type of its arguments, as some of upstream's do (`Effect.ignore`). Any other shape
 * breaks the contract.
 *
 * `dual(arity, body)` calls `body` when it receives `arity` arguments or more and otherwise
 * returns a function of the data, so an overload is data-first when it takes `arity` arguments and
 * data-last when it takes one fewer and returns a function. One that could be either (through an
 * optional parameter) is data-first when its first parameter is `self`, as upstream names the data.
 *
 * `dual(isDataFirst, body)` decides with a predicate on the arguments. A data-last call returns a
 * function there too, so an overload returning anything else is data-first, and one returning a
 * function is data-last unless its first parameter is `self`.
 *
 * Some exports dispatch on their arguments by hand instead of calling `dual` (upstream's
 * `String.indexOf`), so their declarations are what identifies them: every overload either takes
 * `self` first or returns a function of `self`, with at least one of each. They are recorded like
 * a predicate `dual`.
 */
import type { DualImplementation } from "./implementation.ts";
import type { Signature } from "./shape.ts";

export type Dual =
    | {
          /** Null when a predicate on the arguments picks the form. */
          readonly arity: number | null;
          readonly resolution: "overloads";
          /** Indexes into the export's declared call signatures, in declaration order. */
          readonly dataFirst: ReadonlyArray<number>;
          readonly dataLast: ReadonlyArray<number>;
      }
    | {
          readonly arity: number | null;
          /** One generic signature; the types of the arguments tell the forms apart. */
          readonly resolution: "signature";
      };

export interface ClassifiedDual {
    readonly dual: Dual;
    /** How the declarations break Part A item 3; empty when they keep it. */
    readonly shortfalls: ReadonlyArray<string>;
}

const takes = ({ parameters }: Signature, count: number): boolean => {
    const required = parameters.filter(parameter => !parameter.optional).length;
    const rest = parameters.some(parameter => parameter.rest);
    return required <= count && (rest || count <= parameters.length);
};

/** Whether an overload is data-first; undefined when it is neither form. */
const isDataFirst = (signature: Signature, arity: number | null): boolean | undefined => {
    const takesSelf = signature.parameters[0]?.name === "self";
    if (arity === null) return takesSelf || !signature.returnsFunction;
    const first = takes(signature, arity);
    const last = signature.returnsFunction && takes(signature, arity - 1);
    if (first && last) return takesSelf;
    return first ? true : last ? false : undefined;
};

export const classifyDual = (
    { arity }: DualImplementation,
    signatures: ReadonlyArray<Signature> | undefined,
): ClassifiedDual => {
    if (signatures?.length === 1)
        return { dual: { arity, resolution: "signature" }, shortfalls: [] };
    const dataFirst: Array<number> = [];
    const dataLast: Array<number> = [];
    const dual: Dual = { arity, resolution: "overloads", dataFirst, dataLast };
    if (signatures === undefined) return { dual, shortfalls: ["declares no call signatures"] };
    const shortfalls: Array<string> = [];
    signatures.forEach((signature, index) => {
        const first = isDataFirst(signature, arity);
        if (first === undefined) {
            shortfalls.push(
                `overload ${index} neither takes ${arity} arguments nor takes ${Number(arity) - 1} and returns a function`,
            );
        } else {
            (first ? dataFirst : dataLast).push(index);
        }
    });
    if (dataFirst.length === 0) shortfalls.push("declares no data-first overload");
    if (dataLast.length === 0) shortfalls.push("declares no data-last overload");
    return { dual, shortfalls };
};

/** A hand-dispatched dual's pairing, or undefined when the overloads are not that shape. */
export const handDispatchedDual = (
    signatures: ReadonlyArray<Signature> | undefined,
): Dual | undefined => {
    if (signatures === undefined || signatures.length < 2) return undefined;
    const dataFirst: Array<number> = [];
    const dataLast: Array<number> = [];
    for (const [index, signature] of signatures.entries()) {
        const takesSelf = signature.parameters[0]?.name === "self";
        if (takesSelf === signature.returnsFunctionOfSelf) return undefined;
        (takesSelf ? dataFirst : dataLast).push(index);
    }
    if (dataFirst.length === 0 || dataLast.length === 0) return undefined;
    return { arity: null, resolution: "overloads", dataFirst, dataLast };
};
