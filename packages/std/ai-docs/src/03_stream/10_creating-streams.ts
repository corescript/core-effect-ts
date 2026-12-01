/**
 * @title Creating streams from common data sources
 *
 * Learn how to create streams from various data sources. Includes:
 *
 * - `Stream.fromIterable` for arrays and other iterables
 * - `Stream.fromEffectSchedule` for polling effects
 * - `Stream.paginate` for paginated APIs
 * - `Stream.fromAsyncIterable` for async iterables
 * - `Stream.fromEventListener` for DOM events
 * - `Stream.callback` for any callback-based API
 * - `Stream.fromReadableStream` for Web Streams, such as a `fetch` response body
 */
import { Array, Effect, Option, Queue, Schedule, Schema, Stream } from "@corescript/std";

// `Stream.fromIterable` turns any iterable into a stream.
export const numbers = Stream.fromIterable<number>([1, 2, 3, 4, 5]);

// `Stream.fromEffectSchedule` turns a single effect into a polling stream.
// This is useful for metrics, health checks, and cache refresh loops.
export const samples = Stream.fromEffectSchedule(
    Effect.succeed(3),
    Schedule.spaced("30 seconds"),
).pipe(
    // Stream.take limits the number of elements emitted by the stream.
    Stream.take(3),
);

// Use `Stream.paginate` when reading APIs that return one page at a time.
// The function returns the current page of values and optionally the next
// cursor.
export const fetchJobsPage = Stream.paginate(
    0, // start with page 0 (the cursor)
    Effect.fn(function* (page) {
        // Simulate network latency
        yield* Effect.sleep("1 millis");

        const results = Array.range(1, 10).map(i => `Job ${i + page * 10}`);

        // only return 3 pages of results
        const nextPage = page < 2 ? Option.some(page + 1) : Option.none();

        return [results, nextPage] as const;
    }),
);

class LetterError extends Schema.TaggedError<LetterError>()("LetterError", {
    cause: Schema.Defect(),
}) {}

async function* asyncIterable() {
    yield "a";
    yield "b";
    yield "c";
}

// Create a stream from an async iterable.
// The second argument is a function that converts any errors thrown by the
// async iterable into a typed error.
export const letters = Stream.fromAsyncIterable(
    asyncIterable(),
    cause => new LetterError({ cause }),
);

// Any `EventTarget` works: a DOM element, a `WebSocket`, or this one.
const button = new EventTarget();

// `Stream.fromEventListener` creates a stream from an event listener.
export const events = Stream.fromEventListener<Event>(button, "click");

// You can also use `Stream.callback` to create a stream from any callback-based
// API.
export const callbackStream = Stream.callback<Event>(
    Effect.fn(function* (queue) {
        // You can use the `Queue` apis to emit values into the stream from the
        // callback.
        function onEvent(event: Event) {
            Queue.offerUnsafe(queue, event);
        }
        // register the event listener and add a finalizer to unregister it when the
        // stream is finished.
        yield* Effect.acquireRelease(
            Effect.sync(() => button.addEventListener("click", onEvent)),
            () => Effect.sync(() => button.removeEventListener("click", onEvent)),
        );
    }),
);

export class ReadError extends Schema.TaggedError<ReadError>()("ReadError", {
    cause: Schema.Defect(),
}) {}

// Create a stream from a Web `ReadableStream`, such as `response.body` from
// `fetch`. It works the same in browsers, Node and Cloudflare Workers.
export const body = Stream.fromReadableStream({
    evaluate: () => new Response("Hello, world!").body!,
    onError: cause => new ReadError({ cause }),
}).pipe(Stream.decodeText);

await Effect.runPromise(Stream.runCollect(numbers)); // => [1, 2, 3, 4, 5]
(await Effect.runPromise(Stream.runCollect(fetchJobsPage))).length; // => 30
await Effect.runPromise(Stream.runCollect(letters)); // => ["a", "b", "c"]
await Effect.runPromise(Stream.mkString(body)); // => "Hello, world!"
