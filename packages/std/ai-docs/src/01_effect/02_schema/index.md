## Defining schemas and domain models

All validation and domain modeling in Effect is done with `Schema`.

**AVOID using predicates or manual parsing**, instead use `Schema` to parse untrusted data and validate it.

Define a model as a value with `Schema.Struct`; its TypeScript types come from the schema. Inside Effect code, decode with the Effect-returning APIs so validation errors stay typed; outside it, use `Schema.decodeUnknownSync`, `Schema.decodeUnknownResult` or `Schema.is`, which run synchronously. `Schema.Class` is the compatible class spelling, for a model that should be a class.

For a comprehensive guide, see upstream's [SCHEMA.md](https://github.com/Effect-TS/effect/blob/b16fde22dd9ade441a56c0b05006b171cf3a31a8/packages/effect/SCHEMA.md) for effect 4.2.0, whose examples import `effect` where you import `@corescript/std`. Make sure to read the guide in chunks, as it is a large document.
