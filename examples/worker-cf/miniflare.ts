/**
 * The Worker's runtime configuration, shared by the tests (`vitest.config.ts`) and the local server
 * (`dev.ts`): the newest compatibility date the locked workerd supports, and a KV namespace bound
 * as `GUESTBOOK`.
 */
export const workerOptions = {
    compatibilityDate: "2026-11-27",
    kvNamespaces: ["GUESTBOOK"],
};
