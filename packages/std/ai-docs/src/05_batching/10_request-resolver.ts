/**
 * @title Batching requests with RequestResolver
 *
 * Define request types with `Request.tagged`, resolve them in batches with `RequestResolver`.
 */
import { Context, Effect, Exit, Layer, Request, RequestResolver, Schema } from "@corescript/std";

export const User = Schema.Struct({
    id: Schema.Int,
    name: Schema.String,
    email: Schema.String,
});
export type User = typeof User.Type;

export class UserNotFound extends Schema.TaggedError<UserNotFound>()("UserNotFound", {
    id: Schema.Int,
}) {}

// A request type models a single external lookup: its fields, and the success
// and error types of the lookup.
export interface GetUserById extends Request.Request<User, UserNotFound> {
    readonly _tag: "GetUserById";
    readonly id: number;
}
export const GetUserById = Request.tagged<GetUserById>("GetUserById");

export interface Users {
    getUserById(id: number): Effect.Effect<User, UserNotFound>;
}
export const Users = Context.Service<Users>("app/Users");

// Kept so the example can show how many batches the data source received.
export const batches: Array<ReadonlyArray<number>> = [];

export const UsersLive = Layer.effect(
    Users,
    Effect.gen(function* () {
        // Simulate an external data source that supports batched lookup.
        const usersTable = new Map<number, User>([
            [1, { id: 1, name: "Ada Lovelace", email: "ada@acme.dev" }],
            [2, { id: 2, name: "Alan Turing", email: "alan@acme.dev" }],
            [3, { id: 3, name: "Grace Hopper", email: "grace@acme.dev" }],
        ]);

        const resolver = yield* RequestResolver.make<GetUserById>(entries =>
            Effect.sync(() => {
                batches.push(entries.map(entry => entry.request.id));
                for (const entry of entries) {
                    const user = usersTable.get(entry.request.id);
                    // Complete requests with .completeUnsafe and pass in an Exit value
                    entry.completeUnsafe(
                        user === undefined
                            ? Exit.fail(new UserNotFound({ id: entry.request.id }))
                            : Exit.succeed(user),
                    );
                }
            }),
        ).pipe(
            // Control the delay before the resolver is executed. This allows more
            // requests to be batched together, but also adds latency to the first
            // request.
            RequestResolver.setDelay("10 millis"),
            // RequestResolver.withSpan adds a span around the resolver execution,
            // and also sets up span links for each request
            RequestResolver.withSpan("Users.getUserById.resolver"),
            // RequestResolver.withCache adds a simple LRU cache to avoid repeated
            // lookups for the same ID.
            RequestResolver.withCache({ capacity: 1024 }),
        );

        // Wrap the resolver in a service method. The resolver batches calls to
        // `getUserById` that occur within the delay window.
        const getUserById = (id: number) =>
            Effect.request(GetUserById({ id }), resolver).pipe(
                Effect.withSpan("Users.getUserById", { attributes: { userId: id } }),
            );

        return Users.of({ getUserById });
    }),
);

// Run multiple lookups concurrently. The resolver receives one batch and
// internally deduplicates repeated IDs for the external call.
export const batchedLookupExample = Effect.gen(function* () {
    const users = yield* Users;

    const found = yield* Effect.forEach([1, 2, 1, 3, 2], id => users.getUserById(id), {
        concurrency: "unbounded",
    });
    return found.map(user => user.name);
});

await Effect.runPromise(batchedLookupExample.pipe(Effect.provide(UsersLive))); // => ["Ada Lovelace", "Alan Turing", "Ada Lovelace", "Grace Hopper", "Alan Turing"]

// This triggered a single call to the data source with the unique IDs.
batches; // => [[1, 2, 3]]
