import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

import { fixturePackage, lines } from "./fixture.ts";
import { checkIndex, generateIndex } from "./indexFile.ts";

const command = "mise run docs:fixture";

const guide = (title: string, summary: string): string =>
    lines(
        "---",
        `id: guide.${title.toLowerCase().replaceAll(" ", "-")}`,
        `title: ${title}`,
        "---",
        "",
        `# ${title}`,
        "",
        "## What it does",
        "",
        summary,
        "Its second line.",
        "",
        "Not the summary.",
    );

const documentedPackage = (): string =>
    fixturePackage({
        "guides/b-second.md": guide("Second task", "Does the second thing."),
        "guides/a-first.md": guide("First task", "Does the first thing."),
        "dist/esm/index.d.ts": lines("/** The cells. */", 'export * as Cells from "./Cells.ts";'),
        "dist/esm/Cells.d.ts": lines(
            "/** Makes a cell. */",
            "export declare const make: number;",
            "/** A cell's options. */",
            "export interface Options {",
            "}",
        ),
        "dist/esm/internal/cells.d.ts": lines("export declare const secret: number;"),
    });

describe("generateIndex", () => {
    test("pins the version and lists every guide and public module", () => {
        const index = generateIndex(documentedPackage(), command);

        expect(index).toContain(command);
        expect(index).toContain("`@fixture/cells@1.2.3`");
        expect(index).toContain("`@fixture/peer@^1.0.0`");
        expect(index).toContain(
            "[First task](./guides/a-first.md): Does the first thing. Its second line.",
        );
        expect(index).toContain("[Second task](./guides/b-second.md): Does the second thing.");
        expect(index.indexOf("./guides/a-first.md")).toBeLessThan(
            index.indexOf("./guides/b-second.md"),
        );
        expect(index).not.toContain("Not the summary.");
        expect(index).toMatch(/`@fixture\/cells` \(`dist\/esm\/index\.d\.ts`\): `Cells`/);
        expect(index).toMatch(
            /`@fixture\/cells\/Cells` \(`dist\/esm\/Cells\.d\.ts`\): `Options`, `make`/,
        );
        expect(index).not.toContain("internal");
        expect(index).not.toContain("@fixture/cells/index");
    });

    test("keeps a guide summary's relative links pointing at the same files", () => {
        const directory = fixturePackage({
            "guides/linked.md": guide(
                "Linked",
                "See [the source](../src/Cells.ts), [another guide](./other.md), [a section](#limits) and [Effect](https://effect.website).",
            ),
            "dist/esm/index.d.ts": lines("/** The cells. */", "export declare const a: number;"),
        });
        expect(generateIndex(directory, command)).toContain(
            "See [the source](./src/Cells.ts), [another guide](./guides/other.md), [a section](./guides/linked.md#limits) and [Effect](https://effect.website).",
        );
    });

    test("refuses a guide without a front matter title", () => {
        const directory = fixturePackage({
            "guides/untitled.md": lines("# Untitled", "", "Text."),
            "dist/esm/index.d.ts": lines("/** The cells. */", "export declare const a: number;"),
        });
        expect(() => generateIndex(directory, command)).toThrow(
            "guides/untitled.md has no `title` in its front matter.",
        );
    });
});

describe("checkIndex", () => {
    test("reports INDEX.md once a guide changes, and when it is missing", () => {
        const directory = documentedPackage();
        const index = join(directory, "INDEX.md");
        writeFileSync(index, generateIndex(directory, command));
        expect(checkIndex(directory, command)).toEqual([]);

        const second = join(directory, "guides/b-second.md");
        writeFileSync(second, readFileSync(second, "utf8").replace("Second task", "Renamed task"));
        const stale = {
            file: "INDEX.md",
            line: undefined,
            message: `INDEX.md is stale: run \`${command}\` and commit the result.`,
        };
        expect(checkIndex(directory, command)).toEqual([stale]);

        rmSync(index);
        expect(checkIndex(directory, command)).toEqual([stale]);
    });
});
