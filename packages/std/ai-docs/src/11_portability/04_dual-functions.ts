/**
 * @title Explicit arrows instead of dual functions as values (PORT-004)
 *
 * A `dual` function such as `Number.sum` takes its data first, `sum(a, b)`, or
 * last, `sum(b)(a)`, and tells them apart by how many arguments it receives.
 * Passed as a value, its arity is whatever the caller passes, which no
 * compiler can know. Pass an explicit arrow instead.
 */
import { Array, Number, pipe } from "@corescript/std";

// JavaScript-only: `Array.prototype.map` calls `Number.sum(value, index, array)`,
// so this adds each element's index.
[10, 20, 30].map(Number.sum); // => [10, 21, 32]

// Portable: the arrow says which form is meant.
[10, 20, 30].map(n => Number.sum(n, 1)); // => [11, 21, 31]

// A data-last call is explicit too: `Number.sum(1)` is a one-argument function.
pipe([10, 20, 30], Array.map(Number.sum(1))); // => [11, 21, 31]
