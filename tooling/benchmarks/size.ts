/**
 * Bundles every consumer fixture against `effect@4.2.0` and `@corescript/std` with the pipeline
 * CS-0002 pins, runs each bundle, and prints a table of minified, gzip-9 and Brotli-11 sizes with the
 * original modules that weigh the most. `out/report.json` holds the full attribution. With
 * `--check`, every budget or invariant in budgets.json the projection breaks fails the run.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { budgetViolations, loadBudgets } from "./src/budgets.ts";
import { loadFixtures } from "./src/fixtures.ts";
import { measure, type Measurement } from "./src/measure.ts";
import { outDirectory } from "./src/paths.ts";
import { markdownTable, pipeline } from "./src/report.ts";
import { targets } from "./src/targets.ts";

const check = process.argv.includes("--check");

// bench:perf writes beside these, under out/perf.
for (const target of targets) rmSync(target.outDirectory, { recursive: true, force: true });
rmSync(join(outDirectory, "report.json"), { force: true });
mkdirSync(outDirectory, { recursive: true });

const fixtures = loadFixtures();
const measurements: Array<Measurement> = [];
const failures: Array<string> = [];
for (const target of targets) {
    for (const fixture of fixtures) {
        try {
            measurements.push(await measure(fixture, target));
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            failures.push(`${fixture.name} (${target.name}): ${message}`);
        }
    }
}

const violations = budgetViolations(loadBudgets(), measurements);
const report = { pipeline: pipeline(), measurements, violations, failures };
writeFileSync(join(outDirectory, "report.json"), `${JSON.stringify(report, null, 4)}\n`);

console.log(markdownTable(measurements));
console.log(`\nFull attribution: ${join(outDirectory, "report.json")}`);

if (failures.length > 0) {
    console.error(
        `\n${failures.length} fixture runs failed:\n${failures.map(f => `- ${f}`).join("\n")}`,
    );
    process.exitCode = 1;
}
if (check) {
    if (violations.length > 0) {
        console.error(
            `\n${violations.length} budget violations:\n${violations.map(v => `- ${v}`).join("\n")}`,
        );
        process.exitCode = 1;
    } else {
        console.log("\nEvery budget and invariant in budgets.json holds.");
    }
}
