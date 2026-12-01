/**
 * ledger.json: every known difference, by kind, keyed `module` (the whole module is on one side
 * only) or `module#export`, each mapped to the reason CS-0002 gives for it. In a key, `*` matches
 * any run of characters except `/`, and `**` any run at all.
 *
 * A difference is ledgered by the first entry of its kind that matches it. An entry that ledgers
 * no difference is stale: the ledger must name only differences that exist.
 */
import { readFileSync } from "node:fs";

import { differenceKinds, type Difference, type DifferenceKind } from "./compare.ts";

export interface LedgerEntry {
    readonly kind: DifferenceKind;
    readonly key: string;
    readonly reason: string;
    readonly module: RegExp;
    readonly export: RegExp | undefined;
}

export interface LedgeredDifference extends Difference {
    readonly ledger: { readonly key: string; readonly reason: string } | null;
}

/** A reason cites CS-0002 itself or one of its ledger IDs. */
const citation = /CS-0002|DEV-\d{3}|PORT-\d{3}/;

const patternOf = (glob: string): RegExp => {
    const escape = (text: string): string => text.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
    const segments = glob.split("**").map(part => part.split("*").map(escape).join("[^/]*"));
    return new RegExp(`^${segments.join(".*")}$`);
};

/** ledger.json's shape; each reason is checked as it is read. */
type LedgerFile = Readonly<Record<string, Readonly<Record<string, unknown>>>>;

export const loadLedger = (file: string): Array<LedgerEntry> => {
    const ledger = JSON.parse(readFileSync(file, "utf8")) as LedgerFile;
    return Object.entries(ledger).flatMap(([kind, entries]) => {
        if (!differenceKinds.some(known => known === kind)) {
            throw new Error(`${file}: unknown difference kind "${kind}"`);
        }
        return Object.entries(entries).map(([key, reason]): LedgerEntry => {
            if (typeof reason !== "string" || !citation.test(reason)) {
                throw new Error(`${file}: "${kind}" › "${key}" needs a reason citing CS-0002`);
            }
            const [module = "", name] = key.split("#", 2);
            return {
                kind: kind as DifferenceKind,
                key,
                reason,
                module: patternOf(module),
                export: name === undefined ? undefined : patternOf(name),
            };
        });
    });
};

const ledgers = (entry: LedgerEntry, difference: Difference): boolean =>
    entry.kind === difference.kind &&
    entry.module.test(difference.module) &&
    (difference.export === null
        ? entry.export === undefined
        : entry.export !== undefined && entry.export.test(difference.export));

export const applyLedger = (
    entries: ReadonlyArray<LedgerEntry>,
    differences: ReadonlyArray<Difference>,
): { differences: Array<LedgeredDifference>; stale: Array<LedgerEntry> } => {
    const used = new Set<LedgerEntry>();
    const ledgered = differences.map(difference => {
        const entry = entries.find(candidate => ledgers(candidate, difference));
        if (entry === undefined) return { ...difference, ledger: null };
        used.add(entry);
        return { ...difference, ledger: { key: entry.key, reason: entry.reason } };
    });
    return { differences: ledgered, stale: entries.filter(entry => !used.has(entry)) };
};
