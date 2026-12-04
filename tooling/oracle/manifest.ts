/**
 * Which of upstream Effect's runtime tests the oracle runs against `@corescript/std`, and why each
 * of the others in the same directories is not run. Paths are relative to the upstream checkout
 * (`mise run oracle:fetch`).
 *
 * Every test file matched by `included` runs unless it is listed in `excluded`, and every test in
 * it runs unless `skipped` names it. An exclusion or a skip names either the CS-0002 section that
 * defers the module family it exercises or the deviation ledger entry that omits its API; a test
 * is never excluded or skipped for failing. A file excluded only because it imports a deferred
 * family has its other cases adapted in `adapted/`, which runs too. A file in `replaced` asserts
 * something a ledger entry changes, so the projection runs its copy in `adapted/` instead.
 */

/** The CS-0002 reasons a test is not run. */
const deferred = {
    stm: "Deferred by CS-0002: software transactional memory (Tx* modules).",
    http: "Deferred by CS-0002: networking and APIs (effect/http).",
    sql: "Deferred by CS-0002: persistence and databases (effect/sql).",
    reactivity: "Deferred by CS-0002: user interfaces and reactivity (effect/reactivity).",
    platform: "Deferred by CS-0002: platform service packages (Stdio).",
    terminal: "Deferred by CS-0002: platform service packages (Terminal).",
    encoding: "Deferred by CS-0002: specialized subpaths (effect/encoding).",
    unlisted: "Not among the modules CS-0002 covers.",
    persistenceImport:
        "Imports effect/persistence, deferred by CS-0002 (persistence and databases); adapted/ runs its other cases.",
    httpImport:
        "Imports effect/http and effect/observability, deferred by CS-0002 (networking and APIs; specialized subpaths); adapted/ runs its other cases.",
    reactivityImport:
        "Imports effect/reactivity, deferred by CS-0002 (user interfaces and reactivity); adapted/ runs its other cases.",
} as const;

const ignoreFile = `${deferred.unlisted} (uses IgnoreFile)`;
const trie = `${deferred.unlisted} (uses Trie)`;

const dev001 =
    "DEV-001: SchemaJITCompiler (new Function) is omitted on every target; SchemaAOTCompiler replaces it.";
const dev003 =
    "DEV-003: generated modules import @corescript/std/schema/SchemaCompiler/runtime and @corescript/std/SchemaAST instead of effect/…;";
const dev008 =
    "DEV-008: where neither setImmediate nor scheduler.postTask exists, the scheduler yields through a MessageChannel, which Node has, before setTimeout.";

