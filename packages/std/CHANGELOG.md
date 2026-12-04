## 0.1.0 (2026-12-04)

### Features

#### Add @corescript/std, Effect 4.2.0's standard library as CoreScript's projection

A drop-in for `effect@4.2.0` on browsers, Node and Cloudflare Workers: the same modules at the same subpaths (`@corescript/std/Effect`, `@corescript/std/Schema`, …), checked against upstream's own runtime and type-level tests. `SchemaJITCompiler` is omitted, because it generates code with `new Function`; use `SchemaAOTCompiler` from `@corescript/std/schema` instead. The modules it generates import `@corescript/std/…` rather than `effect/…`, so they resolve without a bundler alias.

`SchemaAOTCompiler.compileModule`, new in this package, turns schemas into a JavaScript module whose exports are `Schema` functions already applied to them, such as `decodePerson` for `Schema.decodeUnknownSync(Person)`. The module imports only `@corescript/std/schema/SchemaCompiler/standalone`, so a bundle that uses it carries no `SchemaAST`, interpreter or Effect runtime: under 5 kB gzip for a typical record decoder. Its decoders return the same values, report the same issues with the same messages and throw the same `Schema.SchemaError` as the interpreter; the issues hold a small description of each schema node instead of the node itself. Schemas it cannot generate yet, such as classes and custom checks, fall back to the interpreted function and are listed in the result.

Option, Result, Exit, Cause, Context and Duration compare and hash their contents through `Equal` and `Hash`, which install that logic when they load, so a bundle that never compares or hashes leaves both out. Calling such a method by its key (`value["~effect/Equal"](other)`) in a program that never loads `Equal` throws an error that names it. The runtime also dedupes the reasons it combines (an effect and its failed finalizer, or several failed fibers) structurally only where `Equal` is loaded, and by identity elsewhere.

Schema's synchronous APIs (`decodeUnknownSync`, `decodeUnknownResult`, `is`, `asserts` and the rest) run on a synchronous kernel that does not load the fiber runtime, so a bundle that only validates data stays small. Effectful getters and checks still work everywhere, through an adapter that loads with them. `SchemaAST` nodes are plain data and have no `getParser` method; decode through `SchemaParser` instead.

The package ships `LLMS.md`, a guide for coding agents pinned to its version, with its examples in `ai-docs/`. It teaches CoreScript's portable spellings first (`Context.Service<Shape>("id")`, `Schema.Struct(...)`, `Effect.fn(...)`) and the portable rewrite of each JavaScript-only API. Every example in it and in the JSDoc imports `@corescript/std` and is type-checked and run.

It also ships `corescript-intrinsics.json`, the compiler contract native CoreScript back ends bind to: a stable ID for every public export, the overloads of every `dual` function, the class factories a compiler recognizes, and the JavaScript-only APIs (`Data.taggedEnum`, `Equal.byReference`, `Layer.mock`) with their portable rewrites.
