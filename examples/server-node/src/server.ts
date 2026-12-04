import type { ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import { Effect, Layer, ManagedRuntime, Stream } from "@corescript/std";
import { once } from "node:events";
import { createServer } from "node:http";

import type { Reply } from "./routes.ts";

import { json, route } from "./routes.ts";
import * as Todos from "./Todos.ts";

const respond = (response: ServerResponse, reply: Reply): Effect.Effect<void> => {
    switch (reply._tag) {
        case "Json":
            return Effect.sync(() => {
                response.writeHead(reply.status, { "content-type": "application/json" });
                response.end(JSON.stringify(reply.body));
            });
        case "Events":
            return Effect.sync(() => {
                response.writeHead(200, {
                    "content-type": "text/event-stream",
                    "cache-control": "no-store",
                    // Nothing reuses the connection of an event stream; closing it when the stream
                    // ends lets shutdown finish without waiting out the keep-alive timeout.
                    connection: "close",
                });
            }).pipe(
                Effect.andThen(
                    Stream.runForEach(reply.events, event =>
                        Effect.sync(() => response.write(event)),
                    ),
                ),
                Effect.ensuring(Effect.sync(() => response.end())),
            );
    }
};

export interface RunningServer {
    readonly url: string;
    /** Stops taking connections and disposes the runtime, which ends every open event stream. */
    readonly shutdown: () => Promise<void>;
}

/** Serves the todo API on `port` (0 picks a free one) with the services `layer` builds. */
export const listen = async (
    port: number,
    layer: Layer.Layer<Todos.Todos> = Todos.layer,
): Promise<RunningServer> => {
    const runtime = ManagedRuntime.make(layer);
    const server = createServer((request, response) => {
        // A client that goes away interrupts its request's fiber, and the work it was doing.
        const disconnected = new AbortController();
        response.once("close", () => disconnected.abort());
        const handle = route(request).pipe(
            Effect.flatMap(reply => respond(response, reply)),
            Effect.catchDefect(defect =>
                Effect.logError("The request failed", defect).pipe(
                    Effect.andThen(
                        response.headersSent
                            ? Effect.void
                            : respond(response, json(500, { error: "Something went wrong." })),
                    ),
                ),
            ),
        );
        runtime.runFork(handle, { signal: disconnected.signal });
    });

    await once(server.listen(port), "listening");
    const { port: bound } = server.address() as AddressInfo;
    return {
        url: `http://localhost:${bound}`,
        shutdown: async () => {
            const closed = once(server.close(), "close");
            await runtime.dispose();
            await closed;
        },
    };
};
