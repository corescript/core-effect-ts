import { build } from "esbuild";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";

import { workerOptions } from "./miniflare.ts";

/**
 * Serves the Worker locally in workerd, without Wrangler: esbuild bundles it as Wrangler would,
 * and Miniflare runs the bundle with a KV namespace kept under `.miniflare/` between runs.
 */
const script = "dist/worker.js";
await build({
    entryPoints: ["src/worker.ts"],
    outfile: script,
    bundle: true,
    format: "esm",
    platform: "neutral",
    conditions: ["workerd", "worker", "browser"],
    external: ["cloudflare:*"],
    logLevel: "warning",
});

// Miniflare 5 takes its own configuration format; `workerOptions` is in the format the Vitest
// plugin takes, which Miniflare converts.
const miniflare = new Miniflare(
    convertV4MiniflareOptions({
        ...workerOptions,
        modules: true,
        scriptPath: script,
        resourcePersistencePath: ".miniflare",
        port: Number(process.env.PORT ?? 8787),
    }),
);
const url = await miniflare.ready;
console.log(`Serving the guestbook on ${new URL("/entries", url)} (Ctrl-C stops it)`);

process.once("SIGINT", () => void miniflare.dispose());
process.once("SIGTERM", () => void miniflare.dispose());
