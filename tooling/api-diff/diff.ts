/**
 * Compares @corescript/std's public API with effect@4.2.0's: both sides' declarations are emitted
 * by the same compiler with the same options, then every public module's export names and
 * normalized declarations are compared. Every difference must be ledgered in ledger.json, and every
 * ledger entry must match a difference. Prints a Markdown summary; out/report.json holds every
 * difference with both sides' text.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { compareSurfaces } from "./src/compare.ts";
import { emitDeclarations } from "./src/emit.ts";
import { applyLedger, loadLedger } from "./src/ledger.ts";
import { ledgerFile, outDirectory } from "./src/paths.ts";
import { markdownSummary } from "./src/report.ts";
import { projection, upstream, upstreamPin } from "./src/sides.ts";
import { loadSurface } from "./src/surface.ts";

rmSync(outDirectory, { recursive: true, force: true });
mkdirSync(outDirectory, { recursive: true });
emitDeclarations(upstream);
emitDeclarations(projection);

const modules = compareSurfaces(loadSurface(upstream), loadSurface(projection));
const { differences, stale } = applyLedger(
    loadLedger(ledgerFile),
    modules.flatMap(module => module.differences),
);

const reportFile = join(outDirectory, "report.json");
const report = {
    upstream: { package: upstream.label, commit: upstreamPin.commit },
    projection: { package: projection.label },
    modules: modules.map(({ module, barrel, presence, differences: found }) => ({
        module,
        barrel,
        presence,
        differences: found.length,
    })),
    differences,
    staleLedgerEntries: stale.map(({ kind, key, reason }) => ({ kind, key, reason })),
};
writeFileSync(reportFile, `${JSON.stringify(report, null, 4)}\n`);

console.log(
    markdownSummary({
        upstreamLabel: upstream.label,
        projectionLabel: projection.label,
        modules,
        differences,
        stale,
    }),
);
console.log(`\nEvery difference, with both sides' declarations: ${reportFile}`);

const unledgered = differences.filter(difference => difference.ledger === null).length;
if (unledgered > 0 || stale.length > 0) {
    console.error(
        `\n${unledgered} unledgered differences and ${stale.length} stale ledger entries: ledger.json must name exactly the differences that exist.`,
    );
    process.exitCode = 1;
}
