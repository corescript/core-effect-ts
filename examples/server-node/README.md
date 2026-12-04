# Todos with live updates: a Node HTTP server

A todo API on Node's own `node:http`, whose every request runs as an Effect program in one `ManagedRuntime`. Changes reach every listener as server-sent events. A client that disconnects interrupts its request's fiber; stopping the server disposes the runtime, which ends every open event stream before the process exits.

```sh
mise run examples:server-node        # serves on http://localhost:3000 (PORT changes it); Ctrl-C stops it
mise run examples:server-node:test   # starts it on a free port and exercises every route
```

Then, in another terminal:

```sh
curl -N localhost:3000/todos/events                               # keep this one open
curl -X POST localhost:3000/todos -d '{ "title": "Try it out" }'
curl -X POST localhost:3000/todos/1/complete
curl -X POST localhost:3000/todos -d '{ "title": "" }'           # 400, with Schema's explanation
```

## What it exercises

| CS-0002 feature                  | Where                                                                                                                                                           |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Context.Service`, `Layer`       | [`src/Todos.ts`](src/Todos.ts): todos in a `Ref`, changes on a `PubSub` that the layer shuts down when it is released                                           |
| `ManagedRuntime`                 | [`src/server.ts`](src/server.ts) runs each request with `runtime.runFork(…, { signal })`, and `shutdown` disposes the runtime                                   |
| `Effect.gen`, `Effect.fn`        | [`src/routes.ts`](src/routes.ts) and [`src/Todos.ts`](src/Todos.ts); typed errors become 400 and 404 through `Effect.catchTags`                                 |
| Schema, interpreted              | [`src/domain.ts`](src/domain.ts): the request body is decoded with `Schema.fromJsonString`                                                                      |
| `Stream`, structured concurrency | `GET /todos/events` merges the changes with a keep-alive tick (`Stream.merge`) and writes them while the client listens; its disconnection interrupts the fiber |
| `@corescript/vitest`             | [`test/server.test.ts`](test/server.test.ts): `it.live`, the server as a scoped resource, and the event stream read back with `Stream.fromReadableStream`       |
