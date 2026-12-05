---
id: guide.reloading-and-invalidation
title: Reloading and invalidation
---

# Reloading and invalidation

## What it does

A cell reloads without resetting the state around it: it keeps showing its last content, marked `aria-busy="true"`, until the new result and its blocking subtree have loaded.

A cell runs its loader again when it is reloaded or its entry is invalidated. The components around it keep their state, and a component view inside it keeps its Model. `Cell.reload($)` reloads the nearest cell above a component, `NoteDetail.reload(props?)` reloads one cell from anywhere, `NoteDetail.invalidate(props)` marks an entry stale, and `tags` let a Command reload cells in place. The TSDoc of [`src/Cell.ts`](../src/Cell.ts) states the contract.

## How to use it

1. To reload the cell a component is in, return `Cell.reload($)` from its `update`. It sends `Cell.Message.RequestedReload()` to `Cell.Current`, the nearest cell above, which reloads its entry and the cells its content places. A component that does this compiles only where a cell is above it: its requirements include `Component.Shared<"Cell">`, which only a cell provides.
2. To reload a particular cell, issue its Command from an `update`: `$.run(NoteDetail.reload({ id }))` reloads that entry and the cells below it. `NoteDetail.reload()`, without props, marks every entry of `NoteDetail` stale, so the mounted ones reload, but leaves the cells below them alone.
3. To mark an entry stale without reloading it now, run `NoteDetail.invalidate({ id })`, an Effect that needs the tree's `Query.Cache`. A mounted entry reloads at once; otherwise the next `get` or the next mount runs the loader again. Run it inside the mounted tree, as `get`: in a Command's body, a Subscription, or a Layer built with `Component.provide`.
4. To reload cells whenever some data changes, give them `tags: [Query.Tag("notes")]` and list the tag in a Command's `invalidates`. When the Command's run ends, however it ends, every mounted cell with the tag reloads in place.
5. To show a cell's state below it, read `Cell.Current`: with `reads: { cell: Cell.Current }`, `h.reads.cell.status` is `"loading"` before the first result, `"reloading"` while a newer one loads behind the shown content, `"ready"` once it has, and `"failed"` when the last load failed.

A cell's result stays fresh until one of these happens, unless the cell sets `staleTime`.

## Worked example

A refresh button that reloads whichever cell it is placed in, and shows that cell's status:

```ts
import { Cell } from "@corescript/ui-cell";
import { Effect, Schema } from "effect";
import { Command, Query, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

const Msg = UiSchema.TaggedEnum({ ClickedRefresh: {} });

export const RefreshButton = Html.component({
    name: "RefreshButton",
    model: Schema.Null,
    message: Msg,
    reads: { cell: Cell.Current },
}).make({
    init: () => null,
    update: $ => Cell.reload($),
    view: h =>
        h.button
            .on("click", Msg.ClickedRefresh())
            .children(h.reads.cell.status === "reloading" ? "Refreshing…" : "Refresh"),
});

const notesTag = Query.Tag("notes");

export const NoteCount = Cell.make("NoteCount", {
    props: Schema.Struct({}),
    tags: [notesTag],
    load: () => Effect.succeed(3),
    view: (h, count) => h.section.children(h.p.children(`${count} notes`), RefreshButton(h, {})),
});

export class AddNote extends Command.Service<AddNote>()("notes/AddNote", {
    args: { title: Schema.String },
    invalidates: () => [notesTag],
}) {}
```

Clicking "Refresh" in `NoteCount` reloads `NoteCount`: the count stays on screen, the cell's element is `aria-busy="true"` and the button reads "Refreshing…" until the loader settles. When an `AddNote` run ends, `NoteCount` reloads the same way, wherever it is mounted.

## Limits and edge cases

- `Cell.reload($)` reaches only the nearest cell above. Use the cell's own `reload` to reach another.
- `reload()` without props does not cascade: cells below an entry it reloads keep their data.
- A reload of a blocking cell holds its old content until the new blocking subtree settles. A `pending` child below it reloads behind its own last content.
- `invalidate` and `get` use the query cache of the mount they run in. Run outside the mounted tree, they use another cache and the mounted cells never see it (see [Upstream gaps](./upstream-gaps.md), UI-27).
- A Command's `invalidates` runs on every exit of its run, a failure included.
