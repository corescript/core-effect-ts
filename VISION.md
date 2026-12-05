---
title: A Vision for CoreEffect for TypeScript
updated: 2026-12-04
---

# A Vision for CoreEffect for TypeScript

## Introduction

`core-effect-ts` is the TypeScript-first projection of [Effect](https://effect.website) 4. It publishes `@corescript/std`, Effect's standard library under CoreScript's name, and `@corescript/vitest`, its Vitest integration. They serve two kinds of user at once. Teams and agents writing web apps, servers, and shared domain logic in TypeScript use them today, on browsers, Node, and Cloudflare Workers, as a drop-in for the upstream `effect` package. CoreScript uses them as the public API contract of its standard library: a native back end reads `@corescript/std`'s declarations and its compiler manifest and binds each call to the Effect runtime written natively for its target, such as [`core-effect-swift`](https://github.com/corescript/core-effect-swift) on Apple platforms and [`core-effect-rs`](https://github.com/corescript/core-effect-rs) in Rust. On JavaScript targets, `@corescript/std` is that native runtime.

CoreScript's language and its libraries are governed in [`corescript/evolution`](https://github.com/corescript/evolution). This repository implements what its proposals settle for TypeScript, starting with [CS-0002, the TypeScript-first Effect projection](https://github.com/corescript/evolution/blob/main/proposals/0002-typescript-effect-projection.md).

The repository also publishes web-only packages built on Effect UI (`effect/ui`), starting with `@corescript/ui-cell`, whose cells load a component's data with an Effect and hold a navigation or reload until their blocking subtree has loaded. They apply only to web TypeScript hosts and have no cross-target native binding, so they are proposed and built here, in this repository's `proposals/`, rather than in `corescript/evolution`. They are not part of CS-0002's contract: the oracle, the API diff, the layer check, the compiler manifest and the benchmarks cover `@corescript/std` alone.

## Goals

- **Code written against `effect` runs unchanged.** A bundler alias from `effect` to `@corescript/std` is one line, and upstream's own runtime and type-level tests, run against the projection, are the judge of compatibility at a pinned upstream version.
- **One behavioral contract across hosts.** The TypeScript, Swift, and Rust projections agree on what an effect does, mechanically checked by a shared, language-neutral conformance suite verified against upstream first.
- **Smaller and faster on the web.** Module boundaries are drawn where consumers need them: a program that only decodes with a schema pays nothing for the fiber runtime, and a schema compiled ahead of time is smaller than the interpreter it replaces.
- **Safe on every JavaScript host.** No `eval` or `new Function`, no Node built-in modules, and no work at import time, so the same package runs in a browser under a strict content security policy, in Node, and in a Cloudflare Worker.
- **A contract a compiler can bind.** Every public API has honest types, explicit overloads where upstream relies on run-time arity checks, and an entry in a machine-readable manifest that native back ends read.

## Minimum viable product

`@corescript/std` and `@corescript/vitest` cover Effect 4.2.0's core surface (pure data types, the fiber runtime with `Context`, `Scope`, `Layer` and `ManagedRuntime`, concurrency and scheduling primitives, streaming, `Schema`, and the testing services) and pass upstream's covered runtime and type-level tests on Node, in a browser, and in `workerd`. They ship the compiler manifest and a version-pinned guide for agents, and three small apps (a browser SPA, a Node server, and a Worker) use them as a real consumer would.

## Design principles

- **Project the API, own the implementation.** Upstream's public API and tests are the specification; the implementation is ours and is shaped for our hosts. Compatibility is the default, and every intended difference is an entry in a published ledger with its reason, never a silently skipped test.
- **The public contract binds; the private implementation serves the web.** Portable user code obeys CoreScript's subset strictly, and `@corescript/std`'s declarations are written for a compiler to read. Its private JavaScript runs only on JavaScript engines, so it prefers clear, subset-friendly code by default and may use a JavaScript-specific technique where a measurement shows it is smaller or faster, isolated in `src/internal/` with the measurement beside it.
- **Layers point down.** Pure data types never import the fiber runtime, and the synchronous schema kernel imports none of it either. A lint rule holds the direction, so bundle size is a property of the module graph rather than of a bundler's luck.
- **No optimization may weaken a guarantee.** Cancellation, finalizers, interruption masks, and validation never become silent no-ops to save bytes or time.

## Beyond the minimum

- HTTP clients and servers, RPC, SQL, software transactional memory, platform service packages, build-time bundler plugins for ahead-of-time schemas, and CoreScript UI. Each builds on this foundation and is proposed separately in `corescript/evolution`.
- Native compilation of `@corescript/std` itself. Native targets bind to their own runtimes instead, so this stays out of reach by design unless that strategy changes.

## Non-goals

- **The projection packages depending on the `effect` package at run time.** For `@corescript/std` and `@corescript/vitest`, a wrapper could not move module boundaries, decouple the schema kernel from the fiber runtime, or own the compiler contract. The web Effect UI packages are the exception: until `@corescript/std` projects `effect/ui`, they declare `effect` (`~4.2.0`) as a peer dependency, so a program still has one Effect runtime and its consumer supplies either upstream `effect` or, through a package-manager or bundler alias, a CoreScript projection. Each package moves its peer dependency to the CoreScript projection once that projection covers `effect/ui`.
- **A new, smaller Effect API.** It would give up upstream's tests, the bundler alias, and what agents already know about Effect, for a few kilobytes that a compatible projection can mostly recover.
- **Running two Effect runtimes in one program.** The projection replaces `effect`; it is not designed to run beside it.

## Revision history

| Date       | Change                                                                                                                                                     | Related proposal                                                                   |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 2026-11-30 | Created this vision.                                                                                                                                       | [CS-0002 (`corescript/evolution`)](https://github.com/corescript/evolution/pull/6) |
| 2026-12-04 | Added the web-only Effect UI packages, starting with `@corescript/ui-cell`, and narrowed the non-goal of depending on `effect` to the projection packages. | [proposal.0001](proposals/0001-ui-cell.md)                                         |
