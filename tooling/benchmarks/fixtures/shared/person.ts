/** The small nested Struct the Schema fixtures decode and check. */
import { Schema } from "effect";

export const Person = Schema.Struct({
    name: Schema.String,
    age: Schema.Number,
    address: Schema.Struct({
        street: Schema.String,
        city: Schema.String,
    }),
    tags: Schema.Array(Schema.String),
});
