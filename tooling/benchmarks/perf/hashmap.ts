/**
 * Persistent HashMap updates and lookups on a map of 10,000 string keys. An operation is one call;
 * a sample repeats a pass over every key.
 */
import { HashMap, Option } from "effect";

import { benchmark } from "./shared/harness.ts";

const size = 10_000;
// Lookups are cheaper, so their samples pass over the keys more often.
const updatePasses = 10;
const lookupPasses = 50;
const keys = Array.from({ length: size }, (_, index) => `key-${index}`);

let full = HashMap.empty<string, number>();
for (const [index, key] of keys.entries()) full = HashMap.set(full, key, index);

await benchmark([
    {
        name: "insert",
        operations: updatePasses * size,
        run: () => {
            let entries = 0;
            for (let pass = 0; pass < updatePasses; pass++) {
                let map = HashMap.empty<string, number>();
                for (const [index, key] of keys.entries()) map = HashMap.set(map, key, index);
                entries += HashMap.size(map);
            }
            return entries;
        },
        expected: updatePasses * size,
    },
    {
        name: "lookup",
        operations: lookupPasses * size,
        run: () => {
            let sum = 0;
            for (let pass = 0; pass < lookupPasses; pass++) {
                for (const key of keys) sum += Option.getOrElse(HashMap.get(full, key), () => -1);
            }
            return sum;
        },
        expected: (lookupPasses * size * (size - 1)) / 2,
    },
    {
        name: "remove",
        operations: updatePasses * size,
        run: () => {
            let entries = 0;
            for (let pass = 0; pass < updatePasses; pass++) {
                let map = full;
                for (const key of keys) map = HashMap.remove(map, key);
                entries += HashMap.size(map);
            }
            return entries;
        },
        expected: 0,
    },
]);
