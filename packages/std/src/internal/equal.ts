// Shared state and helpers for `Equal.ts` and `Hash.ts`.

// JavaScriptCore (Bun, Safari) stamps the construction site onto every Error as
// non-enumerable own properties. Like `stack`, they describe where the error was
// created, not what it is.
const errorSiteKeys = ["line", "column", "sourceURL", "originalLine", "originalColumn"];

const ownKeys = (obj: object): Array<PropertyKey> => {
    const names = Object.getOwnPropertyNames(obj);
    const syms = Object.getOwnPropertySymbols(obj);
    return syms.length > 0 ? [...names, ...syms] : names;
};

/** @internal */
export const getAllObjectKeys = (obj: object): Array<PropertyKey> | Set<PropertyKey> => {
    const own = ownKeys(obj);
    const proto = Object.getPrototypeOf(obj);
    if (proto === Object.prototype || proto === null) return own;
    const keys = new Set<PropertyKey>(own);

    if (obj instanceof Error) {
        keys.delete("stack");
        for (const key of errorSiteKeys) {
            if (!Object.prototype.propertyIsEnumerable.call(obj, key)) keys.delete(key);
        }
    }

    let current = proto;
    while (current !== null && current !== Object.prototype) {
        for (const key of ownKeys(current)) keys.add(key);
        current = Object.getPrototypeOf(current);
    }
    if (typeof obj.constructor === "function" && proto === obj.constructor.prototype) {
        keys.delete("constructor");
    }

    return keys;
};

/** @internal */
export const byReferenceInstances = new WeakSet<object>();

/** @internal */
export const objectKind = (u: object): number =>
    Array.isArray(u)
        ? 5
        : ArrayBuffer.isView(u)
          ? u instanceof DataView
              ? 7
              : 6
          : Object.getPrototypeOf(u) === Object.prototype
            ? 0
            : u instanceof Date
              ? 1
              : u instanceof RegExp
                ? 2
                : u instanceof Map
                  ? 3
                  : u instanceof Set
                    ? 4
                    : u instanceof ArrayBuffer
                      ? 8
                      : typeof SharedArrayBuffer !== "undefined" && u instanceof SharedArrayBuffer
                        ? 9
                        : 0;

/**
 * Returns `undefined` for detached buffers, which can no longer be read.
 *
 * @internal
 */
export const toBytes = (u: ArrayBufferLike | DataView, kind: number): Uint8Array | undefined => {
    try {
        return kind === 7
            ? new Uint8Array(
                  (u as DataView).buffer,
                  (u as DataView).byteOffset,
                  (u as DataView).byteLength,
              )
            : new Uint8Array(u as ArrayBufferLike);
    } catch {
        return undefined;
    }
};

/**
 * Back-edge count used to avoid caching entry-point-dependent hashes and
 * comparisons.
 *
 * @internal
 */
export let backEdges = 0;

/** @internal */
export const addBackEdge = (): void => {
    backEdges++;
};

/** @internal */
export const hashCache = new WeakMap<object, number>();

// The protocols every data type implements on its prototype. `Equal.symbol` and `Hash.symbol`
// state the same keys; these copies let a data type implement them without loading either module.

/** @internal */
export const equalSymbol = "~effect/Equal";

/** @internal */
export const hashSymbol = "~effect/Hash";

// A data type's protocol methods compare and hash its nested values structurally. That structural
// equality and hashing live in Equal.ts and Hash.ts, which install them here when they load, so a
// program that never compares or hashes carries neither (CS-0002 DEV-002). Every caller of a
// protocol method (Equal.equals, Hash.hash, HashMap, HashSet, Data, the runtime) loads them first,
// except the runtime's own cause combination, which reads these slots (CS-0002 DEV-006).
/** @internal */
export let installedEquals: ((self: unknown, that: unknown) => boolean) | undefined;

/** The functions of `Hash.ts` that data types hash with. @internal */
export interface Hashing {
    readonly hash: (self: unknown) => number;
    readonly combine: (self: number, b: number) => number;
    readonly string: (str: string) => number;
    readonly optimize: (n: number) => number;
    readonly array: <A>(arr: Iterable<A>) => number;
    readonly structureKeys: (o: object, keys: Iterable<PropertyKey>) => number;
}

/** @internal */
export let installedHashing: Hashing | undefined;

/** @internal */
export const installEquals = (equals: (self: unknown, that: unknown) => boolean): void => {
    installedEquals = equals;
};

/** @internal */
export const installHash = (hashing: Hashing): void => {
    installedHashing = hashing;
};

const notLoaded = (module: "Equal" | "Hash"): never => {
    throw new Error(`Import "@corescript/std/${module}" to call this protocol method`);
};

// Every hashing helper below is Hash.ts's, so a data type's hash method throws
// when Hash is not loaded instead of carrying the helpers (CS-0002 DEV-002).
const hashing = (): Hashing => installedHashing ?? notLoaded("Hash");

/** Structural equality, as `Equal.equals`. @internal */
export const equals = (self: unknown, that: unknown): boolean =>
    (installedEquals ?? notLoaded("Equal"))(self, that);

/** `Hash.hash`. @internal */
export const hash = (self: unknown): number => hashing().hash(self);

/** Data-first `Hash.combine`. @internal */
export const combine = (self: number, b: number): number => hashing().combine(self, b);

/** `Hash.string`. @internal */
export const hashString = (str: string): number => hashing().string(str);

/** `Hash.optimize`. @internal */
export const optimize = (n: number): number => hashing().optimize(n);

/** `Hash.array`. @internal */
export const hashArray = <A>(arr: Iterable<A>): number => hashing().array(arr);

/** `Hash.structureKeys`. @internal */
export const hashStructureKeys = (o: object, keys: Iterable<PropertyKey>): number =>
    hashing().structureKeys(o, keys);
