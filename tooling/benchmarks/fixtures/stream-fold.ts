// expect: 3366
import { Effect, Stream } from "effect";

// The doubles of 1..100 that are multiples of 3: 6 + 12 + … + 198.
const total = Stream.range(1, 100).pipe(
    Stream.map(value => value * 2),
    Stream.filter(value => value % 3 === 0),
    Stream.runFold(
        () => 0,
        (sum, value) => sum + value,
    ),
);

console.log(await Effect.runPromise(total));
