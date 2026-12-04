/**
 * The measuring loop bundled into every benchmark. The runner (src/perf/) starts a fresh Node
 * process per case, target and repeat, passing a `Request` as JSON in its first argument, and the
 * process prints one `Response` as JSON.
 */

/** One measured path of a benchmark. */
export interface Case {
    readonly name: string;
    /** The operations one call to `run` performs; samples are nanoseconds per operation. */
    readonly operations: number;
    /** Performs one sample's operations and returns (or resolves to) a value that proves they ran. */
    readonly run: () => unknown;
    /** What every call to `run` must produce, compared as JSON. */
    readonly expected: unknown;
}

export type Request =
    | { readonly kind: "list" }
    | {
          readonly kind: "measure";
          readonly case: string;
          readonly warmupSamples: number;
          readonly samples: number;
      };

export type Response =
    | { readonly kind: "list"; readonly cases: ReadonlyArray<string> }
    | { readonly kind: "measure"; readonly nanosecondsPerOperation: ReadonlyArray<number> };

const verify = (benchmarkCase: Case, value: unknown): void => {
    const actual = JSON.stringify(value);
    const expected = JSON.stringify(benchmarkCase.expected);
    if (actual !== expected) {
        throw new Error(`${benchmarkCase.name} produced ${actual}, expected ${expected}`);
    }
};

// Samples are not preceded by a forced full collection: one resets V8's inline caches and
// doubled HashMap lookup times. Each sample pays for its own garbage, as a consumer's code does.
const sample = async (benchmarkCase: Case): Promise<number> => {
    const start = performance.now();
    const result = benchmarkCase.run();
    const value = result instanceof Promise ? await result : result;
    const elapsed = performance.now() - start;
    verify(benchmarkCase, value);
    return (elapsed * 1e6) / benchmarkCase.operations;
};

const measure = async (
    benchmarkCase: Case,
    warmupSamples: number,
    samples: number,
): Promise<Array<number>> => {
    for (let index = 0; index < warmupSamples; index++) await sample(benchmarkCase);
    const measured: Array<number> = [];
    for (let index = 0; index < samples; index++) measured.push(await sample(benchmarkCase));
    return measured;
};

const respond = async (cases: ReadonlyArray<Case>, request: Request): Promise<Response> => {
    if (request.kind === "list") {
        for (const benchmarkCase of cases) verify(benchmarkCase, await benchmarkCase.run());
        return { kind: "list", cases: cases.map(benchmarkCase => benchmarkCase.name) };
    }
    const benchmarkCase = cases.find(candidate => candidate.name === request.case);
    if (benchmarkCase === undefined) throw new Error(`no case named ${request.case}`);
    const nanosecondsPerOperation = await measure(
        benchmarkCase,
        request.warmupSamples,
        request.samples,
    );
    return { kind: "measure", nanosecondsPerOperation };
};

/** Answers the runner's request for this benchmark's cases. */
export const benchmark = async (cases: ReadonlyArray<Case>): Promise<void> => {
    const request: Request = JSON.parse(process.argv[2] ?? '{"kind":"list"}');
    process.stdout.write(JSON.stringify(await respond(cases, request)));
};
