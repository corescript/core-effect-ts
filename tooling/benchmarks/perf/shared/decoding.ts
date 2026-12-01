/** The cases both Schema benchmarks measure, given the decoder under test. */
import type { Case } from "./harness.ts";

import { inputCount, invalidInputs, linesDecoded, validInputs } from "./order.ts";

interface DecodedOrder {
    readonly lines: ReadonlyArray<unknown>;
}

/** How many inputs one sample decodes; each benchmark sizes its samples to its decoder's speed. */
interface Decodes {
    readonly valid: number;
    readonly invalid: number;
}

export const decodingCases = (
    decode: (input: unknown) => DecodedOrder,
    decodes: Decodes,
): ReadonlyArray<Case> => [
    {
        name: "valid",
        operations: decodes.valid,
        run: () => {
            let lines = 0;
            for (let index = 0; index < decodes.valid; index++) {
                lines += decode(validInputs[index % inputCount]).lines.length;
            }
            return lines;
        },
        expected: linesDecoded(decodes.valid),
    },
    {
        name: "invalid",
        operations: decodes.invalid,
        run: () => {
            let rejected = 0;
            for (let index = 0; index < decodes.invalid; index++) {
                try {
                    decode(invalidInputs[index % inputCount]);
                } catch {
                    rejected++;
                }
            }
            return rejected;
        },
        expected: decodes.invalid,
    },
];
