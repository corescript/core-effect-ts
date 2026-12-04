import { fileURLToPath } from "node:url";

export const benchmarksDirectory = fileURLToPath(new URL("..", import.meta.url));
export const fixturesDirectory = fileURLToPath(new URL("../fixtures", import.meta.url));
export const perfDirectory = fileURLToPath(new URL("../perf", import.meta.url));
export const outDirectory = fileURLToPath(new URL("../out", import.meta.url));
export const perfOutDirectory = fileURLToPath(new URL("../out/perf", import.meta.url));
