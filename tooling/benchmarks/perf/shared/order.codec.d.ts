/**
 * The module `mise run bench:perf` generates for each target from ./order.ts with that target's
 * own SchemaAOTCompiler (src/aot.ts): `decode<Name>` behaves as `Schema.decodeUnknownSync(<Name>)`.
 */
import type { Order } from "./order.ts";

export declare const decodeOrder: (input: unknown) => (typeof Order)["Type"];
