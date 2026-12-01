---
std: minor
---

# Add @corescript/std, Effect 4.1.7's standard library as CoreScript's projection

A drop-in for `effect@4.1.7` on browsers, Node and Cloudflare Workers: the same modules at the same subpaths (`@corescript/std/Effect`, `@corescript/std/Schema`, …), checked against upstream's own runtime and type-level tests. `SchemaJITCompiler` is omitted, because it generates code with `new Function`; use `SchemaAOTCompiler` from `@corescript/std/schema` instead.
