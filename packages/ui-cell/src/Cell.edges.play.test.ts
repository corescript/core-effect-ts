import { assert, it } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";
import * as TestClock from "effect/testing/TestClock";
import { Command, Component, Query, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import * as Cell from "./Cell.ts";

class Missing extends Schema.TaggedError<Missing>()("Missing", { id: Schema.String }) {}
class Control extends Schema.TaggedError<Control>()("Control", { target: Schema.String }) {
    readonly [Cell.EscalatedSymbol] = true as const;
}
const Props = Schema.Struct({});
const root = <R>(child: Component.Mountable<{}, never, R>) =>
    Html.component({ name: "EdgeRoot", model: Schema.Null, message: Schema.Never })
        .make({
            init: () => null,
            update: $ => $.model,
            view: h => h.main.children(h.p.children("Outside"), child(h, { props: {} })),
        })
        .pipe(Component.provide(Cell.layer));

it.layer(TestHost.layer(), { buildPerTest: true })("cell failures", it => {
    it.effect("local typed failures reach failed and leave siblings loaded", () =>
        Effect.gen(function* () {
            const Bad = Cell.make("LocalFailure", {
                props: Props,
                error: Missing,
                load: () => Effect.fail(new Missing({ id: "missing" })),
                view: h => h.p.children("Unexpected"),
                failed: (h, error) => h.p.children(error?.id ?? "Redacted"),
            });
            const Good = Cell.make("Sibling", {
                props: Props,
                load: () => Effect.succeed("Sibling ready"),
                view: (h, text) => h.p.children(text),
            });
            const Parent = Cell.make("FailureParent", {
                props: Props,
                load: () => Effect.succeed(null),
                view: h => h.section.children(Bad(h, { props: {} }), Good(h, { props: {} })),
            });
            const play = yield* HtmlPlay.make(root(Parent), {});
            yield* play.expect(Locator.text("missing")).toExist();
            yield* play.expect(Locator.text("Sibling ready")).toExist();
            yield* play.expect(Locator.text("Outside")).toExist();
        }),
    );

    it.effect("defects are redacted and a targeted reload retries a failed child", () =>
        Effect.gen(function* () {
            let loads = 0;
            const Bad = Cell.make("RetryDefect", {
                props: Props,
                load: () =>
                    Effect.suspend(() =>
                        ++loads === 1
                            ? Effect.die(new Error("server secret"))
                            : Effect.succeed("Recovered"),
                    ),
                view: (h, text) => h.p.children(text),
                failed: (h, error) => h.p.children(error === undefined ? "Redacted" : "Leaked"),
            });
            const Msg = UiSchema.TaggedEnum({ Refresh: {} });
            const Root = Html.component({ name: "RetryRoot", model: Schema.Null, message: Msg })
                .make({
                    init: () => null,
                    update: $ => $.run(Bad.reload({})),
                    view: h =>
                        h.main.children(
                            h.button.on("click", Msg.Refresh()).children("Retry"),
                            Bad(h, { props: {} }),
                        ),
                })
                .pipe(Component.provide(Cell.layer));
            const play = yield* HtmlPlay.make(Root, {});
            yield* play.expect(Locator.text("Redacted")).toExist();
            yield* play.expect(Locator.text("server secret")).toBeAbsent();
            yield* play.click("Retry");
            yield* play.expect(Locator.text("Recovered")).toExist();
            assert.strictEqual(loads, 2);
        }),
    );

    it.effect("a blocking descendant's control signal fails get with the original error", () =>
        Effect.gen(function* () {
            const control = new Control({ target: "elsewhere" });
            const Child = Cell.make("ControlChild", {
                props: Props,
                load: () => Effect.fail(control),
                view: h => h.p.children("Hidden"),
            });
            const Parent = Cell.make("ControlParent", {
                props: Props,
                load: () => Effect.succeed(null),
                view: h => Child(h, { props: {} }),
            });
            const error = yield* Parent.get({}).pipe(Effect.flip);
            assert.strictEqual(error, control);
            assert.strictEqual(Cell.isEscalated(error), true);
            assert.strictEqual(Cell.isEscalated(new Missing({ id: "x" })), false);
        }).pipe(Effect.provide(Query.layer())),
    );

    it.effect("a pending control signal invokes the optional handler after mount", () =>
        Effect.gen(function* () {
            const handled: Cell.Escalated[] = [];
            const control = new Control({ target: "handled" });
            const Pending = Cell.make("PendingControl", {
                props: Props,
                load: () => Effect.sleep("100 millis").pipe(Effect.andThen(Effect.fail(control))),
                view: h => h.p.children("Hidden"),
                pending: h => h.p.children("Waiting control"),
                failed: h => h.p.children("Fallback"),
            });
            const Root = root(Pending).pipe(
                Component.provide(
                    Layer.succeed(Cell.Escalation, {
                        handle: error =>
                            Effect.sync(() => {
                                handled.push(error);
                            }),
                    }),
                ),
            );
            const play = yield* HtmlPlay.make(Root, {});
            yield* play.expect(Locator.text("Waiting control")).toExist();
            yield* TestClock.adjust("100 millis");
            assert.deepStrictEqual(handled, [control]);
            yield* play.expect(Locator.text("Fallback")).toBeAbsent();
        }),
    );

    it.effect("an unhandled mounted control signal renders failed with undefined", () =>
        Effect.gen(function* () {
            const Pending = Cell.make("UnhandledControl", {
                props: Props,
                load: () =>
                    Effect.sleep("100 millis").pipe(
                        Effect.andThen(Effect.fail(new Control({ target: "missing handler" }))),
                    ),
                view: h => h.p.children("Hidden"),
                pending: h => h.p.children("Waiting"),
                failed: (h, error) => h.p.children(error === undefined ? "Fallback" : "Leaked"),
            });
            const play = yield* HtmlPlay.make(root(Pending), {});
            yield* TestClock.adjust("100 millis");
            yield* play.expect(Locator.text("Fallback")).toExist();
        }),
    );

    it.effect("tag invalidation reloads the tagged cell in place", () =>
        Effect.gen(function* () {
            let loads = 0;
            const tag = Query.Tag("cell-test-tag");
            const Tagged = Cell.make("Tagged", {
                props: Props,
                tags: [tag],
                load: () => Effect.sync(() => String(++loads)),
                view: (h, text) => h.p.children(text),
            });
            class Touch extends Command.Service<Touch>()("CellTestTouch", {
                invalidates: () => [tag],
            }) {}
            const Msg = UiSchema.TaggedEnum({ Touch: {} });
            const Root = Html.component({ name: "TagRoot", model: Schema.Null, message: Msg })
                .make({
                    init: () => null,
                    update: $ => $.run(Touch.make()),
                    view: h =>
                        h.main.children(
                            h.button.on("click", Msg.Touch()).children("Touch"),
                            Tagged(h, { props: {} }),
                        ),
                })
                .pipe(
                    Component.provide(
                        Layer.merge(
                            Cell.layer,
                            Touch.toLayer(() => Effect.succeed(Component.noop)),
                        ),
                    ),
                );
            const play = yield* HtmlPlay.make(Root, {});
            yield* play.expect(Locator.text("1")).toExist();
            yield* play.click("Touch");
            yield* play.expect(Locator.text("2")).toExist();
        }),
    );
});
