import type { View } from "effect/ui";

import { assert, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import * as TestClock from "effect/testing/TestClock";
import { Component, Query, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import * as Cell from "./Cell.ts";

const Props = Schema.Struct({ id: Schema.String });
const Data = Schema.Struct({ text: Schema.String });
const Msg = UiSchema.TaggedEnum({ Count: {}, Refresh: {} });
const Counter = Html.component({
    name: "Counter",
    props: Data,
    model: Schema.Number,
    message: Msg,
}).make({
    init: () => 0,
    update: { Count: $ => $.model + 1, Refresh: $ => Cell.reload($) },
    view: (h, count) =>
        h.section.children(
            h.p.children(h.props.text),
            h.button.on("click", Msg.Count()).children(`Count: ${count}`),
            h.button.on("click", Msg.Refresh()).children("Refresh nearest"),
        ),
});
const host = <R>(view: (h: Html.H<never>) => View.Content<never, R>) =>
    Html.component({ name: "Host", model: Schema.Null, message: Schema.Never })
        .make({
            init: () => null,
            update: $ => $.model,
            view,
        })
        .pipe(Component.provide(Cell.layer));

it.layer(TestHost.layer(), { buildPerTest: true })("cell views", it => {
    it.effect("an inline view awaits blocking children and adopts their data on mount", () =>
        Effect.gen(function* () {
            let leafLoads = 0;
            const Leaf = Cell.make("InlineLeaf", {
                props: Props,
                load: ({ id }) =>
                    Effect.sleep("100 millis").pipe(
                        Effect.tap(() => Effect.sync(() => leafLoads++)),
                        Effect.as({ text: `Leaf ${id}` }),
                    ),
                view: (h, { text }) => h.p.children(text),
            });
            const Parent = Cell.make("InlineParent", {
                props: Props,
                load: ({ id }) => Effect.succeed({ id }),
                view: (h, { id }) => h.section.children(Leaf(h, { props: { id } })),
            });
            const Root = host(h => Parent(h, { props: { id: "one" } }));
            const play = yield* HtmlPlay.make(Root, {});
            yield* play.expect(Locator.text("Leaf one")).toBeAbsent();
            yield* TestClock.adjust("100 millis");
            yield* play.expect(Locator.text("Leaf one")).toExist();
            assert.strictEqual(leafLoads, 1);
            assert.strictEqual(Parent.blocking, true);
        }),
    );

    it.effect("pending cells show pending while their loader runs", () =>
        Effect.gen(function* () {
            const Pending = Cell.make("Pending", {
                props: Schema.Struct({}),
                load: () => Effect.sleep("1 second").pipe(Effect.as({ text: "Loaded" })),
                view: (h, { text }) => h.p.children(text),
                pending: h => h.p.children("Waiting"),
            });
            const play = yield* HtmlPlay.make(
                host(h => Pending(h, { props: {} })),
                {},
            );
            yield* play.expect(Locator.text("Waiting")).toExist();
            assert.strictEqual(Pending.blocking, false);
            yield* TestClock.adjust("1 second");
            yield* play.expect(Locator.text("Loaded")).toExist();
        }),
    );

    it.effect("nearest reload reaches only its enclosing cell and preserves the view Model", () =>
        Effect.gen(function* () {
            let outerLoads = 0;
            let innerLoads = 0;
            const Inner = Cell.make("NearestInner", {
                props: Props,
                load: ({ id }) =>
                    Effect.sleep("100 millis").pipe(
                        Effect.tap(() => Effect.sync(() => innerLoads++)),
                        Effect.as({ text: id }),
                    ),
                view: Counter,
            });
            const Outer = Cell.make("NearestOuter", {
                props: Props,
                load: ({ id }) =>
                    Effect.sync(() => {
                        outerLoads++;
                        return { id };
                    }),
                view: (h, props) => Inner(h, { props }),
            });
            const play = yield* HtmlPlay.make(
                host(h => Outer(h, { props: { id: "content" } })),
                {},
            );
            yield* TestClock.adjust("100 millis");
            yield* play.click("Count: 0");
            yield* play.click("Refresh nearest");
            yield* play.expect(Locator.text("content")).toExist();
            yield* play
                .expect(Locator.attr("data-cell", "NearestInner"))
                .toHaveAttribute("aria-busy", "true");
            yield* TestClock.adjust("100 millis");
            yield* play.expect(Locator.text("Count: 1")).toExist();
            assert.strictEqual(innerLoads, 2);
            assert.strictEqual(outerLoads, 1);
        }),
    );

    it.effect("props changes hold old content busy and preserve a stateful view Model", () =>
        Effect.gen(function* () {
            const Detail = Cell.make("Changing", {
                props: Props,
                load: ({ id }) => Effect.sleep("100 millis").pipe(Effect.as({ text: id })),
                view: Counter,
            });
            const Change = UiSchema.TaggedEnum({ Next: {} });
            const Root = Html.component({
                name: "ChangingRoot",
                model: Schema.String,
                message: Change,
            })
                .make({
                    init: () => "one",
                    update: () => "two",
                    view: (h, id) =>
                        h.main.children(
                            h.button.on("click", Change.Next()).children("Next"),
                            Detail(h, { props: { id } }),
                        ),
                })
                .pipe(Component.provide(Cell.layer));
            const play = yield* HtmlPlay.make(Root, {});
            yield* TestClock.adjust("100 millis");
            yield* play.click("Count: 0");
            yield* play.click("Next");
            yield* play.expect(Locator.text("one")).toExist();
            yield* play
                .expect(Locator.attr("data-cell", "Changing"))
                .toHaveAttribute("aria-busy", "true");
            yield* TestClock.adjust("100 millis");
            yield* play.expect(Locator.text("two")).toExist();
            yield* play.expect(Locator.text("Count: 1")).toExist();
        }),
    );

    it.effect("get preloads a blocking subtree once and invalidate fetches fresh data", () =>
        Effect.gen(function* () {
            let loads = 0;
            const Item = Cell.make("Preloaded", {
                props: Props,
                load: () => Effect.sync(() => ({ text: String(++loads) })),
                view: (h, p) => h.p.children(p.text),
            });
            yield* Item.get({ id: "one" });
            yield* Item.get({ id: "one" });
            assert.strictEqual(loads, 1);
            yield* Item.invalidate({ id: "one" });
            assert.deepStrictEqual(yield* Item.get({ id: "one" }), { text: "2" });
        }).pipe(Effect.provide(Query.layer())),
    );
});
