# @corescript/ui-cell

Cells for [Effect UI](https://effect.website) (`effect/ui`): components that own one Effect loader whose result becomes their view's props. A cell without a `pending` view blocks whatever brings it in until it and every blocking cell below it have loaded, so a page arrives whole instead of in pieces. A loader's typed failures stay inside its cell, and a cell reloads without resetting the state of the components around it. Cells need no router.

```sh
npm install @corescript/ui-cell effect@~4.2.0
```

`effect` is a peer dependency: the program and its cells share one Effect runtime.

```ts
import { Cell } from "@corescript/ui-cell";
import { Effect, Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

class NoteMissing extends Schema.TaggedError<NoteMissing>()("NoteMissing", {
    id: Schema.String,
}) {}

const notes = new Map([["welcome", { title: "Welcome", body: "This note loaded with its cell." }]]);

export const NoteDetail = Cell.make("NoteDetail", {
    props: Schema.Struct({ id: Schema.String }),
    error: NoteMissing,
    load: ({ id }) =>
        Effect.gen(function* () {
            const note = notes.get(id);
            if (note === undefined) return yield* new NoteMissing({ id });
            return note;
        }),
    view: (h, note) => h.article.children(h.h1.children(note.title), h.p.children(note.body)),
    failed: (h, error) =>
        h.p.children(error === undefined ? "Something went wrong." : `No note ${error.id}.`),
});

export const App = Html.component({ name: "App", model: Schema.Null, message: Schema.Never })
    .make({
        init: () => null,
        update: $ => $.model,
        view: h => h.main.children(NoteDetail(h, { props: { id: "welcome" } })),
    })
    .pipe(Component.provide(Cell.layer));
```

`Cell.layer` is provided once, at the root of the mounted tree. A cell is placed like any component, `NoteDetail(h, { props: { id } })`, and renders one `<div data-cell="NoteDetail">` around its content, with `aria-busy="true"` while it loads or reloads.

## Documentation

This package carries its documentation for the version installed. [INDEX.md](./INDEX.md) lists the guides and every import path:

- [Cells and loading](./guides/cells-and-loading.md)
- [Reloading and invalidation](./guides/reloading-and-invalidation.md)
- [Server rendering and hydration](./guides/ssr-and-hydration.md)
- [Upstream gaps](./guides/upstream-gaps.md)

Every export of [`src/Cell.ts`](./src/Cell.ts) carries TSDoc, which editors show from the installed declarations.

## License

MIT. See [LICENSE](https://github.com/corescript/core-effect-ts/blob/main/LICENSE).
