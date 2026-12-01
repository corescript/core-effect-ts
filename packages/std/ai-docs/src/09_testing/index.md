## Testing Effect programs

Test with `@corescript/vitest`, the projection of `@effect/vitest`: `it.effect` runs a test as an Effect with a `TestClock`, `layer(...)` shares a layer across a block of tests, and its `assert` module holds the assertions.