export const runtime = {
    included: [
        "packages/effect/test/*.test.ts",
        "packages/effect/test/arbitrary/**/*.test.ts",
        "packages/effect/test/internal/**/*.test.ts",
        "packages/effect/test/schema/**/*.test.ts",
        "packages/effect/test/testing/**/*.test.ts",
        "packages/vitest/test/**/*.test.ts",
    ],

    /**
     * These suites install schema compilers into a global registry that cannot be reset, so each
     * file needs a module graph of its own, as upstream runs them.
     */
    isolated: [
        "packages/effect/test/schema/HMR.test.ts",
        "packages/effect/test/schema/SchemaAOTCompiler*.test.ts",
        "packages/effect/test/schema/SchemaCompiler*.test.ts",
    ],

    excluded: {
        "packages/effect/test/AtomRef.test.ts": deferred.reactivity,
        "packages/effect/test/Cache.test.ts": deferred.persistenceImport,
        "packages/effect/test/Glob.test.ts": deferred.unlisted,
        "packages/effect/test/HashRing.test.ts": deferred.unlisted,
        "packages/effect/test/HttpClient.test.ts": deferred.http,
        "packages/effect/test/IgnoreFile.test.ts": deferred.unlisted,
        "packages/effect/test/Metric.test.ts": deferred.httpImport,
        "packages/effect/test/Migrator.test.ts": deferred.sql,
        "packages/effect/test/Request.test.ts": deferred.persistenceImport,
        "packages/effect/test/StackCapture.test.ts": deferred.reactivityImport,
        "packages/effect/test/Stdio.test.ts": deferred.platform,
        "packages/effect/test/Symbol.test.ts": deferred.unlisted,
        "packages/effect/test/TestTerminal.test.ts": deferred.terminal,
        "packages/effect/test/TextDiff.test.ts": deferred.unlisted,
        "packages/effect/test/Tracer.test.ts": deferred.httpImport,
        "packages/effect/test/Trie.test.ts": deferred.unlisted,
        "packages/effect/test/TxChunk.test.ts": deferred.stm,
        "packages/effect/test/TxDeferred.test.ts": deferred.stm,
        "packages/effect/test/TxHashMap.test.ts": deferred.stm,
        "packages/effect/test/TxHashSet.test.ts": deferred.stm,
        "packages/effect/test/TxPriorityQueue.test.ts": deferred.stm,
        "packages/effect/test/TxPubSub.test.ts": deferred.stm,
        "packages/effect/test/TxQueue.test.ts": deferred.stm,
        "packages/effect/test/TxReentrantLock.test.ts": deferred.stm,
        "packages/effect/test/TxRef.test.ts": deferred.stm,
        "packages/effect/test/TxSemaphore.test.ts": deferred.stm,
        "packages/effect/test/TxSubscriptionRef.test.ts": deferred.stm,
        "packages/effect/test/Version.test.ts": deferred.unlisted,
        "packages/effect/test/internal/Utf8.test.ts": deferred.encoding,
        "packages/effect/test/schema/SchemaJITCompiler.test.ts": dev001,
        "packages/effect/test/schema/SchemaJITCompilerCheckedSources.test.ts": dev001,
        "packages/effect/test/schema/SchemaJITCompilerExcessProperties.test.ts": dev001,
        "packages/effect/test/schema/SchemaJITCompilerFallback.test.ts": dev001,
    } satisfies Record<string, string>,

    /**
     * Files whose assertions on generated text a ledger entry changes. With the projection, the copy
     * of the same name in `adapted/` runs in place of each, isolated like the original and changed
     * only where the entry says; `ORACLE_TARGET=effect` runs the originals. Copying the file rather
     * than skipping its case by name keeps the copy's case from matching the skip, as Vitest matches
     * names across all files.
     */
    replaced: {
        "packages/effect/test/schema/SchemaAOTCompiler.test.ts": `${dev003} "emits deterministic modules without installing a decoder" checks the specifier.`,
        "packages/effect/test/schema/SchemaAOTCompilerBuild.test.ts": `${dev003} "writes a deterministic self-installing module" checks the specifier.`,
    } satisfies Record<string, string>,

    /**
     * Individual tests, by file and by full name (describe blocks and title joined with " > "). A
     * name also skips every test under it. Vitest matches the names across all files, so each one
     * starts with its file's top-level describe.
     */
    skipped: [
        [
            "packages/effect/test/Scheduler.test.ts",
            "Scheduler > without setImmediate (browsers) > falls back to a cancellable setTimeout (scheduler: undefined)",
            dev008,
        ],
        [
            "packages/effect/test/Scheduler.test.ts",
            "Scheduler > without setImmediate (browsers) > falls back to a cancellable setTimeout (scheduler: {})",
            dev008,
        ],
        [
            "packages/effect/test/Effect.test.ts",
            "Effect > transaction (composable transactions)",
            deferred.stm,
        ],
        [
            "packages/effect/test/Supervisor.test.ts",
            "Supervisor > blocked on > a transaction that retries reports the TxRefs it read",
            deferred.stm,
        ],
        [
            "packages/effect/test/FileSystem.test.ts",
            "FileSystem > derived glob > reads only directories a gitignore restriction could include from",
            ignoreFile,
        ],
        [
            "packages/effect/test/FileSystem.test.ts",
            "FileSystem > derived glob > reads only directories a dockerignore restriction could include from",
            ignoreFile,
        ],
        [
            "packages/effect/test/FileSystem.test.ts", // Vitest truncates the interpolated case name in the title.
            "FileSystem > derived glob > reads only directories a dockerignore restriction with a repea… could include from",
            ignoreFile,
        ],
        [
            "packages/effect/test/Hash.test.ts",
            "Hash > collision resistance > does not collide for a 100 by 100 grid of Trie entries",
            trie,
        ],
        [
            "packages/effect/test/PathFilter.test.ts",
            "PathFilter > decides unmatched paths with the filter's default",
            ignoreFile,
        ],
        [
            "packages/effect/test/PathFilter.test.ts",
            "PathFilter > keeps the subtree semantics of each format",
            ignoreFile,
        ],
        [
            "packages/effect/test/PathFilter.test.ts",
            "PathFilter > restrict keeps paths both operands keep",
            ignoreFile,
        ],
        [
            "packages/effect/test/schema/HMR.test.ts",
            "HMR > preserves foreign parser outputs with compiled consumers",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerApi.test.ts",
            "SchemaCompiler > reuses interpreted candidates inside a selectively compiled Union",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerApi.test.ts",
            "SchemaJITCompiler > reuses option-independent generated functions for explicit options",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerApi.test.ts",
            "SchemaJITCompiler > keeps generated operations lazy",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerApi.test.ts",
            "SchemaJITCompiler > replaces only the selected AST and leaves resolved parsers intact",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerApi.test.ts",
            "SchemaJITCompiler > compiles descendants through an unsupported lazy root",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerApi.test.ts",
            "SchemaJITCompiler > prepares declaration type parameters with the selective compiler on first use",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerApi.test.ts",
            "SchemaJITCompiler > does not initialize unused declaration type parameter operations",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerApi.test.ts",
            "SchemaJITCompiler > preserves an installed decoder when dynamic code generation is unavailable",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerArray.test.ts",
            "compiled homogeneous Array traversal > keeps detailed errors and sparse input behavior",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerArray.test.ts",
            "compiled homogeneous Array traversal > resumes without replaying the pending element or rereading its accessor",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerArray.test.ts",
            "compiled homogeneous Array traversal > passes missing constructor results to the shared element step",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerConcurrency.test.ts",
            "compiled concurrency > isolates concurrent executions without replaying the eager prefix",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerConcurrency.test.ts",
            "compiled concurrency > Struct make preserves bounded concurrency and runs each element once",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerConcurrency.test.ts",
            "compiled concurrency > Tuple make preserves bounded concurrency and runs each element once",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerConcurrency.test.ts",
            "compiled concurrency > Struct decode preserves bounded concurrency and runs each element once",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerConcurrency.test.ts",
            "compiled concurrency > Array decode preserves bounded concurrency and runs each element once",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerConstruction.test.ts",
            "Schema compiler construction > constructs and validates class fields with selective compilation",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerConstruction.test.ts",
            "Schema compiler construction > matches interpreted construction, effects and options",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerConstruction.test.ts",
            "Schema compiler construction > keeps selective compilation below an interpreted Suspend",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerConstruction.test.ts",
            "Schema compiler construction > compiles only the raw constructor when construction succeeds",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerConstruction.test.ts",
            "Schema compiler construction > does not compile construction when only decoding is used",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerConstruction.test.ts",
            "Schema compiler construction > initializes only reached constructor children, compiled=true",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerConstruction.test.ts",
            "Schema compiler construction > prepares selective Declaration parameters for public decoders in the callback",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerConstruction.test.ts",
            "Schema compiler construction > does not restart a parent if compilation fails after a default",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerConstruction.test.ts",
            "Schema compiler construction > keeps the other operation compiled after make compilation fails",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerConstruction.test.ts",
            "Schema compiler construction > keeps the other operation compiled after decode compilation fails",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerConstruction.test.ts",
            "Schema compiler construction > composes an installed synchronous child constructor in a compiled Array",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerConstruction.test.ts",
            "Schema compiler construction > composes a compiled synchronous child constructor in a compiled Array",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerConstruction.test.ts",
            "Schema compiler construction > falls back to detailed construction for an invalid compiled Array",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerConstruction.test.ts",
            "Schema compiler construction > uses type-side identity without applying root defaults",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerConstruction.test.ts",
            "Schema compiler construction > lets parents and public roots handle missing constructor outputs",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerConstruction.test.ts",
            "Schema compiler construction > executes async defaults once, including on later failure",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerRegression.test.ts",
            "compiler regression contracts > re-running a compiled Struct decoder keeps earlier results intact",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerRegression.test.ts",
            "compiler regression contracts > preserves template literal issues after compilation",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerRegression.test.ts",
            "compiler regression contracts > preserves missing and present undefined through eager and suspended transformations",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerRegression.test.ts",
            "compiler regression contracts > continues encoding checkpoints after middleware recovery without replaying transformations",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerRegression.test.ts",
            "compiler regression contracts > resolved parsers return Effects containing their actual output",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerRegression.test.ts",
            "compiler regression contracts > retains public success values across subsequent and reentrant parser calls",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerRegression.test.ts",
            "compiler regression contracts > preserves unchanged fields before and after asynchronous transformations",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerRegression.test.ts",
            "compiler regression contracts > bounds inlining of shared subgraphs",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerRegression.test.ts",
            "compiler regression contracts > bounds generated composed parsers for wide objects",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerRegression.test.ts",
            "compiler regression contracts > preserves repeated Union members when selecting generated decoders",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerRegression.test.ts",
            "compiler regression contracts > stops oneOf after its second successful candidate",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerRegression.test.ts",
            "compiler regression contracts > accepts both zero signs and preserves the input across parser adapters",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerRegression.test.ts",
            "compiler regression contracts > retains the original encoding AST in local checks",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerRegression.test.ts",
            "compiler regression contracts > retains the original encoding AST in structural issues",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerRegression.test.ts",
            "compiler regression contracts > does not restart validation inside the detailed decoder",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerRegression.test.ts",
            "compiler regression contracts > uses the interpreter after selective JIT generation fails",
            dev001,
        ],
        [
            "packages/effect/test/schema/SchemaCompilerStartup.test.ts",
            "Schema compiler startup > allows late global activation without replacing a maker's interpreted entry",
            dev001,
        ],
    ] satisfies ReadonlyArray<readonly [file: string, name: string, reason: string]>,
} as const;

/**
 * Upstream's type-level tests (tstyche), run under the same rules as `runtime`. `adapted/typetest/`
 * holds trimmed copies, run beside them.
 */
export const typetests = {
    included: [
        "packages/effect/typetest/*.tst.ts",
        "packages/effect/typetest/arbitrary/*.tst.ts",
        "packages/effect/typetest/schema/*.tst.ts",
    ],
    excluded: {
        "packages/effect/typetest/AiError.tst.ts":
            "Deferred by CS-0002: specialized subpaths (effect/ai).",
        "packages/effect/typetest/ChannelSchema.tst.ts": deferred.unlisted,
        "packages/effect/typetest/MigratedSubpaths.tst.ts":
            "Imports every upstream subpath, most of them deferred by CS-0002.",
        "packages/effect/typetest/schema/SchemaCompiler.tst.ts": `${dev001} adapted/typetest runs its other case.`,
    } satisfies Record<string, string>,
} as const;
