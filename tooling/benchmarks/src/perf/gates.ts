/**
 * CS-0002's runtime performance gates, read from perf-gates.json: the target's mean over code
 * layouts (measure.ts) on every regression-gated case may exceed the baseline's by at most `maxRatio`, and each speedup with a
 * `minRatio` must hold within the target. A case too noisy to measure reliably is reported, not
 * gated.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { TargetName } from "../targets.ts";
import type { CaseMeasurement, Noise } from "./measure.ts";

import { benchmarksDirectory } from "../paths.ts";
import { benchmarkOf } from "./benchmarks.ts";

interface Speedup {
    /** The `<benchmark>/<case>` that should be faster. */
    readonly case: string;
    /** The `<benchmark>/<case>` it is compared with, within the same target. */
    readonly over: string;
    /** The least speedup the gated target must show; without it, the speedup is only reported. */
    readonly minRatio?: number;
}

export interface Gates {
    /** The target the gates hold for. */
    readonly target: TargetName;
    /** The target whose times regressions are measured against. */
    readonly baseline: TargetName;
    readonly noise: Noise;
    readonly regression: {
        /** The most the target's time may be, as a multiple of the baseline's. */
        readonly maxRatio: number;
        readonly benchmarks: ReadonlyArray<string>;
    };
    readonly speedups: ReadonlyArray<Speedup>;
    /** Benchmarks measured and reported without a regression gate. */
    readonly reported: ReadonlyArray<string>;
}

export type Verdict = "pass" | "fail" | "noisy" | "reported";

export interface CaseResult {
    readonly id: string;
    /** The gated target's time over the baseline's. */
    readonly ratio: number;
    readonly verdict: Verdict;
}

export interface SpeedupResult extends Speedup {
    /** Each target's `over` time divided by its `case` time. */
    readonly ratios: ReadonlyArray<{ readonly target: TargetName; readonly ratio: number }>;
    readonly verdict: Verdict;
}

export interface Evaluation {
    readonly cases: ReadonlyArray<CaseResult>;
    readonly speedups: ReadonlyArray<SpeedupResult>;
    /** Every gate that does not hold, and every benchmark or gate without its counterpart. */
    readonly violations: ReadonlyArray<string>;
    /** Cases whose samples varied too much in every attempt to be gated. */
    readonly noisy: ReadonlyArray<string>;
}

const isTargetName = (value: unknown): value is TargetName =>
    value === "effect" || value === "projection";

const isStrings = (value: unknown): value is ReadonlyArray<string> =>
    Array.isArray(value) && value.every(entry => typeof entry === "string");

const isNoise = (value: unknown): value is Noise =>
    typeof value === "object" &&
    value !== null &&
    "maxRsd" in value &&
    typeof value.maxRsd === "number" &&
    "retries" in value &&
    typeof value.retries === "number";

const isRegression = (value: unknown): value is Gates["regression"] =>
    typeof value === "object" &&
    value !== null &&
    "maxRatio" in value &&
    typeof value.maxRatio === "number" &&
    "benchmarks" in value &&
    isStrings(value.benchmarks);

const isSpeedup = (value: unknown): value is Speedup =>
    typeof value === "object" &&
    value !== null &&
    "case" in value &&
    typeof value.case === "string" &&
    "over" in value &&
    typeof value.over === "string" &&
    (!("minRatio" in value) || typeof value.minRatio === "number");

const isGates = (value: unknown): value is Gates =>
    typeof value === "object" &&
    value !== null &&
    "target" in value &&
    isTargetName(value.target) &&
    "baseline" in value &&
    isTargetName(value.baseline) &&
    "noise" in value &&
    isNoise(value.noise) &&
    "regression" in value &&
    isRegression(value.regression) &&
    "speedups" in value &&
    Array.isArray(value.speedups) &&
    value.speedups.every(isSpeedup) &&
    "reported" in value &&
    isStrings(value.reported);

export const loadGates = (): Gates => {
    const file = join(benchmarksDirectory, "perf-gates.json");
    const gates: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (!isGates(gates)) {
        throw new Error(
            `${file}: expected { target, baseline, noise: { maxRsd, retries }, regression: { maxRatio, benchmarks }, speedups: [{ case, over, minRatio? }], reported }`,
        );
    }
    return gates;
};

