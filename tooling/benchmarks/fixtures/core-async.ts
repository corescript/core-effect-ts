// expect: [1,2,3]
import { Effect } from "effect";

const after = (millis: number, value: number) => Effect.sleep(millis).pipe(Effect.as(value));

const program = Effect.all([after(5, 1), Effect.promise(() => Promise.resolve(2)), after(1, 3)], {
    concurrency: "unbounded",
});

console.log(JSON.stringify(await Effect.runPromise(program)));
