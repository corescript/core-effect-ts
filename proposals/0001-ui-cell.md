---
id: proposal.0001
title: Add @corescript/ui-cell Package
authors: [Mark Malstrom]
status: draft
pull-request: https://github.com/corescript/core-effect-ts/pull/5
issues: []
supersedes: []
---

# Add `@corescript/ui-cell` Package

> Design reopened. The standalone Cell boundary and its relationship to Navigation are being reconsidered. The Detailed design below records the previous candidate, not an approved implementation contract. Further implementation is paused until the replacement model is reviewed.

## Summary

Graduate the `agentic-projects` frames prototype into `@corescript/ui-cell`, a published npm package in `core-effect-ts` providing router-free, Effect-loaded UI cells with pure typed errors, blocking-by-default subtree loading, Pitlane-style installed Markdown documentation, TSDoc checks, consumer verification, and an example app preview.

## Motivation

Effect UI applications currently face a choice between loading data inside individual components (so a page arrives in pieces with scattered loading states) or coordinating loaders ad hoc at the root. `@corescript/ui-cell` solves this with self-contained data-loading cells: components that own one Effect loader whose typed result becomes their view's props, block navigation or reload until their blocking subtree settles, handle typed failures locally, and reload independently without resetting surrounding component state.

Today, this capability exists only as a private vendored prototype named `@corescript/ui-frame` inside `agentic-projects` (`web-utility/packages/ui-frame/` on the `templates/effect` branch). Keeping it vendored forces every template and downstream web app to duplicate its source and tests, prevents independent versioning and npm consumption, and leaves it without built declarations, consumer verification, or installed agent documentation.

Graduating it into `core-effect-ts` as `@corescript/ui-cell` also resolves two conceptual leaks in the prototype: renaming `Frame` to `Cell` drops HTML/Remix iframe baggage in favor of a typed component boundary, and removing HTTP/routing outcomes (`redirect`, `notFound`) from `Cell` keeps `@corescript/ui-cell` purely about Effect data loading and free of any `Router` dependency (`@corescript/ui-navigation` owns navigation outcomes instead). Because `@corescript/ui-cell` is web-only TypeScript built on Effect UI rather than a cross-target CoreScript language or standard-library contract, it belongs in `core-effect-ts` rather than `corescript/evolution`.

## Domain grounding

### Established context

- **Effect UI (`effect/ui` in `effect@4.2.0`)**:
  - Components declare typed `props`, `Model`, `Msg`, `init`, `update`, and `view`; data fetching runs through `Query` caches scoped to each mounted root.
  - `Router.prefetch` walks a component's initial render (`init` Model + given props) into children to warm queries without awaiting them; that walk is private (`internal/prefetch.ts`).
  - Server rendering (`HtmlServer`) runs queries in a per-request cache until settled or budgeted, serializes settled entries, and hydration (`HtmlHydrate`) adopts them into the mount's own query cache without re-fetching. No `Command` runs on the server.
  - Each mount creates its own `Query.Cache` over any provided cache (upstream gap UI-27). A cache provided via `Component.provide` serves its subtree, but hydration fills only the mount's own cache; therefore, work that must share hydrated data runs inside the mounted tree.
  - A child component whose view returns `[]` and later a node, or a headless closure returning `null`, crashes upstream reconciliation (upstream gap UI-26).
- **Navigation API precommit & Effect UI routing** (grounded in the `agentic-projects` probes and prototype):
  - Precommit handlers hold the URL and browser loading indicator until a destination's data loads, requiring a cell's `get(props)` to settle only once both its own loader and its blocking subtree have loaded and been stored in the mount's query cache.
  - A blocking child cell inside a routed app may also need to signal a parent-handled control outcome (such as a navigation redirect) without coupling `@corescript/ui-cell` itself to `Router`.
- **Installed documentation for coding agents** (grounded in Pitlane's `decision.0002`, `policy.0001`, `policy.0003`, `policy.0004`, and `policy.0011`, and Remix 3's installed `INDEX.md` + `guides/` pattern):
  - Coding agents read documentation bundled inside `node_modules/<pkg>` offline and version-matched to the installed release, avoiding drift between training data, live doc sites, and pre-1.0 releases.
  - Complete TSDoc on every public export and every type referenced in public signatures makes installed `.d.ts` files self-describing; standalone plain-Markdown guides and a generated `INDEX.md` make task-level workflows discoverable without a docs site.
- **Current `core-effect-ts` architecture** (repository observation):
  - `packages/std` (`@corescript/std`) projects `effect@4.2.0`'s standard library (`Effect`, `Schema`, `Stream`, `Reactivity`, etc.) and does **not** project `effect/ui` today.
  - `packages/vitest` (`@corescript/vitest`) establishes the workspace pattern for companion packages: ESM-only `dist/esm` built with `tsrs` + Babel `annotate-pure-calls`, `peerDependencies`, `publint --strict` packing, an isolated `consumer/` fixture tested on Node 22 and 24, Knope per-package versioning, and an `examples/` preview runnable via Mise.

