import { Context, Effect, Layer, Schema, Stream, SubscriptionRef } from "effect";
import { Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

// How many times each cell's loader has run, kept for the page to show.

const cellNames = [
    "NotesPage",
    "NoteDetail",
    "Comments",
    "Author",
    "Recent",
    "ArchivePage",
] as const;
type CellName = (typeof cellNames)[number];

const Counts = Schema.Record(Schema.String, Schema.Number);
type Counts = typeof Counts.Type;

/** Loader runs per cell, since the app mounted. */
export class Runs extends Context.Service<Runs, SubscriptionRef.SubscriptionRef<Counts>>()(
    "example/Runs",
) {
    static readonly layer = Layer.effect(this, SubscriptionRef.make<Counts>({}));
}

/** Counts one run of `cell`'s loader. */
export const countRun = (cell: CellName) =>
    Effect.flatMap(Runs, runs =>
        SubscriptionRef.update(runs, counts => ({ ...counts, [cell]: (counts[cell] ?? 0) + 1 })),
    );

const RunsMessage = UiSchema.TaggedEnum({ Counted: { counts: Counts }, ClickedReset: {} });

/** The loader runs since the last reset, one count per cell. */
export const RunCounts = Html.component({
    name: "RunCounts",
    model: Schema.Struct({ counts: Counts, since: Counts }),
    message: RunsMessage,
}).make({
    init: () => ({ counts: {}, since: {} }),
    update: {
        Counted: ($, { counts }) => $.evolve({ counts: () => counts }),
        ClickedReset: $ => $.evolve({ since: () => $.model.counts }),
    },
    subscriptions: () => [
        Subscription.make(
            "example/Runs",
            Stream.unwrap(Effect.map(Runs, SubscriptionRef.changes)).pipe(
                Stream.map(counts => RunsMessage.Counted({ counts })),
            ),
        ),
    ],
    view: (h, { counts, since }) =>
        h.aside
            .class("runs")
            .attr("aria-label", "Loader runs")
            .children(
                h.strong.children("Loader runs"),
                h.ul.children(
                    ...cellNames.map(name =>
                        h.li.children(`${name}: ${(counts[name] ?? 0) - (since[name] ?? 0)}`),
                    ),
                ),
                h.button.on("click", RunsMessage.ClickedReset()).children("Reset counts"),
            ),
});
