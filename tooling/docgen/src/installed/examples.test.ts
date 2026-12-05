import { describe, expect, test } from "vitest";

import { checkExamples } from "./examples.ts";
import { fixturePackage, lines } from "./fixture.ts";

const declarations = {
    "dist/esm/index.d.ts": lines("/** Greetings. */", 'export * as Greeting from "./Greeting.ts";'),
    "dist/esm/Greeting.d.ts": lines(
        "/** Greets someone. */",
        "export declare const greet: (name: string) => string;",
    ),
    "dist/esm/internal/secret.d.ts": lines("export declare const secret: number;"),
    "node_modules/@fixture/peer/package.json": lines(
        '{ "name": "@fixture/peer", "types": "./index.d.ts" }',
    ),
    "node_modules/@fixture/peer/index.d.ts": lines("export declare const answer: number;"),
    "node_modules/@fixture/other/package.json": lines(
        '{ "name": "@fixture/other", "types": "./index.d.ts" }',
    ),
    "node_modules/@fixture/other/index.d.ts": lines("export declare const other: number;"),
};

const check = (files: Readonly<Record<string, string>>) =>
    checkExamples(fixturePackage({ ...declarations, ...files }));

describe("checkExamples", () => {
    test("type-checks the README's and guides' TypeScript against the built declarations", () => {
        const result = check({
            "README.md": lines(
                "# Greeting",
                "",
                "```ts",
                'import { Greeting } from "@fixture/cells";',
                'import { greet } from "@fixture/cells/Greeting";',
                'import { answer } from "@fixture/peer";',
                'export const message: string = Greeting.greet("Ada") + greet("Grace") + answer;',
                "```",
            ),
            "guides/greeting.md": lines(
                "---",
                "title: Greeting",
                "---",
                "",
                "```typescript",
                'import { Greeting } from "@fixture/cells";',
                "",
                'export const length: number = Greeting.greet("Ada");',
                "```",
                "",
                "```sh",
                "this is not TypeScript",
                "```",
            ),
        });
        expect(result.checked).toBe(2);
        expect(result.problems).toEqual([
            {
                file: "guides/greeting.md",
                line: 8,
                message: "TS2322: Type 'string' is not assignable to type 'number'.",
            },
        ]);
    });

    test("type-checks JSDoc @example fences in the sources, and no other JSDoc fence", () => {
        const result = check({
            "src/Greeting.ts": lines(
                "/**",
                " * Greets someone.",
                " *",
                " * ```ts",
                ' * const prose: number = "not an example";',
                " * ```",
                " *",
                " * @example",
                " * ```ts",
                ' * import { Greeting } from "@fixture/cells";',
                ' * export const length: string = Greeting.greet("Ada").length;',
                " * ```",
                " */",
                "export const greet = (name: string): string => `Hello ${name}`;",
            ),
        });
        expect(result.checked).toBe(1);
        expect(result.problems).toEqual([
            {
                file: "src/Greeting.ts",
                line: 11,
                message: "TS2322: Type 'number' is not assignable to type 'string'.",
            },
        ]);
    });

    test("resolves only what a consumer installs: the package's exports and its peers", () => {
        const result = check({
            "README.md": lines(
                "```ts",
                'import { secret } from "@fixture/cells/internal/secret";',
                'import { other } from "@fixture/other";',
                "export const sum = secret + other;",
                "```",
            ),
        });
        expect(result.checked).toBe(1);
        expect(result.problems.map(problem => [problem.file, problem.line])).toEqual([
            ["README.md", 2],
            ["README.md", 3],
        ]);
        expect(result.problems.map(problem => problem.message.slice(0, 7))).toEqual([
            "TS2307:",
            "TS2307:",
        ]);
    });
});
