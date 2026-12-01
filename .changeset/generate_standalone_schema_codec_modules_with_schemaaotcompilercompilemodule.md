---
std: minor
---

# Generate standalone Schema codec modules with SchemaAOTCompiler.compileModule

`SchemaAOTCompiler.compileModule` turns schemas into a JavaScript module whose exports are `Schema` functions already applied to them, such as `decodePerson` for `Schema.decodeUnknownSync(Person)`. The module imports only `@corescript/std/schema/SchemaCompiler/standalone`, so a bundle that uses it carries no `SchemaAST`, interpreter or Effect runtime, and its decoders return the same values, report the same issues with the same messages and throw the same `Schema.SchemaError` as the interpreter. Issues from these modules hold a small description of each schema node instead of the node itself. Schemas the compiler cannot generate yet, such as classes and custom checks, fall back to the interpreted `Schema` function and are listed in the result.
