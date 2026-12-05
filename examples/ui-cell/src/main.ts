import { Effect, Layer } from "effect";
import { BrowserHost } from "effect/ui/html";

import { Root } from "./Root.ts";

const Main = BrowserHost.mount(Root, {}, document.getElementById("app")!);

Layer.launch(Main).pipe(Effect.runFork);
