/**
 * @title Working with the Schedule module
 *
 * Build schedules, compose them, and use them with `Effect.retry` and `Effect.repeat`.
 */
import { Duration, Effect, Schedule, Schema } from "@corescript/std";

export class HttpError extends Schema.TaggedError<HttpError>()("HttpError", {
    message: Schema.String,
    status: Schema.Int,
    retryable: Schema.Boolean,
}) {}

// Production pattern: capped exponential backoff with jitter and at most 5 retries (6 attempts).
// Base delays start at 250ms and grow exponentially, capped at 10s before jitter.
export const productionRetrySchedule = Schedule.min([
    Schedule.exponential("250 millis"),
    // Cap the delay at 10 seconds to avoid excessively long waits.
    Schedule.spaced("10 seconds"),
]).pipe(
    Schedule.jittered,
    Schedule.upTo({ times: 5 }),
    Schedule.setInputType<HttpError>(),
    Schedule.while(({ input }) => input.retryable),
);

export interface UserProfile {
    readonly id: string;
    readonly name: string;
}

export type FetchUserProfile = (userId: string) => Effect.Effect<UserProfile, HttpError>;

// A remote endpoint for the example: it answers with the given statuses in
// order, then succeeds.
export const makeEndpoint = (statuses: ReadonlyArray<number>): FetchUserProfile => {
    let attempt = 0;
    return Effect.fn("fetchUserProfile")(function* (userId: string) {
        const status = statuses[attempt++] ?? 200;
        if (status !== 200) {
            return yield* new HttpError({
                message: `Request for ${userId} failed`,
                status,
                retryable: status >= 500,
            });
        }
        return { id: userId, name: "Ada Lovelace" };
    });
};

// Use the schedule with `Effect.retry` to retry failures.
export const loadUserWithRetry = (fetchUserProfile: FetchUserProfile) =>
    fetchUserProfile("user-123").pipe(
        Effect.retry(productionRetrySchedule),
        // Turn the final error into a defect, either after exhausting the retries
        // or immediately for a non-retryable error.
        Effect.orDie,
    );

export const loadUserWithInferredInput = (fetchUserProfile: FetchUserProfile) =>
    fetchUserProfile("user-123").pipe(
        // You can also pass a schedule builder function that assists with inferring
        // the input type. This is especially useful when the schedule needs to
        // inspect the error to determine retryability.
        Effect.retry($ =>
            $(Schedule.spaced("1 millis")).pipe(Schedule.while(({ input }) => input.retryable)),
        ),
    );

// Start with a few schedule constructors.
export const maxRetries = Schedule.recurs(5);
export const spacedPolling = Schedule.spaced("30 seconds");
export const exponentialBackoff = Schedule.exponential("200 millis");

// `Schedule.max` continues only while all schedules continue and outputs
// the slowest delay. It is useful for combining a delay pattern with a hard
// attempt cap.
export const retryBackoffWithLimit = Schedule.max([
    Schedule.exponential("250 millis"),
    Schedule.recurs(6),
]);

// `Schedule.min` continues while any schedule continues and outputs
// the fastest delay. It is useful for fallback behavior.
//
// This schedule will start at 500ms, exponentially increase, and will be capped
// at 2 seconds.
export const keepTryingUpToTwoSeconds = Schedule.min([
    Schedule.exponential("500 millis"),
    Schedule.spaced("2 seconds"),
]);

// Use `Schedule.while` to continue only for retryable failures.
// This lets non-retryable errors fail fast, even if attempts remain.
export const retryableOnly = Schedule.exponential("200 millis").pipe(
    // You can use `setInputType` to specify the type of input the schedule will
    // receive.
    Schedule.setInputType<HttpError>(),
    Schedule.while(({ input }) => input.retryable),
);

// `tap` is useful for performing side effects like logging or metrics.
export const instrumentedRetrySchedule = retryableOnly.pipe(
    Schedule.setInputType<HttpError>(),
    Schedule.tap(meta =>
        Effect.logDebug(
            `Retrying after ${meta.input.status}: ${meta.input.message}. Next retry in ${Duration.toMillis(meta.duration)}ms`,
        ),
    ),
);

// Two 503s are retried, then the request succeeds.
await Effect.runPromise(loadUserWithInferredInput(makeEndpoint([503, 503]))); // => { id: "user-123", name: "Ada Lovelace" }

// A 401 is not retryable, so the error comes back at once.
const unauthorized = await Effect.runPromise(
    Effect.flip(loadUserWithInferredInput(makeEndpoint([401]))),
);
unauthorized.status; // => 401

// `Effect.repeat` runs a successful effect again on a schedule: here twice more.
let polls = 0;
await Effect.runPromise(Effect.sync(() => ++polls).pipe(Effect.repeat(Schedule.recurs(2))));
polls; // => 3
