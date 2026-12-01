// The getters the sync kernel and SchemaAST build. SchemaGetter.ts (Effect adapter layer)
// re-exports them; it owns every getter that needs the Effect runtime.
import type * as Effect from "../../Effect.ts";
import type * as Option from "../../Option.ts";
import type * as SchemaAST from "../../SchemaAST.ts";
import type { Getter, Passthrough } from "../../SchemaGetter.ts";

import * as Pipeable from "../../Pipeable.ts";
import * as SchemaIssue from "../../SchemaIssue.ts";
import * as InternalParser from "./parser.ts";

/** @internal */
export const makeGetter = <const A extends object>(fields: A): A & Pipeable.Pipeable =>
    Object.assign(Object.create(Pipeable.Prototype), fields);

/** @internal */
export const passthrough: Passthrough = makeGetter({ _tag: "Passthrough" });

/** @internal */
export const transform = <T, E>(f: (e: E) => T): Getter<T, E> =>
    makeGetter({ _tag: "Transform", transform: f });

/** @internal */
export const transformOptional = <T, E>(
    f: (oe: Option.Option<E>) => Option.Option<T>,
): Getter<T, E> => makeGetter({ _tag: "TransformOptional", transform: f });

/** @internal */
export const transformEffect = <T, E, R = never>(
    f: (e: E, options: SchemaAST.ParseOptions) => Effect.Effect<T, SchemaIssue.Issue, R>,
): Getter<T, E, R> => makeGetter({ _tag: "TransformEffect", transform: f });

/** @internal */
export const String = <E>(): Getter<string, E> => transform(globalThis.String);

/** @internal */
export const Number = <E>(): Getter<number, E> => transform(globalThis.Number);

/** @internal */
export const BigInt = <E extends string | number | bigint | boolean>(): Getter<bigint, E> =>
    transformEffect((input, options) => {
        try {
            return InternalParser.effectResult(InternalParser.succeed(globalThis.BigInt(input)));
        } catch {
            return InternalParser.effectResult(
                InternalParser.fail(
                    new SchemaIssue.InvalidValue(
                        { expected: "a value that can be converted to a bigint" },
                        input,
                        options,
                    ),
                ),
            );
        }
    });
