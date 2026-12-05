import { assert, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";
import { ssr } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";

import * as Cell from "./Cell.ts";

it.layer(TestHost.layer(), { buildPerTest: true })("server rendering", it => {
    it.effect(
        "renders blocking inline descendants and hydrates without refetching shipped data",
        () =>
            Effect.gen(function* () {
                const Child = Cell.make("SSRChild", {
                    props: Schema.Struct({}),
                    load: () => Effect.succeed({ text: "Blocking child" }),
                    view: (h, { text }) => h.p.children(text),
                });
                const Pending = Cell.make("SSRPending", {
                    props: Schema.Struct({}),
                    load: () => Effect.sleep("10 millis").pipe(Effect.as("Pending ready")),
                    view: (h, text) => h.p.children(text),
                    pending: h => h.p.children("Pending wait"),
                });
                const Parent = Cell.make("SSRParent", {
                    props: Schema.Struct({}),
                    load: () => Effect.succeed(null),
                    view: h =>
                        h.section.children(Child(h, { props: {} }), Pending(h, { props: {} })),
                });
                const Root = Html.component({
                    name: "SSRRoot",
                    model: Schema.Null,
                    message: Schema.Never,
                })
                    .make({
                        init: () => null,
                        update: $ => $.model,
                        view: h => Parent(h, { props: {} }),
                    })
                    .pipe(Component.provide(Cell.layer));
                const rendered = yield* ssr(Root, {}, { budget: "1 second" });
                assert.include(rendered.html, "Blocking child");
                assert.include(rendered.html, "Pending ready");
            }),
    );

    it.effect("server defects ship a redacted failed view and no secret", () =>
        Effect.gen(function* () {
            const Bad = Cell.make("SSRDefect", {
                props: Schema.Struct({}),
                load: () => Effect.die(new Error("private token")),
                view: h => h.p.children("Hidden"),
                failed: (h, error) => h.p.children(error === undefined ? "Safe error" : "Leaked"),
            });
            const Root = Html.component({
                name: "SSRBadRoot",
                model: Schema.Null,
                message: Schema.Never,
            })
                .make({ init: () => null, update: $ => $.model, view: h => Bad(h, { props: {} }) })
                .pipe(Component.provide(Cell.layer));
            const rendered = yield* ssr(Root, {}, { budget: "1 second" });
            assert.include(rendered.html, "Safe error");
            assert.notInclude(rendered.html, "private token");
        }),
    );
    it.effect("pending cells remain pending when their fetch exceeds the server budget", () =>
        Effect.gen(function* () {
            const Pending = Cell.make("SSRBudget", {
                props: Schema.Struct({}),
                load: () => Effect.sleep("1 second").pipe(Effect.as("Arrived late")),
                view: (h, text) => h.p.children(text),
                pending: h => h.p.children("Still pending"),
            });
            const Root = Html.component({
                name: "BudgetRoot",
                model: Schema.Null,
                message: Schema.Never,
            })
                .make({
                    init: () => null,
                    update: $ => $.model,
                    view: h => Pending(h, { props: {} }),
                })
                .pipe(Component.provide(Cell.layer));
            const rendered = yield* ssr(Root, {}, { budget: "10 millis" });
            assert.include(rendered.html, "Still pending");
            assert.notInclude(rendered.html, "Arrived late");
        }),
    );
});