### Relevant constraints and principles

- **Web-only scope in `core-effect-ts`**: `@corescript/ui-cell` pertains strictly to web/TypeScript Effect UI apps; it does not enter `@corescript/std`'s CS-0002 cross-target contract (`tooling/oracle`, `tooling/api-diff`, `tooling/layers`, `tooling/intrinsics`, `tooling/benchmarks`).
- **Temporary `effect` peer dependency, projection-ready**: Because `effect/ui` is not yet part of `@corescript/std`, `@corescript/ui-cell` peer-depends on `effect` (`~4.2.0`). Using a `peerDependency` ensures a single Effect runtime per program and allows consumers to swap in a CoreScript projection via package-manager or bundler aliases. Once the CoreScript projection covers `effect/ui`, `@corescript/ui-cell` will switch over to it.
- **Pure Effect cell model**:
  - Routes remain flat; nesting comes from cells placed inside views.
  - Cells take Schema-encoded props (never arbitrary URLs or HTML fragments) and render either an Effect UI component (`Component.Mountable`) or a stateless view function (`(h: Html.H<never>, props: V) => View.Content<never, RView>`) whose props match the loader's success type `V`.
  - Loaders use standard Effect typed errors (`Effect<V, E | Cell.Escalated, RLoad>`); local failures stay inside the cell and reach `failed(h, error)` with the typed `E | undefined` (never `unknown`), while defects are logged and redacted (`undefined`).
  - `@corescript/ui-cell` carries no HTTP or routing vocabulary (`redirect`, `notFound`) and `Cell.layer` requires no `Router.Router`. Parent boundaries such as `@corescript/ui-navigation` handle escalated control errors through `Cell.Escalated` and the optional `Cell.Escalation` service.
  - Blocking is decided solely by the absence of a `pending` view.
  - `Cell.reload($)` reloads the nearest enclosing cell with compile-time proof (`Component.Shared<"Cell">`); `MyCell.reload(props?)` targets a specific cell or all entries of it.
  - No patches to `effect` or `effect/ui` are used.
- **Platform & packaging rules** ([AGENTS.md](../AGENTS.md)):
  - ESM-only `dist/esm`, `"license": "MIT"`, no `node:*` imports, no `eval`/`new Function`/`with`, no import-time side effects, `tsconfig.base.json` strict compiler settings.
  - Every published package has a packed-tarball `consumer/` verification and an `examples/` preview runnable via a Mise task.

### Quality bar

