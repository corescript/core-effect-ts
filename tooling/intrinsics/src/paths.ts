import { fileURLToPath } from "node:url";

const at = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

/** Module paths are relative to it (`Effect.ts`, `internal/effect.ts`). */
export const sourceDirectory = at("../../../packages/std/src/");
/** The emitted declarations `mise run std:build` writes, the types a native backend binds to. */
export const declarationDirectory = at("../../../packages/std/dist/esm/");
export const packageManifestFile = at("../../../packages/std/package.json");
export const manifestFile = at("../../../packages/std/corescript-intrinsics.json");
export const upstreamPinFile = at("../../oracle/upstream.json");
