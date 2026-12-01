import { defineConfig } from "vitest/config";

import { catalogApi } from "./plugins/catalogApi.ts";
import { schemaCodecs } from "./plugins/schemaCodecs.ts";

export default defineConfig({
    plugins: [schemaCodecs("src/domain.ts"), catalogApi()],
    test: {
        projects: [
            // The app's logic, under Node with virtual time.
            { extends: true, test: { name: "unit", include: ["test/*.test.ts"] } },
            // The built app (`vite build`), in headless Chromium.
            {
                extends: true,
                test: { name: "browser", include: ["test/*.browser.ts"], testTimeout: 30_000 },
            },
        ],
    },
});
