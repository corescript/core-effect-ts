import { Effect, Result, Schema } from "@corescript/std";
import { assert, it } from "@corescript/vitest";

import { Query, SearchResults } from "../src/domain.ts";

const dune = { id: "dune", title: "Dune", author: "Frank Herbert", year: 1965 };

const samples = {
    results: [
        { query: "dune", books: [dune] },
        { query: "dune", books: [dune], page: 2 },
        { query: "dune", books: [{ ...dune, year: 1965.5 }] },
        { query: "dune", books: [{ ...dune, title: undefined }] },
        "dune",
    ],
    queries: ["  dune ", " d ", "x".repeat(61), 42],
};

const outcome = Result.match({
    onSuccess: (value: unknown) => value,
    onFailure: (error: Schema.SchemaError) => error.message,
});

/** Decodes every sample with decoders made now, from whatever the Schema registry holds now. */
const decodeSamples = () => {
    const decodeResults = Schema.decodeUnknownResult(SearchResults);
    const decodeQuery = Schema.decodeUnknownResult(Query);
    return {
        results: samples.results.map(input => outcome(decodeResults(input))),
        queries: samples.queries.map(input => outcome(decodeQuery(input))),
    };
};

it.effect("decodes with the codecs compiled ahead of time exactly as the interpreter does", () =>
    Effect.gen(function* () {
        const interpreted = decodeSamples();
        // Importing the generated module installs its codecs, so it may happen only now.
        yield* Effect.promise(() => import("virtual:schema-codecs"));
        const compiled = decodeSamples();

        assert.deepStrictEqual(compiled, interpreted);
        assert.deepStrictEqual(compiled.results[0], { query: "dune", books: [dune] });
        assert.deepStrictEqual(compiled.queries.slice(0, 2), [
            "dune",
            "Type at least two characters.",
        ]);
    }),
);
