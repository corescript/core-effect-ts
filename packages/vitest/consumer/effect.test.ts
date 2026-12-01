// A Vitest suite that uses the packed @corescript/vitest and @corescript/std as a project would.
// `mise run vitest:consumer` type-checks it against the published declarations and runs it.
import { Context, Effect, Fiber, Layer, Option } from "@corescript/std";
import { TestClock } from "@corescript/std/testing";
import { assert, describe, it, layer } from "@corescript/vitest";
import { assertSome } from "@corescript/vitest/utils";

class Greeting extends Context.Service<Greeting, { readonly greet: (name: string) => string }>()(
    "consumer/Greeting",
) {}

describe("@corescript/vitest", () => {
    it.effect("runs an effect with the test services", () =>
        Effect.gen(function* () {
            const fiber = yield* Effect.forkChild(Effect.sleep("1 minute").pipe(Effect.as("done")));
            yield* TestClock.adjust("1 minute");
            assert.strictEqual(yield* Fiber.join(fiber), "done");
        }),
    );

    it.effect("reports through the utils assertions", () =>
        Effect.sync(() => assertSome(Option.some(1), 1)),
    );

    layer(Layer.succeed(Greeting, { greet: name => `Hello, ${name}` }))("with a layer", it => {
        it.effect("provides the layer's services", () =>
            Effect.gen(function* () {
                const greeting = yield* Greeting;
                assert.strictEqual(greeting.greet("CoreScript"), "Hello, CoreScript");
            }),
        );
    });
});
