/**
 * Forks a thousand child fibers, then joins each one, round after round. An operation is one fiber
 * forked and joined.
 */
import { Effect, Fiber } from "effect";

import { benchmark } from "./shared/harness.ts";

const fibers = 1_000;
const rounds = 60;

const round = Effect.gen(function* () {
    const forked: Array<Fiber.Fiber<number>> = [];
    for (let index = 0; index < fibers; index++) {
        forked.push(yield* Effect.forkChild(Effect.sync(() => index)));
    }
    let sum = 0;
    for (const fiber of forked) sum += yield* Fiber.join(fiber);
    return sum;
});

const program = Effect.gen(function* () {
    let sum = 0;
    for (let index = 0; index < rounds; index++) sum += yield* round;
    return sum;
});

await benchmark([
    {
        name: "fibers",
        operations: rounds * fibers,
        run: () => Effect.runPromise(program),
        expected: (rounds * fibers * (fibers - 1)) / 2,
    },
]);
