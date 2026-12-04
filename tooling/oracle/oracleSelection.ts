import { globSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import type { TestSelection } from "./selection.ts";

import { runtime } from "./manifest.ts";

const oracle = fileURLToPath(new URL(".", import.meta.url));
const adapted = join(oracle, "adapted");

/** Every runtime test file the Node oracle runs: upstream's in `checkout`, and `adapted/`. */
export const oracleTestFiles = (checkout: string): ReadonlyArray<string> => {
    const excluded = new Set(Object.keys(runtime.excluded));
    const upstream = runtime.included
        .flatMap(pattern => globSync(pattern, { cwd: checkout }))
        .filter(file => !excluded.has(file))
        .map(file => join(checkout, file));
    const trimmed = globSync("**/*.test.ts", { cwd: adapted }).map(file => join(adapted, file));
    return [...new Set([...upstream, ...trimmed])].toSorted();
};

/** Which files a runtime cannot load and which tests it removes, with the facilities they use. */
export interface SelectionReport {
    readonly excludedFiles: Record<string, ReadonlyArray<string>>;
    readonly removedTests: Record<string, Record<string, string>>;
}

/**
 * Plans every oracle test file for the selection's runtime. Files are named by their path in the
 * checkout, or in tooling/oracle for `adapted/`, so the report is the same for either target.
 */
export const selectOracleTests = (selection: TestSelection, checkout: string) => {
    const report: SelectionReport = { excludedFiles: {}, removedTests: {} };
    const files = oracleTestFiles(checkout);
    const excluded = files.filter(file => {
        const plan = selection.plan(file);
        const name = relative(file.startsWith(checkout) ? checkout : oracle, file);
        if (plan.blockers.length > 0) {
            report.excludedFiles[name] = plan.blockers;
            return true;
        }
        if (plan.removedTests.length > 0) {
            report.removedTests[name] = Object.fromEntries(
                plan.removedTests.map(test => [
                    `${test.name} (line ${test.line})`,
                    test.uses.join(", "),
                ]),
            );
        }
        return false;
    });
    return { files, excluded, report };
};
