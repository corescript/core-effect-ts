import type { TargetName } from "../targets.ts";
import type { Environment } from "./environment.ts";
import type { Evaluation, Gates, Verdict } from "./gates.ts";
import type { CaseMeasurement } from "./measure.ts";

const duration = (nanoseconds: number): string => {
    if (nanoseconds >= 1e6) return `${(nanoseconds / 1e6).toFixed(2)} ms`;
    if (nanoseconds >= 1e3) return `${(nanoseconds / 1e3).toFixed(2)} µs`;
    return `${nanoseconds.toFixed(1)} ns`;
};

const percent = (fraction: number): string => `${(fraction * 100).toFixed(1)}%`;

const times = (ratio: number): string => `${ratio.toFixed(2)}×`;

const gateCell = (verdict: Verdict, holds: string, breaks: string): string => {
    if (verdict === "pass") return `pass (${holds})`;
    if (verdict === "fail") return `**FAIL** (${breaks})`;
    return verdict;
};

const table = (header: ReadonlyArray<string>, rows: ReadonlyArray<ReadonlyArray<string>>) =>
    [header, header.map(() => "---"), ...rows].map(row => `| ${row.join(" | ")} |`).join("\n");

/** One row per case: each target's mean over layouts and p95 per operation and its RSD, then the gate. */
const caseTable = (
    gates: Gates,
    measurements: ReadonlyArray<CaseMeasurement>,
    evaluation: Evaluation,
): string => {
    const columns: ReadonlyArray<TargetName> = [gates.baseline, gates.target];
    const { maxRatio } = gates.regression;
    const rows = measurements.map(measurement => {
        const result = evaluation.cases.find(candidate => candidate.id === measurement.id);
        const perTarget = columns.flatMap(name => {
            const measured = measurement.targets.find(candidate => candidate.target === name);
            if (measured === undefined) return ["", "", ""];
            return [duration(measured.mean), duration(measured.p95), percent(measured.rsd)];
        });
        return [
            measurement.id,
            ...perTarget,
            result === undefined ? "" : times(result.ratio),
            result === undefined
                ? ""
                : gateCell(result.verdict, `≤ ${times(maxRatio)}`, `> ${times(maxRatio)}`),
        ];
    });
    const header = [
        "Case",
        ...columns.flatMap(name => [`${name} mean`, "p95", "RSD"]),
        `${gates.target} / ${gates.baseline}`,
        "Gate",
    ];
    return table(header, rows);
};

/** One row per speedup: how many times faster `case` is than `over` within each target. */
const speedupTable = (gates: Gates, evaluation: Evaluation): string => {
    const columns: ReadonlyArray<TargetName> = [gates.baseline, gates.target];
    const rows = evaluation.speedups.map(speedup => {
        const limit = times(speedup.minRatio ?? Number.NaN);
        return [
            `${speedup.case} over ${speedup.over}`,
            ...columns.map(name => {
                const measured = speedup.ratios.find(candidate => candidate.target === name);
                return measured === undefined ? "" : times(measured.ratio);
            }),
            gateCell(speedup.verdict, `${gates.target} ≥ ${limit}`, `${gates.target} < ${limit}`),
        ];
    });
    return table(["Speedup", ...columns, "Gate"], rows);
};

const describe = (environment: Environment): string => {
    const commit = `${environment.commit.slice(0, 12)}${environment.dirty ? " (uncommitted changes)" : ""}`;
    return `Node ${environment.node} on ${environment.cpu} (${environment.cores} cores, ${environment.os}), commit ${commit}`;
};

/** The environment line, the per-case table and, when any speedup was measured, its table. */
export const markdownReport = (
    environment: Environment,
    gates: Gates,
    measurements: ReadonlyArray<CaseMeasurement>,
    evaluation: Evaluation,
): string => {
    const sections = [describe(environment), caseTable(gates, measurements, evaluation)];
    if (evaluation.speedups.length > 0) sections.push(speedupTable(gates, evaluation));
    return sections.join("\n\n");
};
