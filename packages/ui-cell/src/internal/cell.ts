import { Option, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import type * as Cell from "../Cell.ts";
import type { Options, Primitives, Result } from "./loader.ts";

import { HandleEscalation, ReloadCell } from "./commands.ts";
import { makeLoader } from "./loader.ts";
import { register } from "./registry.ts";
import { makeContent, makeOwner, statusOf } from "./views.ts";

export { layer, type Services } from "./commands.ts";
export type { Options, Primitives } from "./loader.ts";

const Message = UiSchema.TaggedEnum({
    Escalated: { error: Schema.Unknown },
    Unhandled: {},
    Reset: {},
});
type CellView = Html.H<never> & {
    readonly props: unknown;
    readonly queries: { readonly data: Result };
    readonly reads: { readonly parent: Cell.CurrentValue | undefined };
};

export const make = (name: string, definition: Options, primitives: Primitives): unknown => {
    // Normalize once; the same component is rendered by the walk and by the mounted tree.
    const view = definition.view;
    const options = Component.isComponent(view)
        ? definition
        : {
              ...definition,
              view: Html.component({
                  name: `${name}/View`,
                  props: Schema.Unknown,
                  model: Schema.Null,
                  message: Schema.Never,
              }).make({
                  init: () => null,
                  update: $ => $.model,
                  view: h => view(h, h.props),
              }),
          };
    const { Current } = primitives;
    const blocking = options.pending === undefined;
    const loader = makeLoader(name, options, primitives);
    const content = makeContent(options);
    const Owner = makeOwner(name, options, primitives);
    const component = (
        Html.component({
            name,
            props: options.props,
            model: Schema.Boolean,
            message: Message,
            queries: {
                data: {
                    query: loader.query,
                    args: ($: { readonly props: unknown }) => $.props,
                    onChange: (result: Result) =>
                        result._tag === "Success" && !result.waiting
                            ? result.value._tag === "Escalated"
                                ? Message.Escalated({ error: result.value.error })
                                : Message.Reset()
                            : undefined,
                },
            },
            reads: { parent: { owner: Current, optional: true } },
        } as never).make({
            init: () => false,
            update: {
                Escalated: (
                    $: Component.Update<boolean, typeof Message.Type, never, unknown>,
                    message: { readonly error: unknown },
                ) =>
                    $.run(
                        HandleEscalation.make({ error: message.error }).pipe(
                            Command.map(handled =>
                                handled ? Message.Reset() : Message.Unhandled(),
                            ),
                        ),
                    ),
                Unhandled: () => true,
                Reset: () => false,
            },
            view: (h: CellView, unhandled: boolean) => {
                const result = h.queries.data;
                const status = statusOf(result);
                const notAwaited =
                    blocking && result._tag === "Initial" && h.reads.parent?.status === "ready";
                return Owner(h, {
                    props: { props: h.props, status, notAwaited },
                    view: () =>
                        h.div
                            .attr("data-cell", name)
                            .attr(
                                "aria-busy",
                                status === "loading" || status === "reloading" ? "true" : "false",
                            )
                            .children(content(h, result, unhandled)),
                });
            },
        } as never) as unknown as Component.Mountable<unknown, never, unknown>
    ).pipe(Component.provide(loader.layer));
    register(component, {
        name,
        blocking,
        view: options.view,
        get: loader.get,
        shown: loader.shown,
        invalidate: loader.invalidate,
        invalidateAll: loader.invalidateAll,
    });
    return Object.assign(component, {
        blocking,
        get: loader.get,
        invalidate: loader.invalidate,
        // Arity distinguishes reload(undefined) from reload() for an undefined props schema.
        reload: (...props: [] | [unknown]) =>
            ReloadCell.make({
                cell: name,
                entry: props.length === 0 ? Option.none() : Option.some(props[0]),
            }),
    });
};
