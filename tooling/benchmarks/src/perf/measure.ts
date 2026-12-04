/**
 * Serial repeats of one case: each repeat starts a fresh Node process per target, which warms up
 * and then takes its samples. Each repeat swaps which target runs first (A B, B A, A B, …), so drift
 * in the machine's speed falls on both alike, and runs both in a code layout of its own
 * (`layout.ts`), so neither target's single build decides how its code lands in memory. A case
 * whose repeats disagree too much is measured again.
 */
import type { TargetName } from "../targets.ts";

import { type Benchmark, caseId, sampleCase } from "./benchmarks.ts";
import { percentile, relativeStandardDeviation } from "./statistics.ts";

export interface Method {
    /** Fresh processes per target, each in a code layout of its own. */
    readonly repeats: number;
    /** Samples each process takes and discards before measuring. */
    readonly warmupSamples: number;
    /** Samples each process measures. */
    readonly samples: number;
}

export interface Noise {
    /** The highest relative standard deviation of a target's repeat medians a gated case may have. */
    readonly maxRsd: number;
    /** How many more times a case above it is measured before it is reported as noisy. */
    readonly retries: number;
}

/** One target's measurement of a case; times are nanoseconds per operation. */
export interface TargetMeasurement {
    readonly target: TargetName;
    /**
     * The mean of the repeats' medians, one per code layout: the time the gates compare, which no
     * single layout decides.
     */
    readonly mean: number;
    /** The 95th percentile of every sample: collection pauses and other stalls show here. */
    readonly p95: number;
    /**
     * The relative standard deviation of the repeats' medians: how far one fresh process in one code
     * layout can be trusted. Variation within a process is left to `p95`.
     */
    readonly rsd: number;
    readonly repeatMedians: ReadonlyArray<number>;
    /** Every sample, repeat after repeat. */
    readonly samples: ReadonlyArray<number>;
}

export interface CaseMeasurement {
    /** `<benchmark>/<case>`. */
    readonly id: string;
    readonly attempts: number;
    /** Whether every attempt's RSD exceeded `maxRsd` for some target. */
    readonly noisy: boolean;
    readonly targets: ReadonlyArray<TargetMeasurement>;
}

const summarize = (
    target: TargetName,
    repeats: ReadonlyArray<ReadonlyArray<number>>,
): TargetMeasurement => {
    const samples = repeats.flat();
    const repeatMedians = repeats.map(repeat => percentile(repeat, 0.5));
    return {
        target,
        mean: repeatMedians.reduce((sum, median) => sum + median, 0) / repeatMedians.length,
        p95: percentile(samples, 0.95),
        rsd: relativeStandardDeviation(repeatMedians),
        repeatMedians,
        samples,
    };
};

const worstRsd = (targets: ReadonlyArray<TargetMeasurement>): number =>
    Math.max(...targets.map(target => target.rsd));

const attempt = (
    benchmark: Benchmark,
    name: string,
    method: Method,
): ReadonlyArray<TargetMeasurement> => {
    const repeats = new Map<TargetName, Array<ReadonlyArray<number>>>(
        benchmark.bundles.map(bundle => [bundle.target, []]),
    );
    for (let repeat = 0; repeat < method.repeats; repeat++) {
        const order = repeat % 2 === 0 ? benchmark.bundles : benchmark.bundles.toReversed();
        for (const bundle of order) {
            const samples = sampleCase(bundle, repeat, name, method.warmupSamples, method.samples);
            repeats.get(bundle.target)?.push(samples);
        }
    }
    return [...repeats].map(([target, measured]) => summarize(target, measured));
};

/** Measures a case, retrying while it is noisy, and keeps its least noisy attempt. */
export const measureCase = (
    benchmark: Benchmark,
    name: string,
    method: Method,
    noise: Noise,
): CaseMeasurement => {
    let best = attempt(benchmark, name, method);
    let attempts = 1;
    while (worstRsd(best) > noise.maxRsd && attempts <= noise.retries) {
        const next = attempt(benchmark, name, method);
        attempts++;
        if (worstRsd(next) < worstRsd(best)) best = next;
    }
    return {
        id: caseId(benchmark.name, name),
        attempts,
        noisy: worstRsd(best) > noise.maxRsd,
        targets: best,
    };
};
