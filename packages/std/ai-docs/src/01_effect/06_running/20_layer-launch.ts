/**
 * @title Using Layer.launch as the application entry point
 *
 * Represent a long-running application as layers, run it with `Layer.launch`,
 * and stop it from the host's lifecycle with an `AbortSignal`.
 */
import { Effect, Exit, Layer } from "@corescript/std";

// Kept so the example can show what the application did.
export const events: Array<string> = [];

// A worker that runs until the application stops.
export const Worker = Layer.effectDiscard(
    Effect.gen(function* () {
        events.push("worker started");
        yield* Effect.forkScoped(
            Effect.gen(function* () {
                while (true) {
                    yield* Effect.sleep("5 millis");
                }
            }).pipe(Effect.ensuring(Effect.sync(() => events.push("worker stopped")))),
        );
    }),
);

// `Layer.launch` converts the layer into a long-running Effect<never>.
export const main = Layer.launch(Worker);

// The host decides when the application stops: a Node process on SIGTERM
// (`process.once("SIGTERM", () => controller.abort())`), a page on `pagehide`,
// a test when it ends. Aborting interrupts `main`, which closes every layer's
// scope and runs its finalizers.
const controller = new AbortController();
const stopped = Effect.runPromiseExit(main, { signal: controller.signal });

await Effect.runPromise(Effect.sleep("20 millis"));
controller.abort();

Exit.hasInterrupts(await stopped); // => true
events; // => ["worker started", "worker stopped"]
