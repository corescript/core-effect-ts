/**
 * @title Context.Service
 *
 * Define a service with an interface and a key of the same name, created by
 * `Context.Service<Shape>("id")`, then implement it with a `Layer`.
 */

// file: src/db/Database.ts
import { Context, Effect, Layer, Schema } from "@corescript/std";

export class DatabaseError extends Schema.TaggedError<DatabaseError>()("DatabaseError", {
    cause: Schema.Defect(),
}) {}

// The service interface: what the service can do.
export interface Database {
    query(sql: string): Effect.Effect<ReadonlyArray<unknown>, DatabaseError>;
}

// The service key. Its type parameter is the interface above, and its string
// identifier should include the package name and the subdirectory path to the
// service file.
export const Database = Context.Service<Database>("myapp/db/Database");

// A layer provides an implementation of the service.
export const DatabaseLive = Layer.effect(
    Database,
    Effect.gen(function* () {
        // Set-up work runs once, when the layer is built: open a connection, read
        // configuration, or yield the services this one depends on.
        yield* Effect.logDebug("Connecting to the database");

        // Define the service methods using Effect.fn
        const query = Effect.fn("Database.query")(function* (sql: string) {
            yield* Effect.log("Executing SQL query:", sql);
            return [
                { id: 1, name: "Alice" },
                { id: 2, name: "Bob" },
            ];
        });

        // Return an instance of the service using Database.of, passing in an
        // object that implements the service interface.
        return Database.of({
            query,
        });
    }),
);

// Yield the key to use the service. The program now requires `Database`...
export const listUsers = Effect.gen(function* () {
    const database = yield* Database;
    return yield* database.query("SELECT * FROM users");
});

// ...until a layer provides it.
await Effect.runPromise(listUsers.pipe(Effect.provide(DatabaseLive))); // => [{ id: 1, name: "Alice" }, { id: 2, name: "Bob" }]
