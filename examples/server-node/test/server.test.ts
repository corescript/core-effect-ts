import { Deferred, Effect, Layer, Queue, Stream } from "@corescript/std";
import { assert, describe, it } from "@corescript/vitest";

import { listen } from "../src/server.ts";
import * as Todos from "../src/Todos.ts";

/** Serves the API on a free port until the test ends. */
const serve = (todos?: Layer.Layer<Todos.Todos>) =>
    Effect.acquireRelease(
        Effect.promise(() => listen(0, todos)),
        server => Effect.promise(() => server.shutdown()),
    );

const call = Effect.fnUntraced(function* (method: string, url: string, body?: string) {
    const response = yield* Effect.promise(() => fetch(url, { method, body: body ?? null }));
    return { status: response.status, body: yield* Effect.promise(() => response.json()) };
});

/** Opens `GET /todos/events`. Its non-empty lines arrive in the queue, which ends with the response. */
const openEvents = Effect.fnUntraced(function* (url: string, signal?: AbortSignal) {
    const response = yield* Effect.promise(() =>
        fetch(`${url}/todos/events`, { signal: signal ?? null }),
    );
    assert.strictEqual(response.headers.get("content-type"), "text/event-stream");
    return yield* Stream.fromReadableStream({
        evaluate: () => response.body!,
        onError: error => error,
    }).pipe(
        Stream.decodeText,
        Stream.splitLines,
        Stream.filter(line => line !== ""),
        Stream.toQueue({ capacity: "unbounded" }),
    );
});

describe("the todo API", () => {
    it.live("creates, completes and lists todos", () =>
        Effect.gen(function* () {
            const { url } = yield* serve();

            assert.deepStrictEqual(
                yield* call("POST", `${url}/todos`, `{ "title": "  Write the README " }`),
                { status: 201, body: { id: 1, title: "Write the README", done: false } },
            );
            assert.deepStrictEqual(yield* call("POST", `${url}/todos/1/complete`), {
                status: 200,
                body: { id: 1, title: "Write the README", done: true },
            });
            assert.deepStrictEqual(yield* call("GET", `${url}/todos`), {
                status: 200,
                body: [{ id: 1, title: "Write the README", done: true }],
            });
        }),
    );

    it.live("rejects a body that is not a new todo", () =>
        Effect.gen(function* () {
            const { url } = yield* serve();

            const blank = yield* call("POST", `${url}/todos`, `{ "title": "   " }`);
            assert.deepStrictEqual(blank, {
                status: 400,
                body: { error: `A todo needs a title.\n  at ["title"]` },
            });
            const malformed = yield* call("POST", `${url}/todos`, `{ "title": `);
            assert.strictEqual(malformed.status, 400);
            assert.deepStrictEqual(yield* call("GET", `${url}/todos`), { status: 200, body: [] });
        }),
    );

    it.live("answers 404 for a todo or a route that does not exist", () =>
        Effect.gen(function* () {
            const { url } = yield* serve();

            assert.deepStrictEqual(yield* call("POST", `${url}/todos/7/complete`), {
                status: 404,
                body: { error: "No todo has id 7." },
            });
            assert.deepStrictEqual(yield* call("DELETE", `${url}/todos`), {
                status: 404,
                body: { error: "Nothing at DELETE /todos." },
            });
        }),
    );

    it.live("streams every change as a server-sent event", () =>
        Effect.gen(function* () {
            const { url } = yield* serve();
            const lines = yield* openEvents(url);
            // The stream opens with a keep-alive comment once it is subscribed to changes.
            assert.strictEqual(yield* Queue.take(lines), ": keep-alive");

            yield* call("POST", `${url}/todos`, `{ "title": "Ship it" }`);
            yield* call("POST", `${url}/todos/1/complete`);

            assert.deepStrictEqual(yield* Queue.takeN(lines, 4), [
                "event: Created",
                `data: {"id":1,"title":"Ship it","done":false}`,
                "event: Completed",
                `data: {"id":1,"title":"Ship it","done":true}`,
            ]);
        }),
    );

    it.live("interrupts the event stream of a client that disconnects", () =>
        Effect.gen(function* () {
            const stopped = yield* Deferred.make<void>();
            // The real todos, whose event streams report when they stop.
            const todos = Layer.effect(
                Todos.Todos,
                Effect.gen(function* () {
                    const todos = yield* Todos.Todos;
                    const changes = todos.changes.pipe(
                        Stream.ensuring(Deferred.succeed(stopped, undefined)),
                    );
                    return { ...todos, changes };
                }),
            ).pipe(Layer.provide(Todos.layer));
            const { url } = yield* serve(todos);
            const disconnect = new AbortController();
            const lines = yield* openEvents(url, disconnect.signal);
            assert.strictEqual(yield* Queue.take(lines), ": keep-alive");

            disconnect.abort();
            yield* Deferred.await(stopped);
        }),
    );

    it.live("ends every open event stream when it shuts down", () =>
        Effect.gen(function* () {
            const server = yield* Effect.promise(() => listen(0));
            const lines = yield* openEvents(server.url);
            assert.strictEqual(yield* Queue.take(lines), ": keep-alive");

            yield* Effect.promise(() => server.shutdown());
            assert.deepStrictEqual(yield* Queue.collect(lines), []);
        }),
    );
});
