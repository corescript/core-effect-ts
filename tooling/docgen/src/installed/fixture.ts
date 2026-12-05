/** Throwaway packages for the installed-documentation tests, removed when the test finishes. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { onTestFinished } from "vitest";

export const fixtureName = "@fixture/cells";

const manifest = {
    name: fixtureName,
    version: "1.2.3",
    description: "Fixture cells.",
    exports: {
        "./package.json": "./package.json",
        "./INDEX.md": "./INDEX.md",
        "./guides/*": "./guides/*",
        ".": { types: "./dist/esm/index.d.ts", default: "./dist/esm/index.js" },
        "./*": { types: "./dist/esm/*.d.ts", default: "./dist/esm/*.js" },
        "./internal/*": null,
        "./index": null,
    },
    peerDependencies: { "@fixture/peer": "^1.0.0" },
};

/** Writes a package with `files` (paths relative to it) and returns its directory. */
export const fixturePackage = (
    files: Readonly<Record<string, string>>,
    manifestChanges: Readonly<Record<string, unknown>> = {},
): string => {
    const directory = mkdtempSync(join(tmpdir(), "installed-docs-"));
    onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
    const all = {
        "package.json": `${JSON.stringify({ ...manifest, ...manifestChanges }, null, 4)}\n`,
        ...files,
    };
    for (const [path, text] of Object.entries(all)) {
        mkdirSync(dirname(join(directory, path)), { recursive: true });
        writeFileSync(join(directory, path), text);
    }
    return directory;
};

/** Joins lines, so a fixture's line numbers can be read off its source. */
export const lines = (...text: ReadonlyArray<string>): string => `${text.join("\n")}\n`;