1. A blocking cell known before a swap never shows an empty or pending state after it.
2. A cell whose props do not change is neither reloaded nor remounted by a navigation; its view's Model, DOM, and in-flight work survive.
3. Data loaded via `get` before a swap is adopted at mount without a second fetch.
4. A reload or props change keeps the previous content visible and marked busy until the new blocking subtree settles.
5. Server rendering includes the blocking subtree, and hydration fetches nothing that was shipped.
6. Reloading the nearest cell reaches only that cell, and `Cell.reload($)` compiles only inside a cell.
7. A loader's success type `V` matches its view's props type for both `Component.Mountable` views (where `load` is checked against the component's props) and view functions (where `props` is inferred as `V` from `load`), and its typed error `E` flows accurately to `failed(h, error: E | undefined)`.
8. `Cell.layer` requires no `Router.Router`, and escalated errors (`Cell.Escalated`) bubble out of blocking subtrees and invoke an optional `Cell.Escalation` handler when settled after mount.
9. Every public export and every type referenced in a public signature is exported and carries a TSDoc summary, verified in `mise run check`.
10. The packed npm tarball installs, type-checks, and runs cleanly in an isolated consumer on Node 22, Node 24, and the pinned Node, and ships standalone Markdown `README.md`, `guides/`, and `INDEX.md`.

### Remaining uncertainty

- **What the walk cannot see**: Walking a view with its `init` Model cannot enter headless component closures, unloaded lazy components, or features. Blocking cells mounted only there are not awaited and report `CellNotAwaited` through `Query.Problems` in development.
- **Effect UI upstream stability**: `effect/ui` is marked unstable in `effect@4.2.0`; the `~4.2.0` peer range isolates breaking changes in future minor `effect` releases until the CoreScript projection absorbs `effect/ui`.

### Constraints exposed by integration

The preliminary implementation at [`4a9d158`](https://github.com/corescript/core-effect-ts/commit/4a9d158a6e7fa0c061f570499e04297449cb438c) passes its standard gate and CI, but four isolated adversarial reproductions contradict its loading guarantees ([findings](https://github.com/corescript/core-effect-ts/pull/5#issuecomment-7428969230)):

- A generic escalated error cannot be shipped through `Schema.Unknown`. Server rendering reports `EncodeFailed`, and dispatching its handler through a query change also reports `ServerCommandIssued`.
- A targeted reload discovers descendants from their placer's initial Model, so it leaves a currently visible child introduced after init stale.
- A parent's `get` can require only its own loader services while awaiting a child that requires more. The call compiles without the child's service, contains the resulting defect, and returns success.
- A required outer shared read stops the synthetic render before it discovers an unconditional blocking child, so the parent settles before that child loads.

These failures expose three distinct relationships: data reads form a dependency graph, mounted components form a containment tree, and a navigation has a destination-readiness boundary. Neither data dependencies nor mounted containment can be recovered completely from an initial render.

Ambient loader-read tracking is feasible with an Effect-context recorder. Atom-backed tracking is also feasible, but needs retention and explicit restoration of dependency descriptors after hydration; serializing values alone does not restore the edges. Neither mechanism discovers a child that exists only in an unexecuted view. These experiments establish constraints, not a selected replacement architecture.

The Navigation prototype already gives the persistent shell a `page` slot and owns preparation, commit handoff, cancellation, and settlement, but delegates readiness to `RootFrame.get`. [Proposal 0002](https://github.com/corescript/core-effect-ts/blob/0002-ui-navigation/proposals/0002-ui-navigation.md) currently makes that Cell dependency a prerequisite. A router-owned outlet is a candidate for reconsidering that ownership. Effect UI's existing [`View.Outlet`](https://github.com/Effect-TS/effect/blob/b16fde22dd9ade441a56c0b05006b171cf3a31a8/packages/effect/src/ui/View.ts#L68-L91) is a slot-content marker, not a navigation preparation boundary.

## Existing baseline

The direct baseline is the private prototype in `agentic-projects` (`templates/effect` branch, `web-utility/packages/ui-frame/`, specified by `proposals/0010-effect-ui-frames.md`).

- **Preserve**:
  - The core architecture and behavior: loader-as-query execution, in-memory view walk for blocking descendants, defect containment (defects logged without leaking details to the client), headless `Current` shared-context owner, cell wrapper element (avoiding UI-26), single generic reload Command, `get`, `invalidate`, `reload`, `blocking`, and `tags`.
  - The full test suite shape: `TestHost` Play tests, SSR/hydration tests, and compile-time type tests.
  - The interactive notes demo app (`demo/`).
- **Change / graduate for `core-effect-ts`**:
  - Rename the package and module from `@corescript/ui-frame` (`Frame`, `frame/<name>`, `Shared<"Frame">`, `FrameNotAwaited`) to `@corescript/ui-cell` (`Cell`, `cell/<name>`, `Shared<"Cell">`, `CellNotAwaited`).
  - Remove `NotFound`, `notFound`, `Redirect`, `redirect`, the `notFound` view option, and the `Router.Router` dependency on `Cell.layer`. Replace them with pure Effect typed errors (`failed(h, error: E | undefined)`) plus a router-agnostic `Cell.Escalated` / `Cell.Escalation` mechanism so `@corescript/ui-navigation` (`proposal.0002`) owns `Navigation.redirect` and `Navigation.notFound`.
  - Extend `Cell.make`'s `view` option to accept a stateless render function `(h: Html.H<never>, props: V) => View.Content<never, RView>` in addition to `Component.Mountable<V, unknown, RView>`, so read-only cells do not require a boilerplate component definition.
  - Move from `"private": true` raw TypeScript exports (`".": "./src/index.ts"`) to a built, publishable ESM package (`dist/esm/*.js` + `.d.ts` + `.js.map`), subpath exports, `publint --strict`, `consumer/`, and Knope release integration.
  - Replace `"dependencies": { "effect": "4.2.0" }` with `"peerDependencies": { "effect": "~4.2.0" }` (keeping `"effect": "4.2.0"` in `devDependencies`).
  - Move the `demo/` app out of `packages/ui-cell/` into `examples/ui-cell/` importing `@corescript/ui-cell` by package name so the published package carries no demo code and the example serves as the owner preview.
  - Extend `tsconfig.base.json` (removing `"types": ["vite/client"]` from library source) and ensure compatibility with `tsrs` and `oxlint --deny-warnings`.
  - Add Pitlane-style installed documentation (`README.md`, `guides/`, generated `INDEX.md`) and automated documentation checks.

## Proposed solution

Publish `@corescript/ui-cell` from `packages/ui-cell/` in `core-effect-ts` as a router-free, pure-Effect data-loading cell boundary, paired with this repository's build, consumer, release, and preview standards and Pitlane's installed-documentation practices.

```ts
import { Cell } from "@corescript/ui-cell";
import { Effect, Schema } from "effect";

class NoteMissing extends Schema.TaggedError<NoteMissing>()("NoteMissing", {
    id: Schema.String,
}) {}

export const NoteDetail = Cell.make("NoteDetail", {
    props: Schema.Struct({ id: Schema.String }),
    error: NoteMissing,
    load: ({ id }) =>
        Effect.gen(function* () {
            const note = yield* GetNote.get({ id });
            if (note === null) return yield* new NoteMissing({ id });
            return { note, backlinks: yield* Backlinks.get({ id }) };
        }),
    view: (h, { note, backlinks }) =>
        h.article(h.h1(note.title), BacklinkList(h, { props: { backlinks } })),
    failed: (h, error) =>
        error?._tag === "NoteMissing"
            ? h.p(`Note ${error.id} does not exist.`)
            : h.p("Something went wrong."),
});
```

```text
Cell.get(props)
  → runs loader as query `cell/<name>`
  → walks view's first render (component's init Model + loader result, or view function output) to find child cells
  → awaits blocking descendants concurrently
    → local child failures stay cached inside the child cell
    → escalated child failures (Cell.Escalated) bubble out to the caller
  → settles with loader result once the entire blocking subtree is stored in Query.Cache
```

## Detailed design

### Repository records and configuration

- **[VISION.md](../VISION.md)**:
  - Expand the Introduction and package scope to note that `core-effect-ts` also publishes web-only Effect UI packages (starting with `@corescript/ui-cell`), which live in this repository rather than `corescript/evolution` because they apply only to web TypeScript hosts and carry no cross-target native bindings.
  - Narrow the Non-goals entry **"Depending on the `effect` package at run time."** so it applies to the projection packages (`@corescript/std` and `@corescript/vitest`), and state explicitly that web Effect UI packages peer-depend on `effect` (`~4.2.0`) so consumers can supply either upstream `effect` or a CoreScript projection via aliases, and will switch over to the CoreScript projection as soon as `effect/ui` is projected.
- **[AGENTS.md](../AGENTS.md)** and **[README.md](../README.md)**:
  - Add `packages/ui-cell/` (`@corescript/ui-cell`) to the package tables, layout, and command lists (`ui-cell:build`, `ui-cell:test`, `ui-cell:pack`, `ui-cell:consumer`, `examples:ui-cell`, `docs:check`).
  - State clearly that `@corescript/ui-cell` peer-depends on `effect` (not `@corescript/std`) until `effect/ui` is projected, and is excluded from CS-0002's `oracle`, `api-diff`, `layers`, `intrinsics`, and `benchmarks` tooling.
- **[knope.toml](../knope.toml)**:
  - Add `[packages.ui-cell]` with `versioned_files` updating `packages/ui-cell/package.json` (and the version pin in `packages/ui-cell/INDEX.md` if version-stamped) and `changelog = "packages/ui-cell/CHANGELOG.md"`, releasing independently as `ui-cell/v<version>`.
- **[.agents/commit-scopes](../.agents/commit-scopes)**:
  - Add `ui-cell` as a product commit scope for ongoing maintenance after proposal `0001-ui-cell` closes.
- **[pnpm-workspace.yaml](../pnpm-workspace.yaml)**:
  - Add shared devDependencies needed by UI packages (`effect`, `@effect/vitest`, `happy-dom`, `vite` if shared across packages/examples) to `catalog` as appropriate, keeping `allowBuilds` explicit.
- **[mise.toml](../mise.toml)** and **[.github/workflows/ci.yml](../.github/workflows/ci.yml)**:
  - Add tasks: `ui-cell:build`, `ui-cell:test`, `ui-cell:pack`, `ui-cell:consumer`, `examples:ui-cell`, and `examples:ui-cell:test` (if the example has unit/smoke tests).
  - Wire `ui-cell:build` into `build`, `ui-cell:test` into `test`, `packages/ui-cell` + `examples/ui-cell` into `typecheck`, `ui-cell:consumer` into `check` and into CI's `node-consumer` matrix (Node 22 and 24).
  - Add documentation validation tasks (below) to `docs:check` and `check`.

### Package layout and manifest (`packages/ui-cell/`)

- **`package.json`**:
  - `"name": "@corescript/ui-cell"`, `"version": "0.0.0"`, `"license": "MIT"`, `"sideEffects": false`, `"type": "module"`, `"engines": { "node": ">=22.12" }`.
  - `"peerDependencies": { "effect": "~4.2.0" }`; zero runtime `"dependencies"`.
  - `"devDependencies"`: `"effect": "4.2.0"`, `"@effect/vitest": "4.2.0"`, `"happy-dom"`, `"vitest": "catalog:"`.
  - `"exports"`:
    - `"./package.json": "./package.json"`
    - `"./INDEX.md": "./INDEX.md"`
    - `"./guides/*": "./guides/*"`
    - `".": { "types": "./dist/esm/index.d.ts", "default": "./dist/esm/index.js" }`
    - `"./*": { "types": "./dist/esm/*.d.ts", "default": "./dist/esm/*.js" }`
    - `"./internal/*": null`, `"./index": null`
  - `"files"`: `["dist", "src", "!src/**/*.test.ts", "!src/test", "!src/typetest", "README.md", "INDEX.md", "guides"]`.
- **Build (`tsconfig.json` & `tsconfig.build.json`)**:
  - `tsconfig.json` extends `../../tsconfig.base.json`.
  - `tsconfig.build.json` emits `dist/esm` (`noEmit: false`, `declaration: true`, `sourceMap: true`, `rewriteRelativeImportExtensions: true`), excluding test files (`src/**/*.test.ts`, `src/test/**`, `src/typetest/**`).
  - `ui-cell:build` runs `tsrs --project tsconfig.build.json` followed by `babel dist/esm --plugins annotate-pure-calls --out-dir dist/esm --source-maps`, matching `std:build` and `vitest:build`.
- **Consumer verification (`packages/ui-cell/consumer/`)**:
  - Copied to a fresh temporary directory by `mise run ui-cell:consumer`, installs `packages/ui-cell/artifacts/package.tgz` plus `effect@4.2.0` via `npm install`, type-checks with `tsrs`, and runs a smoke test exercising root barrel (`@corescript/ui-cell`) and subpath (`@corescript/ui-cell/Cell`) imports and `Cell.make` / `Cell.layer` under `TestHost` with no `Router` provided.

### Public API contract (`packages/ui-cell/src/`)

- **`src/index.ts`**: `export * as Cell from "./Cell.ts";`
- **`src/Cell.ts`**:
  - **Escalated control errors**:
    - `EscalatedSymbol` (or `TypeId`) and `interface Escalated { readonly [EscalatedSymbol]: true }`, plus `isEscalated(value: unknown): value is Escalated`. Any error implementing `Escalated` (such as `Navigation.Redirect` or `Navigation.NotFound` from `@corescript/ui-navigation`) is recognized as a control signal that leaves the cell rather than rendering `failed`, without polluting the cell's local error type `E`.
    - `Escalation` service (`Context.Service<Escalation, Escalation>`) with `{ readonly handle: (error: Escalated) => Effect.Effect<void> }`, optional in the mounted tree's context. When a cell that is already mounted (e.g., a pending cell or a reloaded cell) settles on an `Escalated` failure, the cell dispatches an internal Command that invokes `Escalation.handle(error)` if `Escalation` is provided (and falls back to rendering `failed(h, undefined)` if no `Escalation` service is present). During `get(props)` / blocking child waits, any `Escalated` failure is left unswallowed so it propagates directly to the caller (such as a router's precommit handler or SSR).
  - **Shared context & nearest-cell reload**:
    - `Status` (`"loading" | "reloading" | "ready" | "failed"`), `CurrentValue`, `Message` (`RequestedReload`), `Current` (`Component.sharedKey` named `"Cell"`), `reload($)` returning `$.send(Current, Message.RequestedReload())`.
  - **Diagnostics**:
    - `CellNotAwaited` (`Data.TaggedClass("CellNotAwaited")`), reported through `Query.Problems` when a blocking cell mounts below a ready cell with no settled cache entry.
  - **Services & Layer**:
    - `Services` type and `layer: Layer.Layer<Services>`, requiring **no** `Router.Router`. Provided once at the root of the mounted tree (`Component.provide(Cell.layer)`).
  - **Definition**: `ViewFunction<V, RView>`, `Options<P, V, E, RLoad, RView, RShown>`, `Cell<P, V, E, RLoad, R>`, and overloaded `make(name, options)`:
    - `props: Schema.Codec<P, unknown>` — JSON-encodable props keying query `cell/<name>`.
    - `load` — Effect loader whose local typed failure channel is `E` and which may also fail with any `Escalated` control signal.
    - `view` — accepts either a stateful/reusable `Component.Mountable<V, unknown, RView>` or a stateless render function `(h: Html.H<never>, props: V) => View.Content<never, RView>` (discriminated at run time via `Component.isComponent(options.view)`, since `Component.Mountable` is also callable):
      - **Component overload**: `view: Component.Mountable<V, unknown, RView>` fixes `V` and checks `load: (props: P) => Effect.Effect<NoInfer<V>, NoInfer<E> | Escalated, RLoad>`, preserving contextual typing on `load`'s return value and preserving the view component's Model across reloads and props changes.
      - **View-function overload**: `load: (props: P) => Effect.Effect<V, NoInfer<E> | Escalated, RLoad>` infers `V` and contextually types `view: ((h: Html.H<never>, props: NoInfer<V>) => View.Content<never, RView>) & { readonly [Component.TypeId]?: never }` (the negative `[Component.TypeId]` brand keeps a mismatched `Component.Mountable` from falling through to this overload). Child components and cells mounted inside the returned `View.Content` inherit `Cell.Current` and propagate their requirements into `RView`.
    - `pending?: (h: Html.H<never>) => View.Content<never, RShown>` — shown until first result; omitting `pending` makes the cell blocking.
    - `error?: Schema.Codec<E, unknown>` — Schema for the loader's own typed failures `E`.
    - `failed?: (h: Html.H<never>, error: NoInfer<E> | undefined) => View.Content<never, RShown>` — receives the typed `E` for loader failures and `undefined` for logged/redacted defects (or unhandled escalations with no `Escalation` service); defaults to a plain alert sentence.
    - `tags?: ReadonlyArray<Query.Tag>` and `staleTime?: Duration.Input`.
    - `make` returns a `Component.Mountable` augmented with `blocking: boolean`, `get(props): Effect.Effect<V, E | Escalated, Query.Cache | RLoad>`, `invalidate(props)`, and `reload(props?)`.
    - Blocking walk: `get(props)` runs `load`, walks `view`'s initial render (for a `Component.Mountable`, its `init` Model + `V`; for a view function, invoking `view(h, V)` with an `Html.H<never>` walk helper; entering component children and slot content, stopping at child cells, skipping headless closures / unloaded lazy components / features), and awaits blocking descendants concurrently. Local typed failures and defects in blocking children stay cached inside those children; `Escalated` failures in blocking children fail the parent's `get(props)` with that `Escalated` error.
    - Props change keeps previous content marked busy until the new blocking subtree settles; a `Component.Mountable` view keeps its Model unless given a new `key`, and child components rendered inside a view function keep their Models under normal Effect UI reconciliation.
    - `reload(props)` cascades reloads to descendant cells while holding old content busy; `reload()` without props reloads all mounted entries of that cell without cascading; `tags` allow `Command` / action invalidation in place.
    - Cell renders one wrapper element (`data-cell="<name>"`, `aria-busy`) avoiding UI-26.

### Installed documentation & automated checks (Pitlane pattern)

Mimicking Pitlane's installed-documentation architecture without introducing a documentation website or umbrella package:

- **Installed Markdown files shipped in `packages/ui-cell/`**:
  - `README.md`: standalone Markdown covering what `@corescript/ui-cell` does, how to install it (`npm install @corescript/ui-cell` + `effect` peer), a quick-start example importing from `@corescript/ui-cell`, and a pointer to `INDEX.md`.
  - `guides/`: task-oriented plain-Markdown guides that stand alone with no site chrome and use relative links that resolve inside `node_modules/@corescript/ui-cell/`:
    - `guides/cells-and-loading.md` — defining cells (with `Component.Mountable` or inline `(h, props) => View.Content` views), blocking vs `pending` views, props changes, typed `error` schemas, `failed(h, error)`, and `Escalated` / `Escalation`;
    - `guides/reloading-and-invalidation.md` — `Cell.reload($)`, `MyCell.reload(props?)`, `invalidate`, `tags`, and reading `Cell.Current`;
    - `guides/ssr-and-hydration.md` — server rendering, query cache adoption, defect redaction, and `CellNotAwaited`;
    - `guides/upstream-gaps.md` — documented workarounds for Effect UI gaps UI-26, UI-27, and UI-28 (migrated from `agentic-projects`'s `UPSTREAM.md`).
  - `INDEX.md`: generated from `guides/` and `packages/ui-cell/package.json` exports, listing guides by task and every public export subpath, formatted with `dprint`.
- **TSDoc completeness**:
  - Every public export of `packages/ui-cell` and every type referenced in its public signatures must be exported and carry a TSDoc summary; primary entry points (`Cell.make`, `Cell.reload`, `Cell.layer`, `Cell.Escalation`) carry `@example` blocks.
- **Automated checks in `tooling/docgen/` (wired into `mise run docs:check` and `mise run check`)**:
  - **TSDoc check**: inspect built `.d.ts` / TypeScript program for `packages/ui-cell` and fail on any undocumented public export or unexported type referenced in a public signature.
  - **Code-fence check**: fail if any fenced code block in `packages/ui-cell/README.md` or `packages/ui-cell/guides/*.md` omits a language tag.
  - **README self-containment check**: fail if `packages/ui-cell/README.md` lacks an install command or an import from `@corescript/ui-cell`.
  - **`INDEX.md` freshness check**: regenerate `INDEX.md` and fail when committed `packages/ui-cell/INDEX.md` is stale.
  - **Example type-checking**: type-check TypeScript examples in `README.md`, `guides/`, and JSDoc (where marked checkable) against the package's built declarations.

### Tests

- `mise run ui-cell:test` runs under Vitest in `happy-dom` (with no `Router` required):
  - `src/Cell.play.test.ts` and `src/Cell.edges.play.test.ts`: blocking vs pending cells, both `Component.Mountable` and `(h, props) => View.Content` views (including blocking child cells and `Cell.reload($)` descendants inside view-function cells), fetch counts before and after swap, nearest and targeted reloads, reload cascade, props changes preserving Model, typed local failures flowing into `failed(h, error)`, defect containment and redaction, `Cell.Escalated` bubbling through blocking subtrees and invoking `Cell.Escalation` after mount (plus graceful fallback when `Escalation` is not provided), `CellNotAwaited`, `invalidate`, and `tags` invalidation.
  - `src/Cell.ssr.test.ts`: `ssr()` rendering of blocking subtrees, pending cell budgets, zero refetch on hydration, defect redaction.
- `src/typetest/Cell.typetest.ts` checked during `mise run typecheck`: loader result vs `Component.Mountable` view props mismatch, view-function `props` inferred as `V` from `load` (and mismatch when explicitly annotated), `failed(h, error)` receiving typed `E | undefined` (not polluted by `Escalated`), `Cell.reload($)` outside a cell, `Cell.layer` requiring no `Router`, and `Cell.make` requirement propagation for both component and view-function `RView`.
- `mise run ui-cell:consumer` verifies the packed tarball in an isolated project on Node 22, Node 24, and the pinned Node.

## Compatibility

New package, so there are no existing npm consumers in `core-effect-ts`. Templates in `agentic-projects` migrating from the vendored `@corescript/ui-frame` prototype update imports from `@corescript/ui-frame` (`Frame`) to `@corescript/ui-cell` (`Cell`), move route-level `notFound()`/`redirect()` calls to `@corescript/ui-navigation` (`Navigation.notFound()` / `Navigation.redirect()`), and model cell-local missing states with `Option`/nullable view props or typed `error` Schemas handled in `failed(h, error)`.

## Implications on adoption

- Consumers install `@corescript/ui-cell` alongside `effect@~4.2.0` as a peer dependency. Because `effect` is a peer dependency, consumers can route `effect` to a CoreScript projection through package-manager or bundler aliases as soon as `effect/ui` is projected.
- Apps provide `Cell.layer` once inside the mounted tree (`Component.provide(Cell.layer)`), with no `Router` required.
- Adoption is incremental and reversible: a cell is an ordinary Effect UI component, and its view component has no cell-specific coupling unless it opts into `Cell.Current` / `Cell.reload($)`.
- Coding agents working in a consuming repo can read version-matched documentation offline starting at `node_modules/@corescript/ui-cell/INDEX.md`.

## Scope

- New workspace package `packages/ui-cell/` (`@corescript/ui-cell`), its build, unit/SSR/type tests, `publint` pack, and `consumer/` fixture.
- Installed documentation (`README.md`, `guides/`, generated `INDEX.md`) and complete TSDoc on all public exports and referenced types.
- Documentation policy checks (TSDoc completeness, code-fence languages, README install/import, `INDEX.md` freshness) integrated into `tooling/docgen/` and `mise run check`.
- Example preview app in `examples/ui-cell/` runnable with `mise run examples:ui-cell`.
- Updates to `VISION.md`, `AGENTS.md`, `README.md`, `knope.toml`, `mise.toml`, `.agents/commit-scopes`, `pnpm-workspace.yaml`, and `.github/workflows/ci.yml`.
- Knope change file for the initial `@corescript/ui-cell` release.

### Out of scope

- `@corescript/ui-navigation` and navigation-level `redirect` / `notFound` outcomes (proposed separately in `proposal.0002`).
- Projecting `effect/ui` into `@corescript/std` or a separate `@corescript/ui` runtime package (tracked as a future migration once the projection covers UI).
- A documentation website, umbrella package, or template-side `AGENTS.md` / skills (those live in consuming template repos such as `agentic-projects`).
- Switching `agentic-projects` templates from vendored copies to the published npm package (happens in `agentic-projects` after release).
- Adding `@corescript/ui-cell` to CS-0002's `oracle`, `api-diff`, `layers`, `intrinsics`, or `benchmarks` suites.

## Preview

- Artifact: `examples/ui-cell/` — a Vite browser app importing `@corescript/ui-cell` by package name (against its built `dist/esm`), runnable locally with `mise run examples:ui-cell`. It exercises blocking and pending cells, both `Component.Mountable` and inline `(h, props) => View.Content` views, nested cells, nearest and targeted reloads, props changes preserving view Model state, typed error rendering in `failed(h, error)`, and `Cell.Escalated` / `Cell.Escalation` bubbling without requiring `@corescript/ui-navigation`.
- Reason: `@corescript/ui-cell` is a browser UI library whose core guarantees (holding old content marked busy during reloads/props changes, one-shot appearance of blocking subtrees, Model preservation, typed error boundaries) are best judged interactively in a real browser, matching `core-effect-ts`'s owner preview convention.

## Policies and decisions checked

- `policies/` and `decisions/`: read both directories; neither contains active records yet (only `README.md` in each).
- [VISION.md](../VISION.md): currently lists only `@corescript/std` and `@corescript/vitest` and states "Depending on the `effect` package at run time" as a non-goal. This proposal surfaces that conflict explicitly and revises `VISION.md` to include web-only Effect UI packages that peer-depend on `effect` until `effect/ui` is projected.
- [AGENTS.md](../AGENTS.md): honors MIT-only root license, ESM-only `dist/`, Mise-owned tasks, `consumer/` verification on Node 22 & 24, Knope independent package release, and `examples/` owner preview.

## Future directions

- **Switch to the CoreScript projection**: once `@corescript/std` (or a sibling `@corescript/ui` projection package) provides `effect/ui`, replace the `effect` peer dependency with the CoreScript projection package.
- **Shared doc-check reuse**: proposal `0002` (`@corescript/ui-navigation`) and any future packages in this repo can reuse the same Pitlane-style documentation checks and `INDEX.md` generator introduced here.
- **Hoisted child preloading (`preload`)**: adding an optional `preload?: (props: P) => ReadonlyArray<Cell.Bound>` option on `Cell.make` would let `get(props)` launch input-derivable child cells in parallel with the parent's `load(props)` completely outside the renderer (recursively across nested levels), kick off non-blocking `pending` children at `t = 0`, preserve per-child error isolation and `Cell.Escalated` bubbling, and cover cells hidden inside headless closures or lazy components without relying on the initial-render walk.
- **Wider cell walk**: if Effect UI exposes a public prefetch/walk API (UI-28), blocking cells inside headless closures, lazy components, and features could be awaited automatically.

## Alternatives considered

- **Keep `NotFound` and `Redirect` built into `Cell`** — couples `Cell.layer` to `Router.Router`, injects HTTP/routing vocabulary into a general data-loading component package, and forces `RouteTable` middleware to borrow `Cell.redirect` / `Cell.notFound`. Moving both to `@corescript/ui-navigation` while giving `Cell` pure typed Effect errors and a generic `Escalated` / `Escalation` hook keeps each package cleanly single-purpose.
- **Move only `Redirect` to `@corescript/ui-navigation` and keep `NotFound` on `Cell`** — keeps a special HTTP-flavored side-channel beside `E` when Effect already provides typed `Schema.TaggedError`s and `Option` for local missing-entity states.
- **Keep the prototype name `Frame` (`@corescript/ui-frame`)** — carries `<iframe>` / Turbo Frame / Remix 3 Frame expectations (URL `src`, HTML fragments, link/form targeting, swapping components) that this typed-props component boundary deliberately dropped. `Cell` conveys a self-contained, reloadable data-loading unit cleanly and fits Effect's vocabulary.
- **Name the package `Loader` (`@corescript/ui-loader`)** — accurate for data loading, but risks sounding like a standalone data function rather than a mounted component boundary; `Cell` better captures the component + boundary identity.
- **Keep the prototype vendored in `agentic-projects`** — avoids publishing overhead, but duplicates code across templates, blocks external consumers, and leaves the package without built declarations, `consumer/` checks, or versioned installed docs.
- **Propose `@corescript/ui-cell` in `corescript/evolution`** — unnecessary governance overhead for a web-only TypeScript library that has no Swift or Rust native runtime binding.
- **Block `@corescript/ui-cell` until `effect/ui` is projected into `@corescript/std`** — delays shipping an already-working package indefinitely; peer-depending on `effect` lets consumers alias to the projection as soon as it exists.
- **Mirror `@corescript/std`'s single-file `LLMS.md` instead of Pitlane's `INDEX.md` + `guides/`** — `LLMS.md` works well for a large API reference mirror, whereas Pitlane's `INDEX.md` + standalone `guides/` + TSDoc completeness check keeps guides readable as plain Markdown for both humans and coding agents and enforces doc quality mechanically.

## Open questions

- [NEEDS CLARIFICATION: Should navigation readiness belong to a router-owned outlet or matched route branch instead of a standalone Cell package?]
- [NEEDS CLARIFICATION: Which destination loaders must settle before URL commit, and which independent regions may load afterward?]
- [NEEDS CLARIFICATION: What establishes an outlet's identity across route changes, and which layout state and data must survive those changes?]
- [NEEDS CLARIFICATION: Does a separate router-free loading boundary still solve a necessary problem once Navigation owns its destination lifecycle?]

## Acknowledgments

Remix 3's blocking-by-no-pending-view model and RedwoodJS's Cells shaped this design; the `agentic-projects` `templates/effect` prototype (`proposal.0010`) proved the core mechanics; Pitlane's installed-documentation policies (`policy.0001`, `policy.0003`, `policy.0004`, `policy.0011`, `decision.0002`) shaped the documentation architecture.
