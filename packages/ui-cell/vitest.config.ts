import { defineConfig } from "vitest/config";

// Cells on Effect UI's TestHost, in happy-dom. The type tests in src/typetest/ are checked by
// `mise run typecheck`, not run.
export default defineConfig({
    test: {
        name: "ui-cell",
        include: ["src/**/*.test.ts"],
        environment: "happy-dom",
    },
});
