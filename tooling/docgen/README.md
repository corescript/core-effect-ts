# Documentation tooling

Checks and generates the documentation the packages ship.

```sh
mise run docs:test            # type-check and run the JSDoc examples of @corescript/std and @corescript/vitest and the LLMS.md topics
mise run docs:llms            # regenerate packages/std/LLMS.md
mise run docs:ui-cell         # regenerate packages/ui-cell/INDEX.md
mise run docs:check           # fail when LLMS.md is stale or @corescript/ui-cell's installed documentation breaks a rule below
mise run docs:installed:test  # the tests of those rules
```

## Installed documentation

`@corescript/ui-cell` ships its documentation inside its tarball, so a coding agent reads it offline at `node_modules/@corescript/ui-cell/`, written for the version installed: `README.md`, the task guides in `guides/`, `INDEX.md`, which lists them, and the TSDoc of its declarations. `uiCell.ts` checks and generates it with the modules in `src/installed/`, which take a package directory and know nothing else about `@corescript/ui-cell`.

`node uiCell.ts` writes `INDEX.md`. `node uiCell.ts --check` writes nothing and fails, listing every problem by file and line, unless all five rules hold. Both read the package's built declarations, so their tasks build it first.

### Public modules

A public module is a declaration file the manifest's `exports` resolve a subpath to, with Node's precedence: `"./*"` publishes `dist/esm/Cell.d.ts` as `./Cell`, and `"./internal/*": null` keeps `dist/esm/internal/*` private. Its public names are its exports, the members of a namespace it exports included.

### 1. TSDoc

- Every declaration of a public name has a TSDoc comment with a summary: text before the first block tag. A comment of tags alone (`@since`) has none. Each overload of a function needs its own, because editors show the overload in use. A namespace re-export (`export * as Cell from "./Cell.ts"`) is documented by the comment on that statement; any other re-export by the declaration it names.
- Every declaration of this package that a public declaration references, directly or through other declarations, is itself exported by a public module. A reference is a type reference, `typeof`, `import("…")`, a heritage clause or a computed member name (`[EscalatedSymbol]`). The base constant the compiler emits for a class that extends an expression (`declare const Escalation_base`) need not be exported, but what it references must be.
- References to other packages, such as `effect`, are not checked: those packages document their own declarations.

### 2. Code fences

Every fenced code block in `README.md` and `guides/*.md` names its language.

### 3. A standalone README

`README.md` has a fenced command that installs the package (`npm install`, `pnpm add`, `yarn add` or `bun add` naming it) and a TypeScript fence that imports from the package or one of its subpaths.

### 4. `INDEX.md` is current

`INDEX.md` is generated, and the check fails when the committed file differs from what the generator writes now. The index names the package version it documents (Knope rewrites it with `package.json`'s at each release) and the peer dependencies to install with it, then lists:

- each guide in `guides/`, by file name, with the `title` of its front matter, a link and the first paragraph of its text, whose relative links are rewritten to resolve from the package root, where `INDEX.md` is (so keep that paragraph short: it is the guide's entry in the index);
- each public module, as the import path that reaches it, with its declaration file and its exported names.

dprint formats it, as it formats every Markdown file.

### 5. TypeScript examples type-check

Every `ts` or `typescript` fence in `README.md` and `guides/*.md`, and every one inside a JSDoc `@example` tag in the package's `src/**/*.ts`, is a module of its own that must type-check against the built declarations under `tsconfig.base.json` (less `noUnusedLocals` and `noUnusedParameters`: an example may bind a value only to show it). An example imports what a consumer installs: the package, resolved through its `exports`, and its peer dependencies. The run writes each example to a temporary directory outside the repository, beside a `node_modules/` that links only those packages, so nothing else the workspace installs is in reach. It checks them with tsrs and reports each error at the documented line. A JSDoc fence outside an `@example` tag is prose and is not checked; the run counts what it checked.
