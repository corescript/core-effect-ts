/** `Effect.gen` loops, synchronous and cooperatively yielding. An operation is one iteration. */
import { Effect } from "effect";

import { benchmark } from "./shared/harness.ts";

const syncIterations = 1_000_000;
const yieldingIterations = 1_000;

const sync = Effect.gen(function* () {
    let sum = 0;
    for (let index = 0; index < syncIterations; index++) sum += yield* Effect.succeed(index);
    return sum;
});

const yielding = Effect.gen(function* () {
    let sum = 0;
    for (let index = 0; index < yieldingIterations; index++) {
        yield* Effect.yieldNow;
        sum += index;
    }
    return sum;
});

await benchmark([
    {
        name: "sync",
        operations: syncIterations,
        run: () => Effect.runSync(sync),
        expected: (syncIterations * (syncIterations - 1)) / 2,
    },
    {
        name: "yield-now",
        operations: yieldingIterations,
        run: () => Effect.runPromise(yielding),
        expected: (yieldingIterations * (yieldingIterations - 1)) / 2,
    },
]);
