import type { Duration, Effect, Layer } from "effect";
import type { Command, Query, View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Context, Data, Schema } from "effect";
import { Component, UiSchema } from "effect/ui";

import type { HandleEscalation, ReloadCell } from "./internal/commands.ts";

import * as internal from "./internal/cell.ts";

export type { HandleEscalation, ReloadCell } from "./internal/commands.ts";

/** Brand a typed loader error as a parent-handled control signal. */
export const EscalatedSymbol: unique symbol = Symbol.for("@corescript/ui-cell/Escalated");

/** A control signal that bypasses a cell's local error view. */
export interface Escalated {
    readonly [EscalatedSymbol]: true;
}

/** Recognizes branded control signals without requiring a particular error class. */
export const isEscalated = (value: unknown): value is Escalated =>
    (typeof value === "object" || typeof value === "function") &&
    value !== null &&
    EscalatedSymbol in value &&
    value[EscalatedSymbol] === true;

/** Optional handler for control signals raised after a cell mounts.
 * @example
 * ```ts
 * import { Cell } from "@corescript/ui-cell";
 * import { Effect, Layer } from "effect";
 * const handler = Layer.succeed(Cell.Escalation, { handle: () => Effect.void });
 * ```
 */
export class Escalation extends Context.Service<
    Escalation,
    {
        readonly handle: (error: Escalated) => Effect.Effect<void>;
    }
>()("@corescript/ui-cell/Escalation") {}

/** Loading state: reloading retains the last result until its blocking subtree settles. */
export const Status = Schema.Literals(["loading", "reloading", "ready", "failed"]);
/** A mounted cell's current loading state. */
export type Status = typeof Status.Type;

/** The nearest enclosing cell's shared state. */
export const CurrentValue = Schema.Struct({ status: Status });
/** State exposed to descendants through Current. */
export type CurrentValue = typeof CurrentValue.Type;

/** Messages accepted by the nearest enclosing cell. */
export const Message = UiSchema.TaggedEnum({ RequestedReload: {} });
/** A request sent to the enclosing cell owner. */
export type Message = typeof Message.Type;

/** Read with `reads: { cell: Cell.Current }`; sending RequestedReload reloads this owner only. */
export const Current = Component.sharedKey({
    name: "Cell",
    schema: CurrentValue,
    message: Message,
    receives: ["RequestedReload"],
});

/** Reload the nearest enclosing cell and its descendants, preserving shown content.
 * @example
 * ```ts
 * import { Cell } from "@corescript/ui-cell";
 * import { Schema } from "effect";
 * import { UiSchema } from "effect/ui";
 * import { Html } from "effect/ui/html";
 * const Msg = UiSchema.TaggedEnum({ Refresh: {} });
 * const Refresh = Html.component({ name: "Refresh", model: Schema.Null, message: Msg }).make({
 *     init: () => null,
 *     update: $ => Cell.reload($),
 *     view: h => h.button.on("click", Msg.Refresh()).children("Refresh"),
 * });
 * ```
 */
export const reload = <Model, Msg, Events, R, L>($: Component.Step<Model, Msg, Events, R, L>) =>
    $.send(Current, Message.RequestedReload());

/** A blocking child mounted outside the initial-render walk, reported through Query.Problems. */
export class CellNotAwaited extends Data.TaggedClass("CellNotAwaited")<{
    readonly message: string;
    readonly cell: string;
}> {}

/** A stateless view whose props are inferred from its cell's loader result. */
export type ViewFunction<V, RView> = (h: Html.H<never>, props: V) => View.Content<never, RView>;

