import { Cell } from "@corescript/ui-cell";
import { Effect, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import {
    AddComment,
    ArchiveNote,
    CommentsTag,
    CommentsUnavailable,
    GetAuthor,
    GetComments,
    GetNote,
    GetRecent,
    ListNotes,
    Note,
    NoteArchived,
    NoteMissing,
    NotesTag,
} from "./notes.ts";
import { Open, Place } from "./places.ts";
import { countRun } from "./runs.ts";

// The notes app's cells: two pages, a note with comments by authors inside the notes page, and a
// list of recent notes that never holds the page up.

/** Blocking, with an inline view. */
const Author = Cell.make("Author", {
    props: Schema.Struct({ handle: Schema.String }),
    load: ({ handle }) =>
        countRun("Author").pipe(
            Effect.andThen(GetAuthor.get({ handle })),
            Effect.map(name => ({ name })),
        ),
    view: (h, { name }) => h.span.children(name),
});

const ReloadMessage = UiSchema.TaggedEnum({ Clicked: {} });

/** A button that reloads the nearest cell above it, whichever that is. */
const ReloadNearest = Html.component({
    name: "ReloadNearest",
    props: Schema.Struct({ label: Schema.String }),
    model: Schema.Null,
    message: ReloadMessage,
}).make({
    init: () => null,
    update: $ => Cell.reload($),
    view: h => h.button.on("click", ReloadMessage.Clicked()).children(h.props.label),
});

/**
 * Blocking, with an inline view that places a blocking Author for each comment: the comments show
 * only once their authors have loaded. Unavailable comments stay inside this cell.
 */
export const Comments = Cell.make("Comments", {
    props: Schema.Struct({ noteId: Schema.String }),
    load: ({ noteId }) =>
        countRun("Comments").pipe(
            Effect.andThen(GetComments.get({ noteId })),
            Effect.map(comments => ({ comments })),
        ),
    error: CommentsUnavailable,
    view: (h, { comments }) =>
        h.section.children(
            h.h3.children("Comments"),
            comments.length === 0
                ? h.p.children("No comments yet.")
                : h.ul.children(
                      ...comments.map((comment, index) =>
                          h.li.children(
                              comment.body,
                              Author(h, { key: String(index), props: { handle: comment.author } }),
                          ),
                      ),
                  ),
            ReloadNearest(h, { props: { label: "Reload comments" } }),
        ),
    failed: (h, error) =>
        h.p
            .attr("role", "alert")
            .children(
                error === undefined
                    ? "The comments couldn't load."
                    : `Comments on note ${error.noteId} are unavailable right now.`,
            ),
    tags: [CommentsTag],
});

const NoteMessage = UiSchema.TaggedEnum({
    ClickedLike: {},
    ClickedReload: {},
    ClickedAddComment: {},
    ClickedArchive: {},
});

/** A note, whose likes are its Model: they survive reloads and a change of note. */
const NoteView = Html.component({
    name: "NoteView",
    props: Schema.Struct({ note: Note }),
    model: Schema.Number,
    message: NoteMessage,
    reads: { cell: Cell.Current },
}).make({
    init: () => 0,
    update: {
        ClickedLike: $ => $.model + 1,
        ClickedReload: $ => Cell.reload($),
        ClickedAddComment: $ => $.run(AddComment.make({ noteId: $.props.note.id })),
        ClickedArchive: $ => $.run(ArchiveNote.make({ id: $.props.note.id })),
    },
    view: (h, likes) =>
        h.article.children(
            h.h2.children(h.props.note.title),
            h.p.children(`This note's cell is ${h.reads.cell.status}.`),
            h.p.children(
                h.button.on("click", NoteMessage.ClickedLike()).children(`Likes: ${likes}`),
                h.button.on("click", NoteMessage.ClickedReload()).children("Reload this note"),
                h.button.on("click", NoteMessage.ClickedAddComment()).children("Add a comment"),
                h.button.on("click", NoteMessage.ClickedArchive()).children("Archive this note"),
            ),
            Comments(h, { props: { noteId: h.props.note.id } }),
        ),
});

/**
 * Blocking, with a component view. A missing note stays inside this cell; an archived one is
 * escalated to whoever opened it.
 */
export const NoteDetail = Cell.make("NoteDetail", {
    props: Schema.Struct({ id: Schema.String }),
    load: ({ id }) =>
        Effect.gen(function* () {
            yield* countRun("NoteDetail");
            const note = yield* GetNote.get({ id });
            if (note === null) return yield* new NoteMissing({ id });
            if (note.archived) return yield* new NoteArchived({ title: note.title });
            return { note };
        }),
    error: NoteMissing,
    view: NoteView,
    failed: (h, error) =>
        h.p
            .attr("role", "alert")
            .children(
                error === undefined ? "This note couldn't load." : `There is no note ${error.id}.`,
            ),
    tags: [NotesTag],
});

/** Has a pending view, so it never holds anything up. */
const Recent = Cell.make("Recent", {
    props: Schema.Struct({}),
    load: () =>
        countRun("Recent").pipe(
            Effect.andThen(GetRecent.get({})),
            Effect.map(titles => ({ titles })),
        ),
    view: (h, { titles }) => h.p.children(`Recently opened: ${titles.join(", ")}`),
    pending: h => h.p.children("Loading recently opened notes…"),
});

const LayoutMessage = UiSchema.TaggedEnum({
    ChangedDraft: { value: Schema.String },
    ClickedNote: { id: Schema.String },
    ClickedReloadNotes: {},
    ClickedReloadComments: { noteId: Schema.String },
});

/** The notes page, whose draft is its Model: it survives opening another note. */
const NotesLayout = Html.component({
    name: "NotesLayout",
    props: Schema.Struct({ notes: Schema.Array(Note), selected: Schema.NullOr(Schema.String) }),
    model: Schema.String,
    message: LayoutMessage,
}).make({
    init: () => "",
    update: {
        ChangedDraft: (_, { value }) => value,
        ClickedNote: ($, { id }) => $.run(Open.make({ place: Place.Notes({ selected: id }) })),
        ClickedReloadNotes: $ => $.run(NoteDetail.reload()),
        ClickedReloadComments: ($, { noteId }) => $.run(Comments.reload({ noteId })),
    },
    view: (h, draft) =>
        h.main.children(
            h.h1.children("Notes"),
            h.p.children(
                h.label.attr("for", "draft").children("Draft"),
                " ",
                h.input
                    .attr("id", "draft")
                    .value(draft)
                    .on("input", ({ value }) => LayoutMessage.ChangedDraft({ value })),
                " stays while you switch notes.",
            ),
            h.ul.children(
                ...h.props.notes.map(note =>
                    h.li.children(
                        h.button
                            .attr("aria-pressed", note.id === h.props.selected ? "true" : "false")
                            .on("click", LayoutMessage.ClickedNote({ id: note.id }))
                            .children(note.archived ? `${note.title} (archived)` : note.title),
                    ),
                ),
                h.li.children(
                    h.button
                        .attr("aria-pressed", h.props.selected === "404" ? "true" : "false")
                        .on("click", LayoutMessage.ClickedNote({ id: "404" }))
                        .children("A missing note"),
                ),
            ),
            h.props.selected === null
                ? h.p.children("Pick a note.")
                : h.section.children(
                      h.p.children(
                          h.button
                              .on("click", LayoutMessage.ClickedReloadNotes())
                              .children("Reload every note"),
                          h.button
                              .on(
                                  "click",
                                  LayoutMessage.ClickedReloadComments({
                                      noteId: h.props.selected,
                                  }),
                              )
                              .children("Reload this note's comments"),
                      ),
                      NoteDetail(h, { props: { id: h.props.selected } }),
                  ),
            Recent(h, { props: {} }),
        ),
});

/** Blocking: the notes page, with the selected note. */
export const NotesPage = Cell.make("NotesPage", {
    props: Schema.Struct({ selected: Schema.NullOr(Schema.String) }),
    load: ({ selected }) =>
        countRun("NotesPage").pipe(
            Effect.andThen(ListNotes.get({})),
            Effect.map(notes => ({ notes, selected })),
        ),
    view: NotesLayout,
    tags: [NotesTag],
});

/** Blocking, with an inline view: the archived notes. */
export const ArchivePage = Cell.make("ArchivePage", {
    props: Schema.Struct({}),
    load: () =>
        countRun("ArchivePage").pipe(
            Effect.andThen(ListNotes.get({})),
            Effect.map(notes => ({
                titles: notes.filter(note => note.archived).map(note => note.title),
            })),
        ),
    view: (h, { titles }) =>
        h.main.children(
            h.h1.children("Archive"),
            titles.length === 0
                ? h.p.children("Nothing is archived.")
                : h.ul.children(...titles.map(title => h.li.children(title))),
        ),
    tags: [NotesTag],
});
