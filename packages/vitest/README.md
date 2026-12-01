# @corescript/vitest

[Vitest](https://vitest.dev) integration for [`@corescript/std`](https://www.npmjs.com/package/@corescript/std), the API of [`@effect/vitest@4.1.7`](https://effect.website/docs/v4/api/vitest) from CoreScript's projection of Effect: `it.effect`, `it.live`, `it.scoped`, `it.scopedLive`, `it.layer`, `it.prop`, `layer(...)`, and Vitest's own exports.

```sh
npm install -D vitest@^5 @corescript/std @corescript/vitest
```

```ts
import { Effect } from "@corescript/std";
import { assert, it } from "@corescript/vitest";

it.effect("adds", () =>
    Effect.gen(function* () {
        const sum = yield* Effect.succeed(1 + 2);
        assert.strictEqual(sum, 3);
    }),
);
```

`@corescript/std` and `vitest` (`>=5.0.0 <6.0.0`) are peer dependencies.

## License

MIT. See [LICENSE](https://github.com/corescript/core-effect-ts/blob/main/LICENSE).
