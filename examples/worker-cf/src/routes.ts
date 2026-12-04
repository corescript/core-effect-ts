import { Effect, Schema, Stream } from "@corescript/std";

import * as Guestbook from "./Guestbook.ts";

const decodeNewEntry = Schema.decodeUnknownEffect(Schema.fromJsonString(Guestbook.NewEntry));

const ndjson = (entry: Guestbook.Entry): string => `${JSON.stringify(entry)}\n`;

/** `POST /entries` with `{ "name": string, "message": string }`, and `GET /entries` as NDJSON. */
export const handle = Effect.fn("handle")(
    function* (request: Request) {
        const guestbook = yield* Guestbook.Guestbook;
        const { pathname } = new URL(request.url);
        switch (`${request.method} ${pathname}`) {
            case "POST /entries": {
                const body = yield* Effect.promise(() => request.text());
                const entry = yield* guestbook.sign(yield* decodeNewEntry(body));
                return Response.json(entry, { status: 201 });
            }
            case "GET /entries": {
                // The body streams while KV is still being read; a client that stops reading
                // cancels the stream, which interrupts the reads in flight.
                const body = guestbook.entries.pipe(
                    Stream.map(ndjson),
                    Stream.encodeText,
                    Stream.toReadableStream(),
                );
                return new Response(body, { headers: { "content-type": "application/x-ndjson" } });
            }
            default:
                return Response.json(
                    { error: `Nothing at ${request.method} ${pathname}.` },
                    { status: 404 },
                );
        }
    },
    Effect.catchTags({
        SchemaError: error =>
            Effect.succeed(Response.json({ error: error.message }, { status: 400 })),
        StorageError: error =>
            Effect.succeed(Response.json({ error: error.message }, { status: 503 })),
    }),
);
