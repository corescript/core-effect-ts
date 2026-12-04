import { Context, Effect, Layer, Option, Result } from "@corescript/std";

import { decodeQuery } from "./domain.codecs.js";

/** The last query that found books, kept for the next visit. */
export interface LastSearch {
    readonly get: Effect.Effect<Option.Option<string>>;
    readonly set: (query: string) => Effect.Effect<void>;
}

export const LastSearch = Context.Service<LastSearch>("web-vite/LastSearch");

const key = "web-vite/last-search";

/** Keeps the last search in `storage`, such as `localStorage`. */
export const layer = (storage: Pick<Storage, "getItem" | "setItem">): Layer.Layer<LastSearch> =>
    Layer.succeed(LastSearch, {
        // Storage outlives this version of the app, and anything on the origin can write to it.
        get: Effect.sync(() => Result.getSuccess(decodeQuery(storage.getItem(key)))),
        set: query => Effect.sync(() => storage.setItem(key, query)),
    });
