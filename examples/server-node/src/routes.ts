import type { IncomingMessage } from "node:http";

import { Effect, Schema, Stream } from "@corescript/std";
import { text } from "node:stream/consumers";

import type { TodoEvent } from "./domain.ts";

import { NewTodo } from "./domain.ts";
import * as Todos from "./Todos.ts";

/** What a route answers: JSON, or server-sent events for as long as the client listens. */
export type Reply =
    | { readonly _tag: "Json"; readonly status: number; readonly body: unknown }
    | { readonly _tag: "Events"; readonly events: Stream.Stream<string> };

export const json = (status: number, body: unknown): Reply => ({ _tag: "Json", status, body });

const decodeNewTodo = Schema.decodeUnknownEffect(Schema.fromJsonString(NewTodo));

const serverSentEvent = (event: TodoEvent): string =>
    `event: ${event._tag}\ndata: ${JSON.stringify(event.todo)}\n\n`;

// Proxies close a connection that stays silent for long; a comment line every 15 s keeps it open.
const keepAlive = Stream.tick("15 seconds").pipe(Stream.map(() => ": keep-alive\n\n"));

/**
 * `GET /todos`, `POST /todos` with `{ "title": string }`, `POST /todos/<id>/complete`, and
 * `GET /todos/events`, which streams every change as a server-sent event.
 */
export const route = Effect.fn("route")(
    function* (request: IncomingMessage) {
        const todos = yield* Todos.Todos;
        const { pathname } = new URL(request.url ?? "/", "http://localhost");
        const completion = /^\/todos\/(\d+)\/complete$/.exec(pathname);
        if (request.method === "POST" && completion !== null) {
            return json(200, yield* todos.complete(Number(completion[1])));
        }
        switch (`${request.method} ${pathname}`) {
            case "GET /todos":
                return json(200, yield* todos.list);
            case "POST /todos": {
                const body = yield* Effect.promise(() => text(request));
                const { title } = yield* decodeNewTodo(body);
                return json(201, yield* todos.create(title));
            }
            case "GET /todos/events": {
                const changes = todos.changes.pipe(Stream.map(serverSentEvent));
                return { _tag: "Events", events: Stream.merge(changes, keepAlive) } satisfies Reply;
            }
            default:
                return json(404, { error: `Nothing at ${request.method} ${pathname}.` });
        }
    },
    Effect.catchTags({
        SchemaError: error => Effect.succeed(json(400, { error: error.message })),
        TodoNotFound: error => Effect.succeed(json(404, { error: `No todo has id ${error.id}.` })),
    }),
);
