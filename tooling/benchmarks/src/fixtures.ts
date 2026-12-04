import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

import { fixturesDirectory } from "./paths.ts";

/** A consumer program, bundled as its own entry point, that prints one deterministic line. */
export interface Fixture {
    readonly name: string;
    readonly file: string;
    /** The stdout its bundle must print, from the fixture's `// expect: ` first line. */
    readonly expected: string;
}

const expectation = /^\/\/ expect: (.+)$/;

const loadFixture = (file: string): Fixture => {
    const firstLine = readFileSync(file, "utf8").split("\n", 1)[0] ?? "";
    const expected = expectation.exec(firstLine)?.[1];
    if (expected === undefined) {
        throw new Error(`${file} must start with an \`// expect: <stdout>\` line`);
    }
    return { name: basename(file, ".ts"), file, expected };
};

/** Every `fixtures/*.ts` file; modules the fixtures share live in subdirectories. */
export const loadFixtures = (): ReadonlyArray<Fixture> =>
    readdirSync(fixturesDirectory)
        .filter(name => name.endsWith(".ts") && !name.endsWith(".d.ts"))
        .toSorted()
        .map(name => loadFixture(join(fixturesDirectory, name)));
