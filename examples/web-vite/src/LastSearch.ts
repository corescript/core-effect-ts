import { Context, Effect, Layer, Option, Schema } from "@corescript/std";

import { Query } from "./domain.ts";

/** The last query that found books, kept for the next visit. */
export interface LastSearch {
    readonly get: Effect.Effect<Option.Option<string>>;
    readonly set: (query: string) => Effect.Effect<void>;
}

export const LastSearch = Context.Service<LastSearch>("web-vite/LastSearch");

const key = "web-vite/last-search";

// Storage outlives this version of the app, and anything on the origin can write to it.
const decodeStored = Schema.decodeUnknownOption(Query);

/** Keeps the last search in `storage`, such as `localStorage`. */
export const layer = (storage: Pick<Storage, "getItem" | "setItem">): Layer.Layer<LastSearch> =>
    Layer.succeed(LastSearch, {
        get: Effect.sync(() => decodeStored(storage.getItem(key))),
        set: query => Effect.sync(() => storage.setItem(key, query)),
    });
