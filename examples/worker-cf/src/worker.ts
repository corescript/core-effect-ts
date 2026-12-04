import { ManagedRuntime } from "@corescript/std";
import { env } from "cloudflare:workers";

import * as Guestbook from "./Guestbook.ts";
import { handle } from "./routes.ts";

// One runtime per isolate, shared by its requests. Making it does no I/O, which workerd forbids at
// module scope; its layer is built when the first request runs.
const runtime = ManagedRuntime.make(Guestbook.layer(env.GUESTBOOK));

export default {
    fetch: request => runtime.runPromise(handle(request)),
} satisfies ExportedHandler<Env>;
