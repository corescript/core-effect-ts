/**
 * Host-neutral assertions for the testing modules.
 *
 * On Node the assertions delegate to `node:assert`, reached through `process.getBuiltinModule` at
 * call time rather than imported, so failures are Node's own `AssertionError` exactly as upstream
 * reports them. Hosts without it (browsers, Workers without Node compatibility) get an
 * `AssertionError` of the same shape and a structural `deepStrictEqual` with Node's semantics for
 * the values schemas produce: primitives by `Object.is`, then prototypes, own enumerable keys and
 * symbols, and the contents of arrays, `Map`, `Set`, `Date`, `RegExp` and typed arrays.
 *
 * @internal
 */

interface NodeAssert {
    readonly deepStrictEqual: (actual: unknown, expected: unknown, message?: string) => void;
    readonly fail: (message: string) => never;
}

const nodeAssert = (): NodeAssert | undefined => {
    const host: object = globalThis;
    if (!("process" in host)) {
        return undefined;
    }
    const process = host.process;
    if (
        typeof process !== "object" ||
        process === null ||
        !("getBuiltinModule" in process) ||
        typeof process.getBuiltinModule !== "function"
    ) {
        return undefined;
    }
    // `node:assert` exports exactly these functions on every Node line that has
    // `process.getBuiltinModule` (22.3 and later).
    return process.getBuiltinModule("node:assert") as NodeAssert;
};

/** @internal */
export class AssertionError extends Error {
    override readonly name = "AssertionError";
    readonly code = "ERR_ASSERTION";
    readonly actual: unknown;
    readonly expected: unknown;
    readonly operator: string;

    constructor(options: {
        readonly message: string;
        readonly actual?: unknown;
        readonly expected?: unknown;
        readonly operator: string;
    }) {
        super(options.message);
        this.actual = options.actual;
        this.expected = options.expected;
        this.operator = options.operator;
    }
}

/** @internal */
export const fail = (message: string): never => {
    const node = nodeAssert();
    if (node !== undefined) {
        return node.fail(message);
    }
    throw new AssertionError({ message, operator: "fail" });
};

/** @internal */
export const deepStrictEqual = (actual: unknown, expected: unknown): void => {
    const node = nodeAssert();
    if (node !== undefined) {
        node.deepStrictEqual(actual, expected);
        return;
    }
    if (!isDeepStrictEqual(actual, expected, new Map())) {
        throw new AssertionError({
            message: "Expected values to be strictly deep-equal",
            actual,
            expected,
            operator: "deepStrictEqual",
        });
    }
};

const isDeepStrictEqual = (
    actual: unknown,
    expected: unknown,
    visited: Map<object, object>,
): boolean => {
    if (Object.is(actual, expected)) {
        return true;
    }
    if (
        typeof actual !== "object" ||
        typeof expected !== "object" ||
        actual === null ||
        expected === null
    ) {
        return false;
    }
    if (Object.getPrototypeOf(actual) !== Object.getPrototypeOf(expected)) {
        return false;
    }
    if (visited.get(actual) === expected) {
        return true;
    }
    visited.set(actual, expected);
    return (
        hasEqualContents(actual, expected, visited) && hasEqualOwnKeys(actual, expected, visited)
    );
};

const hasEqualContents = (
    actual: object,
    expected: object,
    visited: Map<object, object>,
): boolean => {
    if (actual instanceof Date) {
        return Object.is(actual.getTime(), (expected as Date).getTime());
    }
    if (actual instanceof RegExp) {
        return (
            String(actual) === String(expected as RegExp) &&
            actual.lastIndex === (expected as RegExp).lastIndex
        );
    }
    if (ArrayBuffer.isView(actual)) {
        const left = new Uint8Array(actual.buffer, actual.byteOffset, actual.byteLength);
        const right = expected as ArrayBufferView;
        const other = new Uint8Array(right.buffer, right.byteOffset, right.byteLength);
        return left.length === other.length && left.every((byte, index) => byte === other[index]);
    }
    if (actual instanceof Map) {
        const other = expected as Map<unknown, unknown>;
        return (
            actual.size === other.size &&
            matchEach([...actual], [...other], ([key, value], [otherKey, otherValue]) => {
                const attempt = new Map(visited);
                return (
                    isDeepStrictEqual(key, otherKey, attempt) &&
                    isDeepStrictEqual(value, otherValue, attempt)
                );
            })
        );
    }
    if (actual instanceof Set) {
        const other = expected as Set<unknown>;
        return (
            actual.size === other.size &&
            matchEach([...actual], [...other], (value, otherValue) =>
                isDeepStrictEqual(value, otherValue, new Map(visited)),
            )
        );
    }
    if (actual instanceof Error) {
        const other = expected as Error;
        return actual.name === other.name && actual.message === other.message;
    }
    return true;
};

const hasEqualOwnKeys = (
    actual: object,
    expected: object,
    visited: Map<object, object>,
): boolean => {
    const actualKeys = ownEnumerableKeys(actual);
    const expectedKeys = ownEnumerableKeys(expected);
    if (actualKeys.length !== expectedKeys.length) {
        return false;
    }
    const left = actual as Record<PropertyKey, unknown>;
    const right = expected as Record<PropertyKey, unknown>;
    return actualKeys.every(
        key =>
            Object.prototype.propertyIsEnumerable.call(expected, key) &&
            isDeepStrictEqual(left[key], right[key], visited),
    );
};

// As Node's deepStrictEqual, Map keys and Set members match one to one by deep equality, so
// `new Set([{ a: 1 }])` equals another `new Set([{ a: 1 }])`. A failed attempt may have recorded
// pairs as visited, so each attempt starts from a copy.
const matchEach = <A>(
    actual: ReadonlyArray<A>,
    expected: ReadonlyArray<A>,
    isMatch: (actual: A, expected: A) => boolean,
): boolean => {
    const unmatched = [...expected];
    return actual.every(item => {
        const index = unmatched.findIndex(candidate => isMatch(item, candidate));
        if (index === -1) {
            return false;
        }
        unmatched.splice(index, 1);
        return true;
    });
};

const ownEnumerableKeys = (value: object): Array<PropertyKey> => [
    ...Object.keys(value),
    ...Object.getOwnPropertySymbols(value).filter(symbol =>
        Object.prototype.propertyIsEnumerable.call(value, symbol),
    ),
];
