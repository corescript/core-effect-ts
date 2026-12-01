import { Schema } from "@corescript/std";

export const Book = Schema.Struct({
    id: Schema.String,
    title: Schema.String,
    author: Schema.String,
    year: Schema.Int,
});
export type Book = typeof Book.Type;

/** The catalog API's answer to `GET /api/books?q=<query>`. */
export const SearchResults = Schema.Struct({
    query: Schema.String,
    books: Schema.Array(Book),
});

/** What the user typed, trimmed, once it is worth a request. */
export const Query = Schema.String.check(
    Schema.isMinLength(2, { message: "Type at least two characters." }),
    Schema.isMaxLength(60, { message: "Keep it under 60 characters." }),
);
