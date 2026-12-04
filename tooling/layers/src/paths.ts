import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const layersDirectory = fileURLToPath(new URL("..", import.meta.url));
/** packages/std/src: module paths are relative to it (`Effect.ts`, `internal/core.ts`). */
export const sourceDirectory = fileURLToPath(new URL("../../../packages/std/src", import.meta.url));
export const packageManifest = fileURLToPath(
    new URL("../../../packages/std/package.json", import.meta.url),
);

/** Every module of @corescript/std; tests beside the code are not modules. */
export const listModules = (): Array<string> =>
    readdirSync(sourceDirectory, { recursive: true, encoding: "utf8" })
        .filter(path => path.endsWith(".ts") && !path.endsWith(".test.ts"))
        .sort();
