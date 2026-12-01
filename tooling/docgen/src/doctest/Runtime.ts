/**
 * What the generated modules import at run time: the test registration and the `// =>` assertion.
 * Ported from `@effect/doctest` 4.1.7 (`packages/tools/doctest/src/Runtime.ts`, MIT; see
 * THIRD_PARTY_NOTICES.md).
 */
import * as Equal from "@corescript/std/Equal";
import * as assert from "node:assert";
import { test as vitest } from "vitest";

/** Asserts that two values are equal with Effect's `Equal.equals`. */
export const assertEquals = <A>(actual: A, expected: A): void => {
    if (!Equal.equals(actual, expected)) {
        assert.deepStrictEqual(actual, expected);
        assert.fail("Expected values to be Equal.equals");
    }
};

/** Registers a documentation snippet as a test. */
export const test = (name: string, run: () => unknown): void => {
    vitest(name, run);
};

/** Registers a documentation snippet that does not run, with the reason in its name. */
export const skip = (name: string, reason: string): void => {
    vitest.skip(`${name} (${reason})`, () => undefined);
};
