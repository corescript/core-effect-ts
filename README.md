# CoreEffect for TypeScript

The TypeScript-first projection of [Effect](https://effect.website) 4. `@corescript/std` provides Effect's standard library from an implementation of CoreScript's own, as a drop-in for `effect@4.2.0` on browsers, Node and Cloudflare Workers; it is also the public API contract that CoreScript's native back ends bind to their own Effect runtimes. [`VISION.md`](VISION.md) carries the long answer, and [CS-0002](https://github.com/corescript/evolution/blob/main/proposals/0002-typescript-effect-projection.md) in `corescript/evolution` specifies the projection. The repository also publishes web-only packages built on Effect UI, starting with `@corescript/ui-cell`.

## Packages

| Package                                       | npm                   | What it is                                                                 |
| --------------------------------------------- | --------------------- | -------------------------------------------------------------------------- |
| [`packages/std`](packages/std#readme)         | `@corescript/std`     | Effect 4's standard library, as a projection                               |
| [`packages/vitest`](packages/vitest#readme)   | `@corescript/vitest`  | Vitest integration, as `@effect/vitest`                                    |
| [`packages/ui-cell`](packages/ui-cell#readme) | `@corescript/ui-cell` | Effect UI cells: components that load their data with an Effect (web only) |

`@corescript/ui-cell` builds on Effect UI (`effect/ui`), which `@corescript/std` does not project yet, so it peer-depends on `effect` (`~4.2.0`) rather than on `@corescript/std`. CS-0002's oracle, API diff, layer check, compiler manifest and benchmarks cover `@corescript/std` and leave it out; its changes are proposed in this repository's `proposals/`.

## Develop it

[Mise](https://mise.jdx.dev) installs every tool, including Node and [pnpm](https://pnpm.io), and owns every task.

```sh
mise trust && mise install   # Node, pnpm, hk, dprint, Knope, Workbench, …
mise run setup               # dependencies, Beads, git hooks
mise run check               # the blocking gate CI runs
```

| Command                       | Does                                                                                             |
| ----------------------------- | ------------------------------------------------------------------------------------------------ |
| `mise run test`               | run every package's own Vitest suite once                                                        |
| `mise run build`              | build every package's `dist/`: one ES module, declaration and source map per module              |
| `mise run std:pack`           | pack `@corescript/std` exactly as npm will receive it; lint it                                   |
| `mise run std:consumer`       | install that tarball into a fresh project with npm; type-check and run it under Node             |
| `mise run ui-cell:build`      | build `@corescript/ui-cell`'s `dist/`                                                            |
| `mise run ui-cell:test`       | run `@corescript/ui-cell`'s tests in happy-dom; name test files after it to run only those       |
| `mise run ui-cell:pack`       | pack `@corescript/ui-cell` exactly as npm will receive it; lint it                               |
| `mise run ui-cell:consumer`   | install that tarball and `effect` into a fresh project; type-check it and run its cells on Node  |
| `mise run oracle:test`        | run upstream Effect's own runtime tests against the projection on Node                           |
| `mise run oracle:typetest`    | run upstream's type-level tests (tstyche) against the projection                                 |
| `mise run oracle:conformance` | run the shared cross-runtime conformance suite against the projection                            |
| `mise run oracle:browser`     | run the oracle and the conformance suite in headless Chromium                                    |
| `mise run oracle:workers`     | run the oracle in workerd; `oracle:conformance:workers` and `oracle:workers:global-scope` beside |
| `mise run api:diff`           | compare every public declaration with effect@4.2.0's                                             |
| `mise run layers:check`       | hold the module graph to CS-0002's layers                                                        |
| `mise run bench:size`         | bundle CS-0002's fixtures against both packages and report gzip and Brotli sizes                 |
| `mise run bench:perf`         | time core operations and Schema decoding against effect@4.2.0 in fresh Node processes            |
| `mise run docs:test`          | type-check and run every JSDoc example and every LLMS.md example                                 |
| `mise run docs:llms`          | regenerate `packages/std/LLMS.md`, the agent guide, from `packages/std/ai-docs/src`              |
| `mise run docs:ui-cell`       | regenerate `packages/ui-cell/INDEX.md` from its guides and its public modules                    |
| `mise run docs:check`         | fail on a stale LLMS.md or INDEX.md, or on `@corescript/ui-cell` docs that break their checks    |
| `mise run examples:ui-cell`   | serve the `@corescript/ui-cell` preview with Vite; open the URL it prints                        |
| `mise run examples:test`      | test the example apps under Node, in headless Chromium and in workerd                            |
| `mise run check`              | the gate: tests, the consumers, the Node oracle, formatting, lint, types, records                |
| `mise run fmt`                | format and apply safe lint fixes                                                                 |
| `mise run status`             | where the work stands: phase, next action, who acts                                              |
| `mise tasks`                  | everything else, with descriptions                                                               |

## Layout

| Path                         | Holds                                                                                                                                                                     |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/std/`              | `@corescript/std`: source in `src/`, its outside consumer in `consumer/`                                                                                                  |
| `packages/vitest/`           | `@corescript/vitest`, laid out the same way                                                                                                                               |
| `packages/ui-cell/`          | `@corescript/ui-cell`, laid out the same way, with `README.md`, `guides/` and `INDEX.md`                                                                                  |
| `tooling/oracle/`            | upstream's tests and the conformance suite, run on Node, Chromium and workerd                                                                                             |
| `tooling/api-diff/`          | the API comparison with effect@4.2.0 and its ledger                                                                                                                       |
| `tooling/layers/`            | each module's CS-0002 layer and the recorded violations                                                                                                                   |
| `tooling/benchmarks/`        | bundle-size fixtures, budgets and attribution                                                                                                                             |
| `tooling/docgen/`            | the runner of the documented examples, the LLMS.md and INDEX.md generators, and the checks of `@corescript/ui-cell`'s docs                                                |
| `examples/`                  | the preview: a Vite SPA, a Node HTTP server and a Cloudflare Worker using `@corescript/std` and `@corescript/vitest`, and a Vite app of cells using `@corescript/ui-cell` |
| `tsconfig.base.json`         | the strict compiler settings every package extends                                                                                                                        |
| `pnpm-workspace.yaml`        | the workspace members and the shared tool versions                                                                                                                        |
| `knope.toml`                 | versioning, changelogs and release steps, one Knope package per npm package                                                                                               |
| `.github/workflows/`         | CI, release preparation, release and npm publishing                                                                                                                       |
| `.env.schema`                | every environment variable the project reads (Varlock)                                                                                                                    |
| `proposals/`, `VISION.md`, … | the Workbench process record                                                                                                                                              |

## Releasing

Each pull request adds a change file per package it changes (`workbench change-files create --package <package>`) or a `Release-Note: none` trailer. On `main`, Knope keeps a release pull request open with each package's next version and changelog. Merging it runs the gate (`mise run check`, which packs and checks every tarball), publishes each tarball whose version is not yet on npm with provenance through [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/), and only then tags `<package>/v<version>` and creates the GitHub releases. An npm version can never be replaced, while a failed GitHub release can be re-run, so npm goes first. No npm token exists anywhere.

A package's first release is 0.1.0, whatever its change files say: until a package has a release at or above the repository variable `RELEASE_VERSION` (0.1.0 when unset), the Prepare release workflow uses that variable as its next version.

Publishing starts once each package exists on npm and its trusted publisher is configured; until then the publish job is skipped and the GitHub releases proceed without it.

### npm publishing setup

npm can only trust a workflow for a package that already exists, so each package's first version is published by hand, without provenance:

1. Merge the first release pull request. The release workflow runs the gate, skips the publish job, and creates the GitHub releases.
2. Check out the release tag and run `mise run std:pack`. Then, as an npm account with two-factor authentication in the `corescript` organization, run `mise exec -- npm login` and `mise exec -- npm publish ./packages/std/artifacts/package.tgz --access public`.
3. On npmjs.com, open each package's **Settings → Trusted publishing**, choose **GitHub Actions**, and enter organization `corescript`, repository `core-effect-ts`, workflow filename `release.yml`, and no environment. Allow **npm publish**: without it a new trusted publisher only permits staged publishing. The configuration expires unless a publish through it succeeds within two days, so add it shortly before merging the next release pull request.
4. In the GitHub repository's **Settings → Secrets and variables → Actions → Variables**, set `NPM_TRUSTED_PUBLISHING` to `true`.
5. Once a release has published through the workflow, set each package's **Publishing access** to **Require two-factor authentication and disallow tokens**.

Provenance requires a public GitHub repository and a public package, and `repository.url` in each `package.json` must name this repository.

## License

MIT. See [LICENSE](LICENSE).
