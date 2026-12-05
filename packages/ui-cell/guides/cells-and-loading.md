---
id: guide.cells-and-loading
title: Cells and loading
---

# Cells and loading

## What it does

A cell is an Effect UI component that owns one Effect loader, whose result becomes its view's props. A cell without a `pending` view holds back whatever waits for it until its whole blocking subtree has loaded.

`Cell.make` takes a props Schema, a loader and a view. A loader's typed failures stay inside the cell and show its `failed` view, while a failure marked `Cell.Escalated` leaves the cell for a parent to handle. The TSDoc of [`src/Cell.ts`](../src/Cell.ts) states the contract.

## How to use it

1. Provide `Cell.layer` once, at the root of the mounted tree: `App.pipe(Component.provide(Cell.layer))`. It needs no Router.
2. Name the cell. The name must be unique in the app: it names the cell's query (`cell/<name>`), the `data-cell` attribute of its element and the target of its reloads.
3. Give it `props`, the Schema of what whoever places it passes. Props key the loader's query, so they must encode to JSON.
4. Write `load`, an Effect from the props to what the view shows. Its requirements are services provided above the cell, as for any component.
5. Choose a view. An inline function `(h, props) => content` suits read-only output, and its `props` are inferred from `load`. A component (`Component.Mountable`) suits a view with its own Model and messages; its props type is the type `load` must return.
6. Place the cell like any component: `NoteDetail(h, { props: { id } })`.

### Blocking and pending

Without `pending`, a cell is blocking (`NoteDetail.blocking` is `true`). Its loader runs as a query, and that query's fetch also renders the view's first output in memory to find the cells it places, then waits for the blocking ones. So everything that waits on a cell waits for its whole blocking subtree: `NoteDetail.get(props)` before a navigation commits, a parent cell's own fetch, and a server render.

With `pending`, the cell shows `pending(h)` until its first result arrives and blocks nothing.

### Props changes

When a cell's props change, it keeps its last content on screen, marked `aria-busy="true"`, until the new content and its blocking subtree have loaded. A component view keeps its Model unless the placing view gives the cell a new `key`, and components inside a view function keep theirs as Effect UI reconciles them. A cell whose props do not change is neither reloaded nor remounted.

### Typed failures

List the loader's own failures in `error`, a Schema. `failed(h, error)` receives that error typed as `E | undefined`. It receives `undefined` for a defect (the loader died), which is logged and whose details never reach the view, and for an escalated failure that nothing handles. Without `failed`, the cell shows a plain sentence announced as an alert. A failure stays inside its cell: the cells around it load and show as usual, and a blocking child's failure does not fail its parent.

The cell stores a failure with its query entry, so a failure the server rendered reaches the browser through the `error` Schema, and the browser shows it without running the loader again.

### Escalated failures

An error class that sets `[Cell.EscalatedSymbol]` to `true` is a control signal, such as a redirect that a navigation package defines. The signal itself never reaches `failed`, and `load`'s typed error channel accepts it without adding it to `E`:

- While something waits on the cell, the signal fails that wait: `get(props)` fails with it, and so does the `get` of every cell above it that waits for it, so whatever waits, such as a router before it commits a navigation, can act before anything shows.
- When a cell that is already mounted (a pending cell, or one reloading) settles on a signal, it shows nothing and hands the signal to `handle` of the `Cell.Escalation` service, if the tree provides one. Without it, the cell shows `failed(h, undefined)`. Provide the service beside `Cell.layer`: `Component.provide(Layer.merge(Cell.layer, Layer.succeed(Cell.Escalation, { handle })))`.

`Cell.isEscalated(value)` tells a signal from any other value.

## Worked example

A note page whose note blocks and whose backlinks load behind a placeholder. A missing note shows a message inside the note's cell, and a note that requires signing in escalates.

```ts
import { Cell } from "@corescript/ui-cell";
import { Effect, Layer, Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

class NoteMissing extends Schema.TaggedError<NoteMissing>()("NoteMissing", {
    id: Schema.String,
}) {}

class SignInRequired extends Schema.TaggedError<SignInRequired>()("SignInRequired", {}) {
    readonly [Cell.EscalatedSymbol] = true as const;
}

const notes = new Map([["welcome", { title: "Welcome", body: "Hello.", private: false }]]);

const Backlinks = Cell.make("Backlinks", {
    props: Schema.Struct({ id: Schema.String }),
    load: ({ id }) => Effect.succeed([`Index links to ${id}`]),
    view: (h, links) => h.ul.children(links.map(link => h.li.children(link))),
    pending: h => h.p.children("Loading backlinks…"),
});

export const NoteDetail = Cell.make("NoteDetail", {
    props: Schema.Struct({ id: Schema.String }),
    error: NoteMissing,
    load: ({ id }) =>
        Effect.gen(function* () {
            const note = notes.get(id);
            if (note === undefined) return yield* new NoteMissing({ id });
            if (note.private) return yield* new SignInRequired();
            return { id, title: note.title, body: note.body };
        }),
    view: (h, note) =>
        h.article.children(
            h.h1.children(note.title),
            h.p.children(note.body),
            Backlinks(h, { props: { id: note.id } }),
        ),
    failed: (h, error) =>
        h.p.children(error === undefined ? "Something went wrong." : `No note ${error.id}.`),
});

export const App = Html.component({ name: "App", model: Schema.Null, message: Schema.Never })
    .make({
        init: () => null,
        update: $ => $.model,
        view: h => h.main.children(NoteDetail(h, { props: { id: "welcome" } })),
    })
    .pipe(
        Component.provide(
            Layer.merge(
                Cell.layer,
                Layer.succeed(Cell.Escalation, {
                    handle: error => Effect.logInfo("Sign in first", error),
                }),
            ),
        ),
    );
```

Mounting `App` shows the note, with "Loading backlinks…" until the backlinks arrive. `NoteDetail.get({ id: "welcome" })` settles once the note has loaded; it does not wait for `Backlinks`, which has a `pending` view. With `{ id: "missing" }` the note's cell shows "No note missing." and nothing else on the page changes.

## Limits and edge cases

- The in-memory render that finds a view's cells renders each component with its `init` Model, enters component children and the content passed to slots, and stops at each cell it finds, which its own fetch walks. It cannot enter headless components' closures, lazy components that have not loaded, or features, so a blocking cell placed only there is not waited for: it reports `Cell.CellNotAwaited` (see [Server rendering and hydration](./ssr-and-hydration.md)) and shows nothing until its data arrives.
- A cell placed only after its placer's Model changes is not part of the first render either, and is not waited for.
- Each cell renders its own `<div data-cell="<name>">` around its content, even when that content is empty (see [Upstream gaps](./upstream-gaps.md), UI-26).
- `failed` cannot tell a defect from an unhandled escalation: both arrive as `undefined`.
