---
id: proposal.0001
title: Add @corescript/ui-cell Package
authors: [Mark Malstrom]
status: draft
pull-request: https://github.com/corescript/core-effect-ts/pull/3
issues: []
supersedes: []
---

# Add `@corescript/ui-cell` Package

## Summary

Graduate the `agentic-projects` frames prototype into `@corescript/ui-cell`, a published npm package in `core-effect-ts` providing Effect-loaded, blocking-by-default UI cells with Pitlane-style installed Markdown documentation, TSDoc checks, consumer verification, and an example app preview.

## Motivation

Effect UI applications currently face a choice between loading data inside individual components (so a page arrives in pieces with scattered loading states and stale redirects happening after the route changes) or coordinating loaders ad hoc at the root. `@corescript/ui-cell` solves this with self-contained data-loading cells: components that own one Effect loader whose typed result becomes their view's props, block navigation or reload until their blocking subtree settles, and reload independently without resetting surrounding component state.

Today, this capability exists only as a private vendored prototype named `@corescript/ui-frame` inside `agentic-projects` (`web-utility/packages/ui-frame/` on the `templates/effect` branch). Keeping it vendored forces every template and downstream web app to duplicate its source and tests, prevents independent versioning and npm consumption, and leaves it without built declarations, consumer verification, or installed agent documentation. Graduating it as `@corescript/ui-cell` also aligns its name with what it actually is: a typed, Effect-loaded component boundary rather than an HTML/Remix iframe. Because `@corescript/ui-cell` is web-only TypeScript built on Effect UI rather than a cross-target CoreScript language or standard-library contract, it belongs in `core-effect-ts` rather than `corescript/evolution`.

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
- **Installed documentation for coding agents** (grounded in Pitlane's `decision.0002`, `policy.0001`, `policy.0003`, `policy.0004`, and `policy.0011`, and Remix 3's installed `INDEX.md` + `guides/` pattern):
  - Coding agents read documentation bundled inside `node_modules/<pkg>` offline and version-matched to the installed release, avoiding drift between training data, live doc sites, and pre-1.0 releases.
  - Complete TSDoc on every public export and every type referenced in public signatures makes installed `.d.ts` files self-describing; standalone plain-Markdown guides and a generated `INDEX.md` make task-level workflows discoverable without a docs site.
- **Current `core-effect-ts` architecture** (repository observation):
  - `packages/std` (`@corescript/std`) projects `effect@4.2.0`'s standard library (`Effect`, `Schema`, `Stream`, `Reactivity`, etc.) and does **not** project `effect/ui` today.
  - `packages/vitest` (`@corescript/vitest`) establishes the workspace pattern for companion packages: ESM-only `dist/esm` built with `tsrs` + Babel `annotate-pure-calls`, `peerDependencies`, `publint --strict` packing, an isolated `consumer/` fixture tested on Node 22 and 24, Knope per-package versioning, and an `examples/` preview runnable via Mise.

### Relevant constraints and principles

- **Web-only scope in `core-effect-ts`**: `@corescript/ui-cell` pertains strictly to web/TypeScript Effect UI apps; it does not enter `@corescript/std`'s CS-0002 cross-target contract (`tooling/oracle`, `tooling/api-diff`, `tooling/layers`, `tooling/intrinsics`, `tooling/benchmarks`).
- **Temporary `effect` peer dependency, projection-ready**: Because `effect/ui` is not yet part of `@corescript/std`, `@corescript/ui-cell` peer-depends on `effect` (`~4.2.0`). Using a `peerDependency` ensures a single Effect runtime per program and allows consumers to swap in a CoreScript projection via package-manager or bundler aliases. Once the CoreScript projection covers `effect/ui`, `@corescript/ui-cell` will switch over to it.
- **Cell model** (settled in the prototype and renamed on graduation):
  - Routes remain flat; nesting comes from cells placed inside views.
  - Cells take Schema-encoded props (never arbitrary URLs or HTML fragments) and render one view component whose props match the loader's success type.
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
7. A loader's success type is checked against its view's props type at compile time.
8. Every public export and every type referenced in a public signature is exported and carries a TSDoc summary, verified in `mise run check`.
9. The packed npm tarball installs, type-checks, and runs cleanly in an isolated consumer on Node 22, Node 24, and the pinned Node, and ships standalone Markdown `README.md`, `guides/`, and `INDEX.md`.

