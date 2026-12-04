/**
 * `Schema.decodeUnknownSync` through the codecs the target's own SchemaAOTCompiler generated from
 * ./shared/order.ts, as tooling/benchmarks/src/aot.ts does for the size fixtures. An operation is
 * one decode.
 */
import { decodingCases } from "./shared/decoding.ts";
import { benchmark } from "./shared/harness.ts";
import { decodeOrder } from "./shared/order.codec.js";

await benchmark(decodingCases(decodeOrder, { valid: 512_000, invalid: 12_800 }));
