# Bundle size and performance benchmarks

CS-0002's bundle size and attribution gate, and its serial performance gate ([Performance](#performance)). Consumer fixtures are bundled against two targets with the pipeline the proposal's study used, so the numbers here compare directly with the ones the proposal quotes:

- `effect`: the published `effect@4.2.0` package, through its `dist/` modules and their source maps. The package ships its `src/**/*.ts`, which those maps name.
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

`budgets.json` holds the projection's budgets, CS-0002's table: a gzip budget per fixture, and `zeroBytes` entries naming a whole original file (`SchemaAST.ts`) or a declaration (`internal/effect.ts#FiberImpl`) that must contribute no byte. Each fixture's projection Brotli size must also not exceed `effect`'s. `bench:size:check` also fails on a fixture without a budget and on a budget without a fixture. `mise run check` runs it, so a change that breaks a budget fails the gate; three budgets are the measured sizes the owner set when CS-0002's targets proved unreachable without behavior changes.

## Fixtures

Each `fixtures/<name>.ts` is one entry point that imports from `effect` or `effect/<Module>` and prints one deterministic line. Its first line states that output:

```ts
// expect: 42
```

Modules the fixtures share live in `fixtures/shared/`. A fixture that imports `./shared/<module>.codec.js` gets a module exporting `decode<Name>`, which behaves as `Schema.decodeUnknownSync(<Name>)`, for each Schema `./shared/<module>.ts` exports, generated per target by that target's own `SchemaAOTCompiler` at measurement time. For the projection it is the standalone module `SchemaAOTCompiler.compileModule` writes, which imports only the standalone runtime, never `./shared/<module>.ts`; a Schema it cannot specialize fails the run. effect@4.2.0 has no standalone modules, so for it the module is what upstream's `SchemaAOTCompiler/Build` would write, importing `./shared/<module>.ts` and installing a decoder for each Schema, followed by the `decode<Name>` exports. A `<module>.codec.d.ts` beside the source lets the import type-check.

To add a fixture, write `fixtures/<name>.ts` with its `// expect:` line, add its budget to `budgets.json`, and run `mise run bench:size`. The fixtures are type-checked against `effect@4.2.0`'s declarations by `mise run typecheck`.

## Performance

CS-0002's serial performance gate. Each `perf/<name>.ts` benchmark is one program written against `effect`'s API, bundled for both targets as the fixtures are: Rollup with `effect` aliased to the target and `"sideEffects"` honored, and Schema AOT decoders generated by the target's own `SchemaAOTCompiler`. The bundles are not minified, so a CPU profile of `out/perf/<target>/<name>.js` reads as source; they run under the Node that runs the task (Node 26 under Mise).

```sh
mise run bench:perf                       # print the tables and write out/perf.json
mise run bench:perf:check                 # the same, then fail listing every gate in perf-gates.json that does not hold
BENCH_FILTER=hashmap mise run bench:perf  # one benchmark; `hashmap/lookup` measures one case, and commas join several
```

| Benchmark            | Cases                        | One operation                                                                                                          |
| -------------------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `fork-join`          | `fibers`                     | a child fiber forked with `Effect.forkChild` and joined with `Fiber.join`, a thousand at a time                        |
| `queue`              | `offer-take`                 | an item a producer fiber offers to a bounded `Queue` of 16, which suspends it, and the consumer takes                  |
| `pool`               | `get-release`                | a `Pool.get` and the release when its scope closes, by 32 fibers contending for 4 items and yielding while holding one |
| `hashmap`            | `insert`, `lookup`, `remove` | a `HashMap.set`, `get` or `remove` with 10,000 string keys                                                             |
| `layer-request`      | `run-promise`                | a `ManagedRuntime.runPromise` of an effect that reads two services its `Layer` provides                                |
| `gen`                | `sync`, `yield-now`          | an `Effect.gen` iteration: `yield* Effect.succeed` under `runSync`, or `yield* Effect.yieldNow` under `runPromise`     |
| `schema-interpreted` | `valid`, `invalid`           | a `Schema.decodeUnknownSync` through the interpreter, of 256 rotating nested records (`perf/shared/order.ts`)          |
| `schema-aot`         | `valid`, `invalid`           | the same decode through the decoders `SchemaAOTCompiler` generated for the record                                      |

### Method

- Every case is measured in fresh Node processes: one per target in each of 10 repeats. A process runs the case 5 times to warm up, then takes 10 samples. A sample is a fixed number of operations, sized to take 10 to 30 ms on an Apple M4, and its result is checked, so a target that skips the work cannot measure fast.
- Each repeat swaps which target runs first (A B, B A, A B, …), so drift in the machine's speed falls on both alike.
- Each repeat also runs both targets in a code layout of its own: the bundle behind a block of never-called functions whose size differs per repeat (`src/perf/layout.ts`). Where code lands in memory moves a nanosecond-scale case by up to 10% with identical code (on `gen/sync`, 20.6 to 22.5 ns), so one build of each target would compare their layouts as much as their code. This is the remedy of Curtsinger and Berger's Stabilizer (2013), applied per process.
- The tables report, in time per operation, the mean of the repeats' medians (one per layout), which the gates compare, the 95th percentile of every sample, and the RSD: the relative standard deviation of the repeats' medians, which says how far one fresh process in one layout can be trusted. Variation within a process, such as a collection pause, shows in the p95.
- A case whose RSD exceeds `noise.maxRsd` for either target is measured again, up to `noise.retries` times, and its least noisy attempt is kept. If that is still above the limit, the case is reported as noisy and not gated.
- No collection is forced between samples: a full collection resets V8's inline caches, which doubled HashMap lookup times.
- `out/perf.json` records Node's and V8's versions, the CPU, the operating system, the commit and whether the working tree had uncommitted changes, the bundler versions, the method, the gates, and every sample.

### Gates

`perf-gates.json` holds the gates. `regression` lists the benchmarks whose every case's projection mean may be at most `maxRatio` (1.05) times `effect`'s. Each of `speedups` compares two cases within one target: with a `minRatio`, `case` must be at least that many times faster than `over` in the projection, which holds Schema AOT valid-input decoding to 10 times the interpreter's; without one, the speedup is only reported, as the invalid-input paths are. `reported` lists the benchmarks measured without a regression gate.

`bench:perf:check` fails on a gate that does not hold, a benchmark that `perf-gates.json` does not name, a name that is not a benchmark, and any benchmark run that fails. Noisy cases are listed but not gated. It is not part of `mise run check`, because timings depend on the machine.

To add a benchmark, write `perf/<name>.ts`, which passes its cases to `benchmark` from `perf/shared/harness.ts` and awaits it, name it in `perf-gates.json`, and run `BENCH_FILTER=<name> mise run bench:perf`. The benchmarks are type-checked against `effect@4.2.0`'s declarations by `mise run typecheck`.
