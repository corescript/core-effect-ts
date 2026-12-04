// A CommonJS consumer: the ESM-only build loads through require(esm) in Node 22.12 and later.
const { pipe } = require("@corescript/std");
const { identity } = require("@corescript/std/Function");

const result = pipe(
    20,
    n => n + 1,
    n => n * 2,
    identity,
);
if (result !== 42) {
    throw new Error(`pipe: expected 42, received ${result}`);
}

const intrinsics = require("@corescript/std/corescript-intrinsics.json");
if (intrinsics.format !== "corescript-intrinsics") {
    throw new Error(`corescript-intrinsics.json: unexpected format ${intrinsics.format}`);
}
