/**
 * A producer fiber offers to a small bounded Queue that a consumer drains, so the producer is
 * suspended by backpressure throughout. An operation is one item offered and taken.
 */
import { Effect, Fiber, Queue } from "effect";

import { benchmark } from "./shared/harness.ts";

const items = 80_000;
const capacity = 16;

const program = Effect.gen(function* () {
    const queue = yield* Queue.bounded<number>(capacity);
    const producer = yield* Effect.forkChild(
        Effect.gen(function* () {
            for (let item = 0; item < items; item++) yield* Queue.offer(queue, item);
        }),
    );
    let sum = 0;
    for (let taken = 0; taken < items; taken++) sum += yield* Queue.take(queue);
    yield* Fiber.join(producer);
    return sum;
});

await benchmark([
    {
        name: "offer-take",
        operations: items,
        run: () => Effect.runPromise(program),
        expected: (items * (items - 1)) / 2,
    },
]);
