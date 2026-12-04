/**
 * The two packages compared: upstream `effect` from the oracle's checkout at the pinned commit
 * (`mise run oracle:fetch`), and `@corescript/std`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { repositoryDirectory } from "./paths.ts";

export interface Side {
    readonly name: "upstream" | "projection";
    readonly label: string;
    /** The package whose published `exports` decide which modules are public. */
    readonly packageDirectory: string;
    /** The TypeScript sources the declarations are emitted from. */
    readonly sourceDirectory: string;
    /** The directory, relative to the package, that the `exports` targets mirror `src/` in. */
    readonly exportsRoot: string;
}

interface UpstreamPin {
    readonly effect: string;
    readonly commit: string;
}

export const upstreamPin = JSON.parse(
    readFileSync(join(repositoryDirectory, "tooling/oracle/upstream.json"), "utf8"),
) as UpstreamPin;

const upstreamPackage = join(repositoryDirectory, "tooling/oracle/upstream/packages/effect");
const projectionPackage = join(repositoryDirectory, "packages/std");

export const upstream: Side = {
    name: "upstream",
    label: `effect@${upstreamPin.effect}`,
    packageDirectory: upstreamPackage,
    sourceDirectory: join(upstreamPackage, "src"),
    exportsRoot: "./dist/",
};

export const projection: Side = {
    name: "projection",
    label: "@corescript/std",
    packageDirectory: projectionPackage,
    sourceDirectory: join(projectionPackage, "src"),
    exportsRoot: "./dist/esm/",
};
