---
id: guide.upstream-gaps
title: Upstream gaps
---

# Upstream gaps

## What it does

Three gaps in Effect UI, as `effect@4.2.0` ships it in `effect/ui`, shape how cells work: UI-26, UI-27 and UI-28.

UI-26 is that a child's empty view never shows its later content, UI-27 that each mount owns a query cache that hydration fills and nothing exposes, and UI-28 that the walk of a page's first render is private. This guide says what each gap is, what `@corescript/ui-cell` does about it, and what that means for code using cells. The IDs are the ones CoreScript's templates catalogue the gaps under. Paths are relative to `src/ui/` in the `effect` package.

## How to use it

1. Style and test cells through their wrapper element, `<div data-cell="<name>" aria-busy="…">`, which every cell renders around its content (UI-26).
2. Run `get` and `invalidate` inside the mounted tree whose cells they serve: in a Command's body, a Subscription, or a Layer built with `Component.provide` (UI-27).
3. Place blocking cells where their placer's first render shows them, or give them a `pending` view, and watch for `Cell.CellNotAwaited` (UI-28).

### UI-26: an empty child view never shows its later content

A child component's view, or a headless closure, that returns `[]` and later a node never shows the node, and reports no error; a root component's view does. One that returns `null` fails with a `TypeError` in the development-mode path check (`checkChildPaths`, `internal/paths.ts:164`).

A cell's content is often empty: before its first result when it has no `pending` view, and after an escalated failure that `Cell.Escalation` handles. So every cell renders one `div` element of its own around its content, with `data-cell` set to its name and `aria-busy` set to `"true"` while it loads or reloads. The element is always there, and Effect UI updates its children.

### UI-27: each mount owns its query cache

A mount builds its own query cache under `Query.Cache`'s key, over any cache provided around it (`internal/runtime.ts:329-363, 706-707`), and nothing exposes it. A cache built outside and handed to the root with `Component.provide` does serve the subtree (`internal/queryRun.ts:72-90`), but hydration fills only the mount's own cache (`internal/runtime.ts:691-695`), so a server-rendered subtree using a provided cache would fetch again.

Cells are server-rendered, so their queries live in the mount's own cache: each cell's loader is attached inside the tree. Code that waits on or fills that cache, such as a navigation engine's precommit handler calling `get(props)`, runs inside the tree; code outside reaches it through a Subscription in the root that captures the tree's context. `get` or `invalidate` run against another cache does nothing visible to the mounted cells.

### UI-28: the walk of a first render is private

`Router.prefetch` walks a page's first render to find its queries, but that walk is private (`internal/prefetch.ts:242-353`), and it starts fetches without reporting them or waiting for them.

A cell's fetch walks its view's first render itself, with what Effect UI makes public: a component's `init` and `view` members and the shape of a placed child. It renders each component with its `init` Model (the Commands `init` returns are dropped) and with no query results, enters component children and the content passed to their slots, and stops at each cell it finds, whose own fetch walks it. Reads of the nearest cell see it `ready`, and optional reads of other owners see none. It does not run headless components' closures, enter lazy components that have not loaded or features, or enter a component whose `init` or `view` throws or that requires another owner. A blocking cell placed only where the walk cannot go is not waited for, and reports `Cell.CellNotAwaited` through `Query.Problems` when it mounts below a ready cell.

## Worked example

A blocking cell named `NoteDetail`, placed with `NoteDetail(h, { props: { id: "welcome" } })`, renders this element while it loads and before its loader has a result, so Effect UI always has a node to update:

```html
<div data-cell="NoteDetail" aria-busy="true"></div>
```

Once the note has loaded, the same element holds the view's content and says it is no longer busy:

```html
<div data-cell="NoteDetail" aria-busy="false"><article><h1>Welcome</h1></article></div>
```

## Limits and edge cases

- The wrapper is a block-level `div`. Lay cells out by styling `[data-cell="<name>"]`, not by assuming the view's root element is a direct child of the cell's parent.
- Through UI-27, a cache provided with `Component.provide` above the mount does not hold the cells' entries; reading or invalidating it reaches no cell.
- Through UI-28, a blocking cell that a component places only after its Model changes is not part of the first render either, and is not waited for.
- These are the gaps of `effect@4.2.0`. The peer range `~4.2.0` keeps a newer minor release of `effect`, which may close or change them, from being installed with this version.