### Remaining uncertainty

- **What the walk cannot see**: Walking a view with its `init` Model cannot enter headless component closures, unloaded lazy components, or features. Blocking cells mounted only there are not awaited and report `CellNotAwaited` through `Query.Problems` in development.
- **Effect UI upstream stability**: `effect/ui` is marked unstable in `effect@4.2.0`; the `~4.2.0` peer range isolates breaking changes in future minor `effect` releases until the CoreScript projection absorbs `effect/ui`.
- **Outcome primitives (`notFound` / `redirect`)**: Whether `notFound` and `redirect` remain built-in `Cell` outcomes or move/split into `@corescript/ui-navigation` or typed Effect errors is open (see Open questions).

## Existing baseline

The direct baseline is the private prototype in `agentic-projects` (`templates/effect` branch, `web-utility/packages/ui-frame/`, specified by `proposals/0010-effect-ui-frames.md`).

- **Preserve**:
  - The core architecture and behavior: loader-as-query execution, in-memory view walk for blocking descendants, defect containment (defects logged without leaking details to the client), headless `Current` shared-context owner, cell wrapper element (avoiding UI-26), single generic reload Command, `get`, `invalidate`, `reload`, `blocking`, and `tags`.
  - The full test suite: `TestHost` Play tests, SSR/hydration tests, and compile-time type tests.
  - The interactive notes demo app (`demo/`).
- **Change / graduate for `core-effect-ts`**:
  - Rename the package and module from `@corescript/ui-frame` (`Frame`, `frame/<name>`, `Shared<"Frame">`, `FrameNotAwaited`) to `@corescript/ui-cell` (`Cell`, `cell/<name>`, `Shared<"Cell">`, `CellNotAwaited`) so the vocabulary matches a typed data-loading component boundary rather than an HTML/Remix iframe.
  - Move from `"private": true` raw TypeScript exports (`".": "./src/index.ts"`) to a built, publishable ESM package (`dist/esm/*.js` + `.d.ts` + `.js.map`), subpath exports, `publint --strict`, `consumer/`, and Knope release integration.
  - Replace `"dependencies": { "effect": "4.2.0" }` with `"peerDependencies": { "effect": "~4.2.0" }` (keeping `"effect": "4.2.0"` in `devDependencies`).
  - Move the `demo/` app out of `packages/ui-cell/` into `examples/ui-cell/` importing `@corescript/ui-cell` by package name so the published package carries no demo code and the example serves as the owner preview.
  - Extend `tsconfig.base.json` (removing `"types": ["vite/client"]` from library source) and ensure compatibility with `tsrs` and `oxlint --deny-warnings`.
  - Add Pitlane-style installed documentation (`README.md`, `guides/`, generated `INDEX.md`) and automated documentation checks.

## Proposed solution

Publish `@corescript/ui-cell` from `packages/ui-cell/` in `core-effect-ts`, graduating the proven prototype behavior under the `Cell` name while adopting this repository's build, consumer, release, and preview standards and Pitlane's installed-documentation practices.

```ts
import { Cell } from "@corescript/ui-cell";
import { Effect, Schema } from "effect";

export const NoteDetail = Cell.make("NoteDetail", {
    props: Schema.Struct({ id: Schema.String }),
    load: ({ id }) =>
        Effect.gen(function* () {
            const note = yield* GetNote.get({ id });
            if (note === null) return yield* Cell.notFound();
            return { note, backlinks: yield* Backlinks.get({ id }) };
        }),
    view: NoteDetailView,
    notFound: h => h.p("This note doesn't exist."),
});
```

