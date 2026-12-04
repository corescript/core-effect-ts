# Guestbook: a Cloudflare Worker

A Worker (`export default { fetch }`) that keeps a guestbook in Workers KV. Signing it decodes the JSON body with Schema; reading it streams every entry back as NDJSON while the entries are still being read from KV, eight at a time, page by page.

```sh
mise run examples:worker-cf        # serves on http://localhost:8787 in workerd (PORT changes it); Ctrl-C stops it
mise run examples:worker-cf:test   # the Worker's tests, inside workerd
```

Then, in another terminal:

```sh
curl -X POST localhost:8787/entries -d '{ "name": "Ada", "message": "Lovely engine." }'
curl localhost:8787/entries
```

No Wrangler is involved: [`dev.ts`](dev.ts) bundles the Worker with esbuild and runs it with Miniflare, keeping the KV namespace in `.miniflare/` between runs, and the tests run in workerd through `@cloudflare/vitest-plugin`. Both take the Worker's configuration from [`miniflare.ts`](miniflare.ts).

## What it exercises

| CS-0002 feature                  | Where                                                                                                                                                                      |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Context.Service`, `Layer`       | [`src/Guestbook.ts`](src/Guestbook.ts): the guestbook over a KV namespace, with `Effect.tryPromise` around each KV call                                                    |
| `ManagedRuntime`                 | [`src/worker.ts`](src/worker.ts): one runtime per isolate, made at module scope without doing any I/O there                                                                |
| `Effect.gen`, `Effect.fn`        | [`src/routes.ts`](src/routes.ts) and [`src/Guestbook.ts`](src/Guestbook.ts); typed errors become 400 and 503 through `Effect.catchTags`                                    |
| Schema, interpreted              | [`src/Guestbook.ts`](src/Guestbook.ts): the request body and every stored entry are decoded with `Schema.fromJsonString`                                                   |
| `Stream`, structured concurrency | `Stream.paginate` over KV's pages, `Stream.mapEffect` with `concurrency: 8`, and `Stream.toReadableStream` as the response body; a client that stops reading interrupts it |
| `@corescript/vitest`             | [`test/worker.test.ts`](test/worker.test.ts): `it.effect`, `it.layer` over the real KV binding, `TestClock`, and a stub guestbook for the storage-failure path             |
