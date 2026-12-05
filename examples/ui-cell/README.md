# Notes on cells: a Vite browser app

A small notes app built from [`@corescript/ui-cell`](../../packages/ui-cell) cells, imported by package name from the package's build, on upstream `effect`. Every read sleeps a little (200 ms to 1.5 s) so you can watch what shows while cells load. Each cell's element is outlined and labelled with its name, and dims while it is busy (`aria-busy`). The **Loader runs** line counts how often each cell's loader has run; **Reset counts** starts it from zero before you try something.

```sh
mise run examples:ui-cell        # builds @corescript/ui-cell, then Vite's dev server; open the URL it prints
mise run examples:ui-cell:test   # the app on Effect UI's TestHost under Node, with virtual time
```

There is no router. The root component keeps what is open (the notes, with one note selected or none, or the archive) in its Model. When you ask for something else, it runs the destination page cell's `get` inside the mounted tree and swaps only once that settles, so a page's blocking cells appear together in one render. Until then the status line says "Loading…" and the old view stays.

## Try it

| Do this                                                | What you should see                                                                                                                                                                                                                                             |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Load the page                                          | "Loading…", then the notes page. **Recent** shows its pending view for 1.5 s and holds nothing up.                                                                                                                                                              |
| Open **Groceries**                                     | Nothing changes for 1.2 s; then the note, its comments and their authors appear at once. The counts show NoteDetail, Comments and each Author ran once: mounting adopted what `get` loaded.                                                                     |
| Type a draft, like the note, then open **Trip**        | Groceries stays until Trip is ready. The draft (the page view's Model) and the likes (the note view's Model) survive the props change.                                                                                                                          |
| **Reload this note**                                   | The note keeps its content, dimmed, and says its cell is reloading until its comments and authors have reloaded too. NoteDetail, Comments and Author run again; NotesPage doesn't.                                                                              |
| **Reload comments** (inside the comments)              | Only Comments and its authors reload: the button reloads the nearest cell, which is the comments' inline view.                                                                                                                                                  |
| **Reload every note**, **Reload this note's comments** | Reloads targeted from the page: every NoteDetail entry without the cells below it, then one Comments entry with its authors.                                                                                                                                    |
| **Add a comment**                                      | The Command invalidates the `comments` tag, so the comments reload in place with the new one.                                                                                                                                                                   |
| **A missing note**                                     | The note's cell shows its typed error (`NoteMissing`) through `failed`; the draft, the list and Recent are untouched.                                                                                                                                           |
| **Reading list**                                       | The note shows, and its comments' cell shows their typed error (`CommentsUnavailable`).                                                                                                                                                                         |
| **Old plans (archived)**                               | The note's loader fails with `NoteArchived`, an escalated error: it leaves the cell, fails the page's `get`, and the root opens the archive instead. The note never shows.                                                                                      |
| **Archive this note**                                  | The Command invalidates the `notes` tag, so the open note reloads after it has mounted and escalates `NoteArchived`. With no `get` waiting, the cell hands it to the root's `Cell.Escalation` handler, which opens the archive. **Notes** lists it as archived. |

## What it exercises

| `@corescript/ui-cell`                       | Where                                                                                                                                         |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Blocking cells with a component view        | [`src/cells.ts`](src/cells.ts): `NotesPage` (its view keeps the draft) and `NoteDetail` (its view keeps the likes and reads `Cell.Current`)   |
| Blocking cells with an inline view, nested  | `Comments` places an `Author` cell for each comment; `ArchivePage`                                                                            |
| A `pending` view                            | `Recent`                                                                                                                                      |
| `get` inside the mounted tree               | [`src/Root.ts`](src/Root.ts): the `Prepare` Command waits on the destination page before the root shows it                                    |
| `Cell.reload($)`                            | `NoteView`'s **Reload this note**, and `ReloadNearest` inside `Comments`' inline view                                                         |
| `MyCell.reload(props?)`, `tags`             | `NotesLayout`'s targeted reloads; `AddComment` and `ArchiveNote` in [`src/notes.ts`](src/notes.ts) invalidate the `comments` and `notes` tags |
| `error` and `failed(h, error)`              | `NoteDetail` (`NoteMissing`) and `Comments` (`CommentsUnavailable`)                                                                           |
| `Cell.Escalated`, `Cell.Escalation`         | `NoteArchived` in [`src/notes.ts`](src/notes.ts); `Prepare` and `HandleEscalations` in [`src/Root.ts`](src/Root.ts)                           |
| `Cell.layer`                                | provided once by the root with `Component.provide`, with no `Router`                                                                          |
| Loader runs and states, as a user sees them | [`test/app.test.ts`](test/app.test.ts): each row above, on `TestHost` with `TestClock`                                                        |

Without a `Cell.Escalation` service, a cell that escalates after it has mounted shows its `failed` view with `undefined` instead.
