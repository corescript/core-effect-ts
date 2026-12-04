import { defineConfig } from "vitest/config";

import { chromium } from "./browser.ts";
import conformanceConfig from "./vitest.conformance.config.ts";

/** Runs the shared conformance suite as `vitest.conformance.config.ts` does, in headless Chromium. */
export default defineConfig({
    ...conformanceConfig,
    cacheDir: new URL("./node_modules/.vite-conformance-browser", import.meta.url).pathname,
    test: { ...conformanceConfig.test, browser: chromium() },
});
