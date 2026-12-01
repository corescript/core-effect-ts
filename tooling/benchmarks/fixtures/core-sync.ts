// expect: 42
import { Effect } from "effect";

const program = Effect.gen(function* () {
    const base = yield* Effect.succeed(20);
    const bonus = yield* Effect.succeed(1).pipe(Effect.map(value => value + 1));
    return base * 2 + bonus;
});

console.log(Effect.runSync(program));
