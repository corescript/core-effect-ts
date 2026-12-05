import { it } from "@effect/vitest";
import { Effect } from "effect";
import * as TestClock from "effect/testing/TestClock";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { Root } from "../src/Root.ts";

// The notes app on Effect UI's TestHost, with virtual time: every read sleeps on the Clock, so a
// test sees what shows between loads. Each mount builds its own notes, so tests don't share edits.

const button = (name: string) => HtmlLocator.role("button", { name });
const heading = (name: string) => HtmlLocator.role("heading", { name });
const cell = (name: string) => Locator.attr("data-cell", name);
const status = HtmlLocator.role("status");

const mount = HtmlPlay.make(Root, {});
type Play = Effect.Success<typeof mount>;

/** Each cell's loader runs since the last "Reset counts", as the page shows them. */
const expectRuns = (play: Play, runs: Readonly<Record<string, number>>) =>
    Effect.forEach(
        Object.entries(runs),
        ([name, count]) =>
            play
                .expect(
                    Locator.inside(
                        HtmlLocator.label("Loader runs"),
                        Locator.text(`${name}: ${count}`, { exact: true }),
                    ),
                )
                .toExist(),
        { discard: true },
    );

/** Mounts the app and lets everything on it load. */
const mountLoaded = Effect.gen(function* () {
    const play = yield* mount;
    yield* TestClock.adjust("2 seconds");
    return play;
});

/** Opens a note from the list and lets it, and what it places, load. */
const open = (play: Play, title: string) =>
    Effect.gen(function* () {
        yield* play.click(button(title));
        yield* TestClock.adjust("2 seconds");
    });

