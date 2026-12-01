/**
 * Every difference between the two public surfaces: a module or export on one side only, or an
 * export whose canonical declaration differs.
 */
import type { Surface } from "./surface.ts";

export const differenceKinds = [
    "missing-in-projection",
    "extra-in-projection",
    "signature-changed",
] as const;

export type DifferenceKind = (typeof differenceKinds)[number];

export interface Difference {
    readonly module: string;
    /** Null when the whole module is on one side only. */
    readonly export: string | null;
    readonly kind: DifferenceKind;
    readonly upstream: string | null;
    readonly projection: string | null;
}

export interface ModuleComparison {
    readonly module: string;
    /** A package entry point that only re-exports modules (`index`, `schema/index`). */
    readonly barrel: boolean;
    readonly presence: "both" | "upstream" | "projection";
    readonly differences: ReadonlyArray<Difference>;
}

const compareExports = (
    upstream: Surface,
    projection: Surface,
    module: string,
): Array<Difference> => {
    const upstreamEntries = upstream.entries(module);
    const projectionEntries = projection.entries(module);
    const names = [...new Set([...upstreamEntries.keys(), ...projectionEntries.keys()])].sort();
    return names.flatMap((name): Array<Difference> => {
        const before = upstreamEntries.get(name);
        const after = projectionEntries.get(name);
        if (before !== undefined && after !== undefined && before.canonical === after.canonical) {
            return [];
        }
        const kind =
            after === undefined
                ? "missing-in-projection"
                : before === undefined
                  ? "extra-in-projection"
                  : "signature-changed";
        const upstreamText = before?.text ?? null;
        const projectionText = after?.text ?? null;
        return [{ module, export: name, kind, upstream: upstreamText, projection: projectionText }];
    });
};

export const compareSurfaces = (
    upstream: Surface,
    projection: Surface,
): Array<ModuleComparison> => {
    const modules = [...new Set([...upstream.publicModules, ...projection.publicModules])].sort();
    return modules.map(module => {
        const barrel = module === "index" || module.endsWith("/index");
        const inUpstream = upstream.isPublic(module);
        if (inUpstream && projection.isPublic(module)) {
            const differences = compareExports(upstream, projection, module);
            return { module, barrel, presence: "both", differences };
        }
        const kind: DifferenceKind = inUpstream ? "missing-in-projection" : "extra-in-projection";
        const difference = { module, export: null, kind, upstream: null, projection: null };
        return {
            module,
            barrel,
            presence: inUpstream ? "upstream" : "projection",
            differences: [difference],
        };
    });
};
