import { describe, expect, test } from "vitest";

import { fixturePackage, lines } from "./fixture.ts";
import { checkFences, checkReadme } from "./policies.ts";

const install = ["```sh", "npm install @fixture/cells @fixture/peer", "```"];
const importing = ["```ts", 'import { Cells } from "@fixture/cells";', "```"];

describe("checkFences", () => {
    test("reports each fence in the README and the guides that names no language", () => {
        const directory = fixturePackage({
            "README.md": lines("# Cells", "", ...install, "", "```", "plain", "```"),
            "guides/a.md": lines(
                "---",
                "id: guide.a",
                "title: A",
                "---",
                "",
                "````md",
                "```",
                "a fence inside a fence is its content",
                "```",
                "````",
                "",
                "- A list item:",
                "",
                "   ~~~",
                "   indented",
                "   ~~~",
            ),
            "guides/b.md": lines("# B", "", "```ts", "const b = 1;", "```"),
        });
        expect(checkFences(directory)).toEqual([
            { file: "README.md", line: 7, message: "This code fence names no language." },
            { file: "guides/a.md", line: 14, message: "This code fence names no language." },
        ]);
    });
});

describe("checkReadme", () => {
    test("passes a README that installs the package and imports it", () => {
        const directory = fixturePackage({
            "README.md": lines(
                "# Cells",
                "",
                "```sh",
                "pnpm add @fixture/cells",
                "```",
                "",
                "```typescript",
                'import { make } from "@fixture/cells/Cells";',
                "```",
            ),
        });
        expect(checkReadme(directory)).toEqual([]);
    });

    test("reports a README with no command that installs the package", () => {
        const directory = fixturePackage({
            "README.md": lines(
                "# Cells",
                "",
                "Install `@fixture/cells` with npm.",
                "",
                "```sh",
                "npm install @fixture/cells-extra",
                "```",
                "",
                ...importing,
            ),
        });
        expect(checkReadme(directory)).toEqual([
            {
                file: "README.md",
                line: undefined,
                message: "No fenced command installs @fixture/cells.",
            },
        ]);
    });

    test("reports a README whose TypeScript imports only from other packages", () => {
        const directory = fixturePackage({
            "README.md": lines(
                "# Cells",
                "",
                ...install,
                "",
                "```ts",
                'import { answer } from "@fixture/peer";',
                "```",
                "",
                "```text",
                'import { Cells } from "@fixture/cells";',
                "```",
            ),
        });
        expect(checkReadme(directory)).toEqual([
            {
                file: "README.md",
                line: undefined,
                message: "No TypeScript example imports from @fixture/cells.",
            },
        ]);
    });

    test("reports a missing README", () => {
        const directory = fixturePackage({});
        expect(checkReadme(directory)).toEqual([
            { file: "README.md", line: undefined, message: "The package has no README.md." },
        ]);
    });
});
