import type { Context } from "effect";
import type { Query } from "effect/ui";

import { Effect, Layer, Option, Schema } from "effect";
import { Command, Component } from "effect/ui";

import type * as Cell from "../Cell.ts";
import type { Registered } from "./registry.ts";

import { ofName } from "./registry.ts";
import { placedCells } from "./walk.ts";

/** Reload one entry and descendants, or every entry without cascading. */
export class ReloadCell extends Command.Service<ReloadCell>()("@corescript/ui-cell/Reload", {
    args: { cell: Schema.String, entry: Schema.Option(Schema.Unknown) },
}) {}

/** Dispatch a control signal through the optional tree-local handler. */
export class HandleEscalation extends Command.Service<HandleEscalation>()(
    "@corescript/ui-cell/Escalate",
    {
        args: { error: Schema.Unknown },
        success: Schema.Boolean,
    },
) {}

export type Services = ReloadCell | HandleEscalation;

const invalidateDown = (
    cell: Registered,
    props: unknown,
    nearestCell: object,
): Effect.Effect<void, never, Query.Cache> =>
    Effect.gen(function* () {
        const shown = yield* cell.shown(props);
        if (Option.isSome(shown)) {
            yield* Effect.forEach(
                placedCells(cell.view, shown.value, nearestCell),
                child => invalidateDown(child.cell, child.props, nearestCell),
                { discard: true },
            );
        }
        yield* cell.invalidate(props);
    });

export const layer = (
    nearestCell: object,
    Escalation: typeof Cell.Escalation,
): Layer.Layer<Services> =>
    Layer.merge(
        ReloadCell.toLayer(
            Effect.map(Effect.context<never>(), context => {
                const tree = context as Context.Context<Query.Cache>;
                return ({
                    cell: name,
                    entry,
                }: {
                    readonly cell: string;
                    readonly entry: Option.Option<unknown>;
                }) => {
                    const cell = ofName(name);
                    if (cell === undefined) return Effect.succeed(Component.noop);
                    return Option.match(entry, {
                        onNone: () => cell.invalidateAll,
                        onSome: props => invalidateDown(cell, props, nearestCell),
                    }).pipe(Effect.provide(tree), Effect.as(Component.noop));
                };
            }),
        ),
        HandleEscalation.toLayer(({ error }: { readonly error: unknown }) =>
            Effect.flatMap(Effect.serviceOption(Escalation), handler =>
                Option.isSome(handler)
                    ? handler.value.handle(error as Cell.Escalated).pipe(Effect.as(true))
                    : Effect.succeed(false),
            ),
        ),
    );
