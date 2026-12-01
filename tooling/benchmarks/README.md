# Bundle size benchmarks

CS-0002's bundle size and attribution gate. Consumer fixtures are bundled against two targets with the pipeline the proposal's study used, so the numbers here compare directly with the ones the proposal quotes:

- `effect`: the published `effect@4.1.7` package, through its `dist/` modules and their source maps. The package ships its `src/**/*.ts`, which those maps name.
- `projection`: `@corescript/std`, through `packages/std/dist/esm` (the tasks run `std:build` first), whose maps name `packages/std/src`.

```sh
mise run bench:size        # print the table and write out/report.json
mise run bench:size:check  # the same, then fail listing every budget in budgets.json that does not hold
```

Every bundle is executed and its stdout checked, because a bundle that tree-shakes away behavior would measure small and prove nothing. Every byte is attributed to an original source file and declaration, because a size alone does not say what to change.

## Pipeline

| Step      | Tool                                         | Settings                                                                                     |
| --------- | -------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Resolve   | Rollup 4.68.8, `@rollup/plugin-node-resolve` | `effect` and `effect/<Module>` are aliased to the target's package; `sideEffects` is honored |
| Transform | `rollup-plugin-esbuild` with esbuild 0.28.2  | TypeScript files only (the fixtures), `target: esnext`: nothing is lowered                   |
| Output    | Rollup                                       | one ES module per fixture, with a source map                                                 |
| Minify    | terser 5.51.4                                | `module: true`, default compress and mangle                                                  |
| Measure   | `node:zlib`                                  | minified bytes, gzip level 9, Brotli quality 11; 1 kB is 1000 bytes                          |

`out/report.json` records the versions that ran next to the measurements. `out/<target>/<fixture>.js` is the measured bundle, byte for byte, and `<fixture>.js.map` its final source map.

## Attribution

Rollup only chains the source maps that plugins return, so the tool loads each package module together with its own `.js.map`. Rollup's map then reaches the original `.ts` files, and terser's map is chained onto Rollup's. In that final map, each mapping segment owns the minified bytes from its column up to the next segment's; bytes before a line's first segment, in segments without a source, and the newlines between lines are `(unmapped)`. The attributed bytes always add up to the bundle's size.

- **Modules** are named relative to the package's `src`, so both targets read alike (`internal/effect.ts`). The package's other files are named under the package (`@corescript/std/dist/esm/_virtual/...`), generated modules relative to `out/<target>/`, and fixtures relative to this directory.
- **Declarations** are the named top-level declarations of each original file, found by parsing it with `oxc-parser`, and are reported as `file#Name` (`internal/effect.ts#FiberImpl`). A declaration's bytes include its `export` keyword; code in top-level statements that declare nothing is counted for its module only.

## Budgets

`budgets.json` holds the projection's budgets, CS-0002's table: a gzip budget per fixture, and `zeroBytes` entries naming a whole original file (`SchemaAST.ts`) or a declaration (`internal/effect.ts#FiberImpl`) that must contribute no byte. Each fixture's projection Brotli size must also not exceed `effect`'s. `bench:size:check` also fails on a fixture without a budget and on a budget without a fixture. It is not part of `mise run check` while the projection is still upstream's code.

## Fixtures

Each `fixtures/<name>.ts` is one entry point that imports from `effect` or `effect/<Module>` and prints one deterministic line. Its first line states that output:

```ts
// expect: 42
```

Modules the fixtures share live in `fixtures/shared/`. A fixture that imports `./shared/<module>.aot.js` gets the module upstream's `SchemaAOTCompiler/Build` would write for `./shared/<module>.ts`, generated per target by that target's own `SchemaAOTCompiler.compile` at measurement time: it imports the module and installs a decoder for each Schema it exports. A `<module>.aot.d.ts` beside the source lets the import type-check.

To add a fixture, write `fixtures/<name>.ts` with its `// expect:` line, add its budget to `budgets.json`, and run `mise run bench:size`. The fixtures are type-checked against `effect@4.1.7`'s declarations by `mise run typecheck`.