it.layer(TestHost.layer(), { buildPerTest: true })("the notes app", it => {
    it.effect(
        "shows the notes page once it has loaded, and Recent's pending view until it has",
        () =>
            Effect.gen(function* () {
                const play = yield* mount;
                yield* play.expect(status).toHaveText("Loading…");
                yield* play.expect(heading("Notes")).toBeAbsent();
                yield* TestClock.adjust("300 millis");
                yield* play.expect(heading("Notes")).toExist();
                yield* play.expect(Locator.text("Pick a note.")).toExist();
                yield* play.expect(Locator.text("Loading recently opened notes…")).toExist();
                yield* TestClock.adjust("1500 millis");
                yield* play.expect(Locator.text("Recently opened: Groceries, Trip")).toExist();
                yield* expectRuns(play, {
                    NotesPage: 1,
                    NoteDetail: 0,
                    Recent: 1,
                });
            }),
    );

    it.effect(
        "opening a note waits for the note, its comments and their authors, then shows them at once without loading them again",
        () =>
            Effect.gen(function* () {
                const play = yield* mountLoaded;
                yield* play.click(button("Reset counts"));
                yield* play.click(button("Groceries"));
                yield* play.expect(status).toHaveText("Loading…");
                // The note and its comments have loaded; the comments' authors haven't.
                yield* TestClock.adjust("1000 millis");
                yield* play.expect(Locator.text("Pick a note.")).toExist();
                yield* play.expect(heading("Groceries")).toBeAbsent();
                yield* TestClock.adjust("200 millis");
                yield* play.expect(heading("Groceries")).toExist();
                yield* play.expect(Locator.text("Oat milk, not almond.")).toExist();
                yield* play.expect(Locator.text("Grace Hopper")).toExist();
                yield* play.expect(status).toHaveText("");
                yield* TestClock.adjust("2 seconds");
                yield* expectRuns(play, {
                    NotesPage: 1,
                    NoteDetail: 1,
                    Comments: 1,
                    Author: 2,
                    Recent: 0,
                });
            }),
    );

    it.effect(
        "switching notes keeps the old note until the new one is ready, and keeps the likes and the draft",
        () =>
            Effect.gen(function* () {
                const play = yield* mountLoaded;
                yield* open(play, "Groceries");
                yield* play.type(HtmlLocator.label("Draft"), "Buy stamps");
                yield* play.click(button("Likes: 0"));
                yield* play.click(button("Likes: 1"));
                yield* play.click(button("Trip"));
                yield* TestClock.adjust("500 millis");
                yield* play.expect(heading("Groceries")).toExist();
                yield* play.expect(status).toHaveText("Loading…");
                yield* TestClock.adjust("2 seconds");
                yield* play.expect(heading("Trip")).toExist();
                yield* play.expect(Locator.text("Book the night train.")).toExist();
                yield* play.expect(Locator.text("Likes: 2")).toExist();
                yield* play.expect(HtmlLocator.label("Draft")).toHaveValue("Buy stamps");
            }),
    );

    it.effect(
        "Reload this note reloads the note's cell and the cells below it, showing them busy meanwhile",
        () =>
            Effect.gen(function* () {
                const play = yield* mountLoaded;
                yield* open(play, "Groceries");
                yield* play.click(button("Likes: 0"));
                yield* play.click(button("Reset counts"));
                yield* play.click(button("Reload this note"));
                yield* play.expect(cell("NoteDetail")).toHaveAttribute("aria-busy", "true");
                yield* play.expect(Locator.text("This note's cell is reloading.")).toExist();
                yield* play.expect(heading("Groceries")).toExist();
                yield* play.expect(Locator.text("Oat milk, not almond.")).toExist();
                yield* TestClock.adjust("2 seconds");
                yield* play.expect(cell("NoteDetail")).toHaveAttribute("aria-busy", "false");
                yield* play.expect(Locator.text("This note's cell is ready.")).toExist();
                yield* play.expect(Locator.text("Likes: 1")).toExist();
                yield* expectRuns(play, { NotesPage: 0, NoteDetail: 1, Comments: 1, Author: 2 });
            }),
    );

    it.effect("Reload comments, inside the comments' inline view, reloads only the comments", () =>
        Effect.gen(function* () {
            const play = yield* mountLoaded;
            yield* open(play, "Groceries");
            yield* play.click(button("Reset counts"));
            yield* play.click(button("Reload comments"));
            yield* play.expect(cell("Comments")).toHaveAttribute("aria-busy", "true");
            yield* play.expect(cell("NoteDetail")).toHaveAttribute("aria-busy", "false");
            yield* play.expect(Locator.text("Oat milk, not almond.")).toExist();
            yield* TestClock.adjust("2 seconds");
            yield* play.expect(cell("Comments")).toHaveAttribute("aria-busy", "false");
            yield* expectRuns(play, { NoteDetail: 0, Comments: 1, Author: 2 });
        }),
    );

    it.effect("a cell's own reload Command reaches it from outside", () =>
        Effect.gen(function* () {
            const play = yield* mountLoaded;
            yield* open(play, "Groceries");
            yield* play.click(button("Reset counts"));
            yield* play.click(button("Reload every note"));
            yield* TestClock.adjust("2 seconds");
            yield* expectRuns(play, { NotesPage: 0, NoteDetail: 1, Comments: 0 });

            yield* play.click(button("Reset counts"));
            yield* play.click(button("Reload this note's comments"));
            yield* TestClock.adjust("2 seconds");
            yield* expectRuns(play, { NotesPage: 0, NoteDetail: 0, Comments: 1, Author: 2 });
        }),
    );

    it.effect("adding a comment reloads the cells tagged with comments, in place", () =>
        Effect.gen(function* () {
            const play = yield* mountLoaded;
            yield* open(play, "Groceries");
            yield* play.click(button("Reset counts"));
            yield* play.click(button("Add a comment"));
            yield* TestClock.adjust("2 seconds");
            yield* play.expect(Locator.text("Comment 1 from this page.")).toExist();
            yield* play.expect(Locator.text("You")).toExist();
            yield* expectRuns(play, { NoteDetail: 0, Comments: 1 });
        }),
    );

    it.effect("a missing note shows its typed error inside the note's cell", () =>
        Effect.gen(function* () {
            const play = yield* mountLoaded;
            yield* play.type(HtmlLocator.label("Draft"), "Kept");
            yield* open(play, "A missing note");
            yield* play
                .expect(Locator.inside(cell("NoteDetail"), HtmlLocator.role("alert")))
                .toHaveText("There is no note 404.");
            yield* play.expect(heading("Notes")).toExist();
            yield* play.expect(HtmlLocator.label("Draft")).toHaveValue("Kept");
            yield* play.expect(Locator.text("Recently opened: Groceries, Trip")).toExist();
        }),
    );

    it.effect("comments that can't load show their typed error inside the comments' cell", () =>
        Effect.gen(function* () {
            const play = yield* mountLoaded;
            yield* open(play, "Reading list");
            yield* play.expect(heading("Reading list")).toExist();
            yield* play
                .expect(Locator.inside(cell("Comments"), HtmlLocator.role("alert")))
                .toHaveText("Comments on note 4 are unavailable right now.");
            yield* play.expect(Locator.text("This note's cell is ready.")).toExist();
        }),
    );

    it.effect(
        "an archived note escalates out of the page's get, so the root opens the archive and the note never shows",
        () =>
            Effect.gen(function* () {
                const play = yield* mountLoaded;
                yield* play.click(button("Old plans (archived)"));
                // The note is still loading, so the notes page stays.
                yield* TestClock.adjust("300 millis");
                yield* play.expect(heading("Notes")).toExist();
                yield* play.expect(status).toHaveText("Loading…");
                yield* play.expect(heading("Old plans")).toBeAbsent();
                yield* TestClock.adjust("2 seconds");
                yield* play.expect(heading("Archive")).toExist();
                yield* play
                    .expect(status)
                    .toHaveText("“Old plans” is archived, so the archive opened instead.");
                yield* play.expect(heading("Old plans")).toBeAbsent();
            }),
    );

    it.effect(
        "a note archived while it is open escalates after mount to the root's Escalation handler",
        () =>
            Effect.gen(function* () {
                const play = yield* mountLoaded;
                yield* open(play, "Trip");
                yield* play.click(button("Archive this note"));
                yield* TestClock.adjust("2 seconds");
                yield* play.expect(heading("Archive")).toExist();
                yield* play
                    .expect(status)
                    .toHaveText("“Trip” was archived while it was open, so the archive opened.");
                yield* play
                    .expect(
                        Locator.inside(cell("ArchivePage"), Locator.text("Trip", { exact: true })),
                    )
                    .toExist();
                yield* play.click(button("Notes"));
                yield* TestClock.adjust("2 seconds");
                yield* play.expect(heading("Notes")).toExist();
                yield* play.expect(button("Trip")).toBeAbsent();
                yield* play.expect(button("Trip (archived)")).toExist();
            }),
    );
});
