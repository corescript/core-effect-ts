import { Context, Effect, Layer, Schema } from "@corescript/std";

import type { Book } from "./domain.ts";

import { SearchResults } from "./domain.ts";

export class CatalogError extends Schema.TaggedError<CatalogError>()("CatalogError", {
    message: Schema.String,
}) {}

/** Finds books by title or author. */
export interface Catalog {
    readonly search: (query: string) => Effect.Effect<ReadonlyArray<Book>, CatalogError>;
}

export const Catalog = Context.Service<Catalog>("web-vite/Catalog");

const decodeResults = Schema.decodeUnknownEffect(SearchResults);

/** The catalog behind the app's HTTP API. Interrupting a search aborts its request. */
export const layer: Layer.Layer<Catalog> = Layer.succeed(Catalog, {
    search: Effect.fn("Catalog.search")(function* (query: string) {
        const response = yield* Effect.tryPromise({
            try: signal => fetch(`/api/books?q=${encodeURIComponent(query)}`, { signal }),
            catch: () => new CatalogError({ message: "The catalog is unreachable." }),
        });
        if (!response.ok) {
            return yield* new CatalogError({ message: `The catalog answered ${response.status}.` });
        }
        const body = yield* Effect.tryPromise({
            try: () => response.json(),
            catch: () => new CatalogError({ message: "The catalog answered with no JSON." }),
        });
        const results = yield* decodeResults(body).pipe(
            Effect.mapError(
                () => new CatalogError({ message: "The catalog's answer is malformed." }),
            ),
        );
        return results.books;
    }),
});
