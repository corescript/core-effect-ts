import type { UserConfig } from "tsdown";

/**
 * One ES module per source module, so every `@corescript/std/<Module>` subpath is its own file and
 * bundlers tree-shake across module boundaries. No CommonJS build: Node 22.12 and later load ESM
 * from CommonJS callers through `require(esm)`, and one format cannot suffer the dual-package
 * hazard.
 */
const config: UserConfig = {
    entry: ["src/**/*.ts", "!src/**/*.test.ts"],
    unbundle: true,
    format: "esm",
    // No runtime assumptions: browsers, Node and Cloudflare Workers are all first-class hosts.
    platform: "neutral",
    target: "es2023",
    outDir: "dist/esm",
    sourcemap: true,
    dts: { generator: "tsrs", sourcemap: true },
};

export default config;
