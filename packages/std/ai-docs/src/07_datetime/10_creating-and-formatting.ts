/**
 * @title Creating and formatting DateTime values
 *
 * Parse incoming date values safely, use Clock-powered current time, and format
 * instants for API payloads or user-facing labels.
 */
import { DateTime, Duration, Effect, Option } from "@corescript/std";

export const program = Effect.gen(function* () {
    // Use DateTime.now to get the current time from Effect's Clock service.
    // Using the Clock service ensures tests can use the `TestClock` module to
    // control time.
    const now = yield* DateTime.now;

    // Calendar/date-time math returns a new DateTime value; the original value is
    // immutable.
    const endsAt = now.pipe(DateTime.add({ hours: 2 }));

    // The DateTime.format* functions can be used to convert a DateTime value to
    // different formats.
    yield* Effect.log("ISO string:", DateTime.formatIso(endsAt));
    // DateTime.distance measures the Duration between two instants.
    return DateTime.distance(now, endsAt);
});

// Use DateTime.make to parse a date input, such as a user-entered string or an
// epoch timestamp. It returns an Option depending on whether the input was
// valid.
const parsedOption: Option.Option<DateTime.Utc> = DateTime.make("2024-06-15T14:30:00.000Z");

// You can then use the Option apis to unwrap the value
const parsed = Option.getOrThrow(parsedOption);
DateTime.formatIso(parsed); // => "2024-06-15T14:30:00.000Z"
DateTime.formatIso(parsed.pipe(DateTime.add({ days: 1 }))); // => "2024-06-16T14:30:00.000Z"
Option.isNone(DateTime.make("not a date")); // => true

Duration.toMillis(await Effect.runPromise(program)); // => 7_200_000
