import { readFileSync } from "node:fs";
import { join } from "node:path";

import { layersDirectory } from "./paths.ts";

/** A value import from one module to another, as baseline.json records it: `from -> to`. */
export const edge = (from: string, to: string): string => `${from} -> ${to}`;

/** The layer violations the tree had when the check started; the list may only shrink. */
export const loadBaseline = (): ReadonlySet<string> => {
    const file = join(layersDirectory, "baseline.json");
    const contents: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (!Array.isArray(contents) || !contents.every(entry => typeof entry === "string")) {
        throw new Error(`${file}: expected an array of "from -> to" edges`);
    }
    return new Set(contents);
};
