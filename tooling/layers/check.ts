/**
 * Checks @corescript/std's module graph against CS-0002 Part B: lower layers never import values
 * from higher ones, Layer 4's sync Schema kernel imports zero bytes from Layer 1 and up, every
 * module has a layer in layers.json, and packages/std/package.json declares `"sideEffects": false`.
 * Modules layers.json lists as `isolated` must not reach their forbidden modules through value
 * imports at all, however indirectly: the runtime of standalone AOT codecs never loads SchemaAST or
 * the Effect runtime.
 *
 * The tree began as upstream's structure, which breaks the layer direction in many places, so
 * baseline.json records each violation it had. The check fails on a violation the baseline does not
 * record and on a recorded one that no longer occurs, so the baseline only shrinks.
 */
import { readFileSync } from "node:fs";

import { edge, loadBaseline } from "./src/baseline.ts";
import { moduleImports } from "./src/imports.ts";
import { forbiddenChains, loadIsolations } from "./src/isolation.ts";
import { type Layer, isAllowed, layerOrder, loadLayers } from "./src/layers.ts";
import { listModules, packageManifest } from "./src/paths.ts";

interface Violation {
    readonly edge: string;
    readonly from: Layer;
    readonly to: Layer;
}

const modules = listModules();
const known = new Set(modules);
const assignment = loadLayers(modules);
const problems = [...assignment.problems];
const violations: Array<Violation> = [];
const valueImports = new Map<string, ReadonlyArray<string>>();
for (const module of modules) {
    const imports = moduleImports(module, known);
    valueImports.set(module, imports.values);
    problems.push(...imports.problems);
    const from = assignment.layerOf.get(module);
    for (const imported of imports.values) {
        const to = assignment.layerOf.get(imported);
        if (from !== undefined && to !== undefined && !isAllowed(from, to)) {
            violations.push({ edge: edge(module, imported), from, to });
        }
    }
}

for (const isolation of loadIsolations()) {
    if (!known.has(isolation.module)) {
        problems.push(`layers.json isolates ${isolation.module}, which does not exist`);
        continue;
    }
    for (const chain of forbiddenChains(isolation, module => valueImports.get(module) ?? [])) {
        problems.push(`${chain.join(" -> ")}: ${isolation.reason}`);
    }
}

const manifest: unknown = JSON.parse(readFileSync(packageManifest, "utf8"));
const sideEffectFree =
    typeof manifest === "object" &&
    manifest !== null &&
    "sideEffects" in manifest &&
    manifest.sideEffects === false;
if (!sideEffectFree) {
    problems.push(`${packageManifest} must declare "sideEffects": false (CS-0002 Part B)`);
}

const baseline = loadBaseline();
const found = new Set(violations.map(violation => violation.edge));
const added = violations.filter(violation => !baseline.has(violation.edge));
const resolved = [...baseline].filter(recorded => !found.has(recorded)).sort();

const pairs = new Map<string, number>();
for (const from of layerOrder) {
    for (const to of layerOrder) {
        const count = violations.filter(v => v.from === from && v.to === to).length;
        if (count > 0) pairs.set(`${from} -> ${to}`, count);
    }
}
console.log(
    `${modules.length} modules; ${violations.length} value imports break the layer direction:`,
);
for (const [pair, count] of pairs) console.log(`  ${pair.padEnd(20)} ${count}`);

const report = (heading: string, lines: ReadonlyArray<string>): void => {
    if (lines.length === 0) return;
    console.error(`\n${heading}\n${lines.map(line => `- ${line}`).join("\n")}`);
    process.exitCode = 1;
};
report(
    `${added.length} value imports break CS-0002's layer direction and are not in baseline.json:`,
    added.map(({ edge, from, to }) => `${edge} (layer ${from} -> layer ${to})`),
);
report(
    `${resolved.length} baseline.json edges no longer occur; delete them, so the baseline only shrinks:`,
    resolved,
);
report(`${problems.length} other problems:`, problems);
if (process.exitCode !== 1) {
    console.log(
        "\nEvery layer violation is in baseline.json, and every baseline edge still occurs.",
    );
}
