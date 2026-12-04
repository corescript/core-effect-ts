/**
 * @title Error handling basics
 *
 * Defining custom errors and handling them with Effect.catch and Effect.catchTag.
 */
import { Effect, Schema } from "@corescript/std";

// Define custom errors using Schema.TaggedError
export class ParseError extends Schema.TaggedError<ParseError>()("ParseError", {
    input: Schema.String,
    message: Schema.String,
}) {}

export class ReservedPortError extends Schema.TaggedError<ReservedPortError>()(
    "ReservedPortError",
    { port: Schema.Int },
) {}

export const loadPort = Effect.fn("loadPort")(function* (input: string) {
    const port = Number(input);
    if (!Number.isInteger(port)) {
        return yield* new ParseError({ input, message: "Port must be an integer" });
    }
    if (port < 1024) {
        return yield* new ReservedPortError({ port });
    }
    return port;
});

export const recovered = loadPort("80").pipe(
    // Catch multiple errors with Effect.catchTag, and return a default port number.
    Effect.catchTag(["ParseError", "ReservedPortError"], _ => Effect.succeed(3000)),
);

export const withFinalFallback = loadPort("invalid").pipe(
    // Catch a specific error with Effect.catchTag
    Effect.catchTag("ReservedPortError", _ => Effect.succeed(3000)),
    // Catch all errors with Effect.catch
    Effect.catch(_ => Effect.succeed(8080)),
);

await Effect.runPromise(loadPort("4000")); // => 4000
await Effect.runPromise(recovered); // => 3000
await Effect.runPromise(withFinalFallback); // => 8080
