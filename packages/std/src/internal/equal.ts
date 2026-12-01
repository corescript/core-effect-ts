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

// 32-bit MurmurHash3 finalizer.
/** @internal */
export const mix = (h: number): number => {
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    return h ^ (h >>> 16);
};

/**
 * Data-first `Hash.combine` used by `Hash.ts` and runtime data types so
 * hashing does not pull in `Function.dual`.
 *
 * @internal
 */
export const combine = (self: number, b: number): number =>
    mix(Math.imul(self, 0x9e3779b1) + Math.imul(b, 0x85ebca6b));

/** @internal */
export const optimize = (n: number): number => (n & 0xbfffffff) | ((n >>> 1) & 0x40000000);

/** @internal */
export const hashString = (str: string): number => {
    let h = 5381,
        i = str.length;
    while (i) {
        h = (h * 33) ^ str.charCodeAt(--i);
    }
    return optimize(h);
};

const float64 = new DataView(new ArrayBuffer(8));

/** @internal */
export const hashNumber = (n: number): number => {
    const h = n | 0;
    if (h === n) {
        return optimize(h);
    }
    float64.setFloat64(0, n !== n ? NaN : n);
    return optimize(combine(float64.getInt32(0), float64.getInt32(4)));
};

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
/** @internal */
export let installedHash: ((self: unknown) => number) | undefined;

/** @internal */
export const installEquals = (equals: (self: unknown, that: unknown) => boolean): void => {
    installedEquals = equals;
};

/** @internal */
export const installHash = (hash: (self: unknown) => number): void => {
    installedHash = hash;
};

const notLoaded = (module: "Equal" | "Hash"): never => {
    throw new Error(
        `A protocol method needs ${module}, which this program never loaded. Call it through ${module}.${module === "Equal" ? "equals" : "hash"} from "@corescript/std/${module}" instead of by its key.`,
    );
};

/** Structural equality, as `Equal.equals`. @internal */
export const equals = (self: unknown, that: unknown): boolean =>
    (installedEquals ?? notLoaded("Equal"))(self, that);

/** Structural hashing, as `Hash.hash`. @internal */
export const hash = (self: unknown): number => (installedHash ?? notLoaded("Hash"))(self);

/** `Hash.array`. @internal */
export const hashArray = <A>(arr: Iterable<A>): number => {
    let h = 6151;
    for (const element of arr) {
        h = combine(h, hash(element));
    }
    return optimize(h);
};

/** @internal */
export const hashUnordered = <A>(seed: number, iter: Iterable<A>, f: (el: A) => number): number => {
    let h = seed;
    for (const element of iter) {
        h ^= f(element);
    }
    return optimize(h);
};

/** `Hash.structureKeys`. @internal */
export const hashStructureKeys = (o: object, keys: Iterable<PropertyKey>): number =>
    hashUnordered(12289, keys, key =>
        combine(hash(key), hash((o as Record<PropertyKey, unknown>)[key])),
    );
