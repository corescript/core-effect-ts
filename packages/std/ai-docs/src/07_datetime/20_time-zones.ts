/**
 * @title Working with time zones
 *
 * Attach IANA zones to instants, render zoned ISO strings, and provide a
 * CurrentTimeZone service for code that should use the workspace/user zone.
 */
import { DateTime, Effect, Option } from "@corescript/std";

// A fixed instant keeps the example's output stable; in a program it would
// usually come from `yield* DateTime.now`.
const launch = DateTime.makeUnsafe("2026-06-05T00:00:00Z");

// To attach a named IANA zone to a DateTime value, use
// DateTime.setZoneNamedUnsafe when you know the zone is valid.
const launchInAuckland = launch.pipe(DateTime.setZoneNamedUnsafe("Pacific/Auckland"));
DateTime.formatIsoZoned(launchInAuckland); // => "2026-06-05T12:00:00.000+12:00[Pacific/Auckland]"

// Use DateTime.setZoneNamed when you don't know the zone is valid.
const inSydney: Option.Option<DateTime.Zoned> = launch.pipe(
    DateTime.setZoneNamed("Australia/Sydney"),
);
Option.isSome(inSydney); // => true
Option.isNone(launch.pipe(DateTime.setZoneNamed("Mars/Olympus_Mons"))); // => true

// If you have a date string that you know is in a particular IANA zone, you
// can convert it to a DateTime.Zoned to ensure the instant is correct
const dateInAuckland: DateTime.Zoned = DateTime.makeZonedUnsafe("2026-06-05", {
    timeZone: "Pacific/Auckland",
    // adjustForTimeZone will adjust the input to the given zone, otherwise it
    // will be treated as UTC.
    adjustForTimeZone: true,
});
DateTime.formatIso(dateInAuckland); // => "2026-06-04T12:00:00.000Z"

// Code that should use the user's zone reads `DateTime.CurrentTimeZone`, which
// the edge of the program provides.
export const launchForUser = Effect.gen(function* () {
    const zoned = yield* DateTime.setZoneCurrent(launch);
    return DateTime.formatIsoZoned(zoned);
});

await Effect.runPromise(
    launchForUser.pipe(Effect.provide(DateTime.layerCurrentZoneNamed("America/New_York"))),
); // => "2026-06-04T20:00:00.000-04:00[America/New_York]"
