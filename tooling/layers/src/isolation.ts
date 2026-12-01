import { readFileSync } from "node:fs";
import { join } from "node:path";

import { layersDirectory } from "./paths.ts";

/** A module whose value imports must never reach `forbidden`, however indirectly. */
export interface Isolation {
    readonly module: string;
    readonly forbidden: ReadonlyArray<string>;
    readonly reason: string;
}

interface IsolationEntry {
    readonly forbidden: ReadonlyArray<string>;
    readonly reason: string;
}

const isEntry = (value: unknown): value is IsolationEntry =>
    typeof value === "object" &&
    value !== null &&
    "forbidden" in value &&
    Array.isArray(value.forbidden) &&
    value.forbidden.every(module => typeof module === "string") &&
    "reason" in value &&
    typeof value.reason === "string";

/** layers.json's `isolated` section: each module and what it must not reach. */
export const loadIsolations = (): ReadonlyArray<Isolation> => {
    const file = join(layersDirectory, "layers.json");
    const contents: unknown = JSON.parse(readFileSync(file, "utf8"));
    const isolated =
        typeof contents === "object" && contents !== null && "isolated" in contents
            ? contents.isolated
            : {};
    if (typeof isolated !== "object" || isolated === null) {
        throw new Error(`${file}: expected "isolated" to map modules to { forbidden, reason }`);
    }
    return Object.entries(isolated).map(([module, entry]) => {
        if (!isEntry(entry)) {
            throw new Error(
                `${file}: isolated["${module}"] must be { forbidden: string[], reason }`,
            );
        }
        return { module, forbidden: entry.forbidden, reason: entry.reason };
    });
};

/**
 * The import chains from `isolation.module` to each forbidden module it reaches, following value
 * imports breadth first, so each chain is a shortest one.
 */
export const forbiddenChains = (
    isolation: Isolation,
    valueImports: (module: string) => ReadonlyArray<string>,
): ReadonlyArray<ReadonlyArray<string>> => {
    const forbidden = new Set(isolation.forbidden);
    const via = new Map<string, string | undefined>([[isolation.module, undefined]]);
    const queue = [isolation.module];
    const chains: Array<ReadonlyArray<string>> = [];
    for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
        for (const imported of valueImports(next)) {
            if (via.has(imported)) continue;
            via.set(imported, next);
            if (!forbidden.has(imported)) {
                queue.push(imported);
                continue;
            }
            const chain = [imported];
            for (let step = via.get(imported); step !== undefined; step = via.get(step)) {
                chain.unshift(step);
            }
            chains.push(chain);
        }
    }
    return chains;
};
