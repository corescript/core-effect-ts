import type { BrowserConfigOptions } from "vitest/node";

import { playwright } from "@vitest/browser-playwright";
import { isBuiltin } from "node:module";
import { fileURLToPath } from "node:url";

import { selectOracleTests } from "./oracleSelection.ts";
import { type IsUnavailable, TestSelection } from "./selection.ts";

/** Headless Chromium through Playwright. A fresh value each time: Vitest names its instances in place. */
export const chromium = (): BrowserConfigOptions => ({
    enabled: true,
    provider: playwright(),
    headless: true,
    instances: [{ browser: "chromium" }],
    screenshotFailures: false,
});

/**
 * Node built-ins the browser run provides. Upstream's shared assertion helper, test/utils/assert.ts,
 * sends most of the suite's assertions through Node's `assert`, which @jspm/core builds for
 * browsers from commonjs-assert, a port of Node's own module and its comparison algorithms; its
 * `process` is a module of its own, so nothing under test sees a Node global. The `effect` target's
 * own effect/testing/TestSchema and @effect/vitest import it too; the projection imports no
 * `node:*` module.
 */
export const browserBuiltins: Record<string, string> = {
    "node:assert": "@jspm/core/nodelibs/assert",
    "node:assert/strict": "@jspm/core/nodelibs/assert/strict",
};

/** Globals only Node, or CommonJS under Node, defines. */
const nodeGlobals: Record<string, true> = {
    process: true,
    Buffer: true,
    global: true,
    require: true,
    module: true,
    exports: true,
    __dirname: true,
    __filename: true,
    setImmediate: true,
    clearImmediate: true,
};

/**
 * `vi` utilities that work only under Vitest's Node runner. Browser mode loads native ES modules,
 * which it cannot evaluate a second time (vitest-dev/vitest#7712, #10636), and `vi.stubEnv` changes
 * `process.env` only where Node defines it.
 */
const nodeRunnerUtilities: Record<string, true> = { resetModules: true, stubEnv: true };

/** A package, which the browser run serves to test code that `require`s it (`browserHarness.ts`). */
export const isPackage = (specifier: string): boolean =>
    !isBuiltin(specifier) && !specifier.startsWith(".") && !specifier.startsWith("/");

export const isUnavailableInBrowsers: IsUnavailable = facility => {
    switch (facility.kind) {
        case "module":
            if (isBuiltin(facility.specifier))
                return browserBuiltins[facility.specifier] === undefined;
            return (
                (facility.specifier === "vitest" || facility.specifier === "@effect/vitest") &&
                (facility.name === "vi" || facility.name === "vitest") &&
                nodeRunnerUtilities[facility.members[0] ?? ""] === true
            );
        case "global":
            if (facility.name === "require" && facility.members.length === 0) {
                return facility.argument === undefined || !isPackage(facility.argument);
            }
            return nodeGlobals[facility.name] === true;
        case "import.meta":
            return facility.name === "dirname" || facility.name === "filename";
    }
};

const stackUrl =
    "Chromium names each frame's module by the URL Vitest's browser mode serves it at, `<file>.ts?import&browserv=<timestamp>:<line>:<column>`, so the stack never shows `<file>.ts:<line>`.";
const nodeAssertIdentity =
    "DEV-005: on a host without node:assert, TestSchema throws the projection's own AssertionError of the same shape (packages/std/src/internal/assert.ts); this case expects an instance of node:assert's, which the browser run serves from @jspm/core's port.";

/**
 * Tests that pass under Node and fail in Chromium. Most fail on both targets because they assert
 * how Node, V8 under Node, or Vitest's Node runner behaves, which reading the test cannot tell;
 * the rest check what the deviation ledger entry they cite changes on hosts without node:assert.
 * Each was investigated; the reason gives the evidence. Names follow `runtime.skipped` in
 * `manifest.ts`.
 */
