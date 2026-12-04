# Book search: a Vite browser app

A single page that searches a book catalog as you type, written with `@corescript/std` and plain DOM code. Typing settles for 250 ms before a search starts; a query too short to search says why instead; a new search interrupts the one still running, which aborts its request (watch the browser's network panel while you type); the last query that found books comes back when the page reloads. The page's Content Security Policy refuses `eval`, and nothing needs it.

```sh
mise run examples:web-vite          # Vite's dev server; open the URL it prints
mise run examples:web-vite:test     # the search logic under Node, with virtual time
mise run examples:web-vite:browser  # `vite build`, then the built app in headless Chromium
```

The catalog is a stub API that Vite's dev and preview servers answer at `/api/books?q=…`, 500 ms after each request ([`plugins/catalogApi.ts`](plugins/catalogApi.ts)).

## Schema codecs compiled ahead of time

[`src/domain.ts`](src/domain.ts) declares the schemas, and the app decodes with functions generated from them: `import { decodeQuery } from "./domain.codecs.js"`. No such file exists on disk. [`plugins/schemaCodecs.ts`](plugins/schemaCodecs.ts) answers that import, in the dev server, the tests and `vite build`, with the module `SchemaAOTCompiler.compileModule` generates from the schemas `domain.ts` exports: for each Schema `X`, `decodeX` behaves as `Schema.decodeUnknownResult(X)`, with the same values, issues and messages, but is plain code written for that one schema, which imports only `@corescript/std/schema/SchemaCompiler/standalone`. [`src/domain.codecs.d.ts`](src/domain.codecs.d.ts) types them, and [`test/codecs.test.ts`](test/codecs.test.ts) checks them against the interpreter.

A schema the compiler cannot generate (a class, or a check or transformation that is not built in) still works: its function calls the interpreter, and the build says so. With `Schema.Trim` in `Query`, for example, `vite build` prints `[plugin schema-codecs] decodeQuery calls the interpreter: it uses a transformation that is not a built-in.` That is why `Query` is a checked `Schema.String` and the app trims what the user typed itself.

Nothing in the app calls `Schema` at run time any more (its one error class is a `Data.TaggedError`), so the bundle leaves Schema, SchemaAST and the interpreter out. The app's script, as `vite build` writes it:

| Schema decoding                                                   | Minified  | gzip -9  | Brotli 11 |
| ----------------------------------------------------------------- | --------- | -------- | --------- |
| Decoders installed in the registry (`SchemaAOTCompiler.compile`)  | 132,990 B | 44,555 B | 39,858 B  |
| `compileModule`, with `CatalogError` still a `Schema.TaggedError` | 124,407 B | 42,295 B | 37,940 B  |
| `compileModule`, and no `Schema` at run time (this app)           | 77,719 B  | 26,792 B | 24,348 B  |

## What it exercises

| CS-0002 feature                   | Where                                                                                                                                                                   |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Context.Service`, `Layer`        | [`src/Catalog.ts`](src/Catalog.ts) (over `fetch`, with `Effect.tryPromise`) and [`src/LastSearch.ts`](src/LastSearch.ts) (over `localStorage`)                          |
| `ManagedRuntime`                  | [`src/main.ts`](src/main.ts) runs the app from one runtime built from both layers                                                                                       |
| `Effect.gen`, `Effect.fn`         | [`src/main.ts`](src/main.ts), [`src/search.ts`](src/search.ts), [`src/Catalog.ts`](src/Catalog.ts)                                                                      |
| `Stream`, structured concurrency  | [`src/search.ts`](src/search.ts): `Stream.fromEventListener`, `Stream.debounce`, and `Stream.switchMap`, which interrupts the previous search                           |
| Schema, ahead-of-time             | [`plugins/schemaCodecs.ts`](plugins/schemaCodecs.ts): the query, the API's answer and the stored query are decoded by generated functions, never cast                   |
| Schema, interpreted               | [`test/codecs.test.ts`](test/codecs.test.ts): `Schema.decodeUnknownResult` is the reference the generated functions must match, value for value and message for message |
| `@corescript/vitest`, `TestClock` | [`test/search.test.ts`](test/search.test.ts): `it.layer` with a fresh layer per test, `it.effect`, and virtual time for the debounce and the interruption               |
| Scoped resources in tests         | [`test/app.browser.ts`](test/app.browser.ts): `vite preview` and Chromium as layers that release themselves                                                             |
