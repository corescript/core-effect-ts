import { fileURLToPath } from "node:url";

const at = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

export const repositoryDirectory = at("../../../");
export const outDirectory = at("../out");
export const ledgerFile = at("../ledger.json");
