import { Log, LogLevel, Miniflare } from "miniflare";
import { readdirSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { compatibilityDate } from "./workerd.ts";

/**
 * CS-0002: a Cloudflare Worker can import any public module of @corescript/std. workerd evaluates a
 * Worker's modules in its global scope, where I/O, timers and random values are disallowed, when
 * it starts. This Worker's main module imports every public module of the built package there,
 * then one request runs a small Effect program: decoding, a sleep, a service from a scoped layer
 * and the disposal of the ManagedRuntime that provided it.
 */
const distribution = realpathSync(
    fileURLToPath(new URL("../../packages/std/dist/esm/", import.meta.url)),
);
const modules = readdirSync(distribution, { recursive: true, encoding: "utf8" })
    .filter(file => file.endsWith(".js"))
    .toSorted();

/** Whether package.json's `exports` let a consumer import the module, by its name or its directory's. */
const isPublic = (file: string): boolean => {
    const name = file.slice(0, -".js".length);
    const specifiers = [`@corescript/std/${name}`];
    if (name === "index") specifiers.push("@corescript/std");
    else if (name.endsWith("/index"))
        specifiers.push(`@corescript/std/${name.slice(0, -"/index".length)}`);
    return specifiers.some(specifier => {
        try {
            return (
                realpathSync(fileURLToPath(import.meta.resolve(specifier))) ===
                join(distribution, file)
            );
        } catch {
            return false;
        }
    });
};
const publicModules = modules.filter(isPublic);

const main = `${publicModules.map((file, index) => `import * as module${index} from "./${file}";`).join("\n")}
import { Context, Effect, Layer, ManagedRuntime, Schema } from "./index.js";

export default {
    async fetch() {
        let released = false;
        const Greeter = Context.Service("Greeter");
        const GreeterLive = Layer.effect(
            Greeter,
            Effect.acquireRelease(
                Effect.succeed({ greet: name => "Hello, " + name }),
                () => Effect.sync(() => { released = true; }),
            ),
        );
        const Person = Schema.Struct({ name: Schema.String, age: Schema.FiniteFromString });
        const runtime = ManagedRuntime.make(GreeterLive);
        const greeting = await runtime.runPromise(Effect.gen(function* () {
            const person = yield* Schema.decodeUnknownEffect(Person)({ name: "Ada", age: "36" });
            yield* Effect.sleep("10 millis");
            const greeter = yield* Greeter;
            return greeter.greet(person.name) + " (" + person.age + ")";
        }));
        await runtime.dispose();
        return Response.json({ greeting, released, modules: ${publicModules.length} });
    },
};
`;
const expected = { greeting: "Hello, Ada (36)", released: true, modules: publicModules.length };

/** Records what Miniflare reports at warning level or above. */
class RecordingLog extends Log {
    readonly #reports: Array<string>;
    constructor(reports: Array<string>) {
        super(LogLevel.WARN);
        this.#reports = reports;
    }
    protected override log(message: string): void {
        this.#reports.push(`Miniflare: ${message}`);
    }
}

const mainModule = "global-scope-worker.js";
const manifestModules = Object.fromEntries([
    [mainModule, { type: "esm" as const, contents: main }],
    ...modules.map(file => [
        file,
        { type: "esm" as const, contents: readFileSync(join(distribution, file), "utf8") },
    ]),
]);

/** Starts the Worker, sends it the request and returns everything that went wrong. */
const check = async (compatibilityFlags: Array<string>): Promise<Array<string>> => {
    const reports: Array<string> = [];
    const miniflare = new Miniflare({
        log: new RecordingLog(reports),
        // workerd reports an exception thrown while a module evaluates, and anything the Worker logs.
        handleStructuredLogs: ({ level, message }) => reports.push(`workerd ${level}: ${message}`),
        workers: [
            {
                config: {
                    name: "global-scope",
                    compatibilityDate,
                    compatibilityFlags,
                    manifest: { mainModule, modulesRoot: distribution, modules: manifestModules },
                },
            },
        ],
    });
    try {
        const response = await miniflare.dispatchFetch("http://localhost/", {
            signal: AbortSignal.timeout(30_000),
        });
        const body = await response.text();
        if (response.status !== 200 || body !== JSON.stringify(expected)) {
            reports.push(`The request answered ${response.status} ${body}`);
        }
    } catch (error) {
        reports.push(error instanceof Error ? error.message : String(error));
    } finally {
        // A Worker that failed to start fails to dispose with the same error, already reported.
        await miniflare.dispose().catch((error: unknown) => {
            if (reports.length === 0) reports.push(`Disposing: ${String(error)}`);
        });
    }
    return reports;
};

/**
 * Node.js compatibility is on by default from compatibility date 2026-08-04; the Worker also runs
 * with it turned off, as a Worker that has only the web platform's APIs.
 */
const variants: Record<string, Array<string>> = {
    "default flags": [],
    "without Node.js compatibility": ["no_nodejs_compat", "no_nodejs_compat_v2"],
};

for (const [variant, compatibilityFlags] of Object.entries(variants)) {
    const reports = await check(compatibilityFlags);
    const description = `workerd (${compatibilityDate}, ${variant})`;
    if (reports.length > 0) {
        console.error(`${description} failed:\n${reports.join("\n")}`);
        process.exitCode = 1;
    } else {
        console.log(
            `${description} imported ${publicModules.length} public modules of @corescript/std in global scope and served the request: ${JSON.stringify(expected)}.`,
        );
    }
}
