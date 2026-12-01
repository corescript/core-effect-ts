import { Effect, Result, Schema, Stream } from "@corescript/std";

import type { Book } from "./domain.ts";

import * as Catalog from "./Catalog.ts";
import { Query } from "./domain.ts";
import * as LastSearch from "./LastSearch.ts";

/** What the page shows. */
export type SearchState =
    | { readonly _tag: "Idle" }
    | { readonly _tag: "Invalid"; readonly message: string }
    | { readonly _tag: "Searching"; readonly query: string }
    | { readonly _tag: "Found"; readonly query: string; readonly books: ReadonlyArray<Book> }
    | { readonly _tag: "Failed"; readonly query: string; readonly message: string };

type Services = Catalog.Catalog | LastSearch.LastSearch;

const decodeQuery = Schema.decodeUnknownResult(Query);

const find = Effect.fn("find")(
    function* (query: string): Effect.fn.Return<SearchState, Catalog.CatalogError, Services> {
        const catalog = yield* Catalog.Catalog;
        const lastSearch = yield* LastSearch.LastSearch;
        const books = yield* catalog.search(query);
        yield* lastSearch.set(query);
        return { _tag: "Found", query, books };
    },
    (effect, query) =>
        Effect.catchTag(effect, "CatalogError", error =>
            Effect.succeed<SearchState>({ _tag: "Failed", query, message: error.message }),
        ),
);

/** The states that one settled input goes through. */
const statesFor = (text: string): Stream.Stream<SearchState, never, Services> => {
    if (text.trim() === "") return Stream.succeed({ _tag: "Idle" });
    const query = decodeQuery(text);
    if (Result.isFailure(query)) {
        return Stream.succeed({ _tag: "Invalid", message: query.failure.message });
    }
    return Stream.concat(
        Stream.succeed<SearchState>({ _tag: "Searching", query: query.success }),
        Stream.fromEffect(find(query.success)),
    );
};

/**
 * Turns what the user types into what the page shows. Typing settles for 250 ms before it is
 * searched, and each new search interrupts the one still running, which aborts its request.
 */
export const searchStates = <E, R>(
    typed: Stream.Stream<string, E, R>,
): Stream.Stream<SearchState, E, R | Services> =>
    typed.pipe(Stream.debounce("250 millis"), Stream.switchMap(statesFor));
