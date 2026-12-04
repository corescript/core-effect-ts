## Writing portable code

Everything in `@corescript/std` works on JavaScript, as in `effect@4.2.0`. A few APIs exist only for that compatibility: they rely on `Proxy` or on values a native compiler cannot resolve, so CoreScript's checker refuses them in portable code that also targets native runtimes, and their JSDoc carries `@corescript-js-only`. Each has a portable rewrite, which is also good JavaScript:

| Rule       | Instead of                                       | Write                                                                                  |
| ---------- | ------------------------------------------------ | -------------------------------------------------------------------------------------- |
| `PORT-001` | `Data.taggedEnum<T>()`                           | `Schema.TaggedUnion` / `Schema.TaggedStruct`, or explicit constructors                 |
| `PORT-002` | `Equal.byReference(obj)`                         | `Equal.byReferenceUnsafe(obj)`, or a reference wrapper class                           |
| `PORT-003` | `Layer.mock(service, partial)`                   | `Layer.succeed(Service, { ... })`, with `Effect.die` for the members a test never uses |
| `PORT-004` | a `dual` function passed as a value              | an explicit arrow function, `(a) => fn(a, b)`                                          |
| `PORT-005` | `class X extends expr()` with any other `expr()` | the recognized factories, or an ordinary class                                         |

The recognized class factories are `Context.Service`, `Schema.Class`, `Schema.TaggedClass`, `Schema.TaggedError`, `Data.Class`, `Data.TaggedClass`, `Data.Error` and `Data.TaggedError`.
