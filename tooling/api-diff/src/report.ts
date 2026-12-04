import type { LedgerEntry, LedgeredDifference } from "./ledger.ts";

/** The Markdown summary printed after a comparison. */
import { differenceKinds, type ModuleComparison } from "./compare.ts";

export interface Comparison {
    readonly upstreamLabel: string;
    readonly projectionLabel: string;
    readonly modules: ReadonlyArray<ModuleComparison>;
    readonly differences: ReadonlyArray<LedgeredDifference>;
    readonly stale: ReadonlyArray<LedgerEntry>;
}

/** Columns of numbers are right-aligned. */
const table = (header: ReadonlyArray<string>, rows: ReadonlyArray<ReadonlyArray<unknown>>) =>
    [
        `| ${header.join(" | ")} |`,
        `| ${header.map((_, column) => (typeof rows[0]?.[column] === "number" ? "---:" : "---")).join(" | ")} |`,
        ...rows.map(row => `| ${row.join(" | ")} |`),
    ].join("\n");

const code = (text: string | null): string => (text === null ? "(module)" : `\`${text}\``);

const moduleTable = (comparison: Comparison, unledgeredModules: ReadonlySet<string>): string => {
    const { modules, upstreamLabel, projectionLabel } = comparison;
    const count = (predicate: (module: ModuleComparison) => boolean) => {
        const matching = modules.filter(predicate);
        return [
            matching.filter(module => !module.barrel).length,
            matching.filter(module => module.barrel).length,
        ];
    };
    const compared = (module: ModuleComparison) => module.presence === "both";
    const differing = (module: ModuleComparison) =>
        compared(module) && module.differences.length > 0;
    return table(
        ["Public modules", "Modules", "Barrels"],
        [
            [`In ${upstreamLabel}`, ...count(module => module.presence !== "projection")],
            [`In ${projectionLabel}`, ...count(module => module.presence !== "upstream")],
            ["Compared (in both)", ...count(compared)],
            ["Identical", ...count(module => compared(module) && module.differences.length === 0)],
            [
                "Differing, every difference ledgered",
                ...count(module => differing(module) && !unledgeredModules.has(module.module)),
            ],
            [
                "Differing, with unledgered differences",
                ...count(module => differing(module) && unledgeredModules.has(module.module)),
            ],
            [`Only in ${upstreamLabel}`, ...count(module => module.presence === "upstream")],
            [`Only in ${projectionLabel}`, ...count(module => module.presence === "projection")],
        ],
    );
};

const differenceTable = (differences: ReadonlyArray<LedgeredDifference>): string => {
    const rows = differenceKinds.map(kind => {
        const ofKind = differences.filter(difference => difference.kind === kind);
        const ledgered = ofKind.filter(difference => difference.ledger !== null).length;
        return [`\`${kind}\``, ledgered, ofKind.length - ledgered];
    });
    const ledgered = differences.filter(difference => difference.ledger !== null).length;
    rows.push(["Total", ledgered, differences.length - ledgered]);
    return table(["Differences", "Ledgered", "Unledgered"], rows);
};

const reasonTable = (differences: ReadonlyArray<LedgeredDifference>): string => {
    const byReason = new Map<string, number>();
    for (const { ledger } of differences) {
        if (ledger !== null) byReason.set(ledger.reason, (byReason.get(ledger.reason) ?? 0) + 1);
    }
    const rows = [...byReason]
        .sort(([, a], [, b]) => b - a)
        .map(([reason, count]) => [reason, count]);
    return table(["Ledgered reason", "Differences"], rows);
};

export const markdownSummary = (comparison: Comparison): string => {
    const unledgered = comparison.differences.filter(difference => difference.ledger === null);
    const unledgeredModules = new Set(unledgered.map(difference => difference.module));
    const sections = [
        `## API surface: ${comparison.projectionLabel} against ${comparison.upstreamLabel}`,
        moduleTable(comparison, unledgeredModules),
        differenceTable(comparison.differences),
        reasonTable(comparison.differences),
    ];
    if (unledgered.length > 0) {
        sections.push(
            `### Unledgered differences (${unledgered.length})`,
            table(
                ["Module", "Export", "Kind"],
                unledgered.map(({ module, export: name, kind }) => [
                    `\`${module}\``,
                    code(name),
                    kind,
                ]),
            ),
        );
    }
    if (comparison.stale.length > 0) {
        sections.push(
            `### Stale ledger entries (${comparison.stale.length})`,
            comparison.stale
                .map(entry => `- \`${entry.kind}\` › \`${entry.key}\` matches no difference.`)
                .join("\n"),
        );
    }
    return sections.join("\n\n");
};
