import { fileURLToPath } from "node:url";
import { mergeConfig } from "vitest/config";

import conformanceConfig from "./vitest.conformance.config.ts";
import { workerdPlugin } from "./workerd.ts";

const name = conformanceConfig.test?.name;
if (typeof name !== "string") throw new Error("Expected the conformance project to be named.");

/** Runs the shared conformance suite, against the same target (`ORACLE_TARGET`), inside workerd. */
export default mergeConfig(conformanceConfig, {
    cacheDir: fileURLToPath(new URL("./node_modules/.vite-workers-conformance", import.meta.url)),
    plugins: [workerdPlugin()],
    test: { name: `workers-${name}` },
});
