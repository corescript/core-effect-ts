/**
 * @title Catch multiple errors with Effect.catchTags
 *
 * Use `Effect.catchTags` to handle several tagged errors in one place.
 */
import { Effect, Schema } from "@corescript/std";

export class ValidationError extends Schema.TaggedError<ValidationError>()("ValidationError", {
    message: Schema.String,
}) {}

export class NetworkError extends Schema.TaggedError<NetworkError>()("NetworkError", {
    statusCode: Schema.Int,
}) {}

export const fetchUser = Effect.fn("fetchUser")(function* (id: string) {
    if (id.length === 0) {
        return yield* new ValidationError({ message: "The id is empty" });
    }
    if (id.startsWith("remote-")) {
        return yield* new NetworkError({ statusCode: 503 });
    }
    return `User ${id}`;
});

export const userOrFallback = (id: string) =>
    fetchUser(id).pipe(
        Effect.catchTags({
            ValidationError: error => Effect.succeed(`Validation failed: ${error.message}`),
            NetworkError: error =>
                Effect.succeed(`Network request failed with status ${error.statusCode}`),
        }),
    );

await Effect.runPromise(userOrFallback("123")); // => "User 123"
await Effect.runPromise(userOrFallback("")); // => "Validation failed: The id is empty"
await Effect.runPromise(userOrFallback("remote-1")); // => "Network request failed with status 503"
