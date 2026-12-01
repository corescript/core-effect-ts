# Book search: a Vite browser app

A single page that searches a book catalog as you type, written with `@corescript/std` and plain DOM code. Typing settles for 250 ms before a search starts; a query too short to search says why instead; a new search interrupts the one still running, which aborts its request (watch the browser's network panel while you type); the last query that found books comes back when the page reloads. The page's Content Security Policy refuses `eval`, and nothing needs it.

```sh
mise run examples:web-vite          # Vite's dev server; open the URL it prints
mise run examples:web-vite:test     # the search logic under Node, with virtual time
mise run examples:web-vite:browser  # `vite build`, then the built app in headless Chromium
```

The catalog is a stub API that Vite's dev and preview servers answer at `/api/books?q=…`, 500 ms after each request ([`plugins/catalogApi.ts`](plugins/catalogApi.ts)).

## What it exercises

| CS-0002 feature                   | Where                                                                                                                                                                                                       |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Context.Service`, `Layer`        | [`src/Catalog.ts`](src/Catalog.ts) (over `fetch`, with `Effect.tryPromise`) and [`src/LastSearch.ts`](src/LastSearch.ts) (over `localStorage`)                                                              |
| `ManagedRuntime`                  | [`src/main.ts`](src/main.ts) runs the app from one runtime built from both layers                                                                                                                           |
| `Effect.gen`, `Effect.fn`         | [`src/main.ts`](src/main.ts), [`src/search.ts`](src/search.ts), [`src/Catalog.ts`](src/Catalog.ts)                                                                                                          |
| `Stream`, structured concurrency  | [`src/search.ts`](src/search.ts): `Stream.fromEventListener`, `Stream.debounce`, and `Stream.switchMap`, which interrupts the previous search                                                               |
| Schema, interpreted               | [`src/domain.ts`](src/domain.ts): the query, the API's answer and the stored query are decoded, never cast                                                                                                  |
| Schema, ahead-of-time             | [`plugins/schemaCodecs.ts`](plugins/schemaCodecs.ts) compiles every Schema `src/domain.ts` exports with `SchemaAOTCompiler` at build time; `import "virtual:schema-codecs"` installs the generated decoders |
| `@corescript/vitest`, `TestClock` | [`test/search.test.ts`](test/search.test.ts) (`it.layer`, `it.effect`), [`test/codecs.test.ts`](test/codecs.test.ts) (compiled decoders decode as the interpreter does)                                     |
| Scoped resources in tests         | [`test/app.browser.ts`](test/app.browser.ts): `vite preview` and Chromium as layers that release themselves                                                                                                 |
