import type { Layer } from "effect";
import type { View } from "effect/ui";

import { Context, Effect, Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import { BrowserHost, Html } from "effect/ui/html";

import * as Cell from "../Cell.ts";

const Title = Html.component({
    name: "Title",
    props: Schema.Struct({ title: Schema.String }),
    model: Schema.Null,
    message: Schema.Never,
}).make({ init: () => null, update: $ => $.model, view: h => h.p.children(h.props.title) });
Cell.make("ComponentMatch", {
    props: Schema.Struct({}),
    load: () => Effect.succeed({ title: "Hello" }),
    view: Title,
});
Cell.make("ComponentMismatch", {
    props: Schema.Struct({}),
    load: () => Effect.succeed({ heading: "Hello" }),
    // @ts-expect-error A component must not fall through to the view-function overload.
    view: Title,
});
Cell.make("InferredInline", {
    props: Schema.Struct({}),
    load: () => Effect.succeed({ title: "Hello" }),
    view: (h, props) => {
        const title: string = props.title;
        // @ts-expect-error Inline props come from load.
        const heading: string = props.heading;
        void heading;
        return h.p.children(title);
    },
});
Cell.make("InlineMismatch", {
    props: Schema.Struct({}),
    load: () => Effect.succeed({ title: "Hello" }),
    // @ts-expect-error An explicitly annotated view must match load.
    view: (h: Html.H<never>, props: { count: number }) => h.p.children(String(props.count)),
});
class Local extends Schema.TaggedError<Local>()("Local", { code: Schema.Number }) {}
class Signal extends Schema.TaggedError<Signal>()("Signal", {}) {
    readonly [Cell.EscalatedSymbol] = true as const;
}
Cell.make("TypedFailure", {
    props: Schema.Struct({}),
    error: Local,
    load: () => Effect.fail(Math.random() > 0.5 ? new Local({ code: 1 }) : new Signal()),
    view: h => h.p.children("OK"),
    failed: (h, error) => {
        const local: Local | undefined = error;
        // @ts-expect-error Escalated does not pollute the local failed view.
        const control: Signal = error;
        void control;
        return h.p.children(String(local?.code));
    },
});
const Msg = UiSchema.TaggedEnum({ Refresh: {} });
const Refresh = Html.component({ name: "Refresh", model: Schema.Null, message: Msg }).make({
    init: () => null,
    update: $ => Cell.reload($),
    view: h => h.button.on("click", Msg.Refresh()).children("Refresh"),
});
// @ts-expect-error The nearest-cell command requires Shared<"Cell">.
export const outside: Layer.Layer<never> = BrowserHost.mount(Refresh, {}, document.body);
const Inline = Cell.make("InlineRequirements", {
    props: Schema.Struct({}),
    load: () => Effect.succeed(null),
    view: h => Refresh(h, {}),
});
const Root = Html.component({ name: "Root", model: Schema.Null, message: Schema.Never }).make({
    init: () => null,
    update: $ => $.model,
    view: h => Inline(h, { props: {} }),
});
export const noRouter: Layer.Layer<never> = BrowserHost.mount(
    Root.pipe(Component.provide(Cell.layer)),
    {},
    document.body,
);
class Greeting extends Context.Service<Greeting, string>()("Greeting") {}
const Greeted = Cell.make("Greeted", {
    props: Schema.Struct({}),
    load: () => Effect.map(Greeting, title => ({ title })),
    view: Title,
});
const GreetedRoot = Html.component({
    name: "GreetedRoot",
    model: Schema.Null,
    message: Schema.Never,
}).make({ init: () => null, update: $ => $.model, view: h => Greeted(h, { props: {} }) });
export const withGreeting: Layer.Layer<never, never, Greeting> = BrowserHost.mount(
    GreetedRoot.pipe(Component.provide(Cell.layer)),
    {},
    document.body,
);
// @ts-expect-error Loader requirements must be provided.
export const withoutGreeting: Layer.Layer<never> = withGreeting;
const NeedsService = (h: Html.H<never>, title: string): View.Content<never, Greeting> =>
    h.p.children(title) as View.Content<never, Greeting>;
const ServiceView = Cell.make("ServiceView", {
    props: Schema.Struct({}),
    load: () => Effect.succeed("Hello"),
    view: NeedsService,
});
const ServiceRoot = Html.component({
    name: "ServiceRoot",
    model: Schema.Null,
    message: Schema.Never,
}).make({ init: () => null, update: $ => $.model, view: h => ServiceView(h, { props: {} }) });
export const viewRequirement: Layer.Layer<never, never, Greeting> = BrowserHost.mount(
    ServiceRoot.pipe(Component.provide(Cell.layer)),
    {},
    document.body,
);
// @ts-expect-error Inline view requirements must propagate.
export const missingViewRequirement: Layer.Layer<never> = viewRequirement;
Cell.make("ComponentBrandMismatch", {
    props: Schema.Struct({}),
    load: () => Effect.succeed({ props: { title: "Invocation-shaped props" } }),
    // @ts-expect-error A callable component must not be interpreted as a stateless view.
    view: Title,
});
