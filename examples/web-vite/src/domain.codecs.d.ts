// plugins/schemaCodecs.ts generates `domain.codecs.js` from the schemas domain.ts exports, with
// SchemaAOTCompiler.compileModule: for each Schema `X`, `decodeX` behaves as
// `Schema.decodeUnknownResult(X)`, without the schema or the interpreter in the bundle.
import type { ToResult } from "@corescript/std/schema/SchemaCompiler/standalone";

import type { Book, Query, SearchResults } from "./domain.ts";

export declare const decodeBook: ToResult<typeof Book.Type>;
export declare const decodeQuery: ToResult<typeof Query.Type>;
export declare const decodeSearchResults: ToResult<typeof SearchResults.Type>;
