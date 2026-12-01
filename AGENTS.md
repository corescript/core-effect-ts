# CoreEffect for TypeScript

This project follows the Workbench process. Workbench loads from `.workbench`, a gitignored link that `mise install` restores: when `.workbench` is missing or dangling, the harness loads no Workbench content and tasks that call `workbench` fail, so run `mise install`.

This file holds only what is true of this project. The process itself comes from the Workbench package.

## Purpose and layout

`core-effect-ts` is the TypeScript-first projection of Effect 4, pinned to `effect@4.1.7` (`Effect-TS/effect` commit `ddc5b589c6cb1e77b9e0ea6deaf8b9279b2d7050`). It is a pnpm workspace that publishes two npm packages. [`README.md`](README.md) is its front door.

CoreScript proposals that change these packages live in [`corescript/evolution`](https://github.com/corescript/evolution), not in `proposals/` here: this repository implements them, the way Swift's repository implements Swift Evolution proposals. The current one is [CS-0002](https://github.com/corescript/evolution/pull/6) (`proposals/0002-typescript-effect-projection.md` on its branch).

- `packages/std/` is `@corescript/std`. `src/index.ts` is the root barrel; every other `src/<Module>.ts` is a public subpath (`@corescript/std/<Module>`), and `src/internal/**` is private. `consumer/` is an outside project that `mise run std:consumer` installs the packed tarball into.
- `packages/vitest/` is `@corescript/vitest`, a port of `@effect/vitest@4.1.7`, laid out the same way. It imports `@corescript/std` by name, which resolves to std's built declarations, so its build and the type check depend on `std:build`.
- `tooling/oracle/` runs upstream Effect's own tests against the projection. `upstream.json` pins the commit `mise run oracle:fetch` checks out into `upstream/`; `oracle:stage` copies that checkout to `projection/` with its sources linked to ours, so the tests' subprocesses resolve `effect` as their imports do. `manifest.ts` names every upstream test that does not run and why; `adapted/` holds trimmed copies of the few test files that import a deferred module family.
- `tsconfig.base.json` holds the strict compiler settings every package extends. Its `lib` is ECMAScript plus DOM with no `@types/*`, so published code can only use APIs that browsers, Node and Workers share.
- `knope.toml` and `.github/workflows/` own versions, changelogs, GitHub releases and npm publishing. Each published package is its own Knope package, tagged `<package>/v<version>`.

## Commands

- `mise run build`, `test`, `lint` and `typecheck` run one tool each across the workspace; `mise run check` runs them all through the gate.
- `mise run std:pack` builds and packs `packages/std/artifacts/package.tgz` and lints it with publint; `mise run std:consumer` installs that tarball into a fresh copy of `packages/std/consumer/`, type-checks it against the published declarations and runs it under Node, through `import` and `require()`. `MISE_NODE_VERSION=22.23.5 mise run std:consumer` runs it on another supported Node line, as CI does for Node 22 and 24.
- `mise run oracle:test` and `oracle:typetest` run upstream's runtime and type-level tests against `@corescript/std`; with `ORACLE_TARGET=effect` they run against upstream's own sources, which tells a projection defect from a harness one.
- `mise run release:publish --dry-run` shows what the release job would publish, without credentials.
- `workbench change-files create --package <package> --type <major|minor|patch> --summary "<summary>"` records a releasable change; `<package>` is the Knope package name (`std` or `vitest`).

## Platform rules and preview

- Node and pnpm come from Mise. Shared tools are devDependencies of the root manifest, versioned in the `catalog` of `pnpm-workspace.yaml`, and run from Mise tasks, never from `scripts` in a `package.json`. A dependency that needs a lifecycle script fails the install until `allowBuilds` in `pnpm-workspace.yaml` allows or denies it; decide deliberately.
- `@corescript/std` has no runtime `dependencies`, imports no `node:*` module, and never uses `eval`, `new Function` or `with`. Nothing runs at import time: no timer, clock read, random draw or `MessageChannel` at module top level, so a Cloudflare Worker can import it.
- Keep `dist/` ESM-only. Add a CommonJS build only for a named consumer that cannot use `require(esm)`, and verify it in the package's `consumer/`.
- Compatibility with `effect@4.1.7` is the default for every covered module: names, signatures and observable behavior. A deliberate difference is a ledger entry in CS-0002 with its reason, agreed with the owner before any upstream test for it is skipped. Never skip or adapt an upstream test because it fails: add it to `tooling/oracle/manifest.ts` only with the deferral or ledger ID that covers it.
- A change to anything a package exports is a public API change. Choose the change-file type by semantic versioning: removing or narrowing an export, a parameter or a type is `major`; adding one is `minor`. While a version is `0.x`, Knope applies `major` as a minor bump and `minor` as a patch bump.
- A new export or entry point is covered in the package's `consumer/index.ts`, so the gate proves it ships.
- Before accepting a change, run `mise run check`; for changes to packaging or Node-facing behavior also run `mise run std:consumer` under Node 22 and 24. Review `mise run std:pack`'s file list: it is exactly what npm will publish.
- The preview of every implementation is an example program written against the newly implemented API, as a user of the package would write it, runnable from `examples/` with a Mise task. The owner evaluates what was built by reading and running it, so it exercises the new API on its real target (browser, Node or Worker) rather than restating the tests.
- This repository is public and licensed under MIT: `LICENSE` at the root, `"license": "MIT"` in every `package.json`, and `## License` in `README.md`. Never add a second license or a `LICENSE` file in a package directory; `.github/workflows/workbench.yml` enforces this on every pull request.
