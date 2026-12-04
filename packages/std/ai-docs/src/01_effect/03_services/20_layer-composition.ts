/**
 * @title Composing services with the Layer module
 *
 * Build focused service layers, then compose them with `Layer.provide` and
 * `Layer.provideMerge` based on what services you want to expose.
 */
import { Array, Context, Effect, Layer, Option, Schema } from "@corescript/std";

interface Row {
    readonly id: string;
    readonly name: string;
}

export class DatabaseError extends Schema.TaggedError<DatabaseError>()("DatabaseError", {
    cause: Schema.Defect(),
}) {}

export interface Database {
    query(sql: string, id: string): Effect.Effect<ReadonlyArray<Row>, DatabaseError>;
}
export const Database = Context.Service<Database>("myapp/Database");

// A layer for the Database service, here an in-memory table. A layer without
// requirements can be built from a value with `Layer.succeed`.
export const DatabaseInMemory: Layer.Layer<Database> = Layer.succeed(
    Database,
    Database.of({
        query: (_sql, id) => Effect.succeed(id === "1" ? [{ id: "1", name: "Ada" }] : []),
    }),
);

export class UserRepositoryError extends Schema.TaggedError<UserRepositoryError>()(
    "UserRepositoryError",
    { reason: DatabaseError },
) {}

export interface UserRepository {
    findById(id: string): Effect.Effect<Option.Option<Row>, UserRepositoryError>;
}
export const UserRepository = Context.Service<UserRepository>("myapp/UserRepository");

// Implement the layer for the UserRepository service, which depends on the
// Database service
export const UserRepositoryNoDeps: Layer.Layer<UserRepository, never, Database> = Layer.effect(
    UserRepository,
    Effect.gen(function* () {
        const database = yield* Database;

        const findById = Effect.fn("UserRepository.findById")(
            function* (id: string) {
                const rows = yield* database.query("SELECT * FROM users WHERE id = ?", id);
                return Array.head(rows);
            },
            Effect.mapError(reason => new UserRepositoryError({ reason })),
        );

        return UserRepository.of({ findById });
    }),
);

// Use Layer.provide to compose the UserRepository layer with the Database
// layer, exposing only the UserRepository service
export const UserRepositoryLive: Layer.Layer<UserRepository> = UserRepositoryNoDeps.pipe(
    Layer.provide(DatabaseInMemory),
);

// Use Layer.provideMerge to compose the UserRepository layer with the Database
// layer, exposing both the UserRepository and Database services
export const UserRepositoryWithDatabase: Layer.Layer<UserRepository | Database> =
    UserRepositoryNoDeps.pipe(Layer.provideMerge(DatabaseInMemory));

const findAda = UserRepository.use(repository => repository.findById("1"));

await Effect.runPromise(findAda.pipe(Effect.provide(UserRepositoryLive))); // => Option.some({ id: "1", name: "Ada" })
await Effect.runPromise(
    Database.use(database => database.query("SELECT * FROM users WHERE id = ?", "2")).pipe(
        Effect.provide(UserRepositoryWithDatabase),
    ),
); // => []
