// The transformations the sync kernel and SchemaAST build. SchemaTransformation.ts (Effect adapter
// layer) re-exports them; it owns every transformation that needs the Effect runtime.
import type { Getter } from "../../SchemaGetter.ts";
import type { Transformation as TransformationI } from "../../SchemaTransformation.ts";

import * as Pipeable from "../../Pipeable.ts";
import * as InternalGetter from "./getter.ts";

/** @internal */
export const TypeId = "~effect/SchemaTransformation/Transformation";

/** @internal */
export const Transformation: new <T, E, RD = never, RE = never>(
    decode: Getter<T, E, RD>,
    encode: Getter<E, T, RE>,
) => TransformationI<T, E, RD, RE> = class<in out T, in out E, RD = never, RE = never>
    extends Pipeable.Class
{
    readonly [TypeId] = TypeId;
    readonly _tag = "Transformation";
    readonly decode: Getter<T, E, RD>;
    readonly encode: Getter<E, T, RE>;

    constructor(decode: Getter<T, E, RD>, encode: Getter<E, T, RE>) {
        super();
        this.decode = decode;
        this.encode = encode;
    }
    flip(): TransformationI<E, T, RE, RD> {
        return new Transformation(this.encode, this.decode);
    }
};

/** @internal */
export const passthrough: TransformationI<any, any> = new Transformation(
    InternalGetter.passthrough,
    InternalGetter.passthrough,
);

/** @internal */
export const numberFromString = new Transformation(
    InternalGetter.Number(),
    InternalGetter.transform((n: number) => (Object.is(n, -0) ? "-0" : globalThis.String(n))),
);

/** @internal */
export const bigintFromString = new Transformation(
    InternalGetter.BigInt(),
    InternalGetter.String(),
);
