/**
 * @title Schema.Struct
 *
 * Define a domain model with `Schema.Struct`, decode unknown input into typed
 * values, and encode typed values back into their external representation.
 */
import { Effect, Result, Schema } from "@corescript/std";

// Schema.Struct defines a runtime validator as a value, and the model's
// TypeScript types come from it, so the two never drift apart.
export const User = Schema.Struct({
    id: Schema.Int,
    name: Schema.NonEmptyString,
    email: Schema.String,
    role: Schema.Literals(["admin", "member"]),
});

// Name the decoded type after the schema; `Encoded` is the external form.
export type User = typeof User.Type;
export type UserEncoded = typeof User.Encoded;

// Reuse parsers at the edges of your application instead of rebuilding them for
// every request. Use the Effect-returning APIs when you are already inside
// Effect code so validation errors remain typed in the error channel.
export const decodeUser = Schema.decodeUnknownEffect(User);
export const encodeUser = Schema.encodeEffect(User);

export class InvalidUserPayload extends Schema.TaggedError<InvalidUserPayload>()(
    "InvalidUserPayload",
    { message: Schema.String },
) {}

export const parseUserPayload = Effect.fn("parseUserPayload")((input: unknown) =>
    decodeUser(input).pipe(
        Effect.mapError(error => new InvalidUserPayload({ message: error.message })),
    ),
);

const ada = { id: 1, name: "Ada", email: "ada@example.com", role: "admin" };

await Effect.runPromise(parseUserPayload(ada)); // => ada
const invalid = await Effect.runPromise(Effect.flip(parseUserPayload({ ...ada, name: "" })));
invalid._tag; // => "InvalidUserPayload"

// Outside Effect code, check and decode synchronously.
Schema.is(User)(ada); // => true
Schema.decodeUnknownSync(User)(ada); // => ada
Result.isFailure(Schema.decodeUnknownResult(User)({ ...ada, role: "owner" })); // => true
