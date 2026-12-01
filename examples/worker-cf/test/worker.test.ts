import { Effect, Layer, Schema, Stream } from "@corescript/std";
import { TestClock } from "@corescript/std/testing";
import { assert, beforeEach, describe, it } from "@corescript/vitest";
import { reset } from "cloudflare:test";
import { env } from "cloudflare:workers";

import * as Guestbook from "../src/Guestbook.ts";
import { handle } from "../src/routes.ts";
import worker from "../src/worker.ts";

beforeEach(() => reset());

const call = (method: string, path: string, body?: string) =>
    Effect.promise(() =>
        worker.fetch(new Request(`https://guestbook.test${path}`, { method, body: body ?? null })),
    );

const json = (response: Response) =>
    Effect.promise(() => response.json()).pipe(
        Effect.map(body => ({ status: response.status, body })),
    );

const decodeEntry = Schema.decodeUnknownEffect(Schema.fromJsonString(Guestbook.Entry));

describe("the Worker", () => {
    it.effect("signs the guestbook", () =>
        Effect.gen(function* () {
            const { status, body } = yield* call(
                "POST",
                "/entries",
                `{ "name": " Ada ", "message": "Lovely engine." }`,
            ).pipe(Effect.flatMap(json));

            assert.strictEqual(status, 201);
            assert.deepInclude(body, { name: "Ada", message: "Lovely engine." });
        }),
    );

    it.effect("rejects an entry that is not valid", () =>
        Effect.gen(function* () {
            assert.deepStrictEqual(
                yield* call("POST", "/entries", `{ "name": "", "message": "Hi" }`).pipe(
                    Effect.flatMap(json),
                ),
                { status: 400, body: { error: `Sign with a name.\n  at ["name"]` } },
            );
            assert.deepStrictEqual(yield* call("GET", "/guestbook").pipe(Effect.flatMap(json)), {
                status: 404,
                body: { error: "Nothing at GET /guestbook." },
            });
        }),
    );

    it.effect("streams every entry back as NDJSON", () =>
        Effect.gen(function* () {
            for (const name of ["Ada", "Grace", "Alan"]) {
                yield* call("POST", "/entries", JSON.stringify({ name, message: "Hello" }));
            }

            const response = yield* call("GET", "/entries");
            assert.strictEqual(response.headers.get("content-type"), "application/x-ndjson");
            const entries = yield* Stream.fromReadableStream({
                evaluate: () => response.body!,
                onError: error => error,
            }).pipe(
                Stream.decodeText,
                Stream.splitLines,
                Stream.mapEffect(line => decodeEntry(line)),
                Stream.runCollect,
            );
            // workerd's clock stands still between I/O, so entries can share a time of signing.
            assert.sameMembers(
                entries.map(entry => entry.name),
                ["Ada", "Grace", "Alan"],
            );
        }),
    );

    it.effect("answers 503 when the guestbook's storage fails", () =>
        Effect.gen(function* () {
            const unavailable = new Guestbook.StorageError({ message: "KV is unavailable." });
            const response = yield* handle(
                new Request("https://guestbook.test/entries", {
                    method: "POST",
                    body: `{ "name": "Ada", "message": "Hello" }`,
                }),
            ).pipe(
                Effect.provide(
                    Layer.succeed(Guestbook.Guestbook, {
                        sign: () => Effect.fail(unavailable),
                        entries: Stream.fail(unavailable),
                    }),
                ),
            );

            assert.deepStrictEqual(yield* json(response), {
                status: 503,
                body: { error: "KV is unavailable." },
            });
        }),
    );
});

describe("Guestbook", () => {
    it.layer(Guestbook.layer(env.GUESTBOOK, { pageSize: 2 }))(it => {
        it.effect("reads every page of the namespace, oldest entry first", () =>
            Effect.gen(function* () {
                const guestbook = yield* Guestbook.Guestbook;
                for (const name of ["Ada", "Grace", "Alan", "Edsger", "Barbara"]) {
                    yield* guestbook.sign({ name, message: "Hello" });
                    yield* TestClock.adjust("1 minute");
                }

                const entries = yield* Stream.runCollect(guestbook.entries);
                assert.deepStrictEqual(
                    entries.map(entry => `${entry.signedAt} ${entry.name}`),
                    [
                        "1970-01-01T00:00:00.000Z Ada",
                        "1970-01-01T00:01:00.000Z Grace",
                        "1970-01-01T00:02:00.000Z Alan",
                        "1970-01-01T00:03:00.000Z Edsger",
                        "1970-01-01T00:04:00.000Z Barbara",
                    ],
                );
            }),
        );
    });
});
