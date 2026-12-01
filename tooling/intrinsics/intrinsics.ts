/**
 * Generates packages/std/corescript-intrinsics.json, CS-0002 Part A's cross-host compiler contract,
 * from packages/std/src. With `--check` it writes nothing and fails when the committed manifest is
 * not the one the source produces. Either way it fails on every contract violation it finds: a
 * `dual` export with neither both overloads nor exactly one signature, a runtime module that is
 * not public, an allowlisted factory that does not exist, or a PORT export without its
 * `@corescript-js-only` tag.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { relative } from "node:path";

import { buildManifest } from "./src/manifest.ts";
import { manifestFile } from "./src/paths.ts";
import { serialize } from "./src/serialize.ts";
import { staleness } from "./src/staleness.ts";

const check = process.argv.includes("--check");
const { manifest, problems } = buildManifest();
const text = serialize(manifest);
const shownFile = relative(process.cwd(), manifestFile);

const { modules, intrinsics } = manifest;
const kinds = new Map<string, number>();
for (const { kind } of intrinsics) kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
const runtime = modules.filter(module => module.runtime).length;
const aliases = intrinsics.filter(entry => entry.aliasOf !== undefined).length;
const duals = intrinsics.flatMap(entry => (entry.dual === undefined ? [] : [entry.dual]));
const bySignature = duals.filter(dual => dual.resolution === "signature").length;
const jsOnly = intrinsics.filter(entry => entry.jsOnly !== undefined).length;
console.log(
    [
        `${modules.length} public modules, ${runtime} of them runtime; ${intrinsics.length} entries:`,
        ...[...kinds]
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([kind, count]) => `  ${kind.padEnd(10)} ${count}`),
        `of which ${aliases} are aliases, ${duals.length} dual and ${jsOnly} @corescript-js-only;`,
        `${duals.length - bySignature} duals pair data-first and data-last overloads, ${bySignature} resolve by one signature;`,
        `${manifest.aliases.length} barrel aliases and ${manifest.factories.length} nominal factories.`,
    ].join("\n"),
);

const failures = [...problems];
if (check) {
    if (!existsSync(manifestFile)) failures.push(`${shownFile} does not exist`);
    else {
        const committed = readFileSync(manifestFile, "utf8");
        if (committed !== text) {
            const reasons = staleness(committed, manifest).map(reason => `  ${reason}`);
            failures.push(`${shownFile} is stale:\n${reasons.join("\n")}`);
        }
    }
} else {
    writeFileSync(manifestFile, text);
    console.log(`Wrote ${shownFile}.`);
}

if (failures.length > 0) {
    console.error(
        `\n${failures.length} problems; run \`mise run intrinsics:generate\` after fixing the source:\n${failures.map(failure => `- ${failure}`).join("\n")}`,
    );
    process.exitCode = 1;
} else if (check) {
    console.log(`${shownFile} is current, and the source keeps CS-0002 Part A's contract.`);
}
