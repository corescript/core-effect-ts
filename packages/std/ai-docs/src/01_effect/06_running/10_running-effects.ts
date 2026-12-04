/**
 * @title Running effects
 *
 * Use `Effect.runPromise` at the edge of your program, `Effect.runSync` for
 * effects that never wait, and `Effect.runFork` for a fiber you can interrupt.
 */
import { Effect, Exit, Fiber } from "@corescript/std";

const add = Effect.fn("add")(function* (a: number, b: number) {
    yield* Effect.logDebug("adding", a, b);
    return a + b;
});

// `runPromise` resolves with the success value and rejects on failure.
await Effect.runPromise(add(1, 2)); // => 3

// `runPromiseExit` never rejects: the `Exit` holds the success or the cause.
const exit = await Effect.runPromiseExit(Effect.fail("boom"));
Exit.isFailure(exit); // => true

// `runSync` runs an effect that completes without waiting. It throws if the
// effect fails or needs to wait, so prefer it only at synchronous edges.
Effect.runSync(add(2, 3)); // => 5

// `runFork` starts the effect as a fiber and returns immediately.
const fiber = Effect.runFork(Effect.never);
await Effect.runPromise(Fiber.interrupt(fiber));
fiber.pollUnsafe()?._tag; // => "Failure"

// Any run function accepts an `AbortSignal`: aborting it interrupts the effect.
const controller = new AbortController();
const running = Effect.runPromiseExit(Effect.never, { signal: controller.signal });
controller.abort();
Exit.hasInterrupts(await running); // => true
