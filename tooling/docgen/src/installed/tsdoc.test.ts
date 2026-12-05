import { describe, expect, test } from "vitest";

import { fixturePackage, lines } from "./fixture.ts";
import { checkTsdoc } from "./tsdoc.ts";

const barrel = lines("/** The cells. */", 'export * as Cells from "./Cells.ts";');

describe("checkTsdoc", () => {
    test("passes a package whose public declarations are documented and exported", () => {
        const directory = fixturePackage({
            "dist/esm/index.d.ts": barrel,
            "dist/esm/Cells.d.ts": lines(
                'import type { Effect } from "effect";',
                "interface T {",
                "    readonly unrelated: true;",
                "}",
                "/** A symbol. */",
                "export declare const Id: unique symbol;",
                "/** A box. */",
                "export interface Box<T> {",
                "    readonly [Id]: T;",
                "    readonly value: Effect.Effect<T>;",
                "    readonly map: <U>(f: (t: T) => U) => Box<U>;",
                "    readonly keys: { readonly [K in keyof T]: K };",
                "    readonly unwrap: T extends Box<infer Inner> ? Inner : never;",
                '    readonly variance: import("effect/Types").Covariant<T>;',
                "    readonly list: ReadonlyArray<NoInfer<T>>;",
                "}",
                "/** The symbol's type. */",
                "export type Kind = typeof Id;",
                "export {};",
            ),
        });
        expect(checkTsdoc(directory)).toEqual([]);
    });

    test("reports a public declaration whose comment has no summary, or that has none", () => {
        const directory = fixturePackage({
            "dist/esm/index.d.ts": barrel,
            "dist/esm/Cells.d.ts": lines(
                "/** Documented. */",
                "export declare const documented: number;",
                "/**",
                " * @since 1.0.0",
                " */",
                "export declare const tagsOnly: number;",
                "// A line comment is not TSDoc.",
                "export interface Bare {",
                "}",
            ),
        });
        expect(checkTsdoc(directory)).toEqual([
            {
                file: "dist/esm/Cells.d.ts",
                line: 6,
                message: "Cells.tagsOnly has no TSDoc summary.",
            },
            { file: "dist/esm/Cells.d.ts", line: 8, message: "Cells.Bare has no TSDoc summary." },
        ]);
    });

    test("reports each undocumented overload and an undocumented namespace re-export", () => {
        const directory = fixturePackage({
            "dist/esm/index.d.ts": lines('export * as Cells from "./Cells.ts";'),
            "dist/esm/Cells.d.ts": lines(
                "/** Makes a string. */",
                "export declare function make(a: string): string;",
                "export declare function make(a: number): number;",
            ),
        });
        expect(checkTsdoc(directory)).toEqual([
            { file: "dist/esm/Cells.d.ts", line: 3, message: "Cells.make has no TSDoc summary." },
            { file: "dist/esm/index.d.ts", line: 1, message: "Cells has no TSDoc summary." },
        ]);
    });

    test("reports a declaration a public signature references that no public module exports", () => {
        const directory = fixturePackage({
            "dist/esm/index.d.ts": barrel,
            "dist/esm/Cells.d.ts": lines(
                "declare const Secret: unique symbol;",
                "interface Hidden<R> {",
                "    readonly r: R;",
                "}",
                "declare const hidden: number;",
                "/** A cell. */",
                "export interface Cell<R> {",
                "    readonly [Secret]: true;",
                "    readonly run: () => Hidden<R>;",
                "}",
                "/** The hidden value's type. */",
                "export type Value = typeof hidden;",
                "export {};",
            ),
        });
        expect(checkTsdoc(directory)).toEqual([
            {
                file: "dist/esm/Cells.d.ts",
                line: 1,
                message: "Secret is referenced by Cells.Cell, but no public module exports it.",
            },
            {
                file: "dist/esm/Cells.d.ts",
                line: 2,
                message: "Hidden is referenced by Cells.Cell, but no public module exports it.",
            },
            {
                file: "dist/esm/Cells.d.ts",
                line: 5,
                message: "hidden is referenced by Cells.Value, but no public module exports it.",
            },
        ]);
    });

    test("follows references into private modules, and through a class's emitted base constant", () => {
        const directory = fixturePackage({
            "dist/esm/index.d.ts": barrel,
            "dist/esm/Cells.d.ts": lines(
                'import type * as internal from "./internal/services.ts";',
                "/** The services cells need. */",
                "export type Services = internal.Services;",
            ),
            "dist/esm/internal/services.d.ts": lines(
                'export { type Services } from "./commands.ts";',
            ),
            "dist/esm/internal/commands.d.ts": lines(
                "declare const Reload_base: Base<Reload>;",
                "/** Reloads a cell. */",
                "export declare class Reload extends Reload_base {",
                "}",
                "interface Base<A> {",
                "    readonly a: A;",
                "}",
                "export type Services = Reload;",
                "export {};",
            ),
        });
        expect(checkTsdoc(directory)).toEqual([
            {
                file: "dist/esm/internal/commands.d.ts",
                line: 3,
                message: "Reload is referenced by Services, but no public module exports it.",
            },
            {
                file: "dist/esm/internal/commands.d.ts",
                line: 5,
                message: "Base is referenced by Reload, but no public module exports it.",
            },
            {
                file: "dist/esm/internal/commands.d.ts",
                line: 8,
                message:
                    "Services is referenced by Cells.Services, but no public module exports it.",
            },
        ]);
    });

    test("holds a declaration a public module re-exports from a private one to its own summary", () => {
        const directory = fixturePackage({
            "dist/esm/index.d.ts": barrel,
            "dist/esm/Cells.d.ts": lines(
                'export { Reload, type Options } from "./internal/commands.ts";',
            ),
            "dist/esm/internal/commands.d.ts": lines(
                "/** Reloads a cell. */",
                "export declare class Reload {",
                "    readonly options: Options;",
                "}",
                "export interface Options {",
                "}",
            ),
        });
        expect(checkTsdoc(directory)).toEqual([
            {
                file: "dist/esm/internal/commands.d.ts",
                line: 5,
                message: "Cells.Options has no TSDoc summary.",
            },
        ]);
    });
});
