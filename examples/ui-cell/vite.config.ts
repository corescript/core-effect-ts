import { defineConfig } from "vitest/config";

// `vite` serves the app as it is; `vitest run` mounts it on Effect UI's TestHost in happy-dom.
export default defineConfig({
    test: {
        include: ["test/*.test.ts"],
        environment: "happy-dom",
    },
});
