import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const baselineFile = fileURLToPath(new URL("../baseline.json", import.meta.url));

/**
 * The `dual` exports whose declared overloads fell short of CS-0002 Part A item 3 when the check
 * started. They are effect@4.1.7's own signatures, so changing one is an API change that needs a
 * CS-0002 ledger entry; until then each is recorded here, and the list may only shrink.
 */
export const loadBaseline = (): ReadonlySet<string> => {
    const contents: unknown = JSON.parse(readFileSync(baselineFile, "utf8"));
    if (!Array.isArray(contents) || !contents.every(entry => typeof entry === "string")) {
        throw new Error(`${baselineFile}: expected an array of intrinsic IDs`);
    }
    return new Set(contents);
};
