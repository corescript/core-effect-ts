import { assert as chai } from "vitest";

/**
 * The assertions `utils.ts` reports through.
 *
 * Under Node they are `node:assert`'s own, reached through `process.getBuiltinModule` at call time
 * rather than imported, so a failure is Node's `AssertionError` with its diff, exactly as with
 * `@effect/vitest`. Hosts without Node's built-in modules (a browser, `workerd` without Node
 * compatibility) get Vitest's Chai assertions of the same names.
 *
 * @internal
 */
export interface HostAssert {
    readonly fail: (message: string) => never;
    readonly deepStrictEqual: (actual: unknown, expected: unknown, message?: string) => void;
    readonly notDeepStrictEqual: (actual: unknown, expected: unknown, message?: string) => void;
    readonly strictEqual: (actual: unknown, expected: unknown, message?: string) => void;
    readonly doesNotThrow: (thunk: () => void, message?: string) => void;
}

const chaiAssert: HostAssert = {
    fail: message => chai.fail(message),
    deepStrictEqual: (actual, expected, message) => chai.deepStrictEqual(actual, expected, message),
    notDeepStrictEqual: (actual, expected, message) => chai.notDeepEqual(actual, expected, message),
    strictEqual: (actual, expected, message) => chai.strictEqual(actual, expected, message),
    doesNotThrow: (thunk, message) => chai.doesNotThrow(thunk, message),
};

/** @internal */
export const hostAssert = (): HostAssert => {
    const host: object = globalThis;
    if (!("process" in host)) {
        return chaiAssert;
    }
    const process = host.process;
    if (
        typeof process !== "object" ||
        process === null ||
        !("getBuiltinModule" in process) ||
        typeof process.getBuiltinModule !== "function"
    ) {
        return chaiAssert;
    }
    // `node:assert` exports exactly these functions on every Node line that has
    // `process.getBuiltinModule` (22.3 and later).
    return process.getBuiltinModule("node:assert") as HostAssert;
};
