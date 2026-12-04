# @corescript/std

Effect 4's standard library, projected by [CoreScript](https://github.com/corescript/evolution): the API of [`effect@4.2.0`](https://effect.website) from an implementation of CoreScript's own, for browsers, Node and Cloudflare Workers.

```sh
npm install @corescript/std
```

```ts
import { flow, pipe } from "@corescript/std";

pipe(20, n => n + 1, n => n * 2); // 42
flow((n: number) => n + 1, n => n * 2)(20); // 42
```

Every module is also its own subpath, as in upstream: `@corescript/std/Function`. The package is an ES module with TypeScript declarations and no runtime dependencies. Every release is tested from its packed tarball on Node 22, 24 and 26, through `import` and through `require()` from CommonJS (Node 22.12 or later).

For coding agents, the package ships [`LLMS.md`](LLMS.md), a guide pinned to its version that teaches CoreScript's portable spellings first; its examples are in `ai-docs/`. Like the examples in every module's JSDoc, each one is type-checked and run before a release.

## License

MIT. See [LICENSE](https://github.com/corescript/core-effect-ts/blob/main/LICENSE).
