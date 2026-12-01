import { Result, Schema } from "@corescript/std";
import { assert, describe, it } from "@corescript/vitest";

import { decodeQuery, decodeSearchResults } from "../src/domain.codecs.js";
import { Query, SearchResults } from "../src/domain.ts";

const dune = { id: "dune", title: "Dune", author: "Frank Herbert", year: 1965 };

const searchResults = [
    { query: "dune", books: [dune] },
    { query: "dune", books: [dune], page: 2 },
    { query: "dune", books: [{ ...dune, year: 1965.5 }] },
    {
        query: "dune",
        books: [
            { ...dune, title: undefined },
            { ...dune, id: 7 },
        ],
    },
    { query: "dune" },
    "dune",
];
const queries = ["dune", "d", "x".repeat(61), 42, null];

/** What a decoder returns, with a failure reduced to the message it would show. */
const outcome = (result: Result.Result<unknown, { readonly message: string }>) =>
    Result.isSuccess(result) ? result.success : result.failure.message;

describe("the codecs compiled ahead of time (domain.codecs.js)", () => {
    it("decode search results as the interpreter does", () => {
        const interpret = Schema.decodeUnknownResult(SearchResults);
        assert.deepStrictEqual(
            searchResults.map(input => outcome(decodeSearchResults(input))),
            searchResults.map(input => outcome(interpret(input))),
        );
        assert.deepStrictEqual(outcome(decodeSearchResults(searchResults[0])), searchResults[0]);
    });

    it("decode queries as the interpreter does, with the schema's own messages", () => {
        const interpret = Schema.decodeUnknownResult(Query);
        const decoded = queries.map(input => outcome(decodeQuery(input)));
        assert.deepStrictEqual(
            decoded,
            queries.map(input => outcome(interpret(input))),
        );
        assert.deepStrictEqual(decoded.slice(0, 3), [
            "dune",
            "Type at least two characters.",
            "Keep it under 60 characters.",
        ]);
    });
});
