// An ESM consumer of the packed tarball. `mise run std:consumer` type-checks it against the
// published declarations and runs it under Node.
import { Function as Fn, flow, pipe } from "@corescript/std";
import { dual } from "@corescript/std/Function";

function expectEqual(actual: unknown, expected: unknown, what: string): void {
    if (actual !== expected) {
        throw new Error(`${what}: expected ${String(expected)}, received ${String(actual)}`);
    }
}

const increment = (n: number): number => n + 1;
const double = (n: number): number => n * 2;

expectEqual(pipe(1, increment, double), 4, "pipe");
expectEqual(flow(increment, double)(1), 4, "flow");
expectEqual(Fn.identity("same"), "same", "Function.identity from the barrel");

const add: {
    (that: number): (self: number) => number;
    (self: number, that: number): number;
} = dual(2, (self: number, that: number): number => self + that);
expectEqual(add(1, 2), 3, "dual, data-first");
expectEqual(pipe(1, add(2)), 3, "dual, data-last");

// Never called: these lines prove the declarations are precise and the exports map is closed.
export async function publishedContract(): Promise<void> {
    // @ts-expect-error pipe's second argument must accept the first.
    pipe("text", increment);
    // @ts-expect-error internal modules are not exported.
    await import("@corescript/std/internal/effect");
}
