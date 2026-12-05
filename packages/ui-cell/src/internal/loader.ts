import type { Layer } from "effect";
import type { AsyncResult } from "effect/reactivity";

import { Cause, Duration, Effect, Option, Schema, Stream } from "effect";
import { Query } from "effect/ui";
import { Component } from "effect/ui";

import type * as Cell from "../Cell.ts";

import { placedCells } from "./walk.ts";

export interface Primitives {
    readonly Current: object;
    readonly CurrentValue: Schema.Codec<Cell.CurrentValue, unknown>;
    readonly Message: typeof Cell.Message;
    readonly Status: Schema.Codec<Cell.Status, unknown>;
    readonly isEscalated: typeof Cell.isEscalated;
    readonly notAwaited: (cell: string) => Query.Problem.Any;
}

export type Options = Cell.Options<unknown, unknown, unknown, unknown, unknown, unknown>;

// Failures live in successful entries so unmounted blocking children retain them for hydration.
export type Outcome =
    | { readonly _tag: "Loaded"; readonly props: unknown }
    | { readonly _tag: "Failed"; readonly error: unknown }
    | { readonly _tag: "Died" }
    | { readonly _tag: "Escalated"; readonly error: Cell.Escalated };
export type Result = AsyncResult.AsyncResult<Outcome, never>;

interface QueryHandle {
    readonly changes: (props: unknown) => Stream.Stream<Result, never, Query.Cache>;
    readonly peek: (props: unknown) => Effect.Effect<Result, never, Query.Cache>;
    readonly invalidate: (props?: unknown) => Effect.Effect<void, never, Query.Cache>;
    readonly toLayer: (
        build: Effect.Effect<(props: unknown) => Effect.Effect<Outcome>, never, unknown>,
    ) => Layer.Layer<never, never, unknown>;
}

export interface Loader {
    readonly query: unknown;
    readonly layer: Layer.Layer<never>;
    readonly get: (props: unknown) => Effect.Effect<unknown, unknown, Query.Cache>;
    readonly shown: (props: unknown) => Effect.Effect<Option.Option<unknown>, never, Query.Cache>;
    readonly invalidate: (props: unknown) => Effect.Effect<void, never, Query.Cache>;
    readonly invalidateAll: Effect.Effect<void, never, Query.Cache>;
}

export const makeLoader = (name: string, options: Options, primitives: Primitives): Loader => {
    const { Current, isEscalated } = primitives;
    class LoaderQuery extends Query.Service<LoaderQuery>()(`cell/${name}`, {
        args: options.props,
        success: Schema.Union([
            Schema.TaggedStruct("Loaded", {
                props: Component.isComponent(options.view)
                    ? (options.view.props as Schema.Codec<unknown, unknown>)
                    : Schema.Unknown,
            }),
            Schema.TaggedStruct("Failed", { error: options.error ?? Schema.Never }),
            Schema.TaggedStruct("Died", {}),
            Schema.TaggedStruct("Escalated", { error: Schema.Unknown }),
        ]),
        staleTime: options.staleTime ?? Duration.infinity,
        tags: options.tags ?? [],
    }) {}
    const query = LoaderQuery as unknown as QueryHandle;

    const blockingChildren = (props: unknown) =>
        Effect.forEach(
            placedCells(options.view, props, Current).filter(child => child.cell.blocking),
            child =>
                child.cell
                    .get(child.props)
                    .pipe(
                        Effect.catchCause(cause =>
                            Cause.hasFails(cause) && isEscalated(Cause.squash(cause))
                                ? Effect.failCause(cause)
                                : Effect.void,
                        ),
                    ),
            { concurrency: "unbounded", discard: true },
        );

    const fetch = (props: unknown): Effect.Effect<Outcome, never, unknown> =>
        options.load(props).pipe(
            Effect.flatMap(props =>
                blockingChildren(props).pipe(Effect.as<Outcome>({ _tag: "Loaded", props })),
            ),
            Effect.catch((error): Effect.Effect<Outcome> =>
                isEscalated(error)
                    ? Effect.succeed({ _tag: "Escalated", error })
                    : Effect.succeed({ _tag: "Failed", error }),
            ),
            Effect.catchDefect(defect =>
                Effect.logError(`cell/${name}: its loader died`, defect).pipe(
                    Effect.as<Outcome>({ _tag: "Died" }),
                ),
            ),
        );
    // Build inside the mounted tree: its cache and loader services belong to this mount (UI-27).
    const layer = query.toLayer(
        Effect.map(
            Effect.context<never>(),
            context => (props: unknown) =>
                fetch(props).pipe(Effect.provide(context)) as Effect.Effect<Outcome>,
        ),
    ) as Layer.Layer<never>;

    const settled = (props: unknown): Effect.Effect<Outcome, never, Query.Cache> =>
        query.changes(props).pipe(
            Stream.filter(result => result._tag !== "Initial" && !result.waiting),
            Stream.runHead,
            Effect.flatMap(result => {
                if (Option.isNone(result) || result.value._tag === "Initial")
                    return Effect.die(new Error(`cell/${name}: changes ended before settling`));
                return result.value._tag === "Failure"
                    ? Effect.failCause(result.value.cause)
                    : Effect.succeed(result.value.value);
            }),
            Effect.provide(layer),
        );
    const get = (props: unknown): Effect.Effect<unknown, unknown, Query.Cache> =>
        Effect.flatMap(settled(props), outcome => {
            switch (outcome._tag) {
                case "Loaded":
                    return blockingChildren(outcome.props).pipe(Effect.as(outcome.props));
                case "Escalated":
                case "Failed":
                    return Effect.fail(outcome.error);
                case "Died":
                    return Effect.die(new Error(`cell/${name}: its loader died`));
            }
        });
    return {
        query: LoaderQuery,
        layer,
        get,
        shown: props =>
            query
                .peek(props)
                .pipe(
                    Effect.map(result =>
                        result._tag === "Success" && result.value._tag === "Loaded"
                            ? Option.some(result.value.props)
                            : Option.none(),
                    ),
                ),
        invalidate: props => query.invalidate(props),
        invalidateAll: query.invalidate(),
    };
};
