/**
 * Tests the installed-documentation checks in src/installed/ (`mise run docs:installed:test`) on
 * throwaway packages. The example checks run tsrs and the index generator runs dprint, as the
 * checks themselves do, so both must be on the PATH, as Mise puts them.
 */
import { defineConfig } from "vitest/config";

export default defineConfig({
    cacheDir: "node_modules/.vite",
    test: {
        include: ["src/installed/**/*.test.ts"],
        testTimeout: 30_000,
    },
});
