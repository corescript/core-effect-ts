import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Effect, Option, Schema, Stream } from "effect";
import { Component, Query, Subscription } from "effect/ui";

import type * as Cell from "../Cell.ts";
import type { Options, Primitives, Result } from "./loader.ts";

import { ReloadCell } from "./commands.ts";

export const statusOf = (result: Result): Cell.Status => {
    if (result._tag === "Initial") return "loading";
    if (result.waiting) return "reloading";
    if (result._tag === "Failure") return "failed";
    return result.value._tag === "Loaded" ? "ready" : "failed";
};

export const makeContent = (options: Options) => {
    const failed = (h: Html.H<never>, error: unknown) =>
        options.failed?.(h, error) ??
        h.p.attr("role", "alert").children("This part of the page couldn't load.");
    return (h: Html.H<never>, result: Result, unhandled: boolean): View.Input<never, unknown> => {
        switch (result._tag) {
            case "Initial":
                return options.pending?.(h) ?? null;
            case "Failure":
                return failed(h, undefined);
            case "Success":
                switch (result.value._tag) {
                    case "Loaded":
                        return Component.isComponent(options.view)
                            ? options.view(h, { props: result.value.props })
                            : options.view(h, result.value.props);
                    case "Failed":
                        return failed(h, result.value.error);
                    case "Died":
                        return failed(h, undefined);
                    case "Escalated":
                        return unhandled ? failed(h, undefined) : null;
                }
        }
    };
};

interface OwnerProps {
    readonly props: unknown;
    readonly status: Cell.Status;
    readonly notAwaited: boolean;
}

export const makeOwner = (name: string, options: Options, primitives: Primitives) =>
    Component.define({
        name: `${name}/Cell`,
        props: Schema.Struct({
            props: options.props,
            status: primitives.Status,
            notAwaited: Schema.Boolean,
        }),
        model: Schema.Null,
        message: primitives.Message,
        shares: {
            key: primitives.Current,
            value: ($: { readonly props: OwnerProps }) => ({ status: $.props.status }),
            schema: primitives.CurrentValue,
            receives: ["RequestedReload"],
        },
    } as never).make({
        init: () => null,
        update: ($: Component.Update<null, Cell.Message, never, OwnerProps>) =>
            $.run(ReloadCell.make({ cell: name, entry: Option.some($.props.props) })),
        subscriptions: ($: { readonly props: OwnerProps }) => [
            $.props.notAwaited &&
                Subscription.make(
                    "@corescript/ui-cell/NotAwaited",
                    Stream.fromEffect(
                        Effect.gen(function* () {
                            const report = yield* Query.Problems;
                            report(primitives.notAwaited(name));
                        }),
                    ).pipe(Stream.drain),
                ),
        ],
    } as never) as unknown as Component.Headless<OwnerProps, never, {}>;
