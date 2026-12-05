import { assert, it } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import * as Cell from "./Cell.ts";

it.layer(TestHost.layer(), { buildPerTest: true })("cell lifecycle", it => {
    it.effect(
        "reload without props reaches all mounted entries and unrelated renders reuse each entry",
        () =>
            Effect.gen(function* () {
                const loads: Record<string, number> = {};
                const Entry = Cell.make("MultipleEntries", {
                    props: Schema.Struct({ id: Schema.String }),
                    load: ({ id }) =>
                        Effect.sync(() => {
                            loads[id] = (loads[id] ?? 0) + 1;
                            return `${id}:${loads[id]}`;
                        }),
                    view: (h, text) => h.p.children(text),
                });
                const Msg = UiSchema.TaggedEnum({ Render: {}, Reload: {} });
                const Root = Html.component({
                    name: "MultipleRoot",
                    model: Schema.Number,
                    message: Msg,
                })
                    .make({
                        init: () => 0,
                        update: { Render: $ => $.model + 1, Reload: $ => $.run(Entry.reload()) },
                        view: (h, renders) =>
                            h.main.children(
                                h.button.on("click", Msg.Render()).children(`Render ${renders}`),
                                h.button.on("click", Msg.Reload()).children("Reload entries"),
                                Entry(h, { key: "a", props: { id: "a" } }),
                                Entry(h, { key: "b", props: { id: "b" } }),
                            ),
                    })
                    .pipe(Component.provide(Cell.layer));
                const play = yield* HtmlPlay.make(Root, {});
                yield* play.click("Render 0");
                assert.deepStrictEqual(loads, { a: 1, b: 1 });
                yield* play.click("Reload entries");
                yield* play.expect(Locator.text("a:2")).toExist();
                yield* play.expect(Locator.text("b:2")).toExist();
                assert.deepStrictEqual(loads, { a: 2, b: 2 });
            }),
    );

    it.effect("an already mounted cell dispatches a control error when it reloads", () =>
        Effect.gen(function* () {
            class Signal extends Schema.TaggedError<Signal>()("ReloadSignal", {}) {
                readonly [Cell.EscalatedSymbol] = true as const;
            }
            let loads = 0;
            let handled = 0;
            const Entry = Cell.make("ReloadControl", {
                props: Schema.Struct({}),
                load: () =>
                    Effect.suspend(() =>
                        ++loads === 1 ? Effect.succeed("First data") : Effect.fail(new Signal()),
                    ),
                view: (h, text) => h.p.children(text),
                failed: h => h.p.children("Unexpected local failure"),
            });
            const Msg = UiSchema.TaggedEnum({ Reload: {} });
            const Root = Html.component({
                name: "ReloadControlRoot",
                model: Schema.Null,
                message: Msg,
            })
                .make({
                    init: () => null,
                    update: $ => $.run(Entry.reload({})),
                    view: h =>
                        h.main.children(
                            h.button.on("click", Msg.Reload()).children("Reload control"),
                            Entry(h, { props: {} }),
                        ),
                })
                .pipe(
                    Component.provide(
                        Layer.merge(
                            Cell.layer,
                            Layer.succeed(Cell.Escalation, {
                                handle: () =>
                                    Effect.sync(() => {
                                        handled++;
                                    }),
                            }),
                        ),
                    ),
                );
            const play = yield* HtmlPlay.make(Root, {});
            yield* play.expect(Locator.text("First data")).toExist();
            yield* play.click("Reload control");
            assert.strictEqual(handled, 1);
            yield* play.expect(Locator.text("Unexpected local failure")).toBeAbsent();
        }),
    );
    it.effect(
        "a cached control outcome uses the mounted handler context rather than its preloader context",
        () =>
            Effect.gen(function* () {
                class Signal extends Schema.TaggedError<Signal>()("CachedSignal", {}) {
                    readonly [Cell.EscalatedSymbol] = true as const;
                }
                const Entry = Cell.make("CachedControl", {
                    props: Schema.Struct({}),
                    load: () => Effect.fail(new Signal()),
                    view: h => h.p.children("Hidden"),
                    failed: (h, error) =>
                        h.p.children(error === undefined ? "Mounted fallback" : "Leaked"),
                });
                const Msg = UiSchema.TaggedEnum({ Prepare: {}, Ready: {} });
                class Prepare extends Command.Service<Prepare>()("PrepareCachedControl", {
                    success: Msg,
                }) {}
                const layer = Prepare.toLayer(
                    Effect.map(
                        Effect.context<never>(),
                        context => () =>
                            Entry.get({}).pipe(
                                Effect.provide(context),
                                Effect.provideService(Cell.Escalation, {
                                    handle: () => Effect.void,
                                }),
                                Effect.catch(() => Effect.void),
                                Effect.as(Msg.Ready()),
                            ),
                    ),
                );
                const Root = Html.component({
                    name: "CachedControlRoot",
                    model: Schema.Boolean,
                    message: Msg,
                })
                    .make({
                        init: () => false,
                        update: { Prepare: $ => $.run(Prepare.make()), Ready: () => true },
                        view: (h, ready) =>
                            h.main.children(
                                h.button.on("click", Msg.Prepare()).children("Prepare control"),
                                ready && Entry(h, { props: {} }),
                            ),
                    })
                    .pipe(Component.provide(Layer.merge(Cell.layer, layer)));
                const play = yield* HtmlPlay.make(Root, {});
                yield* play.click("Prepare control");
                yield* play.expect(Locator.text("Mounted fallback")).toExist();
            }),
    );
});