```text
Cell.get(props)
  → runs loader as query `cell/<name>`
  → walks view's first render (init Model + loader result) to find child cells
  → awaits blocking descendants concurrently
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
  - Copied to a fresh temporary directory by `mise run ui-cell:consumer`, installs `packages/ui-cell/artifacts/package.tgz` plus `effect@4.2.0` via `npm install`, type-checks with `tsrs`, and runs a smoke test exercising root barrel (`@corescript/ui-cell`) and subpath (`@corescript/ui-cell/Cell`) imports and `Cell.make` / `Cell.layer` under `TestHost`.

### Public API contract (`packages/ui-cell/src/`)

The public API graduates from the prototype under the `Cell` namespace (subject to resolving the `NotFound` / `Redirect` question in Open questions):

- **`src/index.ts`**: `export * as Cell from "./Cell.ts";`
- **`src/Cell.ts`**:
  - **Outcomes**: `NotFound` (`Schema.TaggedError("CellNotFound")`), `notFound()`, `Redirect` (`Schema.TaggedError("CellRedirect")`), `redirect(routes, route)` (pending resolution of Open questions).
  - **Shared context & nearest-cell reload**: `Status` (`"loading" | "reloading" | "ready" | "failed"`), `CurrentValue`, `Message` (`RequestedReload`), `Current` (`Component.sharedKey` named `"Cell"`), `reload($)` returning `$.send(Current, Message.RequestedReload())`.
  - **Diagnostics**: `CellNotAwaited` (`Data.TaggedClass("CellNotAwaited")`), reported through `Query.Problems` when a blocking cell mounts below a ready cell with no settled cache entry.
  - **Services & Layer**: `Services` type and `layer`, provided once at the root of the mounted tree.
  - **Definition**: `Options<P, V, E, RLoad, RView, RShown>`, `Cell<P, V, E, RLoad, R>`, and `make(name, options)`.
    - `make` returns a `Component.Mountable` augmented with `blocking: boolean`, `get(props)`, `invalidate(props)`, and `reload(props?)`.
    - Loader runs as query `cell/<name>` keyed by JSON-encodable `props`.
    - Blocking (`pending` omitted): `get(props)` runs the loader, walks the view's initial render (`init` Model + loader result, entering component children and slot content, stopping at child cells, skipping headless closures / unloaded lazy components / features), and awaits all blocking descendants concurrently.
    - Defects in loaders are logged and rendered via `failed(h, undefined)` without leaking defect details across SSR.
    - Props change keeps previous content marked busy until the new blocking subtree settles; the view keeps its Model unless given a new `key`.
    - `reload(props)` cascades reloads to descendant cells while holding old content busy; `reload()` without props reloads all mounted entries of that cell without cascading; `tags` allow `Command` / action invalidation in place.
    - Cell renders one wrapper element carrying the cell name and busy state (avoiding UI-26).

### Installed documentation & automated checks (Pitlane pattern)

Mimicking Pitlane's installed-documentation architecture without introducing a documentation website or umbrella package:

- **Installed Markdown files shipped in `packages/ui-cell/`**:
  - `README.md`: standalone Markdown covering what `@corescript/ui-cell` does, how to install it (`npm install @corescript/ui-cell` + `effect` peer), a quick-start example importing from `@corescript/ui-cell`, and a pointer to `INDEX.md`.
  - `guides/`: task-oriented plain-Markdown guides that stand alone with no site chrome and use relative links that resolve inside `node_modules/@corescript/ui-cell/`:
    - `guides/cells-and-loading.md` — defining cells, blocking vs `pending` views, props changes, and failure outcomes;
    - `guides/reloading-and-invalidation.md` — `Cell.reload($)`, `MyCell.reload(props?)`, `invalidate`, `tags`, and reading `Cell.Current`;
    - `guides/ssr-and-hydration.md` — server rendering, query cache adoption, defect redaction, and `CellNotAwaited`;
    - `guides/upstream-gaps.md` — documented workarounds for Effect UI gaps UI-26, UI-27, and UI-28 (migrated from `agentic-projects`'s `UPSTREAM.md`).
  - `INDEX.md`: generated from `guides/` and `packages/ui-cell/package.json` exports, listing guides by task and every public export subpath, formatted with `dprint`.
- **TSDoc completeness**:
  - Every public export of `packages/ui-cell` and every type referenced in its public signatures must be exported and carry a TSDoc summary; primary entry points (`Cell.make`, `Cell.reload`, `Cell.layer`) carry `@example` blocks.
- **Automated checks in `tooling/docgen/` (wired into `mise run docs:check` and `mise run check`)**:
  - **TSDoc check**: inspect built `.d.ts` / TypeScript program for `packages/ui-cell` and fail on any undocumented public export or unexported type referenced in a public signature.
  - **Code-fence check**: fail if any fenced code block in `packages/ui-cell/README.md` or `packages/ui-cell/guides/*.md` omits a language tag.
  - **README self-containment check**: fail if `packages/ui-cell/README.md` lacks an install command or an import from `@corescript/ui-cell`.
  - **`INDEX.md` freshness check**: regenerate `INDEX.md` and fail when committed `packages/ui-cell/INDEX.md` is stale.
  - **Example type-checking**: type-check TypeScript examples in `README.md`, `guides/`, and JSDoc (where marked checkable) against the package's built declarations.

### Tests

- `mise run ui-cell:test` runs under Vitest in `happy-dom`:
  - `src/Cell.play.test.ts` and `src/Cell.edges.play.test.ts`: blocking vs pending cells, fetch counts before and after swap, nearest and targeted reloads, reload cascade, props changes preserving Model, nested failure/defect containment, `CellNotAwaited`, `invalidate`, and `tags` invalidation.
  - `src/Cell.ssr.test.ts`: `ssr()` rendering of blocking subtrees, pending cell budgets, zero refetch on hydration, defect redaction.
- `src/typetest/Cell.typetest.ts` checked during `mise run typecheck`: loader result vs view props mismatch, `Cell.reload($)` outside a cell, and `Cell.make` requirement propagation.
- `mise run ui-cell:consumer` verifies the packed tarball in an isolated project on Node 22, Node 24, and the pinned Node.

## Compatibility

New package, so there are no existing npm consumers in `core-effect-ts`. Templates in `agentic-projects` migrating from the vendored `@corescript/ui-frame` prototype update their imports and symbol names from `@corescript/ui-frame` (`Frame`) to `@corescript/ui-cell` (`Cell`).

## Implications on adoption

- Consumers install `@corescript/ui-cell` alongside `effect@~4.2.0` as a peer dependency. Because `effect` is a peer dependency, consumers can route `effect` to a CoreScript projection through package-manager or bundler aliases as soon as `effect/ui` is projected.
- Apps must provide `Cell.layer` once inside the mounted tree (`Component.provide(Cell.layer)`).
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

- `@corescript/ui-navigation` (proposed separately in `proposal.0002`).
- Projecting `effect/ui` into `@corescript/std` or a separate `@corescript/ui` runtime package (tracked as a future migration once the projection covers UI).
- A documentation website, umbrella package, or template-side `AGENTS.md` / skills (those live in consuming template repos such as `agentic-projects`).
- Switching `agentic-projects` templates from vendored copies to the published npm package (happens in `agentic-projects` after release).
- Adding `@corescript/ui-cell` to CS-0002's `oracle`, `api-diff`, `layers`, `intrinsics`, or `benchmarks` suites.

## Preview

- Artifact: `examples/ui-cell/` — a Vite browser app importing `@corescript/ui-cell` by package name (against its built `dist/esm`), runnable locally with `mise run examples:ui-cell`. It exercises blocking and pending cells, nested cells, nearest and targeted reloads, props changes preserving view Model state, and missing/failed states.
- Reason: `@corescript/ui-cell` is a browser UI library whose core guarantees (holding old content marked busy during reloads/props changes, one-shot appearance of blocking subtrees, Model preservation) are best judged interactively in a real browser, matching `core-effect-ts`'s owner preview convention.

## Policies and decisions checked

- `policies/` and `decisions/`: read both directories; neither contains active records yet (only `README.md` in each).
- [VISION.md](../VISION.md): currently lists only `@corescript/std` and `@corescript/vitest` and states "Depending on the `effect` package at run time" as a non-goal. This proposal surfaces that conflict explicitly and revises `VISION.md` to include web-only Effect UI packages that peer-depend on `effect` until `effect/ui` is projected.
- [AGENTS.md](../AGENTS.md): honors MIT-only root license, ESM-only `dist/`, Mise-owned tasks, `consumer/` verification on Node 22 & 24, Knope independent package release, and `examples/` owner preview.

## Future directions

- **Switch to the CoreScript projection**: once `@corescript/std` (or a sibling `@corescript/ui` projection package) provides `effect/ui`, replace the `effect` peer dependency with the CoreScript projection package.
- **Shared doc-check reuse**: proposal `0002` (`@corescript/ui-navigation`) and any future packages in this repo can reuse the same Pitlane-style documentation checks and `INDEX.md` generator introduced here.
- **Wider cell walk**: if Effect UI exposes a public prefetch/walk API (UI-28), blocking cells inside headless closures, lazy components, and features could be awaited automatically.

## Alternatives considered

- **Keep the prototype name `Frame` (`@corescript/ui-frame`)** — carries `<iframe>` / Turbo Frame / Remix 3 Frame expectations (URL `src`, HTML fragments, link/form targeting, swapping components) that this typed-props component boundary deliberately dropped. `Cell` conveys a self-contained, reloadable data-loading unit cleanly and fits Effect's vocabulary.
- **Name the package `Loader` (`@corescript/ui-loader`)** — accurate for data loading, but risks sounding like a standalone data function rather than a mounted component boundary; `Cell` better captures the component + boundary identity.
- **Keep the prototype vendored in `agentic-projects`** — avoids publishing overhead, but duplicates code across templates, blocks external consumers, and leaves the package without built declarations, `consumer/` checks, or versioned installed docs.
- **Propose `@corescript/ui-cell` in `corescript/evolution`** — unnecessary governance overhead for a web-only TypeScript library that has no Swift or Rust native runtime binding.
- **Block `@corescript/ui-cell` until `effect/ui` is projected into `@corescript/std`** — delays shipping an already-working package indefinitely; peer-depending on `effect` lets consumers alias to the projection as soon as it exists.
- **Mirror `@corescript/std`'s single-file `LLMS.md` instead of Pitlane's `INDEX.md` + `guides/`** — `LLMS.md` works well for a large API reference mirror, whereas Pitlane's `INDEX.md` + standalone `guides/` + TSDoc completeness check keeps guides readable as plain Markdown for both humans and coding agents and enforces doc quality mechanically.

## Open questions

- [NEEDS CLARIFICATION: Should `notFound` and `redirect` remain built-in `Cell` outcomes, or should `redirect` (and/or `notFound`) move out of `Cell` into `@corescript/ui-navigation` or pure typed Effect errors now that `Cell` is a componentized data-loading boundary rather than an HTTP/iframe handler?]

## Acknowledgments

Remix 3's blocking-by-no-pending-view model and RedwoodJS's Cells shaped this design; the `agentic-projects` `templates/effect` prototype (`proposal.0010`) proved the implementation; Pitlane's installed-documentation policies (`policy.0001`, `policy.0003`, `policy.0004`, `policy.0011`, `decision.0002`) shaped the documentation architecture.
