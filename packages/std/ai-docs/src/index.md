# `@corescript/std` documentation

`@corescript/std` is CoreScript's TypeScript projection of [Effect](https://effect.website) 4: the modules, names and behavior of `effect`, from an implementation of CoreScript's own that runs on browsers, Node and Cloudflare Workers. Every example imports from `@corescript/std` or one of its subpaths (`@corescript/std/Effect`, `@corescript/std/testing`); tests use `@corescript/vitest`, the projection of `@effect/vitest`. Code written for `effect` runs unchanged with the bundler alias `"effect": "@corescript/std"`.

When you need to find information about the library, use this documentation and the `@corescript/std` source code installed in your environment: its JSDoc examples are type-checked and run, like every example here. Avoid unrelated copies of Effect or external documentation, as they may describe another version.

**Note**: The examples in this documentation contain comments for illustration purposes. In practice, you would not include these comments in your code.

## Portable spellings

CoreScript compiles portable code for native Effect runtimes as well as for JavaScript, so this guide teaches first the spellings that every target recognizes:

- a service is a value, `Context.Service<Shape>("id")`, beside an interface of the same name;
- a schema is a value, `Schema.Struct({ ... })`;
- a reusable function that returns an Effect is `Effect.fn("name")(function* () { ... })`.

Upstream's class spellings, `class X extends Context.Service<X, Shape>()("id") {}` and `Schema.Class`, are recognized too and fully compatible; the examples show them as alternatives. Errors are classes from the recognized factories `Schema.TaggedError` and `Data.TaggedError`. A few JavaScript-only conveniences have portable rewrites, listed in [Writing portable code](#writing-portable-code).
