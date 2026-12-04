// An ESM consumer of the packed tarball. `mise run std:consumer` type-checks it against the
// published declarations and runs it under Node.
import {
    Context,
    Effect,
    Fiber,
    Function as Fn,
    flow,
    Layer,
    ManagedRuntime,
    pipe,
    Schema,
    Stream,
} from "@corescript/std";
import intrinsics from "@corescript/std/corescript-intrinsics.json" with { type: "json" };
import { dual } from "@corescript/std/Function";
import { SchemaAOTCompiler } from "@corescript/std/schema";
import { formatIssue } from "@corescript/std/schema/SchemaCompiler/standalone";
import { TestClock } from "@corescript/std/testing";

function expectEqual(actual: unknown, expected: unknown, what: string): void {
    if (actual !== expected) {
        throw new Error(`${what}: expected ${String(expected)}, received ${String(actual)}`);
    }
}

const increment = (n: number): number => n + 1;
const double = (n: number): number => n * 2;

expectEqual(pipe(1, increment, double), 4, "pipe");
expectEqual(flow(increment, double)(1), 4, "flow");
expectEqual(Fn.identity("same"), "same", "Function.identity from the barrel");

const add: {
    (that: number): (self: number) => number;
    (self: number, that: number): number;
} = dual(2, (self: number, that: number): number => self + that);
expectEqual(add(1, 2), 3, "dual, data-first");
expectEqual(pipe(1, add(2)), 3, "dual, data-last");

const Person = Schema.Struct({ name: Schema.String, age: Schema.Number });
expectEqual(Schema.decodeUnknownSync(Person)({ name: "Ada", age: 36 }).name, "Ada", "Schema");
expectEqual(typeof SchemaAOTCompiler.compile, "function", "the schema subpath");
const codecs = SchemaAOTCompiler.compileModule({
    decodePerson: { ast: Person.ast, operation: "decodeUnknownSync" },
});
expectEqual(
    codecs.source.includes("export const decodePerson") && codecs.fallbacks.length === 0,
    true,
    "SchemaAOTCompiler.compileModule",
);
const failed = Schema.decodeUnknownResult(Person)({ name: "Ada" });
expectEqual(
    failed._tag === "Failure" ? formatIssue(failed.failure.issue) : "",
    'Missing key\n  at ["age"]',
    "the standalone codec runtime",
);

const effectMap = intrinsics.intrinsics.find(intrinsic => intrinsic.id === "Effect.map");
expectEqual(intrinsics.package.name, "@corescript/std", "corescript-intrinsics.json");
expectEqual(effectMap?.dual?.arity, 2, "corescript-intrinsics.json maps Effect.map as a dual");

const Greeter = Context.Service<{ readonly greet: (name: string) => string }>("consumer/Greeter");
const missingGreeter = Effect.runSync(
    Effect.flip(Effect.try(() => Context.getUnsafe(Context.empty(), Greeter))),
);
expectEqual(
    Context.isServiceNotFoundError(missingGreeter.cause) ? missingGreeter.cause.key : undefined,
    "consumer/Greeter",
    "Context.isServiceNotFoundError",
);
const runtime = ManagedRuntime.make(Layer.succeed(Greeter, { greet: name => `Hello, ${name}` }));
const greeting = await runtime.runPromise(
    Effect.gen(function* () {
        const greeter = yield* Greeter;
        return greeter.greet("CoreScript");
    }),
);
expectEqual(greeting, "Hello, CoreScript", "ManagedRuntime with a Layer");
await runtime.dispose();

const total = await Effect.runPromise(
    Stream.range(1, 10).pipe(
        Stream.filter(n => n % 2 === 0),
        Stream.runFold(
            () => 0,
            (sum, n) => sum + n,
        ),
    ),
);
expectEqual(total, 30, "Stream");

const slept = await Effect.runPromise(
    Effect.gen(function* () {
        const fiber = yield* Effect.forkChild(Effect.sleep("1 hour").pipe(Effect.as("woke")));
        yield* TestClock.adjust("1 hour");
        return yield* Fiber.join(fiber);
    }).pipe(Effect.provide(TestClock.layer())),
);
expectEqual(slept, "woke", "TestClock from the testing subpath");

// Never called: these lines prove the declarations are precise and the exports map is closed.
export async function publishedContract(): Promise<void> {
    // @ts-expect-error pipe's second argument must accept the first.
    pipe("text", increment);
    // @ts-expect-error internal modules are not exported.
    await import("@corescript/std/internal/effect");
    // @ts-expect-error SchemaJITCompiler is omitted (DEV-001).
    await import("@corescript/std/schema/SchemaJITCompiler");
}
