import type { Browser } from "playwright";

import { Context, Effect, Layer } from "@corescript/std";
import { assert, layer } from "@corescript/vitest";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { preview } from "vite";

/** The built app (`vite build`), served by `vite preview` with the stub catalog API. */
const App = Context.Service<{ readonly url: string }>("test/App");

const AppPreview = Layer.effect(
    App,
    Effect.acquireRelease(
        Effect.promise(() =>
            preview({
                root: fileURLToPath(new URL("..", import.meta.url)),
                preview: { port: 0 },
                logLevel: "warn",
            }),
        ),
        server => Effect.promise(() => server.close()),
    ).pipe(Effect.map(server => ({ url: server.resolvedUrls!.local[0]! }))),
);

const Chromium = Context.Service<Browser>("test/Chromium");

const ChromiumHeadless = Layer.effect(
    Chromium,
    Effect.acquireRelease(
        Effect.promise(() => chromium.launch()),
        browser => Effect.promise(() => browser.close()),
    ),
);

/** A fresh page (with empty storage) showing the app, closed when the test ends. */
const openApp = Effect.gen(function* () {
    const { url } = yield* App;
    const browser = yield* Chromium;
    const page = yield* Effect.acquireRelease(
        Effect.promise(() => browser.newPage()),
        page => Effect.promise(() => page.close()),
    );
    const errors: Array<Error> = [];
    page.on("pageerror", error => errors.push(error));
    yield* Effect.promise(() => page.goto(url));
    yield* Effect.addFinalizer(() => Effect.sync(() => assert.deepStrictEqual(errors, [])));
    return page;
});

layer(Layer.mergeAll(AppPreview, ChromiumHeadless))("the built app", it => {
    it.effect("finds books as the user types", () =>
        Effect.gen(function* () {
            const page = yield* openApp;
            yield* Effect.promise(async () => {
                await page.getByText("Search the catalog by title or author.").waitFor();
                await page.getByRole("searchbox").fill("le guin");
                await page.getByText("3 found for “le guin”.").waitFor();
                assert.deepStrictEqual(await page.getByRole("listitem").allTextContents(), [
                    "The Left Hand of Darkness — Ursula K. Le Guin, 1969",
                    "The Dispossessed — Ursula K. Le Guin, 1974",
                    "A Wizard of Earthsea — Ursula K. Le Guin, 1968",
                ]);
            });
        }),
    );

    it.effect("explains a query too short to search", () =>
        Effect.gen(function* () {
            const page = yield* openApp;
            yield* Effect.promise(async () => {
                await page.getByRole("searchbox").fill("d");
                await page.getByText("Type at least two characters.").waitFor();
            });
        }),
    );

    it.effect("aborts the request for a query the user typed past", () =>
        Effect.gen(function* () {
            const page = yield* openApp;
            const searchFor = (query: string) => (request: { url(): string }) =>
                new URL(request.url()).searchParams.get("q") === query;
            yield* Effect.promise(async () => {
                const firstRequest = page.waitForRequest(searchFor("du"));
                await page.getByRole("searchbox").fill("du");
                await firstRequest;
                const aborted = page.waitForEvent("requestfailed", searchFor("du"));
                await page.getByRole("searchbox").fill("dune");
                assert.strictEqual((await aborted).failure()?.errorText, "net::ERR_ABORTED");
                await page.getByText("2 found for “dune”.").waitFor();
            });
        }),
    );

    it.effect("restores the last search when the page reloads", () =>
        Effect.gen(function* () {
            const page = yield* openApp;
            yield* Effect.promise(async () => {
                await page.getByRole("searchbox").fill("kindred");
                await page.getByText("1 found for “kindred”.").waitFor();
                await page.reload();
                await page.getByText("1 found for “kindred”.").waitFor();
                assert.strictEqual(await page.getByRole("searchbox").inputValue(), "kindred");
            });
        }),
    );
});
