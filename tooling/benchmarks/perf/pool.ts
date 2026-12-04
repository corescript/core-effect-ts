/**
 * Many worker fibers contend for a few pooled items: each gets one, yields while holding it, and
 * releases it by closing its scope. An operation is one get and release.
 */
import { Effect, Fiber, Pool } from "effect";

import { benchmark } from "./shared/harness.ts";

const poolSize = 4;
const workers = 32;
const usesPerWorker = 50;

interface Connection {
    uses: number;
}

const program = Effect.scoped(
    Effect.gen(function* () {
        const pool = yield* Pool.make({
            acquire: Effect.sync((): Connection => ({ uses: 0 })),
            size: poolSize,
        });
        const use = Pool.get(pool).pipe(
            Effect.tap(connection => {
                connection.uses++;
                return Effect.yieldNow;
            }),
            Effect.scoped,
        );
        const worker = Effect.gen(function* () {
            for (let index = 0; index < usesPerWorker; index++) yield* use;
        });
        const forked: Array<Fiber.Fiber<void>> = [];
        for (let index = 0; index < workers; index++) forked.push(yield* Effect.forkChild(worker));
        yield* Fiber.joinAll(forked);
        return workers * usesPerWorker;
    }),
);

await benchmark([
    {
        name: "get-release",
        operations: workers * usesPerWorker,
        run: () => Effect.runPromise(program),
        expected: workers * usesPerWorker,
    },
]);
