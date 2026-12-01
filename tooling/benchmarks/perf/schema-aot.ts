/**
 * `Schema.decodeUnknownSync` through the decoders the target's own SchemaAOTCompiler generated
 * from ./shared/order.ts, as tooling/benchmarks/src/aot.ts does for the size fixtures. An
 * operation is one decode.
 */
import { Schema } from "effect";

import { decodingCases } from "./shared/decoding.ts";
import { benchmark } from "./shared/harness.ts";
import { Order } from "./shared/order.ts";
// Installs the generated decoders for every Schema ./shared/order.ts exports.
import "./shared/order.aot.js";

await benchmark(
    decodingCases(Schema.decodeUnknownSync(Order), { valid: 512_000, invalid: 12_800 }),
);
