---
ui-cell: minor
---

# Add @corescript/ui-cell, data-loading cells for Effect UI

A cell is an Effect UI component that owns one Effect loader whose result becomes its view's props. `Cell.make(name, { props, load, view })` takes Schema-encoded props and a view that is either an Effect UI component or a function `(h, props) => content` whose props are inferred from the loader. A cell without a `pending` view blocks: `MyCell.get(props)` settles only once its loader and every blocking cell in its first render have loaded into the query cache, so a page can hold a navigation until its data is ready and then appear at once. A reload or a props change keeps the previous content on screen, marked `aria-busy`, until the new data has loaded, and the view keeps its Model. `Cell.reload($)` reloads the nearest enclosing cell; `MyCell.reload(props?)`, `invalidate` and `tags` target a cell from anywhere.

A loader's typed failures stay inside the cell and reach `failed(h, error)` typed; defects are logged and reach it as `undefined`, so their details never reach the client. Errors branded `Cell.Escalated` leave the cell instead: they fail `get` for a router or a server render to handle, and after mount they go to an optional `Cell.Escalation` service. `Cell.layer` provides what cells need and requires no `Router`. Server rendering includes the blocking subtree, and hydration fetches nothing the server shipped.

The package peer-depends on `effect` `~4.2.0`, because `@corescript/std` does not project Effect UI yet. Its documentation for coding agents ships inside it: `README.md`, task guides in `guides/`, and `INDEX.md`, pinned to the installed version.
