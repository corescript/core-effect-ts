import { Cell } from "@corescript/ui-cell";
import { Context, Data, Effect, Layer, Ref, Schema } from "effect";
import { Command, Component, Query } from "effect/ui";

// The notes, their reads and their edits. Every read sleeps, so loading is something you can see.

export const Note = Schema.Struct({
    id: Schema.String,
    title: Schema.String,
    archived: Schema.Boolean,
});
export type Note = typeof Note.Type;

export const Comment = Schema.Struct({ author: Schema.String, body: Schema.String });
export type Comment = typeof Comment.Type;

/** Carried by every read of the notes themselves: archiving a note invalidates it. */
export const NotesTag = Query.Tag("notes");
/** Carried by every read of comments: adding one invalidates it. */
export const CommentsTag = Query.Tag("comments");

/** A note that doesn't exist. Its cell shows it in place. */
export class NoteMissing extends Schema.TaggedError<NoteMissing>()("NoteMissing", {
    id: Schema.String,
}) {}

/** Comments that can't be read. Their cell shows it in place. */
export class CommentsUnavailable extends Schema.TaggedError<CommentsUnavailable>()(
    "CommentsUnavailable",
    { noteId: Schema.String },
) {}

/** An archived note. It is escalated: it leaves its cell for whoever opened the note. */
export class NoteArchived extends Data.TaggedError("NoteArchived")<{ readonly title: string }> {
    readonly [Cell.EscalatedSymbol] = true as const;
}

interface Notebook {
    readonly notes: ReadonlyArray<Note>;
    readonly comments: Readonly<Record<string, ReadonlyArray<Comment>>>;
    readonly added: number;
}

const authors: Readonly<Record<string, string>> = {
    ada: "Ada Lovelace",
    grace: "Grace Hopper",
    you: "You",
};

/** The notes, edited in memory. Each mounted app has its own. */
class Notes extends Context.Service<Notes, Ref.Ref<Notebook>>()("example/Notes") {
    static readonly layer = Layer.effect(
        this,
        Ref.make<Notebook>({
            notes: [
                { id: "1", title: "Groceries", archived: false },
                { id: "2", title: "Trip", archived: false },
                { id: "3", title: "Old plans", archived: true },
                { id: "4", title: "Reading list", archived: false },
            ],
            comments: {
                "1": [
                    { author: "ada", body: "Oat milk, not almond." },
                    { author: "grace", body: "And coffee." },
                ],
                "2": [{ author: "grace", body: "Book the night train." }],
            },
            added: 0,
        }),
    );
}

export class ListNotes extends Query.Service<ListNotes>()("notes/ListNotes", {
    success: Schema.Array(Note),
    staleTime: "1 minute",
    tags: [NotesTag],
}) {
    static readonly layer = this.toLayer(
        Effect.gen(function* () {
            const notes = yield* Notes;
            return () =>
                Effect.sleep("300 millis").pipe(
                    Effect.andThen(Ref.get(notes)),
                    Effect.map(book => book.notes),
                );
        }),
    );
}

export class GetNote extends Query.Service<GetNote>()("notes/GetNote", {
    args: { id: Schema.String },
    success: Schema.NullOr(Note),
    staleTime: "1 minute",
    tags: [NotesTag],
}) {
    static readonly layer = this.toLayer(
        Effect.gen(function* () {
            const notes = yield* Notes;
            return ({ id }) =>
                Effect.sleep("400 millis").pipe(
                    Effect.andThen(Ref.get(notes)),
                    Effect.map(book => book.notes.find(note => note.id === id) ?? null),
                );
        }),
    );
}

export class GetComments extends Query.Service<GetComments>()("notes/GetComments", {
    args: { noteId: Schema.String },
    success: Schema.Array(Comment),
    error: CommentsUnavailable,
    staleTime: "0 seconds",
}) {
    static readonly layer = this.toLayer(
        Effect.gen(function* () {
            const notes = yield* Notes;
            return ({ noteId }) =>
                Effect.gen(function* () {
                    yield* Effect.sleep("600 millis");
                    const { comments } = yield* Ref.get(notes);
                    const found = comments[noteId];
                    if (found === undefined) return yield* new CommentsUnavailable({ noteId });
                    return found;
                });
        }),
    );
}

export class GetAuthor extends Query.Service<GetAuthor>()("notes/GetAuthor", {
    args: { handle: Schema.String },
    success: Schema.String,
    staleTime: "1 minute",
}) {
    static readonly layer = this.toLayer(({ handle }) =>
        Effect.sleep("200 millis").pipe(Effect.as(authors[handle] ?? handle)),
    );
}

export class GetRecent extends Query.Service<GetRecent>()("notes/GetRecent", {
    success: Schema.Array(Schema.String),
    staleTime: "1 minute",
}) {
    static readonly layer = this.toLayer(() =>
        Effect.sleep("1500 millis").pipe(Effect.as(["Groceries", "Trip"])),
    );
}

/** Adds a comment to a note, then invalidates every cell tagged with comments. */
export class AddComment extends Command.Service<AddComment>()("notes/AddComment", {
    args: { noteId: Schema.String },
    invalidates: () => [CommentsTag],
}) {
    static readonly layer = this.toLayer(
        Effect.gen(function* () {
            const notes = yield* Notes;
            return ({ noteId }) =>
                Ref.update(notes, book => ({
                    ...book,
                    added: book.added + 1,
                    comments: {
                        ...book.comments,
                        [noteId]: [
                            ...(book.comments[noteId] ?? []),
                            { author: "you", body: `Comment ${book.added + 1} from this page.` },
                        ],
                    },
                })).pipe(Effect.as(Component.noop));
        }),
    );
}

/** Archives a note, then invalidates every cell tagged with notes. */
export class ArchiveNote extends Command.Service<ArchiveNote>()("notes/ArchiveNote", {
    args: { id: Schema.String },
    invalidates: () => [NotesTag],
}) {
    static readonly layer = this.toLayer(
        Effect.gen(function* () {
            const notes = yield* Notes;
            return ({ id }) =>
                Ref.update(notes, book => ({
                    ...book,
                    notes: book.notes.map(note =>
                        note.id === id ? { ...note, archived: true } : note,
                    ),
                })).pipe(Effect.as(Component.noop));
        }),
    );
}

export const NotesLayer = Layer.mergeAll(
    ListNotes.layer,
    GetNote.layer,
    GetComments.layer,
    GetAuthor.layer,
    GetRecent.layer,
    AddComment.layer,
    ArchiveNote.layer,
).pipe(Layer.provide(Notes.layer));
