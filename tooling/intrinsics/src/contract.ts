/**
 * The parts of CS-0002's compiler contract (Part A) that are decisions rather than facts read from
 * the source: which modules are the runtime, the allowlist of nominal factories, and the
 * portability ledger. Texts quote CS-0002.
 */

/**
 * Part A item 1 names the core runtime APIs (`Effect`, `Cause`, `Exit`, `Fiber`, `Scope`,
 * `Context`, `Layer`, `ManagedRuntime`, `Scheduler`, `Clock`, `TestClock`, `Ref`, `Deferred`,
 * `Queue`, `PubSub`, `Schedule`, "etc."). The list is completed from CS-0002's covered-module
 * tables: every module of Layers 1 to 3 and Layer 5's runtime services. Host runtimes
 * (CoreEffectRuntime, effect_rt) implement these natively; each must be public and mapped.
 */
export const runtimeModules: ReadonlyArray<string> = [
    // Layer 1: the core Effect runtime, context, scopes and layers.
    "Cause",
    "Exit",
    "Effectable",
    "Context",
    "Scheduler",
    "Clock",
    "Random",
    "Fiber",
    "Supervisor",
    "Scope",
    "Effect",
    "Layer",
    "ManagedRuntime",
    "Runtime",
    "References",
    "Logger",
    "LogLevel",
    "Console",
    "Config",
    "ConfigProvider",
    "ErrorReporter",
    "Tracer",
    "Metric",
    // Layer 2: concurrency, coordination, scheduling and caching.
    "Ref",
    "SynchronizedRef",
    "SubscriptionRef",
    "ScopedRef",
    "Deferred",
    "Latch",
    "Semaphore",
    "PartitionedSemaphore",
    "Queue",
    "PubSub",
    "Take",
    "FiberSet",
    "FiberMap",
    "FiberHandle",
    "Schedule",
    "Cron",
    "ExecutionPlan",
    "Pool",
    "Resource",
    "Cache",
    "ScopedCache",
    "RcRef",
    "RcMap",
    "LayerMap",
    "LayerRef",
    "Request",
    "RequestResolver",
    // Layer 3: streaming.
    "Pull",
    "Channel",
    "Sink",
    "Stream",
    // Layer 5: the test services.
    "TestClock",
    "TestConsole",
];

export interface FactoryForm {
    /** How a declaration uses the factory: a `const` bound to its result, or a `class` extending it. */
    readonly declaration: "const" | "class";
    readonly spelling: string;
}

export interface Factory {
    readonly id: string;
    readonly forms: ReadonlyArray<FactoryForm>;
}

/**
 * Part A item 2's recognized nominal factories, which CS-0002's PORT-005 lists. `Schema.Error`, the
 * error counterpart of `Schema.Class`, is deliberately not one.
 */
export const factories: ReadonlyArray<Factory> = [
    {
        id: "Context.Service",
        forms: [
            { declaration: "const", spelling: "const Key = Context.Service<Shape>(key)" },
            {
                declaration: "class",
                spelling: "class Key extends Context.Service<Key, Shape>()(key) {}",
            },
        ],
    },
    {
        id: "Schema.Class",
        forms: [
            {
                declaration: "class",
                spelling: "class Self extends Schema.Class<Self>(identifier)(fields) {}",
            },
        ],
    },
    {
        id: "Schema.TaggedClass",
        forms: [
            {
                declaration: "class",
                spelling: "class Self extends Schema.TaggedClass<Self>()(tag, fields) {}",
            },
        ],
    },
    {
        id: "Schema.TaggedError",
        forms: [
            {
                declaration: "class",
                spelling: "class Self extends Schema.TaggedError<Self>()(tag, fields) {}",
            },
        ],
    },
    {
        id: "Data.Class",
        forms: [{ declaration: "class", spelling: "class Self extends Data.Class<Fields> {}" }],
    },
    {
        id: "Data.TaggedClass",
        forms: [
            {
                declaration: "class",
                spelling: "class Self extends Data.TaggedClass(tag)<Fields> {}",
            },
        ],
    },
    {
        id: "Data.Error",
        forms: [{ declaration: "class", spelling: "class Self extends Data.Error<Fields> {}" }],
    },
    {
        id: "Data.TaggedError",
        forms: [
            {
                declaration: "class",
                spelling: "class Self extends Data.TaggedError(tag)<Fields> {}",
            },
        ],
    },
];

/** A row of CS-0002's ledger "Supported on JS targets, marked `@corescript-js-only`". */
export interface PortabilityEntry {
    readonly port: string;
    readonly api: string;
    readonly reason: string;
    readonly rewrite: string;
}

/** The ledger rows that name one export, which carries `@corescript-js-only <port>` in its JSDoc. */
export interface JsOnlyExport extends PortabilityEntry {
    readonly id: string;
}

export const jsOnlyExports: ReadonlyArray<JsOnlyExport> = [
    {
        port: "PORT-001",
        id: "Data.taggedEnum",
        api: "Data.taggedEnum<T>()",
        reason: "Synthesizes constructors via `Proxy` from a type-only generic with no runtime tag list.",
        rewrite:
            '`Schema.TaggedStruct` / `Schema.TaggedUnion`, a `Data.TaggedClass("Tag")` per variant, or an explicit constructor map.',
    },
    {
        port: "PORT-002",
        id: "Equal.byReference",
        api: "Equal.byReference(obj)",
        reason: "Wraps an object in `new Proxy(obj, {})` to opt out of structural equality without marking the original.",
        rewrite: "`Equal.byReferenceUnsafe(obj)` or an explicit reference wrapper class.",
    },
    {
        port: "PORT-003",
        id: "Layer.mock",
        api: "Layer.mock(service, partial)",
        reason: "Uses `Proxy` + dynamic property interception to synthesize unimplemented service stubs.",
        rewrite:
            "Explicit test double via `Layer.succeed(Service, { ... })` with `Effect.die` for unused methods.",
    },
];

/** The ledger rows that are rules about how code uses the API, not one export. */
export const portabilityRules: ReadonlyArray<PortabilityEntry> = [
    {
        port: "PORT-004",
        api: "Higher-order `dual` values with unresolvable arity",
        reason: "Passing a `dual` function as a value where call-site arity cannot be determined statically.",
        rewrite: "Explicit arrow function `(a) => fn(a, b)`.",
    },
    {
        port: "PORT-005",
        api: "Dynamic `class X extends expr()` outside recognized allowlist",
        reason: "Native targets cannot evaluate arbitrary computed base-class expressions at runtime.",
        rewrite:
            "Use the recognized factories (`Context.Service`, `Schema.Class`, `Schema.TaggedClass`, `Schema.TaggedError`, `Data.Class`, `Data.TaggedClass`, `Data.Error`, `Data.TaggedError`) or ordinary classes.",
    },
];
