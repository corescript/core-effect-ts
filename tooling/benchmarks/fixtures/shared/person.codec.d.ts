/**
 * The module `mise run bench:size` generates for each target from ./person.ts with that target's
 * own SchemaAOTCompiler (src/aot.ts): `decode<Name>` behaves as `Schema.decodeUnknownSync(<Name>)`.
 */
import type { Person } from "./person.ts";

export declare const decodePerson: (input: unknown) => (typeof Person)["Type"];