/** Loader, views, and query policy for a named cell. Props must encode to JSON. */
export interface Options<P, V, E, RLoad, RView, RShown> {
    readonly props: Schema.Codec<P, unknown>;
    readonly load: (props: P) => Effect.Effect<V, NoInfer<E> | Escalated, RLoad>;
    readonly view: Component.Mountable<V, unknown, RView> | ViewFunction<V, RView>;
    /** Omitting pending makes the cell blocking. */
    readonly pending?: ((h: Html.H<never>) => View.Content<never, RShown>) | undefined;
    readonly error?: Schema.Codec<E, unknown> | undefined;
    /** Receives local typed failures, or undefined for logged defects and unhandled control signals. */
    readonly failed?:
        | ((h: Html.H<never>, error: NoInfer<E> | undefined) => View.Content<never, RShown>)
        | undefined;
    readonly tags?: ReadonlyArray<Query.Tag> | undefined;
    /** Defaults to infinity; invalidation and reload explicitly make entries stale. */
    readonly staleTime?: Duration.Input | undefined;
}

/** Commands required by cells; Cell.layer provides both reload and escalation dispatch. */
export type Services = ReloadCell | HandleEscalation;

/** A component boundary whose loader and blocking descendants settle together. */
export interface Cell<P, V, E, RLoad, R> extends Component.Mountable<P, never, R> {
    readonly blocking: boolean;
    /** Run inside the destination mount's cache. Local failures fail this call; child failures stay local except Escalated. */
    readonly get: (props: P) => Effect.Effect<V, E | Escalated, Query.Cache | RLoad>;
    readonly invalidate: (props: P) => Effect.Effect<void, never, Query.Cache>;
    /** With props, cascade to descendants. With no argument, reload all entries without cascading. */
    readonly reload: (props?: P) => Command.Command<Component.Noop, Services>;
}

/** Provide once through Component.provide, inside the mounted tree; no Router is required.
 * @example
 * ```ts
 * import { Cell } from "@corescript/ui-cell";
 * import { Component } from "effect/ui";
 * const withCells = Component.provide(Cell.layer);
 * ```
 */
export const layer: Layer.Layer<Services> = internal.layer(Current, Escalation);

/** Define a uniquely named cell. Stateful views retain their Model across reloads and prop changes.
 * get walks the initial view, slots, and component children, awaiting blocking cells concurrently.
 * It cannot enter headless closures, unloaded lazy components, or features.
 * @example
 * ```ts
 * import { Cell } from "@corescript/ui-cell";
 * import { Effect, Schema } from "effect";
 * const Greeting = Cell.make("Greeting", {
 *     props: Schema.Struct({ name: Schema.String }),
 *     load: ({ name }) => Effect.succeed({ title: `Hello ${name}` }),
 *     view: (h, { title }) => h.h1.children(title),
 * });
 * ```
 */
export function make<P, V, E = never, RLoad = never, RView = never, RShown = never>(
    name: string,
    options: Omit<Options<P, V, E, RLoad, RView, RShown>, "load" | "view"> & {
        readonly load: (props: P) => Effect.Effect<NoInfer<V>, NoInfer<E> | Escalated, RLoad>;
        readonly view: Component.Mountable<V, unknown, RView>;
    },
): Cell<P, V, E, RLoad, RLoad | Exclude<RView, Component.Shared<"Cell">> | RShown | Services>;
/** Define a stateless cell, inferring its view props from load. */
export function make<P, V, E = never, RLoad = never, RView = never, RShown = never>(
    name: string,
    options: Omit<Options<P, V, E, RLoad, RView, RShown>, "view"> & {
        readonly view: ViewFunction<NoInfer<V>, RView> & { readonly [Component.TypeId]?: never };
    },
): Cell<P, V, E, RLoad, RLoad | Exclude<RView, Component.Shared<"Cell">> | RShown | Services>;
export function make(name: string, options: unknown): unknown {
    return internal.make(name, options as internal.Options, {
        Current,
        CurrentValue,
        Message,
        Status,
        isEscalated,
        notAwaited: cell =>
            new CellNotAwaited({
                cell,
                message: `${cell} mounted below a ready cell before its blocking data loaded. The initial-render walk cannot enter headless closures, unloaded lazy components, or features.`,
            }),
    });
}
