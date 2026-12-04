# API surface diff

CS-0002's export and signature gate: every public module of `@corescript/std` is compared with upstream `effect@4.2.0`'s, export by export, and every difference must be named in [`ledger.json`](ledger.json) with the reason CS-0002 gives for it.

```sh
mise run api:diff   # print the summary and write out/report.json
```

## How it compares

1. **Emit.** tsrs emits declarations for upstream's `packages/effect/src` (the oracle's checkout at the pinned commit; the task runs `oracle:fetch` first) and for `packages/std/src`, with one configuration: `tsconfig.base.json` with declaration-only emit. The generated `out/<side>.tsconfig.json` files and the declarations under `out/<side>/` are the inputs; because the compiler and its options are the same, emitter differences cannot show up as API differences. Type checking is skipped (`noCheck`), which changes no emitted declaration: upstream names Node globals the web platform's `lib` lacks, and checking is `mise run typecheck`'s job.
2. **Public modules.** A module is public when its package's published `exports` resolve a subpath to it and it is outside `internal/`. Modules the projection's sources contain but its `exports` block (`TxRef`, `http/*` and the other deferred families) are not public. A module is named by its path without extension (`Effect`, `schema/SchemaAOTCompiler`); barrels are the `index` entry points (`index`, `schema/index`, `testing/index`).
3. **Exports.** For every module public on both sides, the export names are compared: values and types, namespace members as `Namespace.member`, and a `declare global` augmentation as `declare global`. Each name present on both sides has its declarations compared, together with the module's private declarations they mention (a class's `X_base`, a helper type), so a change to one shows up on the exports that use it. A re-export of another public module's declaration is compared as the re-export (`Function#pipe` in `index`), since that module is compared on its own.
4. **Normalization.** Declarations are parsed with `oxc-parser` and compared as syntax trees without positions, comments, parentheses or raw spellings, so formatting, quote style (of strings and of property names), trailing commas and semicolons do not count. Anything else does, including type-equivalent rewrites such as `x?: T | undefined` becoming `x?: T`.

## Differences and the ledger

Each difference is `missing-in-projection`, `extra-in-projection` or `signature-changed`, either for a whole module or for one export. `ledger.json` maps each kind to entries keyed `module` (the whole module is on one side only) or `module#export`, whose value is the reason, citing CS-0002 or one of its ledger IDs (`DEV-001`). In a key, `*` matches any run of characters except `/`, and `**` any run at all: `ai/**` names every module of `effect/ai`, `index#Tx*` the root barrel's `Tx*` exports.

A difference is ledgered by the first entry of its kind that matches it. The run fails on any unledgered difference and on any entry that ledgers nothing, so the ledger names exactly the differences that exist.

`out/report.json` lists every module with its presence and difference count, and every difference with both sides' declaration text (comments removed) and the ledger entry that covers it.
