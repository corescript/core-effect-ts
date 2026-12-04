---
id: proposal.0002
title: Add @corescript/ui-navigation Package
authors: [Mark Malstrom]
status: awaiting-implementation
pull-request: https://github.com/corescript/core-effect-ts/pull/4
issues: []
supersedes: []
---

# Add `@corescript/ui-navigation` Package

## Summary

Graduate `@corescript/ui-navigation` from a vendored template prototype into a published npm package in `core-effect-ts`, providing a Navigation API router over `@corescript/ui-cell` page cells, `Navigation.redirect` and `Navigation.notFound` outcomes, and typed progressive-enhancement route actions with Pitlane-style installed documentation, consumer verification, and an in-repo recreation of `pitlane-tools/contacts-demo`.

## Motivation

Effect UI's built-in `BrowserRouter` commits URLs synchronously before page data loads, has no route middleware or precommit loading phase, and leaves ordinary HTML `<form method="post">` submissions unhandled. Applications built on `@corescript/ui-cell` need a router that holds navigation until middleware passes and the destination page's blocking cell subtree settles, redirects guarded routes before their URL ever shows, handles route-level not-found outcomes cleanly across browser and SSR, and executes typed POST route actions both in the browser and on the server when JavaScript is disabled.

Today, `@corescript/ui-navigation` lives only as a private vendored prototype inside `agentic-projects` (`web-utility/packages/ui-navigation/` on the `templates/effect` branch). Graduating it into `core-effect-ts` beside `@corescript/ui-cell` (`proposal.0001`) turns it into a versioned, publishable ESM package with built declarations, consumer checks, installed agent documentation, and a live preview app, and moves navigation outcomes (`Navigation.redirect`, `Navigation.notFound`) out of `Cell` into `@corescript/ui-navigation` where routing and HTTP status semantics belong. Because it is web-specific TypeScript built on Effect UI and browser Navigation/History APIs rather than a cross-target CoreScript language contract, it belongs in `core-effect-ts` rather than `corescript/evolution`.

Implementation of this proposal depends on `proposal.0001` (`@corescript/ui-cell`) landing first.

## Domain grounding

### Established context

- **Effect UI's Router internals (`effect/ui` and `effect/ui/html` in `effect@4.2.0`)**:
  - `Router.make(options)` attaches private engine state (via a `WeakMap` and `RootHooks`) that powers in-flush delivery, settlement (`onSettled`, `settled`, `Router.unsettled`), Model/Query snapshots on traversal, `Router.prefetch`, and hydration route-mismatch exemptions (upstream gap UI-8). Wrapping a `Router` breaks settlement; therefore, router layers must build `Router.make` directly and merge extra services into its context.
  - `Router.History` is synchronous: `push` and `replace` publish immediately and cannot adopt an already-committed host entry (UI-6). `BrowserRouter.layer` accepts no custom `History` and keeps its host behavior (scroll, focus, live-region announcements, unload warning, late `#hash`, link intent, shadow roots) private (UI-5).
  - Blocked traversals are reverted after commit and reported as attempts for `Router.Retry` (UI-7).
  - Route constructors do not expose their tag (UI-9), `Command.Service` runs only inside mounted components (UI-10), `HtmlServerHttp.layerHttp` does not export its resolve-and-render step (UI-11), and navigation Commands are identified by the `effect/ui/Router/` name prefix (UI-12).
  - Each mount owns its `Query.Cache`, and hydration fills only that mount's cache (UI-27). Loading a destination page so hydration and mounted components share cached data requires running `Root.get(route)` inside the mounted tree through a root Subscription bridge.
