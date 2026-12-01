# Intrinsic manifest

`packages/std/corescript-intrinsics.json` is CS-0002 Part A's cross-host compiler contract: it maps every public export of `@corescript/std` to a stable intrinsic ID, records how each `dual` export pairs its data-first and data-last overloads, lists the recognized nominal class factories, and marks the `@corescript-js-only` exports. Native CoreScript backends read it beside the published `.d.ts` files to bind calls to their host runtime (`CoreEffectRuntime`, `effect_rt`). It ships in the tarball and is exported as `@corescript/std/corescript-intrinsics.json`.

```sh
mise run intrinsics:generate   # rewrite the manifest from the source
mise run intrinsics:check      # fail if it is stale or the source breaks the contract (part of `check`)
```

## Intrinsic IDs

An ID is `<Module>.<export>`: the namespace a barrel of the package exports the module as (`Effect` from `@corescript/std`, `TestClock` from `@corescript/std/testing`), then the export's name. A member of an exported namespace appends `.<member>` (`Effect.All.Return`). IDs come from the public API only, never from where the implementation lives, so `Effect.map` stays `Effect.map` whichever internal module defines it. They are TypeScript's spellings; each host derives its own from them, as `effect_std` writes `Cause.hasFails` as `Cause::has_fails`.

A re-export of another public module's export is an alias (`References.Tracer` has `aliasOf: "Tracer.Tracer"`), and so is a barrel's own named export (`pipe` from `@corescript/std` is `Function.pipe`).

## Coverage

Every public module is mapped, not only the runtime: portable code calls `Option`, `Data` and `Schema` as much as `Effect`, and the allowlisted factories and two of the three JS-only exports live there. `modules[].runtime` marks CS-0002's runtime modules (Part A item 1's list, completed with every module of Layers 1 to 3 and Layer 5's test services; `src/contract.ts` names them), which host runtimes implement natively.

## Format

The header names the format (`format`, `formatVersion`), this document, the package and its version (Knope moves it with `package.json`), and the pinned upstream `effect` version and commit (`tooling/oracle/upstream.json`). Then:

- `modules`: each public module's `name`, `specifier`, the `barrel` exporting it and whether it is a `runtime` module.
- `aliases`: each barrel's own named exports and the ID each is.
- `factories`: the nominal factory allowlist (Part A item 2) with the declaration forms a front end recognizes.
- `portability`: CS-0002's ledger of JS-only exports (`PORT-001`–`PORT-003`, with their portable rewrites) and portability `rules` (`PORT-004`, `PORT-005`).
- `intrinsics`, sorted by ID: `id`, `module`, `export` and `kind`, which is `function`, `factory` (an allowlisted factory), `class` (a constructible value), `value`, `type` or `namespace`. A value that also declares a type, interface or namespace of its name has `type: true`. A function has `overloads`, its number of declared call signatures; a `dual` export has `dual` with its `arity` (null when a predicate on the arguments picks the form) and the indexes of its `dataFirst` and `dataLast` overloads among those signatures, in declaration order. `jsOnly` holds a JS-only export's ledger ID, and `aliasOf` the ID a re-export stands for.

## How it is derived

Exports, `dual` implementations and JSDoc are read from `packages/std/src`; kinds and overloads from `packages/std/dist/esm`, the declarations a native backend binds to, so both tasks build std first. `dual(arity, body)` dispatches on the argument count, so an overload taking `arity` arguments is data-first and one taking one fewer and returning a function is data-last; with a predicate, an overload returning a function is data-last unless its first parameter is `self`.

The check fails when the committed manifest is not the generated one, when a runtime module is not public, when an allowlisted factory or a `PORT` export does not exist, when a `PORT` export lacks `@corescript-js-only PORT-00N` in its JSDoc (or another export carries one), or when a `dual` export lacks a data-first or data-last overload. [`baseline.json`](baseline.json) records the `dual` exports that already lacked one, effect@4.1.7's own single conditional signatures; changing them is an API change that needs a CS-0002 ledger entry. The list may only shrink: an entry whose export now declares both overloads fails the check until it is deleted.
