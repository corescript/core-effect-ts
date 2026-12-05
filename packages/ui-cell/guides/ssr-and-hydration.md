---
id: guide.ssr-and-hydration
title: Server rendering and hydration
---

# Server rendering and hydration

## What it does

Server rendering includes every blocking cell's content, and hydration adopts the data the server loaded, so the browser runs none of those loaders again.

A cell's loader runs as a query, and its fetch settles only once its blocking subtree has loaded, so the server render, which waits for queries until they settle or its budget runs out, waits for the whole blocking subtree. The rendered state carries each cell's settled entry, and hydration adopts those entries into the browser's mount. A loader that dies is logged where it ran and shows `failed(h, undefined)`: its details never reach the HTML or the state. A blocking cell that nothing waited for reports `Cell.CellNotAwaited`. The TSDoc of [`src/Cell.ts`](../src/Cell.ts) states the contract.

## How to use it

1. Render the same root component on the server and in the browser, with `Cell.layer` provided at its root.
2. On the server, render it with `HtmlServer.renderToHtml(App, props, { budget })` and send `rendered.html` with `HtmlServer.serializeState(rendered.state)` inside a `<script type="application/json">`.
3. In the browser, parse that state and hydrate: `HtmlHydrate.hydrate(App, props, container, state)`. Cells whose entries the server shipped show their content at once and fetch nothing.
4. Give a loader's typed failures an `error` Schema. A cell stores its failure with its query entry, so the failure the server rendered ships in the state through that Schema and the browser shows the same `failed` view.
5. To see `Cell.CellNotAwaited` and the query cache's other problems somewhere other than `console.warn`, provide `Query.Problems` where the tree mounts.

## Worked example

```ts
import { Cell } from "@corescript/ui-cell";
import { Effect, Layer, Schema } from "effect";
import { Component, Query, Renderer } from "effect/ui";
import { Html, HtmlHydrate, HtmlServer } from "effect/ui/html";

const Greeting = Cell.make("Greeting", {
    props: Schema.Struct({ name: Schema.String }),
    load: ({ name }) => Effect.succeed(`Hello, ${name}.`),
    view: (h, text) => h.h1.children(text),
});

const App = Html.component({ name: "App", model: Schema.Null, message: Schema.Never })
    .make({
        init: () => null,
        update: $ => $.model,
        view: h => h.main.children(Greeting(h, { props: { name: "Ada" } })),
    })
    .pipe(Component.provide(Cell.layer));

// On the server: the HTML and the state to hydrate from.
export const renderPage = Effect.gen(function* () {
    const rendered = yield* HtmlServer.renderToHtml(App, {}, { budget: "2 seconds" });
    const state = HtmlServer.serializeState(rendered.state);
    return `<div id="app">${rendered.html}</div><script id="state" type="application/json">${state}</script>`;
});

const reportProblems = Layer.succeed(Query.Problems, problem => {
    if (problem._tag === "CellNotAwaited") console.error(problem.message);
});

// In the browser: adopt the server's nodes and query entries.
export const hydratePage = (container: Element, state: Renderer.State) =>
    Layer.launch(HtmlHydrate.hydrate(App, {}, container, state)).pipe(
        Effect.provide(reportProblems),
    );
```

`renderPage` returns `<h1>Hello, Ada.</h1>` inside the cell's `<div data-cell="Greeting" aria-busy="false">`, and `hydratePage` makes that markup live without running `Greeting`'s loader in the browser.

## Limits and edge cases

- Read data is public. The state holds every settled entry, typed failures included, encoded with their Schemas. Keep secrets out of loader results and typed errors; only defects are redacted.
- A `pending` cell whose loader misses the budget renders its pending view on the server and loads in the browser. A blocking cell that misses it renders an empty element and loads in the browser too.
- No Command runs on the server. A cell that settles on an escalated failure during a server render shows nothing there: the Command that hands the failure to `Cell.Escalation`, or shows `failed(h, undefined)` when the tree provides none, runs only in the browser.
- Hydration fills only the query cache of the mount it hydrates. `get` and `invalidate` find the shipped entries only when they run inside that tree (see [Upstream gaps](./upstream-gaps.md), UI-27).
- `CellNotAwaited` means a blocking cell mounted below a ready cell before its data loaded: the in-memory render that finds a view's cells did not see it, so nothing waited for it, and it shows nothing until its data arrives. Its `cell` field names the cell. Place the cell where its placer's first render shows it, outside headless closures, unloaded lazy components and features, or give it a `pending` view (see [Upstream gaps](./upstream-gaps.md), UI-28).
