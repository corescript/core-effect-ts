/**
 * Runs upstream's type-level tests with tstyche against the projection, or against upstream's own
 * sources with `ORACLE_TARGET=effect`, in the same checkouts `oracle:test` uses. tstyche reads its
 * configuration from the checkout's root, so this writes one there from `manifest.ts` first.
 */
import { spawnSync } from "node:child_process";
import { cpSync, globSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { typetests } from "./manifest.ts";

const target = process.env.ORACLE_TARGET === "effect" ? "effect" : "projection";
const checkout = fileURLToPath(
    new URL(target === "effect" ? "./upstream/" : "./projection/", import.meta.url),
);

// Adapted copies run from inside the checkout, where `effect` resolves to the target's sources.
const adaptedDirectory = "packages/effect/typetest/adapted";
rmSync(new URL(adaptedDirectory, `file://${checkout}`), { recursive: true, force: true });
cpSync(
    new URL("./adapted/typetest/", import.meta.url),
    new URL(adaptedDirectory, `file://${checkout}`),
    {
        recursive: true,
    },
);

const excluded = new Set(Object.keys(typetests.excluded));
const files = [...typetests.included, `${adaptedDirectory}/**/*.tst.ts`]
    .flatMap(pattern => globSync(pattern, { cwd: checkout }))
    .filter(file => !excluded.has(file))
    .toSorted();

const config = {
    // tstyche's globs cannot negate, so the files are listed one by one.
    testFileMatch: files,
    // Upstream's own setting: tstyche's baseline compiler options rather than a tsconfig.json.
    tsconfig: "baseline",
};
writeFileSync(
    new URL("tstyche.json", `file://${checkout}`),
    `${JSON.stringify(config, null, 4)}\n`,
);

const tstyche = fileURLToPath(new URL("./node_modules/tstyche/dist/bin.js", import.meta.url));
const result = spawnSync(process.execPath, [tstyche, ...process.argv.slice(2)], {
    cwd: checkout,
    stdio: "inherit",
});
process.exit(result.status ?? 1);
