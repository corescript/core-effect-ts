import { assert, it } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";
import * as TestClock from "effect/testing/TestClock";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import * as Cell from "./Cell.ts";

it.layer(TestHost.layer(), { buildPerTest: true })("reload trees", it => {
    it.effect("targeted reload cascades while reload without props leaves descendants fresh", () =>
        Effect.gen(function* () {
            let parentLoads = 0;
            let childLoads = 0;
            const Props = Schema.Struct({ id: Schema.String });
            const Child = Cell.make("CascadeChild", {
                props: Props,
                load: ({ id }) =>
                    Effect.sleep("100 millis").pipe(
                        Effect.tap(() => Effect.sync(() => childLoads++)),
                        Effect.as(id),
                    ),
                view: (h, id) => h.p.children(`Child ${id}`),
            });
            const Parent = Cell.make("CascadeParent", {
                props: Props,
                load: ({ id }) =>
                    Effect.sync(() => {
                        parentLoads++;
                        return id;
                    }),
                view: (h, id) => Child(h, { props: { id } }),
            });
            const Msg = UiSchema.TaggedEnum({ Target: {}, All: {} });
            const Root = Html.component({ name: "CascadeRoot", model: Schema.Null, message: Msg })
                .make({
                    init: () => null,
                    update: {
                        Target: $ => $.run(Parent.reload({ id: "one" })),
                        All: $ => $.run(Parent.reload()),
                    },
                    view: h =>
                        h.main.children(
                            h.button.on("click", Msg.Target()).children("Target parent"),
                            h.button.on("click", Msg.All()).children("All parents"),
                            Parent(h, { props: { id: "one" } }),
                        ),
                })
                .pipe(Component.provide(Cell.layer));
            const play = yield* HtmlPlay.make(Root, {});
            yield* TestClock.adjust("100 millis");
            yield* play.click("Target parent");
            yield* play.expect(Locator.text("Child one")).toExist();
            yield* play
                .expect(Locator.attr("data-cell", "CascadeParent"))
                .toHaveAttribute("aria-busy", "true");
            yield* TestClock.adjust("100 millis");
            assert.deepStrictEqual([parentLoads, childLoads], [2, 2]);
            yield* play.click("All parents");
            assert.deepStrictEqual([parentLoads, childLoads], [3, 2]);
        }),
    );

    it.effect(
        "preparing a destination waits for concurrent children before swapping and mount adopts them",
        () =>
            Effect.gen(function* () {
                let loads = 0;
                const Props = Schema.Struct({ id: Schema.String });
                const Leaf = Cell.make("PreparedLeaf", {
                    props: Props,
                    load: ({ id }) =>
                        Effect.sleep("100 millis").pipe(
                            Effect.tap(() => Effect.sync(() => loads++)),
                            Effect.as(id),
                        ),
                    view: (h, id) => h.p.children(`Loaded ${id}`),
                });
                const Page = Cell.make("PreparedPage", {
                    props: Props,
                    load: ({ id }) => Effect.succeed(id),
                    view: (h, id) =>
                        h.main.children(
                            Leaf(h, { key: "a", props: { id: `${id}-a` } }),
                            Leaf(h, { key: "b", props: { id: `${id}-b` } }),
                        ),
                });
                const Msg = UiSchema.TaggedEnum({ Go: {}, Ready: {} });
                class Prepare extends Command.Service<Prepare>()("CellTestPrepare", {
                    success: Msg,
                }) {}
                const prepareLayer = Prepare.toLayer(
                    Effect.map(
                        Effect.context<never>(),
                        context => () =>
                            Page.get({ id: "next" }).pipe(
                                Effect.provide(context),
                                Effect.orDie,
                                Effect.as(Msg.Ready()),
                            ),
                    ),
                );
                const Root = Html.component({
                    name: "PreparedRoot",
                    model: Schema.Boolean,
                    message: Msg,
                })
                    .make({
                        init: () => false,
                        update: { Go: $ => $.run(Prepare.make()), Ready: () => true },
                        view: (h, ready) =>
                            h.div.children(
                                h.button.on("click", Msg.Go()).children("Go"),
                                ready
                                    ? Page(h, { props: { id: "next" } })
                                    : h.p.children("Old content"),
                            ),
                    })
                    .pipe(Component.provide(Layer.merge(prepareLayer, Cell.layer)));
                const play = yield* HtmlPlay.make(Root, {});
                yield* play.click("Go");
                yield* TestClock.adjust("99 millis");
                yield* play.expect(Locator.text("Old content")).toExist();
                yield* play.expect(Locator.text("Loaded next-a")).toBeAbsent();
                yield* TestClock.adjust("1 millis");
                yield* play.expect(Locator.text("Loaded next-a")).toExist();
                yield* play.expect(Locator.text("Loaded next-b")).toExist();
                assert.strictEqual(loads, 2);
            }),
    );

    it.effect("blocking cells introduced after init report CellNotAwaited", () =>
        Effect.gen(function* () {
            const Child = Cell.make("LateChild", {
                props: Schema.Struct({}),
                load: () => Effect.sleep("100 millis").pipe(Effect.as("Late loaded")),
                view: (h, text) => h.p.children(text),
            });
            const Msg = UiSchema.TaggedEnum({ Show: {} });
            const View = Html.component({
                name: "LateView",
                props: Schema.Null,
                model: Schema.Boolean,
                message: Msg,
            }).make({
                init: () => false,
                update: () => true,
                view: (h, show) =>
                    h.div.children(
                        h.button.on("click", Msg.Show()).children("Show late"),
                        show && Child(h, { props: {} }),
                    ),
            });
            const Parent = Cell.make("LateParent", {
                props: Schema.Struct({}),
                load: () => Effect.succeed(null),
                view: View,
            });
            const Root = Html.component({
                name: "LateRoot",
                model: Schema.Null,
                message: Schema.Never,
            })
                .make({
                    init: () => null,
                    update: $ => $.model,
                    view: h => Parent(h, { props: {} }),
                })
                .pipe(Component.provide(Cell.layer));
            const play = yield* HtmlPlay.make(Root, {});
            yield* play.click("Show late").pipe(Effect.flip);
            const problems = (yield* TestHost.TestHost).expectProblem("CellNotAwaited");
            assert.deepStrictEqual(
                problems.map(p => (p instanceof Cell.CellNotAwaited ? p.cell : p._tag)),
                ["LateChild"],
            );
            yield* TestClock.adjust("100 millis");
            yield* play.expect(Locator.text("Late loaded")).toExist();
        }),
    );
});
