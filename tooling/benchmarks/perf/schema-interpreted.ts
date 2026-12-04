/** `Schema.decodeUnknownSync` through the interpreter. An operation is one decode. */
import { Schema } from "effect";

import { decodingCases } from "./shared/decoding.ts";
import { benchmark } from "./shared/harness.ts";
import { Order } from "./shared/order.ts";

await benchmark(decodingCases(Schema.decodeUnknownSync(Order), { valid: 25_600, invalid: 12_800 }));
