import type { Context } from "effect";
import type { Query } from "effect/ui";

import { Cell } from "@corescript/ui-cell";
import { Effect, Layer, Queue, Schema, Stream } from "effect";
import { Command, Component, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { ArchivePage, NotesPage } from "./cells.ts";
import { ListNotes, NoteArchived, NotesLayer } from "./notes.ts";
import { isSamePlace, Open, Place, Requests } from "./places.ts";
import { RunCounts, Runs } from "./runs.ts";

// The root, without a router: it keeps what is open in its Model, and opens something else only
// once that page's `get` has loaded its blocking subtree, as a router's navigation would.

const RootMessage = UiSchema.TaggedEnum({
    Requested: { place: Place, notice: Schema.NullOr(Schema.String) },
    Prepared: { place: Place },
    Archived: { place: Place, title: Schema.String },
});

/** What waiting on a page needs, as the pages' `get` lists it. */
type PageServices = Query.Cache | ListNotes | Runs;

const prepare = (place: Place): Effect.Effect<void, Cell.Escalated, PageServices> =>
    place._tag === "Notes"
        ? Effect.asVoid(NotesPage.get({ selected: place.selected }))
        : Effect.asVoid(ArchivePage.get({}));

/** Waits on the page for `place`. An archived note escalated out of it opens the archive instead. */
class Prepare extends Command.Service<Prepare>()("example/Prepare", {
    args: { place: Place },
    success: RootMessage,
}) {
    // Built in the tree with `Component.provide`, so its context holds the tree's own query cache
    // and every service the pages' cells need, more than `get`'s type lists.
    static readonly layer = this.toLayer(
        Effect.map(
            Effect.context<never>(),
            tree =>
                ({ place }: { readonly place: Place }) =>
                    prepare(place).pipe(
                        Effect.provide(tree as Context.Context<PageServices>),
                        Effect.match({
                            onSuccess: () => RootMessage.Prepared({ place }),
                            onFailure: error =>
                                error instanceof NoteArchived
                                    ? RootMessage.Archived({ place, title: error.title })
                                    : RootMessage.Prepared({ place }),
                        }),
                    ),
        ),
    );
}

/** Opens the archive for a note archived while it was open: its cell escalates after mount. */
const HandleEscalations = Layer.effect(
    Cell.Escalation,
    Effect.map(Requests, requests => ({
        handle: (error: Cell.Escalated) =>
            error instanceof NoteArchived
                ? Queue.offer(requests, {
                      place: Place.Archive(),
                      notice: `“${error.title}” was archived while it was open, so the archive opened.`,
                  }).pipe(Effect.asVoid)
                : Effect.logWarning("A cell escalated an error the root doesn't handle", error),
    })),
);

const page = <Msg>(h: Html.H<Msg>, place: Place) =>
    place._tag === "Notes"
        ? NotesPage(h, { props: { selected: place.selected } })
        : ArchivePage(h, { props: {} });

const RootView = Html.component({
    name: "Root",
    model: Schema.Struct({
        latest: Place,
        shown: Schema.NullOr(Place),
        notice: Schema.NullOr(Schema.String),
    }),
    message: RootMessage,
}).make({
    init: $ => {
        const place = Place.Notes({ selected: null });
        return $.set({ latest: place, shown: null, notice: null }).run(Prepare.make({ place }));
    },
    update: {
        // A request for what is already being opened changes nothing.
        Requested: ($, { place, notice }) =>
            isSamePlace(place, $.model.latest)
                ? $.model
                : $.set({ latest: place, shown: $.model.shown, notice }).run(
                      Prepare.make({ place }),
                  ),
        // Only the latest request is shown: one superseded meanwhile is dropped.
        Prepared: ($, { place }) =>
            isSamePlace(place, $.model.latest) ? $.evolve({ shown: () => place }) : $.model,
        Archived: ($, { place, title }) => {
            if (!isSamePlace(place, $.model.latest)) return $.model;
            const archive = Place.Archive();
            return $.set({
                latest: archive,
                shown: $.model.shown,
                notice: `“${title}” is archived, so the archive opened instead.`,
            }).run(Prepare.make({ place: archive }));
        },
    },
    subscriptions: () => [
        Subscription.make(
            "example/Requests",
            Stream.unwrap(Effect.map(Requests, Stream.fromQueue)).pipe(
                Stream.map(request => RootMessage.Requested(request)),
            ),
        ),
    ],
    view: (h, { latest, shown, notice }) =>
        h.div.children(
            h.nav.children(
                h.button
                    .attr("aria-pressed", latest._tag === "Notes" ? "true" : "false")
                    .on(
                        "click",
                        RootMessage.Requested({
                            place: Place.Notes({ selected: null }),
                            notice: null,
                        }),
                    )
                    .children("Notes"),
                h.button
                    .attr("aria-pressed", latest._tag === "Archive" ? "true" : "false")
                    .on("click", RootMessage.Requested({ place: Place.Archive(), notice: null }))
                    .children("Archive"),
            ),
            RunCounts(h, {}),
            h.p
                .attr("role", "status")
                .children(
                    shown === null || !isSamePlace(shown, latest) ? "Loading…" : (notice ?? ""),
                ),
            shown !== null && page(h, shown),
        ),
});

export const Root = RootView.pipe(
    Component.provide(
        Layer.mergeAll(Prepare.layer, Open.layer, HandleEscalations, Cell.layer).pipe(
            Layer.provideMerge(Layer.mergeAll(NotesLayer, Requests.layer, Runs.layer)),
        ),
    ),
);