- **Browser Navigation API** ([HTML Living Standard](https://html.spec.whatwg.org/multipage/nav-history-apis.html), [MDN compatibility data](https://github.com/mdn/browser-compat-data), and cross-engine probes from `agentic-projects` across Chrome/Chromium, Firefox, and WebKit):
  - `window.navigation` ships in Chrome 102+, Firefox 147+, and Safari 26.2+.
  - `intercept({ precommitHandler })` ships in Chrome 141+ and Firefox 147+; Safari support is detected at run time rather than assumed.
  - `intercept()` and `preventDefault()` must run synchronously during `navigate` event dispatch.
  - Every engine drops `controller.redirect`'s entry state on form submissions and clears `history.state` on precommit self-redirects; cancel-and-replay preserves both, at the cost of one observable `navigateerror` (`AbortError`) per app-owned navigation.
  - Chromium and WebKit report `formData: null` when a submitter's `formmethod="post"` overrides a GET form, requiring a capture-phase `submit` listener to supply `formData`.
- **Server-side HTTP (`effect/http` in `effect@4.2.0`)**:
  - `RouteActionHttp` serves `POST` routes on `HttpRouter` using `HttpServerRequest.schemaBodyForm` / `schemaBodyMultipart`, returning `303`, `422` (re-rendered page with request-scoped `ActionResults`), `500`, or `application/vnd.effect-ui-action+json` JSON outcomes.
  - `RouteAction.remote` posts raw multipart `FormData` via `HttpClient` / `FetchHttpClient` with `Accept: application/vnd.effect-ui-action+json`.
- **Current `core-effect-ts` architecture** (repository observation):
  - `@corescript/std` currently covers `effect@4.2.0`'s standard library and HTTP header/cookie/multipart primitives, not `effect/ui` or `effect/http`'s `HttpClient`/`HttpRouter`.
  - `proposal.0001` adds `@corescript/ui-cell` with pure Effect typed errors and a router-free `Cell.Escalated` / `Cell.Escalation` protocol, revises `VISION.md` to cover web-only Effect UI packages peer-depending on `effect`, and introduces Pitlane-style installed documentation and automated doc checks in `tooling/docgen/`.

### Relevant constraints and principles

- **Web-only scope in `core-effect-ts`**: `@corescript/ui-navigation` targets browser and edge/Node SSR TypeScript hosts and is excluded from CS-0002's cross-target suites (`oracle`, `api-diff`, `layers`, `intrinsics`, `benchmarks`).
- **Temporary `effect` peer dependency, projection-ready**: `@corescript/ui-navigation` peer-depends on `effect` (`~4.2.0`) and `@corescript/ui-cell` (`workspace:^`), with zero runtime `dependencies`. Keeping `effect` as a `peerDependency` preserves a single Effect runtime per program and lets consumers switch to a CoreScript projection via package-manager or bundler aliases; `@corescript/ui-navigation` will switch directly to the CoreScript projection as soon as `effect/ui` and `effect/http` are projected.
- **Navigation and action principles**:
  - Public `effect` and `effect/ui` APIs only; no fork, patch, or private imports.
  - Navigation API is the primary browser primitive, with automatic fallback to `HistoryRouter` where `window.navigation` is absent and runtime precommit detection where precommit handlers are unavailable.
  - Ordinary HTML `<a>` and `<form>` elements with progressive enhancement (no proprietary link or form components).
  - Navigation outcomes (`Navigation.Redirect` / `Navigation.redirect` and `Navigation.NotFound` / `Navigation.notFound`) live in `@corescript/ui-navigation` and implement `Cell.Escalated`, so they work uniformly in `RouteTable` middleware, page cells, and blocking descendant cells while keeping `@corescript/ui-cell` router-free.
  - Route table owns page cells, middleware, shell, and route actions; `table.Root` wraps the app in a root cell providing `Cell.layer` and `Cell.Escalation`.
  - Cancel-and-replay is accepted for v1, with documented `navigateerror` filtering guidance.
  - Privacy by construction: `FormData` and action inputs never enter entry state, `info`, lifecycle state, action state, or tracing spans.
- **Platform & packaging rules** ([AGENTS.md](../AGENTS.md)):
  - ESM-only `dist/esm`, `"license": "MIT"`, no `node:*` imports, no `eval`/`new Function`/`with`, no import-time side effects, `tsconfig.base.json` strict compiler settings.
  - Packed-tarball `consumer/` verification on Node 22, Node 24, and the pinned Node; `examples/` preview runnable via Mise.

### Quality bar

1. Links, GET forms, hash changes, and in-app `location` changes to app-owned routes commit only after middleware passes and the destination page's blocking cell subtree settles, with zero duplicate fetches after swap.
2. `Navigation.redirect` from middleware, a page cell, or a blocking child cell commits the redirect target directly without exposing the guarded URL; a post-mount `Navigation.redirect` (e.g., from a pending or reloaded cell) replaces the current entry via `Cell.Escalation`.
3. `Navigation.notFound` from middleware, a page cell, or a blocking child cell renders `RouteTable`'s `notFound` view at the destination URL (and lets SSR answer 404); local cell failures stay inside their cell.
4. With precommit support, the browser holds the URL and loading indicator and its stop button aborts the navigation; without precommit, the engine holds the URL itself; on non-cancelable traversals or upstream navigation Commands (`Router.push`, etc.), the URL commits first while the root cell holds the old page marked busy and `Router.unsettled`.
5. Only one navigation operation is active at a time; supersession interrupts the previous operation fiber cleanly.
6. Plain `<form method="post">` actions decode `FormData` via `Schema.fromFormData` (preserving repeated fields, `File`s, and submitters), run route middleware, invalidate `reactivityKeys` on every post-start exit, deliver typed state through `RouteAction.subscription`, and work identically without JavaScript via `RouteActionHttp` (`303`, `422` + hydrated `ActionResults`, `500`, or JSON action media type).
7. External links, downloads, reloads, cross-document traversals, `rel="external"`, third-party `pushState`, and unregistered POSTs remain native.
8. `NavigationRouter` preserves `BrowserRouter`'s host behaviors (scroll, focus, live-region announcements, unload warning, late `#hash`, link intent, shadow roots).
9. Every public export and every type referenced in a public signature across all eight modules is exported and carries a TSDoc summary, verified in `mise run check`.
10. The packed tarball installs, type-checks, and runs cleanly in an isolated consumer on Node 22, Node 24, and the pinned Node, and ships standalone Markdown `README.md`, `guides/`, and `INDEX.md`.
11. The in-repo `examples/contacts-demo/` recreation of [`pitlane-tools/contacts-demo`](https://github.com/pitlane-tools/contacts-demo) runs locally via `mise run examples:contacts-demo` and passes browser (JavaScript-enabled) and `workerd` SSR/no-JS tests covering full contact CRUD, multipart avatar uploads, favorite toggling, URL-driven search, sidebar preservation, active/pending indicators, 404 not-found handling, and Back/Forward traversal.

### Remaining uncertainty

- **Safari precommit behavior in the wild**: Safari's precommit support has inconsistent compatibility reports; runtime detection with optional self-test falls back safely when precommit is unsupported.
- **Browser CI vs local matrix**: Chromium runs in CI beside the gate; Firefox and WebKit quirks (such as history-UI traversal behavior or `formmethod` overrides) are verified via the local multi-browser Playwright Mise task before releases and browser-driver changes.
- **Effect UI & HTTP upstream stability**: `effect/ui` is unstable in `effect@4.2.0`; the `~4.2.0` peer range isolates breaking changes in minor releases until the CoreScript projection covers `effect/ui` and `effect/http`.

## Existing baseline

The direct baseline is the private prototype in `agentic-projects` (`templates/effect` branch, `web-utility/packages/ui-navigation/`, specified by `proposals/0005-effect-ui-navigation.md`).

- **Preserve**:
  - All eight public modules and their core APIs: `RouteTable`, `Navigation`, `NavigationDriver`, `NavigationRouter`, `HistoryRouter`, `MemoryRouter`, `RouteAction`, and `RouteActionHttp`.
  - The internal architecture: single-active-operation `FiberHandle` engine, root Subscription query-cache bridge, cancel-and-replay History adapter over `Router.make`, Navigation API / History / Memory drivers, `BrowserRouter`-equivalent host behavior (`dom`, `lateHash`, `links`, `settle`), additive `RouteAction.layer`, and `RouteActionHttp` workerd-compatible server integration.
  - All deterministic unit/integration tests (`Navigation.memory.test.ts`, `RouteAction.memory.test.ts`, `RouteActionHttp.test.ts`, `additive.test.ts`, `internal/engine.test.ts`, `internal/host.test.ts`, `internal/drivers/navigationApi.test.ts`) and Playwright e2e specs (`e2e/*.spec.ts`).
  - The interactive demo app (`demo/`).
- **Change / graduate for `core-effect-ts`**:
  - Update imports and terminology from the vendored `@corescript/ui-frame` (`Frame`) prototype to `@corescript/ui-cell` (`Cell`) from `proposal.0001`.
  - Move `Redirect` / `redirect` and `NotFound` / `notFound` out of `Cell` into `Navigation` (`Navigation.Redirect`, `Navigation.redirect`, `Navigation.NotFound`, `Navigation.notFound`, each implementing `Cell.Escalated`), and provide `Cell.Escalation` from `table.Root` to handle post-mount `Navigation.Redirect` and `Navigation.NotFound` outcomes.
  - Move from `"private": true` raw TypeScript exports (`".": "./src/index.ts"`) to a built, publishable ESM package (`dist/esm/*.js` + `.d.ts` + `.js.map`) with subpath exports for every public module, `publint --strict`, `consumer/`, and Knope release integration.
  - Replace `"dependencies": { "@corescript/ui-frame": "workspace:*", "effect": "4.2.0" }` with `"peerDependencies": { "@corescript/ui-cell": "workspace:^", "effect": "~4.2.0" }` (keeping both in `devDependencies` for workspace tests/builds).
  - Move `demo/` into `examples/ui-navigation/` importing `@corescript/ui-navigation` and `@corescript/ui-cell` by package name so the published package contains no demo code and the example serves as the owner preview.
  - Extend `tsconfig.base.json` (removing `"types": ["vite/client"]` from library source) and satisfy `tsrs` and `oxlint --deny-warnings`.
  - Add Pitlane-style installed documentation (`README.md`, `guides/`, generated `INDEX.md`) and wire into `tooling/docgen/` checks from `proposal.0001`.

## Proposed solution

Publish `@corescript/ui-navigation` from `packages/ui-navigation/` in `core-effect-ts`, graduating the proven prototype router, drivers, and route actions over `@corescript/ui-cell`, owning `Navigation.redirect` and `Navigation.notFound` via `Cell.Escalated` / `Cell.Escalation`, and pairing it with Pitlane-style installed documentation, consumer checks, Chromium e2e in CI (plus a local Chromium/Firefox/WebKit task), the `examples/ui-navigation/` router preview, and an in-repo recreation of [`pitlane-tools/contacts-demo`](https://github.com/pitlane-tools/contacts-demo) in `examples/contacts-demo/` as a completion prerequisite.

```ts
import { Navigation, NavigationRouter, RouteAction, RouteTable } from "@corescript/ui-navigation";
import { Effect, Layer } from "effect";
import { Router } from "effect/ui";
import { BrowserHost } from "effect/ui/html";

export const table = RouteTable.make(AppRoute, {
    pages: { Notes: NotesPage, Note: NotesPage, Archive: ArchivePage, NotFound: NotFoundPage },
    middleware: [
        route =>
            Effect.gen(function* () {
                if (route._tag === "Archive" && !(yield* Session.signedIn)) {
                    return yield* Navigation.redirect(AppRoute, AppRoute.SignIn());
                }
            }),
    ],
    shell: Layout,
    actions: [CreateNote],
});

const Main = BrowserHost.mount(table.Root, Router.props(AppRoute), container).pipe(
    Layer.provide(NavigationRouter.layerAuto(table)),
);
```

```text
User clicks link or submits POST form
  → NavigationDriver decides Native | Cancel | Intercept{precommit?, postcommit}
  → Engine prepares route (middleware + Root.get(route)) or runs RouteAction inside mounted tree
  → Navigation.Redirect bubbles via Cell.Escalated and replays target without showing guarded URL
  → Navigation.NotFound resolves to table's notFound view at the destination URL (404 on SSR)
  → Root renders destination in one swap; scroll, focus, and live-region announcement run on settle
```

## Detailed design

### Repository records and configuration

- **[VISION.md](../VISION.md)**:
  - Add `@corescript/ui-navigation` beside `@corescript/ui-cell` in the web-only Effect UI packages scope established by `proposal.0001`, noting it peer-depends on `effect` (`~4.2.0`) and `@corescript/ui-cell` until `effect/ui` and `effect/http` are provided by the CoreScript projection.
- **[AGENTS.md](../AGENTS.md)** and **[README.md](../README.md)**:
  - Add `packages/ui-navigation/` (`@corescript/ui-navigation`) and `examples/contacts-demo/` to the package tables, layout, and command lists (`ui-navigation:build`, `ui-navigation:test`, `ui-navigation:e2e:chromium`, `ui-navigation:e2e`, `ui-navigation:pack`, `ui-navigation:consumer`, `examples:ui-navigation`, `examples:contacts-demo`).
  - Document that `ui-navigation:e2e:chromium` runs in CI beside the gate and `ui-navigation:e2e` runs Chromium, Firefox, and WebKit locally.
- **[knope.toml](../knope.toml)**:
  - Add `[packages.ui-navigation]` with `versioned_files` updating `packages/ui-navigation/package.json` (and `packages/ui-navigation/INDEX.md` if version-stamped) and `changelog = "packages/ui-navigation/CHANGELOG.md"`, releasing independently as `ui-navigation/v<version>`.
- **[.agents/commit-scopes](../.agents/commit-scopes)**:
  - Add `ui-navigation` as a product commit scope for ongoing maintenance after proposal `0002-ui-navigation` closes.
- **[mise.toml](../mise.toml)** and **[.github/workflows/ci.yml](../.github/workflows/ci.yml)**:
  - Add tasks: `ui-navigation:build` (depends on `deps` and `ui-cell:build`), `ui-navigation:test`, `ui-navigation:e2e:chromium`, `ui-navigation:e2e` (Chromium, Firefox, WebKit), `ui-navigation:pack`, `ui-navigation:consumer` (depends on `ui-cell:pack` and `ui-navigation:pack`), `examples:ui-navigation`, and `examples:contacts-demo`.
  - Wire `ui-navigation:build` into `build`, `ui-navigation:test` into `test`, `packages/ui-navigation` + `examples/ui-navigation` + `examples/contacts-demo` into `typecheck`, `ui-navigation:consumer` into `check` and CI's `node-consumer` matrix (Node 22 and 24).
  - Wire `ui-navigation:e2e:chromium` and `examples/contacts-demo` browser/workerd tests into CI (reusing Playwright Chromium and Miniflare already installed there). Keep Firefox and WebKit out of CI, runnable locally via `mise run ui-navigation:e2e`.
  - Include `packages/ui-navigation` in `tooling/docgen/` documentation checks (`docs:check`, `docs:test`).

### Package layout and manifest (`packages/ui-navigation/`)

- **`package.json`**:
  - `"name": "@corescript/ui-navigation"`, `"version": "0.0.0"`, `"license": "MIT"`, `"sideEffects": false`, `"type": "module"`, `"engines": { "node": ">=22.12" }`.
  - `"peerDependencies": { "@corescript/ui-cell": "workspace:^", "effect": "~4.2.0" }`; zero runtime `"dependencies"`.
  - `"devDependencies"`: `"@corescript/ui-cell": "workspace:*"`, `"effect": "4.2.0"`, `"@effect/vitest": "4.2.0"`, `"@playwright/test"`, `"happy-dom"`, `"miniflare"`, `"vite"`, `"vitest": "catalog:"`.
  - `"exports"`:
    - `"./package.json": "./package.json"`
    - `"./INDEX.md": "./INDEX.md"`
    - `"./guides/*": "./guides/*"`
    - `".": { "types": "./dist/esm/index.d.ts", "default": "./dist/esm/index.js" }`
    - `"./*": { "types": "./dist/esm/*.d.ts", "default": "./dist/esm/*.js" }`
    - `"./internal/*": null`, `"./index": null`, `"./test/*": null`
  - `"files"`: `["dist", "src", "!src/**/*.test.ts", "!src/test", "README.md", "INDEX.md", "guides"]`.
- **Build (`tsconfig.json` & `tsconfig.build.json`)**:
  - `tsconfig.json` extends `../../tsconfig.base.json`.
  - `tsconfig.build.json` compiles `src/` (excluding `src/**/*.test.ts` and `src/test/**`) to `dist/esm` via `tsrs --project tsconfig.build.json`, followed by `babel dist/esm --plugins annotate-pure-calls --out-dir dist/esm --source-maps`.
- **Consumer verification (`packages/ui-navigation/consumer/`)**:
  - Installs packed `packages/ui-cell/artifacts/package.tgz`, `packages/ui-navigation/artifacts/package.tgz`, and `effect@4.2.0` into a fresh temp directory with `npm install`, type-checks with `tsrs`, and runs tests exercising root barrel and subpath imports (`RouteTable`, `MemoryRouter`, `Navigation`, `RouteAction`, `RouteActionHttp`).

### Public API contract (`packages/ui-navigation/src/`)

All eight public modules graduate from the prototype (`src/index.ts` re-exports each as a namespace, and each is importable directly as `@corescript/ui-navigation/<Module>`):

- **`Navigation`**:
  - **Navigation outcomes** (implementing `Cell.Escalated`, usable in `RouteTable` middleware, page cells, and nested cells):
    - `Redirect` (`Schema.TaggedError("NavigationRedirect")` with `{ href: Schema.String }`) and `redirect(routes, route)` — bubbles through blocking cells to redirect precommit (or replaces the current entry via `Router` when escalated after mount).
    - `NotFound` (`Schema.TaggedError("NavigationNotFound")`) and `notFound()` — signals a route-level not-found outcome rendered by `RouteTable`'s `notFound` view at the destination URL (and 404 on SSR).
  - **Service & lifecycle**: `Navigation` service (`capabilities`, `state`, `changes`, `navigate`, `submit`), `subscription(toMessage)`, and Schemas/types `Source`, `Pending`, `CancelReason`, `Outcome` (`Finished | Cancelled | Rejected | Failed`), `State`.
- **`RouteTable`**:
  - `make(routes, { pages, middleware?, shell?, actions?, notFound?, failed? })` producing `{ routes, pages, middleware, actions, Root }` plus `Page`, `Pages`, `Middleware`, `Shell`, `Options`, `RootModel`, `RootMessage`, `RouteTable`.
  - `table.Root` wraps the shell and active page in a root cell providing `Cell.layer` and `Cell.Escalation` (handling post-mount `Navigation.Redirect` through `Router` and `Navigation.NotFound` via `table`'s `notFound` view) and hosting the Subscription bridge.
  - Middleware runs inside the root cell's loader on every navigation (marked stale before each navigation) and before route actions; a `Navigation.Redirect` redirects before commit and a `Navigation.NotFound` renders `table`'s `notFound` view.
- **`NavigationDriver`**: `NavigationDriver` service (`capabilities`, `current`, `entries`, `state`, `updateState`, `decide`, `events`, `navigate`, `traverseTo`, `load`), `Native`, `Cancel`, `Intercept`, `NavigationError`, and types `Capabilities`, `Entry`, `Submission`, `Incoming`, `Decision`, `Transition`, `Event`.
- **`NavigationRouter`**: `layer(table, options?)` (replacement mode on Navigation API with full `BrowserRouter`-equivalent host behavior), `layerAuto(table, options?)` (chooses `NavigationRouter.layer` when `window.navigation` exists and `HistoryRouter.layer` otherwise; never selects `MemoryRouter` automatically), and `Options`.
- **`HistoryRouter`**: `layer(table, options?)` (upstream `BrowserRouter` plus additive POST route actions over `submit` events) and `Options`.
- **`MemoryRouter`**: `layer(table, options?)` (deterministic in-memory driver under `TestClock`), `MemoryNavigation` service for test links/forms/traversals, and `Options`.
- **`RouteAction`**: `Service` class factory, `toLayer`, `redirect`, `Redirect`, `invalid`, `Invalid`, `Fields`, `Outcome` (`Succeeded | Redirected | Invalid | Failed | Interrupted`), `State`, `mediaType` (`"application/vnd.effect-ui-action+json"`), `keyAttribute`, `RouteActions` service, `layer` (additive mode over upstream `BrowserRouter`), `subscription`, `remote`, and supporting interfaces (`Submitter`, `Args`, `Handler`, `Definition`, `LayerOptions`, `SubmitArgs`, `SubmitOptions`, `SubmitCommand`, `ServiceClass`, `Any`).
- **`RouteActionHttp`**: `ActionResults` service, `Options`, and `layer(table, { document })` adding `POST` handlers to `HttpRouter` (`303`, `422` with re-rendered `table.Root` + `ActionResults`, `500`, or JSON `Outcome` for requests accepting `RouteAction.mediaType`).

### Installed documentation & automated checks (Pitlane pattern)

Reusing the documentation check infrastructure established in `proposal.0001`:

- **Installed Markdown files shipped in `packages/ui-navigation/`**:
  - `README.md`: standalone Markdown covering installation (`@corescript/ui-navigation`, `@corescript/ui-cell`, `effect` peer), quick start importing from `@corescript/ui-navigation`, `navigateerror` filtering note, and pointer to `INDEX.md`.
  - `guides/`: standalone plain-Markdown guides with relative links resolving inside `node_modules/@corescript/ui-navigation/`:
    - `guides/route-table-and-middleware.md` — `RouteTable.make`, page cells, middleware, `Navigation.redirect`, `Navigation.notFound`, and `table.Root`;
    - `guides/browser-routers-and-precommit.md` — `NavigationRouter.layerAuto`, `NavigationRouter.layer`, `HistoryRouter.layer`, `RouteAction.layer` (additive mode), precommit detection/fallback, `Navigation.capabilities`, and `navigateerror` filtering;
    - `guides/route-actions-and-http.md` — `RouteAction.Service`, `FormData` decoding, `RouteAction.subscription`, `RouteAction.remote`, `RouteActionHttp.layer`, progressive enhancement, and privacy guarantees;
    - `guides/testing-with-memory-router.md` — `MemoryRouter.layer`, `MemoryNavigation`, and deterministic testing under `TestClock`;
    - `guides/upstream-gaps.md` — documented workarounds for Effect UI gaps UI-5 through UI-12, UI-21, UI-27, and UI-28 (migrated from `agentic-projects`'s `UPSTREAM.md`).
  - `INDEX.md`: generated from `guides/` and `packages/ui-navigation/package.json` exports, listing guides by task and every public module subpath.
- **Automated checks** (wired into `mise run docs:check` and `mise run check`):
  - TSDoc completeness across all eight modules and every type referenced in public signatures;
  - code-fence language check across `README.md` and `guides/*.md`;
  - README install & import self-containment check;
  - `INDEX.md` freshness check;
  - example type-checking (`docs:test`).

### Canonical CRUD demo (`examples/contacts-demo/`)

As a completion prerequisite for this proposal, recreate the owner's canonical CRUD web app ([`pitlane-tools/contacts-demo`](https://github.com/pitlane-tools/contacts-demo)) inside `examples/contacts-demo/`, importing `@corescript/ui-navigation` and `@corescript/ui-cell` by package name against their built `dist/esm` and serving SSR, uploaded avatars, and progressive-enhancement actions in `workerd` via Miniflare (matching `examples/worker-cf`, with local persistence under `.miniflare/` and idempotent seeded contacts, requiring no Wrangler or cloud account):

- **Routes & layout**: Two-pane address book (`#sidebar` + `#detail`) reproducing `contacts-demo`'s layout and styling:
  - `/` — zero state (`ZeroState` stateless cell view);
  - `/contacts/:id` — contact detail (`ShowContact` blocking page cell; calls `Navigation.notFound()` when `:id` matches no record, rendering `ContactNotFound` at the destination URL and answering `404` on SSR);
  - `/contacts/:id/edit` — edit contact form (`EditContact` blocking page cell; calls `Navigation.notFound()` when missing; includes Cancel navigating back);
  - `/uploads/:key` — serves uploaded avatar files via `HttpRouter` (`404` when absent);
  - `?q=<term>` — URL-driven search query preserved across routes.
- **Shell & independent sidebar cell**: `RouteTable`'s `shell` mounts a `ContactsSidebar` cell keyed only by `{ q }`, so clicking between contacts never reloads or remounts the sidebar, while changing `?q=` reloads only the sidebar in place. Active (`.active`) and in-flight destination (`.pending`) link states read `Router` and `Navigation.subscription` directly.
- **Live URL-driven search (`SearchBar`)**: Plain `<form id="search-form" method="get">` working without JavaScript and enhancing on input via `Navigation.navigate` (`push` on first search, `replace` on subsequent keystrokes, showing the search spinner and superseding earlier in-flight searches).
- **Progressive-enhancement CRUD actions (`RouteAction` + `RouteActionHttp`)**:
  - **Create (`POST /contacts`)**: `"New"` form creates a blank contact, invalidates the sidebar `reactivityKeys`, and redirects (`303` / in-app) to `/contacts/:id/edit`.
  - **Update (`POST /contacts/:id/edit`)**: `enctype="multipart/form-data"` form for `first`, `last`, `bsky`, `notes`, and optional avatar upload (`<input type="file" name="avatar">`, validating allowed image MIME types with `Schema.fromFormData` -> `422` + hydrated `ActionResults` on invalid input, preserving the existing avatar when no new file is uploaded), invalidates contact + sidebar `reactivityKeys`, and redirects to `/contacts/:id`.
  - **Favorite (`POST /contacts/:id/favorite`)**: toggles `★` / `☆` both without JavaScript (`303` back to `/contacts/:id`) and with JavaScript via `RouteAction` (pending disabled state, invalidating contact + sidebar cells in place without touching history or scroll).
  - **Delete (`POST /contacts/:id/destroy`)**: confirms deletion in browser JS, deletes the record, invalidates the sidebar `reactivityKeys`, and redirects to `/`.
- **Document metadata (`Head`)**: per-route `<title>` and `<meta name="description">` (`<Name> · Contacts`, `Edit <Name> · Contacts`, `Not found · Contacts`).

### Tests

- **`mise run ui-navigation:test`** (in `mise run check`):
  - Deterministic `MemoryRouter` + engine + driver + host + additive + `RouteAction` suites in `happy-dom` under Vitest, including `Navigation.redirect` and `Navigation.notFound` from middleware, page cells, blocking descendant cells, and post-mount `Cell.Escalation`.
  - `RouteActionHttp.test.ts` running in `workerd` through Miniflare (`303`, `422` with values/errors, multipart with files, JSON outcome).
- **`mise run ui-navigation:e2e:chromium`** (in CI `browser-oracle` job):
  - Full Playwright e2e suite (`e2e/*.spec.ts`: links, forms/actions, intent, traversal, host behaviors, native passthrough, upstream routing example under replacement & additive modes) against the built example/test app in headless Chromium.
- **`mise run ui-navigation:e2e`** (local Mise task):
  - Runs the same Playwright e2e suite across Chromium, Firefox, and WebKit.
- **`mise run ui-navigation:consumer`** (in `mise run check` and CI `node-consumer` on Node 22 & 24):
  - Installs packed `@corescript/ui-cell` and `@corescript/ui-navigation` tarballs with `effect@4.2.0` in a fresh directory, type-checks, and runs tests.
- **`examples/contacts-demo/` tests** (wired into `examples:test` and CI):
  - `workerd`/Miniflare HTTP & SSR tests covering SSR rendering, `404` on missing contacts, and JavaScript-disabled progressive-enhancement CRUD (`303` create/update/favorite/delete, `422` invalid multipart upload, `/uploads/:key` serving).
  - Playwright Chromium tests covering live `?q=` search filtering, sidebar preservation across contact selection, active/pending link states, create -> edit (including avatar file upload) -> favorite toggle -> delete flows, 404 not-found navigation, and Back/Forward traversal.

## Compatibility

New package, so there are no existing npm consumers in `core-effect-ts`. Templates in `agentic-projects` migrating from the vendored `packages/ui-navigation/` keep identical `@corescript/ui-navigation` imports, update their sibling cell imports from `@corescript/ui-frame` (`Frame`) to `@corescript/ui-cell` (`Cell`), and replace `Frame.redirect` / `Frame.notFound` with `Navigation.redirect` / `Navigation.notFound`.

Observable browser behaviors preserved from the prototype:

- Each app-owned link or form navigation under cancel-and-replay emits one `navigateerror` (`AbortError`) for the original event; `README.md` and `guides/browser-routers-and-precommit.md` document how to filter it in monitoring tools.
- Upstream navigation Commands (`Router.push`, `Router.replace`, etc.) remain synchronous and commit before the new page finishes loading, while `table.Root` holds the old page marked busy.

## Implications on adoption

- Consumers install `@corescript/ui-navigation` with `@corescript/ui-cell` and `effect@~4.2.0` as peer dependencies. Because `effect` is a peer dependency, consumers can alias `effect` to a CoreScript projection once `effect/ui` and `effect/http` are projected.
- Browsers with the Navigation API get `NavigationRouter`; others fall back automatically to `HistoryRouter` via `NavigationRouter.layerAuto`. Precommit holds the URL and loading state where supported (Chrome 141+, Firefox 147+, Safari detected at run time) and falls back cleanly elsewhere.
- Apps migrating incrementally can adopt `RouteAction.layer(table)` (additive mode) alongside upstream `BrowserRouter` before switching to `NavigationRouter.layerAuto(table)`.
- Coding agents in consuming repos can read version-matched documentation offline starting at `node_modules/@corescript/ui-navigation/INDEX.md`.

## Scope

- New workspace package `packages/ui-navigation/` (`@corescript/ui-navigation`), its build, unit/memory/workerd tests, Playwright e2e suite, `publint` pack, and `consumer/` fixture.
- `Navigation.Redirect` / `Navigation.redirect` and `Navigation.NotFound` / `Navigation.notFound` (implementing `Cell.Escalated`) plus `Cell.Escalation` wiring in `table.Root`.
- Installed documentation (`README.md`, `guides/`, generated `INDEX.md`) and complete TSDoc across all eight modules, checked by `tooling/docgen/` in `mise run check`.
- Example preview app in `examples/ui-navigation/` runnable with `mise run examples:ui-navigation` (covering browser precommit, `?precommit=off` fallback, middleware redirects, route-level not-found, Back/Forward, and workerd `RouteActionHttp` progressive-enhancement POST forms).
- In-repo recreation of [`pitlane-tools/contacts-demo`](https://github.com/pitlane-tools/contacts-demo) in `examples/contacts-demo/` runnable with `mise run examples:contacts-demo`, with `workerd` SSR/no-JS and Chromium Playwright CRUD tests, as a completion prerequisite for this proposal.
- Updates to `VISION.md`, `AGENTS.md`, `README.md`, `knope.toml`, `mise.toml`, `.agents/commit-scopes`, `pnpm-workspace.yaml`, and `.github/workflows/ci.yml` (adding `ui-navigation:consumer` to `node-consumer` and `ui-navigation:e2e:chromium` to `browser-oracle`).
- Knope change file for the initial `@corescript/ui-navigation` release.

### Out of scope

- `@corescript/ui-cell` itself (`proposal.0001`, prerequisite for implementing this proposal).
- Running Firefox and WebKit Playwright suites in CI (kept as the local `mise run ui-navigation:e2e` task).
- Projecting `effect/ui` or `effect/http` (`HttpClient`, `HttpRouter`) into `@corescript/std` (tracked as a future migration once the projection covers them).
- Native cancellation of blocked traversals (awaits upstream Effect UI and consistent browser support; upstream revert stays).
- A full-stack framework, data cache, or proprietary link/form components.
- Switching `agentic-projects` templates from vendored copies to the published npm package (happens in `agentic-projects` after release).

## Preview

- Artifact: `examples/contacts-demo/` (runnable with `mise run examples:contacts-demo`) and `examples/ui-navigation/` (runnable with `mise run examples:ui-navigation`) — both are browser + `workerd` apps importing `@corescript/ui-navigation` and `@corescript/ui-cell` by package name against their built `dist/esm`.
  - `examples/contacts-demo/` recreates the owner's canonical CRUD address book ([`pitlane-tools/contacts-demo`](https://github.com/pitlane-tools/contacts-demo)) end to end: two-pane shell with an independent `ContactsSidebar` cell, live URL-driven `?q=` search, active/pending link indicators, create/edit/favorite/delete `RouteAction`s (including multipart avatar uploads and `422` validation), `Navigation.notFound()` (with `404` on SSR), Back/Forward traversal, and full JavaScript-disabled progressive enhancement via `RouteActionHttp` in Miniflare.
  - `examples/ui-navigation/` runs the notes router showcase exercising guarded archive middleware `Navigation.redirect`, `?precommit=off` fallback, blocking/pending transitions, and `RouteActionHttp`.
- Reason: Real-world CRUD ergonomics, sidebar cell preservation, Navigation API interception, precommit loading indicators, multipart uploads, and JavaScript-disabled progressive enhancement can only be evaluated honestly in a real browser against a real HTTP server, matching `core-effect-ts`'s owner preview convention.

## Policies and decisions checked

- `policies/` and `decisions/`: read both directories; neither contains active records yet (only `README.md` in each).
- [VISION.md](../VISION.md): builds on `proposal.0001`'s revision of `VISION.md` to add `@corescript/ui-navigation` as a web-only Effect UI package peer-depending on `effect` (`~4.2.0`) and `@corescript/ui-cell`, switching to the CoreScript projection once `effect/ui` and `effect/http` are projected.
- [AGENTS.md](../AGENTS.md): honors MIT-only root license, ESM-only `dist/`, Mise-owned tasks, `consumer/` verification on Node 22 & 24, Knope independent package release, and `examples/` owner preview.

## Future directions

- **Switch to the CoreScript projection**: once `@corescript/std` (or sibling `@corescript/*` projection packages) provide `effect/ui` and `effect/http`, replace the `effect` peer dependency with the CoreScript projection packages.
- **Drop cancel-and-replay and host re-implementation**: if upstream Effect UI adds custom `History` support in `BrowserRouter` and host-entry adoption (UI-5, UI-6), replacement mode can intercept natively without `navigateerror` aborts or duplicating host behaviors.
- **Additional drivers**: `NavigationDriver` is host-neutral and could support non-browser stack drivers in the future.

## Alternatives considered

- **Keep `Redirect` and `NotFound` inside `@corescript/ui-cell`** — forces `Cell.layer` to depend on `Router.Router` and puts HTTP/navigation semantics into a general data-loading component package. Owning `Navigation.redirect` and `Navigation.notFound` here over `Cell.Escalated` / `Cell.Escalation` keeps both packages cleanly scoped.
- **Combine `@corescript/ui-cell` and `@corescript/ui-navigation` into one package** — forces cell-only consumers (such as apps using Effect UI's built-in `BrowserRouter` or islands) to pull in router, driver, and HTTP action code, and conflates two independently useful abstractions.
- **Run Firefox and WebKit Playwright tests on every CI push** — adds substantial runner install time and maintenance overhead to every PR; keeping Chromium in CI and Firefox/WebKit as a local Mise task balances fast CI feedback with cross-engine verification when touching browser drivers.
- **Depend on `@corescript/ui-cell` as a direct `dependency` rather than a `peerDependency`** — because `@corescript/ui-cell` holds shared context (`Cell.Current`) and `Cell.layer` registered at the root, duplicate installations would break identity; making `@corescript/ui-cell` a `peerDependency` guarantees a single instance per app.
- **Implement a custom `Router.Router` instead of wrapping `Router.make`** — silently loses in-flush delivery, settlement, snapshots, prefetch, and hydration exemptions tied to `Router.make`'s private `WeakMap` and `RootHooks` (UI-8).

## Open questions

None.

## Acknowledgments

The `agentic-projects` `templates/effect` prototype (`proposal.0005`) proved the Navigation API engine, drivers, route actions, and cross-browser behavior; Pitlane's installed-documentation policies (`policy.0001`, `policy.0003`, `policy.0004`, `policy.0011`, `decision.0002`) shaped the documentation architecture.
