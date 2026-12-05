// An ESM consumer of the packed tarball. `mise run ui-cell:consumer` type-checks it against the
// published declarations and runs it under Node: cells mounted on Effect UI's TestHost, with
// Cell.layer and no Router.
import type { Layer } from "effect";

import { Cell } from "@corescript/ui-cell";
import * as CellModule from "@corescript/ui-cell/Cell";
import { Effect, Schema } from "effect";
import { Component, Query } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

function expectEqual(actual: unknown, expected: unknown, what: string): void {
    if (actual !== expected) {
        throw new Error(`${what}: expected ${String(expected)}, received ${String(actual)}`);
    }
}

expectEqual(CellModule, Cell, "the Cell subpath and the barrel's Cell are one module");
const services: Layer.Layer<CellModule.ReloadCell | CellModule.HandleEscalation> = Cell.layer;

class Missing extends Schema.TaggedError<Missing>()("Missing", { id: Schema.String }) {}

const Props = Schema.Struct({ id: Schema.String });
const loads: Array<string> = [];

const NoteView = Html.component({
    name: "NoteView",
    props: Schema.Struct({ title: Schema.String }),
    model: Schema.Null,
    message: Schema.Never,
}).make({
    init: () => null,
    update: $ => $.model,
    view: h => h.h1.children(h.props.title),
});

// A blocking cell rendering a component, whose props are the loader's result.
const Note = Cell.make("Note", {
    props: Props,
    load: ({ id }) =>
        Effect.sync(() => {
            loads.push(`Note ${id}`);
            return { title: `Note ${id}` };
        }),
    view: NoteView,
});

// A blocking cell rendering a view function, whose typed failure stays inside it.
const Body = Cell.make("Body", {
    props: Props,
    error: Missing,
    load: ({ id }) =>
        Effect.gen(function* () {
            loads.push(`Body ${id}`);
            if (id === "missing") return yield* new Missing({ id });
            return { text: `The body of ${id}` };
        }),
    view: (h, { text }) => h.p.children(text),
    failed: (h, error) =>
        h.p.children(error === undefined ? "Something went wrong." : `No body for ${error.id}.`),
});

const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Never })
    .make({
        init: () => null,
        update: $ => $.model,
        view: h =>
            h.main.children(
                Note(h, { props: { id: "one" } }),
                Body(h, { key: "one", props: { id: "one" } }),
                Body(h, { key: "missing", props: { id: "missing" } }),
            ),
    })
    .pipe(Component.provide(services));

expectEqual(Note.blocking && Body.blocking, true, "cells without a pending view block");

await Effect.runPromise(
    Effect.gen(function* () {
        const play = yield* HtmlPlay.make(Page, {});
        yield* play.expect(Locator.attr("data-cell", "Note")).toExist();
        yield* play.expect(Locator.text("Note one")).toExist();
        yield* play.expect(Locator.text("The body of one")).toExist();
        yield* play.expect(Locator.text("No body for missing.")).toExist();
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
);
expectEqual(
    loads.toSorted().join(", "),
    "Body missing, Body one, Note one",
    "each mounted cell loads once",
);

const loaded = await Effect.runPromise(Note.get({ id: "two" }).pipe(Effect.provide(Query.layer())));
expectEqual(loaded.title, "Note two", "Cell.get settles with the loader's result");

// Never called: these lines prove the declarations are precise and the exports map is closed.
export async function publishedContract(): Promise<void> {
    // @ts-expect-error a component view's props are the loader's result.
    Cell.make("Mismatch", { props: Props, load: () => Effect.succeed(1), view: NoteView });
    // @ts-expect-error internal modules are not exported.
    await import("@corescript/ui-cell/internal/cell");
}