const time = (measurement: CaseMeasurement, target: TargetName): number =>
    measurement.targets.find(measured => measured.target === target)?.mean ?? Number.NaN;

const times = (ratio: number): string => `${ratio.toFixed(2)}×`;

const coverageViolations = (gates: Gates, benchmarks: ReadonlyArray<string>): Array<string> => {
    const gated = [...gates.regression.benchmarks, ...gates.reported];
    return [
        ...benchmarks
            .filter(name => !gated.includes(name))
            .map(name => `${name}: has no gate in perf-gates.json`),
        ...gated
            .filter(name => !benchmarks.includes(name))
            .map(name => `${name}: is gated in perf-gates.json but has no perf/${name}.ts`),
        ...gates.speedups
            .flatMap(speedup => [speedup.case, speedup.over])
            .filter(id => !benchmarks.includes(benchmarkOf(id)))
            .map(id => `${id}: a speedup in perf-gates.json names a missing benchmark`),
    ];
};

const caseResult = (gates: Gates, measurement: CaseMeasurement): CaseResult => {
    const ratio = time(measurement, gates.target) / time(measurement, gates.baseline);
    const gated = gates.regression.benchmarks.includes(benchmarkOf(measurement.id));
    const verdict: Verdict = !gated
        ? "reported"
        : measurement.noisy
          ? "noisy"
          : ratio > gates.regression.maxRatio
            ? "fail"
            : "pass";
    return { id: measurement.id, ratio, verdict };
};

const speedupResult = (
    gates: Gates,
    speedup: Speedup,
    fast: CaseMeasurement,
    slow: CaseMeasurement,
): SpeedupResult => {
    const ratios = fast.targets.map(({ target }) => ({
        target,
        ratio: time(slow, target) / time(fast, target),
    }));
    const ratio = ratios.find(measured => measured.target === gates.target)?.ratio ?? Number.NaN;
    const verdict: Verdict =
        speedup.minRatio === undefined
            ? "reported"
            : fast.noisy || slow.noisy
              ? "noisy"
              : ratio >= speedup.minRatio
                ? "pass"
                : "fail";
    return { ...speedup, ratios, verdict };
};

/**
 * Applies the gates to the measured cases. `benchmarks` names every benchmark that exists; with
 * `complete`, every one of them was measured, so a speedup whose cases are missing is a violation
 * rather than filtered out.
 */
export const evaluate = (
    gates: Gates,
    measurements: ReadonlyArray<CaseMeasurement>,
    benchmarks: ReadonlyArray<string>,
    complete: boolean,
): Evaluation => {
    const byId = new Map(measurements.map(measurement => [measurement.id, measurement]));
    const cases = measurements.map(measurement => caseResult(gates, measurement));
    const speedups: Array<SpeedupResult> = [];
    const violations = coverageViolations(gates, benchmarks);
    for (const speedup of gates.speedups) {
        const fast = byId.get(speedup.case);
        const slow = byId.get(speedup.over);
        if (fast !== undefined && slow !== undefined) {
            speedups.push(speedupResult(gates, speedup, fast, slow));
        } else if (complete) {
            violations.push(`${speedup.case} over ${speedup.over}: a case was not measured`);
        }
    }
    const { maxRatio } = gates.regression;
    for (const result of cases.filter(result => result.verdict === "fail")) {
        violations.push(
            `${result.id}: ${gates.target}'s time is ${times(result.ratio)} ${gates.baseline}'s, above ${times(maxRatio)}`,
        );
    }
    for (const result of speedups.filter(result => result.verdict === "fail")) {
        const ratio = result.ratios.find(measured => measured.target === gates.target)?.ratio;
        violations.push(
            `${result.case}: ${gates.target} is ${times(ratio ?? Number.NaN)} as fast as ${result.over}, below ${times(result.minRatio ?? Number.NaN)}`,
        );
    }
    const noisy = measurements
        .filter(measurement => measurement.noisy)
        .map(measurement => {
            const worst = Math.max(...measurement.targets.map(measured => measured.rsd));
            return `${measurement.id}: RSD ${(worst * 100).toFixed(1)}% above ${(gates.noise.maxRsd * 100).toFixed(1)}% in ${measurement.attempts} attempts`;
        });
    return { cases, speedups, violations, noisy };
};
