// Installs the decoders that plugins/schemaCodecs.ts compiles ahead of time from src/domain.ts.
import "virtual:schema-codecs";
import { Effect, Layer, ManagedRuntime, Option, Stream } from "@corescript/std";

import * as Catalog from "./Catalog.ts";
import * as LastSearch from "./LastSearch.ts";
import { searchStates } from "./search.ts";
import { render } from "./view.ts";

const input = document.querySelector<HTMLInputElement>("#query")!;
const status = document.querySelector<HTMLElement>("#status")!;
const results = document.querySelector<HTMLElement>("#results")!;

const runtime = ManagedRuntime.make(Layer.mergeAll(Catalog.layer, LastSearch.layer(localStorage)));

const app = Effect.gen(function* () {
    const lastSearch = yield* LastSearch.LastSearch;
    const restored = yield* lastSearch.get;
    if (Option.isSome(restored)) input.value = restored.value;

    const typed = Stream.fromEventListener(input, "input").pipe(Stream.map(() => input.value));
    yield* searchStates(Stream.concat(Stream.succeed(input.value), typed)).pipe(
        Stream.runForEach(state => Effect.sync(() => render(status, results, state))),
    );
});

runtime.runFork(app);
