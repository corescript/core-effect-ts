import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Measurement } from "./measure.ts";

import { benchmarksDirectory } from "./paths.ts";

const kilobytes = (bytes: number): string => `${(bytes / 1000).toFixed(2)} kB`;

const topModules = (measurement: Measurement, count: number): string =>
    Object.entries(measurement.attribution.modules)
        .slice(0, count)
        .map(([module, bytes]) => `\`${module}\` ${kilobytes(bytes)}`)
        .join(", ");

/** One row per fixture and target: sizes, then the original modules that weigh the most. */
export const markdownTable = (measurements: ReadonlyArray<Measurement>): string => {
    const rows = measurements.map(measurement => {
        const { minified, gzip, brotli } = measurement.bytes;
        const cells = [
            measurement.fixture,
            measurement.target,
            `${minified.toLocaleString("en-US")} B`,
            kilobytes(gzip),
            kilobytes(brotli),
            topModules(measurement, 3),
        ];
        return `| ${cells.join(" | ")} |`;
    });
    return [
        "| Fixture | Target | Minified | Gzip-9 | Brotli-11 | Top attributed modules (minified) |",
        "| --- | --- | ---: | ---: | ---: | --- |",
        ...rows,
    ].join("\n");
};

const packageVersion = (name: string): string => {
    const manifest: unknown = JSON.parse(
        readFileSync(join(benchmarksDirectory, "node_modules", name, "package.json"), "utf8"),
    );
    if (typeof manifest === "object" && manifest !== null && "version" in manifest) {
        if (typeof manifest.version === "string") return manifest.version;
    }
    throw new Error(`${name}'s package.json has no version`);
};

/** The versions that produced the measurements, recorded beside them. */
export const pipeline = (): Record<string, string> =>
    Object.fromEntries(
        [
            "rollup",
            "@rollup/plugin-node-resolve",
            "rollup-plugin-esbuild",
            "esbuild",
            "terser",
            "effect",
            "@corescript/std",
        ].map(name => [name, packageVersion(name)]),
    );
