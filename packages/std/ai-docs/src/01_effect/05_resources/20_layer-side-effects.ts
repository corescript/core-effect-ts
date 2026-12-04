/**
 * @title Creating Layers that run background tasks
 *
 * Use Layer.effectDiscard to encapsulate background tasks without a service interface.
 */
import { Effect, Fiber, Layer } from "@corescript/std";

// Kept so the example can show what the task did.
export const events: Array<string> = [];

// Use Layer.effectDiscard when you want to create a layer that runs an effect
// but does not provide any services.
export const BackgroundTask = Layer.effectDiscard(
    Effect.gen(function* () {
        events.push("started");

        yield* Effect.gen(function* () {
            while (true) {
                yield* Effect.sleep("5 millis");
                events.push("tick");
            }
        }).pipe(
            Effect.onInterrupt(() => Effect.sync(() => events.push("interrupted"))),
            // The task runs in the layer's scope, so closing the scope stops it.
            Effect.forkScoped,
        );
    }),
);

// `Layer.launch` builds the layer and keeps it running until it is
// interrupted, when its scope closes and the background task stops.
const fiber = Effect.runFork(Layer.launch(BackgroundTask));
await Effect.runPromise(Effect.sleep("30 millis"));
await Effect.runPromise(Fiber.interrupt(fiber));

events[0]; // => "started"
events.includes("tick"); // => true
events.at(-1); // => "interrupted"
