/**
 * @title Context.Service, the class spelling
 *
 * Upstream's class spelling declares the key and the service interface in one
 * class, and can carry the layer as a static member. It is fully compatible
 * and every CoreScript target recognizes it.
 */

// file: src/db/Database.ts
import { Context, Effect, Layer, Schema } from "@corescript/std";

export class DatabaseError extends Schema.TaggedError<DatabaseError>()("DatabaseError", {
    cause: Schema.Defect(),
}) {}

// Pass in the service class name as the first type parameter, and the service
// interface as the second type parameter.
export class Database extends Context.Service<
    Database,
    {
        query(sql: string): Effect.Effect<ReadonlyArray<unknown>, DatabaseError>;
    }
>()(
    // The string identifier for the service, which should include the package
    // name and the subdirectory path to the service file.
    "myapp/db/Database",
) {
    // Attach a static layer to the service, which will be used to provide an
    // implementation of the service.
    static readonly layer = Layer.effect(
        Database,
        Effect.gen(function* () {
            yield* Effect.logDebug("Connecting to the database");

            const query = Effect.fn("Database.query")(function* (sql: string) {
                yield* Effect.log("Executing SQL query:", sql);
                return [{ id: 1, name: "Alice" }];
            });

            return Database.of({
                query,
            });
        }),
    );
}

// If you ever need to access the service type, use `Database["Service"]`
export type DatabaseService = Database["Service"];

// `Database.use` runs a function of the service.
await Effect.runPromise(
    Database.use(database => database.query("SELECT 1")).pipe(Effect.provide(Database.layer)),
); // => [{ id: 1, name: "Alice" }]
