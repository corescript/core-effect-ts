import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

import { workerOptions } from "./miniflare.ts";

// Every test file runs inside workerd, the Cloudflare Workers runtime.
export default defineConfig({
    plugins: [cloudflareTest({ miniflare: workerOptions })],
    test: { include: ["test/*.test.ts"] },
});
