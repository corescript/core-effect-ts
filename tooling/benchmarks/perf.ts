/**
 * Runs every `perf/<name>.ts` benchmark against `effect@4.2.0` and `@corescript/std` in fresh Node
 * processes, serially, and prints each case's mean over code layouts, p95 and RSD per operation with the gate
 * perf-gates.json sets for it. `out/perf.json` holds every sample and the environment. With
 * `--check`, every gate that does not hold fails the run. `BENCH_FILTER=<name>[,<name>…]` measures
 * only the named benchmarks or `<benchmark>/<case>`s.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { outDirectory, perfOutDirectory } from "./src/paths.ts";
import {
    benchmarkNames,
    benchmarkOf,
    caseId,
    type Benchmark,
    prepareBenchmark,
} from "./src/perf/benchmarks.ts";
import { environment } from "./src/perf/environment.ts";
import { evaluate, loadGates } from "./src/perf/gates.ts";
import { type CaseMeasurement, measureCase, type Method } from "./src/perf/measure.ts";
import { markdownReport } from "./src/perf/report.ts";
import { pipeline } from "./src/report.ts";

const method: Method = { repeats: 10, warmupSamples: 5, samples: 10 };

const check = process.argv.includes("--check");
const filter = (process.env["BENCH_FILTER"] ?? "")
    .split(",")
    .map(entry => entry.trim())
    .filter(entry => entry.length > 0);

const names = benchmarkNames();
const unknown = filter.filter(entry => !names.includes(benchmarkOf(entry)));
if (unknown.length > 0) {
    throw new Error(
        `BENCH_FILTER names no benchmark: ${unknown.join(", ")} (of ${names.join(", ")})`,
    );
}
// An entry names a benchmark or one of its cases.
const caseSelected = (id: string): boolean =>
    filter.length === 0 || filter.some(entry => entry === id || entry === benchmarkOf(id));
const benchmarkSelected = (name: string): boolean =>
    filter.length === 0 || filter.some(entry => benchmarkOf(entry) === name);

const message = (error: unknown): string =>
    error instanceof Error ? error.message : String(error);

const progress = (measurement: CaseMeasurement): string => {
    const means = measurement.targets.map(
        measured => `${measured.target} ${measured.mean.toFixed(1)} ns/op`,
    );
    return `${measurement.id}: ${means.join(", ")}${measurement.noisy ? " (noisy)" : ""}`;
};

rmSync(perfOutDirectory, { recursive: true, force: true });
mkdirSync(perfOutDirectory, { recursive: true });

const gates = loadGates();
const started = performance.now();
const measurements: Array<CaseMeasurement> = [];
const failures: Array<string> = [];
for (const name of names.filter(benchmarkSelected)) {
    let benchmark: Benchmark;
    try {
        benchmark = await prepareBenchmark(name, method.repeats);
    } catch (error) {
        failures.push(`${name}: ${message(error)}`);
        continue;
    }
    for (const caseName of benchmark.cases) {
        const id = caseId(name, caseName);
        if (!caseSelected(id)) continue;
        try {
            const measurement = measureCase(benchmark, caseName, method, gates.noise);
            measurements.push(measurement);
            console.error(progress(measurement));
        } catch (error) {
            failures.push(`${id}: ${message(error)}`);
        }
    }
}
for (const entry of filter) {
    const matched = measurements.some(m => m.id === entry || benchmarkOf(m.id) === entry);
    if (!matched) failures.push(`BENCH_FILTER entry ${entry} matched no measured case`);
}

const evaluation = evaluate(gates, measurements, names, filter.length === 0);
const run = environment();
const report = {
    environment: run,
    pipeline: pipeline(),
    method,
    gates,
    filter,
    seconds: Math.round((performance.now() - started) / 1000),
    measurements,
    evaluation,
    failures,
};
const reportFile = join(outDirectory, "perf.json");
writeFileSync(reportFile, `${JSON.stringify(report, null, 4)}\n`);

console.log(markdownReport(run, gates, measurements, evaluation));
console.log(`\n${report.seconds} s; every sample: ${reportFile}`);

if (evaluation.noisy.length > 0) {
    console.error(
        `\n${evaluation.noisy.length} cases too noisy to gate:\n${evaluation.noisy.map(n => `- ${n}`).join("\n")}`,
    );
}
if (failures.length > 0) {
    console.error(
        `\n${failures.length} benchmark runs failed:\n${failures.map(f => `- ${f}`).join("\n")}`,
    );
    process.exitCode = 1;
}
if (check) {
    const { violations } = evaluation;
    if (violations.length > 0) {
        console.error(
            `\n${violations.length} gate violations:\n${violations.map(v => `- ${v}`).join("\n")}`,
        );
        process.exitCode = 1;
    } else if (failures.length === 0) {
        console.log("\nEvery gate in perf-gates.json holds for every case measured without noise.");
    }
}