export const browserSkipped = [
    [
        "packages/effect/test/Scheduler.test.ts",
        "Scheduler > runSyncExit does not schedule timers after yielding",
        "Spies on globalThis.setImmediate, which only Node defines; in Chromium vi.spyOn throws `can only spy on a function. Received undefined`. The browser path is the file's own `without setImmediate (browsers)` describe.",
    ],
    [
        "packages/effect/test/Scheduler.test.ts",
        "Scheduler > MixedScheduler falls back to a microtask when timers cannot be set",
        "Spies on globalThis.setImmediate, which only Node defines; in Chromium vi.spyOn throws `can only spy on a function. Received undefined`.",
    ],
    [
        "packages/effect/test/schema/Schema.test.ts",
        "Schema > SchemaError > does not capture stack frames",
        'Expects `error.stack` to be "SchemaError: Expected string" for an error built with Error.stackTraceLimit at 0 and its message from a getter. Node 26\'s V8 formats that stack with the message and Chromium\'s does not: a plain class doing the same yields "SchemaError" in Chromium 159 and "SchemaError: Expected string" in Node 26, with no Effect code involved.',
    ],
    ["packages/effect/test/schema/Schema.test.ts", "Schema > Error > fields argument", stackUrl],
    ["packages/effect/test/schema/Schema.test.ts", "Schema > Error > Struct argument", stackUrl],
    ["packages/effect/test/schema/Schema.test.ts", "Schema > Error > extend", stackUrl],
    [
        "packages/effect/test/schema/Schema.test.ts",
        "Schema > TaggedError > fields argument",
        stackUrl,
    ],
    [
        "packages/effect/test/schema/SchemaAOTCompilerBuild.test.ts",
        "SchemaAOTCompilerBuild > uses decoding as the default operation and ignores non-Schema exports",
        "Builds from `baseUrl: import.meta.url`, a file: URL under Node. In Chromium it is the http: URL the module is served from, which Path.fromFileUrl rejects (`URL must be of scheme file`).",
    ],
    [
        "packages/effect/test/testing/TestSchema.test.ts",
        "TestSchema > decoding Effect assertions > preserves explicit undefined and reports mismatches as defects",
        nodeAssertIdentity,
    ],
    [
        "packages/effect/test/testing/TestSchema.test.ts",
        "TestSchema > decoding Effect assertions > preserves Promise assertion errors and explicit undefined",
        nodeAssertIdentity,
    ],
    [
        "packages/effect/test/testing/TestSchema.test.ts",
        "TestSchema > encoding Effect assertions > preserves explicit undefined and reports mismatches as defects",
        nodeAssertIdentity,
    ],
    [
        "packages/effect/test/testing/TestSchema.test.ts",
        "TestSchema > encoding Effect assertions > preserves Promise assertion errors and explicit undefined",
        nodeAssertIdentity,
    ],
    [
        "packages/effect/test/testing/TestSchema.test.ts",
        "TestSchema > make Effect assertions > preserves explicit undefined and reports mismatches as defects",
        nodeAssertIdentity,
    ],
    [
        "packages/effect/test/testing/TestSchema.test.ts",
        "TestSchema > make Effect assertions > preserves Promise assertion errors and explicit undefined",
        nodeAssertIdentity,
    ],
    [
        "packages/effect/test/testing/TestSchema.test.ts",
        "TestSchema > round-trip assertion defects report shrunk inputs and replay",
        nodeAssertIdentity,
    ],
    [
        "packages/vitest/test/index.test.ts",
        "deepStrictEqual fails with the assertion diff when no message is given",
        "DEV-005: on a host without node:assert, @corescript/vitest asserts through Vitest's chai assert (packages/vitest/src/internal/assert.ts), whose message is `expected { a: 1 } to deeply equal { a: 2 }`; this case expects Node's `Expected values to be strictly deep-equal`.",
    ],
    [
        "packages/vitest/test/index.test.ts",
        "notDeepStrictEqual fails with the assertion message when no message is given",
        "DEV-005: on a host without node:assert, @corescript/vitest asserts through Vitest's chai assert (packages/vitest/src/internal/assert.ts), whose message is `expected { a: 1 } to not deeply equal { a: 1 }`; this case expects Node's `not to be strictly deep-equal`.",
    ],
    [
        "adapted/StackCapture.test.ts",
        "stack capture > explicit span capture works at limit zero",
        stackUrl,
    ],
    [
        "adapted/Tracer.test.ts",
        "Tracer > Effect.withSpan > should capture only the span frame for a string failure",
        stackUrl,
    ],
] satisfies ReadonlyArray<readonly [file: string, name: string, reason: string]>;

/**
 * Tests whose timing Chromium cannot meet on a macOS host. There its renderer's timers fire up to
 * ~150 ms late: in a plain Playwright page, with no Vitest involved, `setTimeout(50)` resolved
 * 70–150 ms late on an Apple M4 running macOS 27, while Node's timers on the same host were within
 * 2 ms. CI runs these on Linux.
 */
export const hostSkipped: ReadonlyArray<readonly [file: string, name: string, reason: string]> =
    process.platform === "darwin"
        ? [
              [
                  "packages/vitest/test/timeout.test.ts",
                  "beforeAll failure finalizers",
                  "Each release takes 250 ms of real time and must finish within its hook's 400 ms timeout, a 150 ms margin. In Chromium on macOS a hook timed out in 1 of 10 runs of this file alone and in 2 of 6 full runs, on both targets; never under Node.",
              ],
          ]
        : [];

/** The committed list of what the browser run leaves out, which the run checks it matches. */
export const browserExclusionsPath = fileURLToPath(
    new URL("./browser-exclusions.json", import.meta.url),
);

export const selectBrowserTests = (checkout: string) => {
    const selection = new TestSelection(isUnavailableInBrowsers);
    const { excluded, report } = selectOracleTests(selection, checkout);
    return {
        selection,
        excluded,
        exclusions: {
            description:
                "Generated by `mise run oracle:browser:exclusions` from tooling/oracle/browser.ts: the oracle's test files that cannot load in a browser, and the tests removed from the files that run there, each with the Node facilities it uses.",
            ...report,
        },
    };
};
