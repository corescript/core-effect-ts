/**
 * @title Dynamic resources with LayerMap
 *
 * Use `LayerMap.make` to dynamically build and manage resources that are keyed
 * by some identifier, such as a tenant ID.
 */
import { Context, Effect, Layer, LayerMap, Schema } from "@corescript/std";

class DatabaseQueryError extends Schema.TaggedError<DatabaseQueryError>()("DatabaseQueryError", {
    tenantId: Schema.String,
    cause: Schema.Defect(),
}) {}

type UserRecord = {
    readonly id: number;
    readonly email: string;
};

export interface DatabasePool {
    readonly tenantId: string;
    readonly query: (sql: string) => Effect.Effect<ReadonlyArray<UserRecord>, DatabaseQueryError>;
}
export const DatabasePool = Context.Service<DatabasePool>("app/DatabasePool");

// Kept so the example can show when pools open and close.
export const events: Array<string> = [];

// A layer factory that builds one pool per tenant.
export const databasePoolLayer = (tenantId: string) =>
    Layer.effect(
        DatabasePool,
        Effect.acquireRelease(
            Effect.sync(() => {
                events.push(`open ${tenantId}`);
                return DatabasePool.of({
                    tenantId,
                    query: Effect.fn("DatabasePool.query")((_sql: string) =>
                        Effect.succeed([
                            { id: 1, email: `admin@${tenantId}.example.com` },
                            { id: 2, email: `ops@${tenantId}.example.com` },
                        ]),
                    ),
                });
            }),
            pool => Effect.sync(() => events.push(`close ${pool.tenantId}`)),
        ),
    );

// The map is itself a service. Upstream's `LayerMap.Service` class factory is
// compatible on JavaScript, but it is not among the class factories every
// CoreScript target recognizes, so portable code builds the map with
// `LayerMap.make` inside a layer.
export type PoolMap = LayerMap.LayerMap<string, DatabasePool>;
export const PoolMap = Context.Service<PoolMap>("app/PoolMap");

export const PoolMapLive = Layer.effect(
    PoolMap,
    LayerMap.make(
        // `lookup` tells LayerMap how to build a layer for each tenant key.
        (tenantId: string) => databasePoolLayer(tenantId),
        // If a pool is not used for this duration, it is released automatically.
        { idleTimeToLive: "1 minute" },
    ),
);

const queryUsersForCurrentTenant = Effect.gen(function* () {
    // Run a query agnostic of the tenant. The correct pool will be provided by
    // the LayerMap.
    const pool = yield* DatabasePool;
    return yield* pool.query("SELECT id, email FROM users ORDER BY id");
});

export const program = Effect.gen(function* () {
    const pools = yield* PoolMap;

    // Use `get` to access the pool for a specific tenant. The first time this
    // is called for a tenant, the pool is built with `lookup`; later calls
    // reuse it until it is idle for too long or invalidated.
    const users = yield* queryUsersForCurrentTenant.pipe(Effect.provide(pools.get("acme")));

    // `invalidate` forces a key to rebuild on the next access.
    yield* pools.invalidate("acme");
    return users.map(user => user.email);
}).pipe(
    // Provide the `PoolMap` layer to the entire program.
    Effect.provide(PoolMapLive),
);

await Effect.runPromise(program); // => ["admin@acme.example.com", "ops@acme.example.com"]
events; // => ["open acme", "close acme"]
