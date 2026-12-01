import { Context, Effect, Fiber, Layer, Option, Queue, Ref, Stream } from "@corescript/std";
import { TestClock } from "@corescript/std/testing";
import { assert, describe, it } from "@corescript/vitest";

import * as Catalog from "../src/Catalog.ts";
import * as LastSearch from "../src/LastSearch.ts";
import { searchStates } from "../src/search.ts";

const dune = { id: "dune", title: "Dune", author: "Frank Herbert", year: 1965 };
const messiah = { id: "dune-messiah", title: "Dune Messiah", author: "Frank Herbert", year: 1969 };
const kindred = { id: "kindred", title: "Kindred", author: "Octavia E. Butler", year: 1979 };

/** What the catalog was asked, in order: `search <query>`, then `interrupt <query>` if cut short. */
const CatalogLog = Context.Service<Ref.Ref<ReadonlyArray<string>>>("test/CatalogLog");

/** A catalog that takes a second to answer, and cannot be reached to search for "offline". */
const SlowCatalog = Layer.effect(
    Catalog.Catalog,
    Effect.gen(function* () {
        const log = yield* CatalogLog;
        const record = (entry: string) => Ref.update(log, entries => [...entries, entry]);
        return {
            search: (query: string) =>
                Effect.gen(function* () {
                    yield* record(`search ${query}`);
                    yield* Effect.sleep("1 second");
                    if (query === "offline") {
                        return yield* new Catalog.CatalogError({ message: "No network." });
                    }
                    return [dune, messiah, kindred].filter(book =>
                        book.title.toLowerCase().includes(query.toLowerCase()),
                    );
                }).pipe(Effect.onInterrupt(() => record(`interrupt ${query}`))),
        };
    }),
).pipe(Layer.provideMerge(Layer.effect(CatalogLog, Ref.make<ReadonlyArray<string>>([]))));

const memoryStorage = (entries: Record<string, string> = {}) => {
    const items = new Map(Object.entries(entries));
    return {
        getItem: (key: string) => items.get(key) ?? null,
        setItem: (key: string, value: string) => {
            items.set(key, value);
        },
    };
};

/** Starts the search over keystrokes the test types, collecting the first `count` states. */
const watch = Effect.fnUntraced(function* (count: number) {
    const typed = yield* Queue.unbounded<string>();
    const states = yield* searchStates(Stream.fromQueue(typed)).pipe(
        Stream.take(count),
        Stream.runCollect,
        Effect.forkChild,
    );
    return { type: (text: string) => Queue.offer(typed, text), states: Fiber.join(states) };
});

describe("searchStates", () => {
    it.layer(
        Layer.mergeAll(
            SlowCatalog,
            Layer.suspend(() => LastSearch.layer(memoryStorage())),
        ),
        { buildPerTest: true },
    )(it => {
        it.effect("waits for typing to settle before it searches", () =>
            Effect.gen(function* () {
                const search = yield* watch(2);
                for (const text of ["d", "du", "dun", "dune"]) {
                    yield* search.type(text);
                    yield* TestClock.adjust("100 millis");
                }
                yield* TestClock.adjust("2 seconds");

                assert.deepStrictEqual(yield* search.states, [
                    { _tag: "Searching", query: "dune" },
                    { _tag: "Found", query: "dune", books: [dune, messiah] },
                ]);
                assert.deepStrictEqual(yield* Ref.get(yield* CatalogLog), ["search dune"]);
            }),
        );

        it.effect("interrupts the search still running when the query changes", () =>
            Effect.gen(function* () {
                const search = yield* watch(3);
                yield* search.type("du");
                // The search for "du" started at 250 ms and answers at 1250 ms.
                yield* TestClock.adjust("500 millis");
                yield* search.type("dune");
                yield* TestClock.adjust("2 seconds");

                assert.deepStrictEqual(yield* search.states, [
                    { _tag: "Searching", query: "du" },
                    { _tag: "Searching", query: "dune" },
                    { _tag: "Found", query: "dune", books: [dune, messiah] },
                ]);
                assert.deepStrictEqual(yield* Ref.get(yield* CatalogLog), [
                    "search du",
                    "interrupt du",
                    "search dune",
                ]);
            }),
        );

        it.effect("explains a query it will not search, and searches none", () =>
            Effect.gen(function* () {
                const search = yield* watch(2);
                yield* search.type(" d ");
                yield* TestClock.adjust("1 second");
                yield* search.type("  ");
                yield* TestClock.adjust("1 second");

                assert.deepStrictEqual(yield* search.states, [
                    { _tag: "Invalid", message: "Type at least two characters." },
                    { _tag: "Idle" },
                ]);
                assert.deepStrictEqual(yield* Ref.get(yield* CatalogLog), []);
            }),
        );

        it.effect("reports a search the catalog could not answer", () =>
            Effect.gen(function* () {
                const search = yield* watch(2);
                yield* search.type("offline");
                yield* TestClock.adjust("2 seconds");

                assert.deepStrictEqual(yield* search.states, [
                    { _tag: "Searching", query: "offline" },
                    { _tag: "Failed", query: "offline", message: "No network." },
                ]);
            }),
        );

        it.effect("remembers the last query that found books", () =>
            Effect.gen(function* () {
                const search = yield* watch(4);
                yield* search.type(" kindred ");
                yield* TestClock.adjust("2 seconds");
                yield* search.type("offline");
                yield* TestClock.adjust("2 seconds");
                yield* search.states;

                const lastSearch = yield* LastSearch.LastSearch;
                assert.deepStrictEqual(yield* lastSearch.get, Option.some("kindred"));
            }),
        );
    });
});

describe("LastSearch", () => {
    it.effect("ignores a stored value that is not a query", () =>
        Effect.gen(function* () {
            const lastSearch = yield* LastSearch.LastSearch;
            assert.deepStrictEqual(yield* lastSearch.get, Option.none());
        }).pipe(Effect.provide(LastSearch.layer(memoryStorage({ "web-vite/last-search": "x" })))),
    );
});
