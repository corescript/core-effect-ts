import { readFileSync } from "node:fs";
import { join } from "node:path";

import { layersDirectory } from "./paths.ts";

/**
 * CS-0002's layers of @corescript/std, lowest first. Layer 4 is split into its synchronous Schema
 * kernel (`4-sync`) and the Effect adapter with everything built on it (`4-effect`).
 */
export const layerOrder = ["0", "1", "2", "3", "4-sync", "4-effect", "5"] as const;

export type Layer = (typeof layerOrder)[number];

const rank = (layer: Layer): number => layerOrder.indexOf(layer);

/**
 * Lower layers never import from higher ones, and the sync Schema kernel imports zero bytes from
 * Layer 1 and up: it may import only Layer 0 and itself.
 */
export const isAllowed = (from: Layer, to: Layer): boolean =>
    from === "4-sync" ? to === "0" || to === "4-sync" : rank(to) <= rank(from);

export interface LayerAssignment {
    readonly layerOf: ReadonlyMap<string, Layer>;
    /** Modules without exactly one layer, layers.json entries for no module, each a message. */
    readonly problems: ReadonlyArray<string>;
}

interface LayersFile {
    readonly layers: Readonly<Record<Layer, ReadonlyArray<string>>>;
    /** Why each module CS-0002's tables do not name sits in its layer. */
    readonly rationale: Readonly<Record<string, string>>;
}

const isStringArray = (value: unknown): value is ReadonlyArray<string> =>
    Array.isArray(value) && value.every(entry => typeof entry === "string");

const isLayersFile = (value: unknown): value is LayersFile =>
    typeof value === "object" &&
    value !== null &&
    "layers" in value &&
    typeof value.layers === "object" &&
    value.layers !== null &&
    Object.keys(value.layers).sort().join() === [...layerOrder].sort().join() &&
    Object.values(value.layers).every(isStringArray) &&
    "rationale" in value &&
    typeof value.rationale === "object" &&
    value.rationale !== null &&
    Object.values(value.rationale).every(entry => typeof entry === "string");

/** Reads layers.json and checks it assigns each of `modules` exactly one layer. */
export const loadLayers = (modules: ReadonlyArray<string>): LayerAssignment => {
    const file = join(layersDirectory, "layers.json");
    const contents: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (!isLayersFile(contents)) {
        throw new Error(`${file}: expected { layers: { ${layerOrder.join(", ")} }, rationale }`);
    }
    const layerOf = new Map<string, Layer>();
    const problems: Array<string> = [];
    for (const layer of layerOrder) {
        for (const module of contents.layers[layer]) {
            const other = layerOf.get(module);
            if (other === undefined) layerOf.set(module, layer);
            else problems.push(`layers.json assigns ${module} to both layer ${other} and ${layer}`);
        }
    }
    const existing = new Set(modules);
    for (const module of new Set([...layerOf.keys(), ...Object.keys(contents.rationale)])) {
        if (!existing.has(module))
            problems.push(`layers.json names ${module}, which does not exist`);
    }
    for (const module of modules) {
        if (!layerOf.has(module)) problems.push(`${module} has no layer in layers.json`);
    }
    return { layerOf, problems };
};
