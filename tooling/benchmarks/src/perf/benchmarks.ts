/**
 * The `perf/<name>.ts` programs, each bundled once per target with the size fixtures' pipeline
 * (without terser) and written once per code layout, and the requests the runner sends a bundle's
 * harness.
 */
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

import type { Request, Response } from "../../perf/shared/harness.ts";
import type { Target, TargetName } from "../targets.ts";

import { aheadOfTimeSchemas } from "../aot.ts";
import { bundle } from "../bundle.ts";
import { runModule } from "../node.ts";
import { perfDirectory, perfOutDirectory } from "../paths.ts";
import { targets } from "../targets.ts";
import { layoutPrefix } from "./layout.ts";

export interface Bundle {
    readonly target: TargetName;
    /** The bundle as built, with its source map. */
    readonly file: string;
    /** The bundle behind repeat `i`'s block of never-called functions, at index `i`. */
    readonly layouts: ReadonlyArray<string>;
}

export interface Benchmark {
    readonly name: string;
    /** One per target, in the order of `targets`. */
    readonly bundles: ReadonlyArray<Bundle>;
    /** Its cases' names, which each bundle has run once and checked. */
    readonly cases: ReadonlyArray<string>;
}

/** Every `perf/*.ts` program's name; modules they share live in `perf/shared/`. */
export const benchmarkNames = (): ReadonlyArray<string> =>
    readdirSync(perfDirectory)
        .filter(name => name.endsWith(".ts") && !name.endsWith(".d.ts"))
        .map(name => basename(name, ".ts"))
        .toSorted();

/** A case's id, `<benchmark>/<case>`, by which BENCH_FILTER and perf-gates.json name it. */
export const caseId = (benchmark: string, name: string): string => `${benchmark}/${name}`;

/** The benchmark a case id (or a bare benchmark name) belongs to. */
export const benchmarkOf = (id: string): string => id.split("/", 1)[0] ?? id;

// The harness prints exactly one `Response` as JSON.
const ask = (file: string, request: Request): Response =>
    JSON.parse(runModule(file, [JSON.stringify(request)]));

const unexpected = (file: string, request: Request, response: Response): Error =>
    new Error(`${file} answered a ${request.kind} request with ${response.kind}`);

const bundleFor = async (name: string, target: Target, layouts: number): Promise<Bundle> => {
    const perfTarget = { ...target, outDirectory: join(perfOutDirectory, target.name) };
    mkdirSync(perfTarget.outDirectory, { recursive: true });
    const chunk = await bundle(join(perfDirectory, `${name}.ts`), perfTarget, [
        aheadOfTimeSchemas(perfTarget),
    ]);
    const file = join(perfTarget.outDirectory, `${name}.js`);
    writeFileSync(file, chunk.code);
    if (chunk.map !== null) writeFileSync(`${file}.map`, chunk.map.toString());
    const layoutFiles = Array.from({ length: layouts }, (_, repeat) => {
        const layoutFile = join(perfTarget.outDirectory, `${name}.layout-${repeat}.js`);
        writeFileSync(layoutFile, layoutPrefix(repeat) + chunk.code);
        return layoutFile;
    });
    return { target: target.name, file, layouts: layoutFiles };
};

const listCases = (bundle: Bundle): ReadonlyArray<string> => {
    const request: Request = { kind: "list" };
    const response = ask(bundle.file, request);
    if (response.kind !== "list") throw unexpected(bundle.file, request, response);
    return response.cases;
};

/**
 * Bundles a benchmark for every target, in `layouts` code layouts each, then runs each bundle's
 * cases once and checks them.
 */
export const prepareBenchmark = async (name: string, layouts: number): Promise<Benchmark> => {
    const bundles: Array<Bundle> = [];
    for (const target of targets) bundles.push(await bundleFor(name, target, layouts));
    const [first, ...rest] = bundles.map(listCases);
    const cases = first ?? [];
    for (const other of rest) {
        if (JSON.stringify(other) !== JSON.stringify(cases)) {
            throw new Error(
                `its targets list different cases: ${JSON.stringify([first, ...rest])}`,
            );
        }
    }
    return { name, bundles, cases };
};

/** One fresh process's samples of a case in one code layout, in nanoseconds per operation. */
export const sampleCase = (
    bundle: Bundle,
    layout: number,
    name: string,
    warmupSamples: number,
    samples: number,
): ReadonlyArray<number> => {
    const file = bundle.layouts[layout];
    if (file === undefined) throw new Error(`${bundle.file} has no code layout ${layout}`);
    const request: Request = { kind: "measure", case: name, warmupSamples, samples };
    const response = ask(file, request);
    if (response.kind !== "measure") throw unexpected(file, request, response);
    return response.nanosecondsPerOperation;
};
