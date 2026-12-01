/**
 * CS-0002: "Zero module-top-level I/O or timer creation (no global Date.now(), Math.random(),
 * setTimeout, or MessageChannel at import time)", so a Cloudflare Worker can import any module.
 * Each public module is imported into a fresh module graph while the watched globals throw for
 * @corescript/std's own code.
 */
import { expect, it, vi } from "vitest";

/** A watched global that a module's evaluation called, and the source line that called it. */
interface Touch {
    readonly global: string;
    readonly caller: string;
}

interface NodeHost {
    readonly process: {
        getBuiltinModule(id: "node:fs"): {
            readdirSync(directory: URL, options: { readonly recursive: true }): Array<string>;
        };
    };
}

const watched: ReadonlyArray<readonly [name: string, owner: object, key: string]> = [
    ["setTimeout", globalThis, "setTimeout"],
    ["setInterval", globalThis, "setInterval"],
    ["setImmediate", globalThis, "setImmediate"],
    ["queueMicrotask", globalThis, "queueMicrotask"],
    ["MessageChannel", globalThis, "MessageChannel"],
    ["Date.now", Date, "now"],
    ["performance.now", performance, "now"],
    ["Math.random", Math, "random"],
    ["crypto.getRandomValues", crypto, "getRandomValues"],
];

const sourceDirectory = new URL(".", import.meta.url);
const testFile = new URL(import.meta.url);

// Vitest runs this file under Node; the package's own types are the web platform's.
const nodeHost = globalThis as unknown as NodeHost;

// Listed when the test runs rather than with `import.meta.glob`: Vitest caches this file's
// transform across runs, so a glob would miss a module added later.
const publicModules = nodeHost.process
    .getBuiltinModule("node:fs")
    .readdirSync(sourceDirectory, { recursive: true })
    .filter(path => path.endsWith(".ts") && !path.endsWith(".test.ts"))
    .filter(path => !path.split("/").includes("internal"))
    .sort();

/** The frame that called the function `callerFrame` is called from. */
const callerFrame = (): string => {
    const limit: unknown = Reflect.get(Error, "stackTraceLimit");
    Reflect.set(Error, "stackTraceLimit", 3);
    const frames = new Error().stack?.split("\n") ?? [];
    Reflect.set(Error, "stackTraceLimit", limit);
    return frames[3]?.trim() ?? "";
};

const locations = (url: URL): ReadonlyArray<string> => [url.href, decodeURIComponent(url.pathname)];

// The module runner calls some watched globals itself while it fetches modules (it times each
// fetch with `performance.now`), so only a call made directly by the package's code is a touch.
const isPackageFrame = (frame: string): boolean =>
    locations(sourceDirectory).some(directory => frame.includes(directory)) &&
    !locations(testFile).some(file => frame.includes(file));

const throwingStub = (name: string, original: Function, touches: Array<Touch>): Function =>
    function (this: unknown, ...args: Array<unknown>): unknown {
        const caller = callerFrame();
        if (isPackageFrame(caller)) {
            touches.push({ global: name, caller });
            throw new Error(`${name} was called while a module was being imported (${caller})`);
        }
        return new.target === undefined
            ? Reflect.apply(original, this, args)
            : Reflect.construct(original, args, new.target);
    };

const replaceWatched = (touches: Array<Touch>): (() => void) => {
    const restores = watched.map(([name, owner, key]) => {
        const descriptor = Object.getOwnPropertyDescriptor(owner, key);
        const original: unknown = Reflect.get(owner, key);
        if (typeof original !== "function") {
            throw new Error(`${name} is not a function in this runtime`);
        }
        Object.defineProperty(owner, key, {
            value: throwingStub(name, original, touches),
            configurable: true,
            writable: true,
        });
        return () => {
            if (descriptor === undefined) Reflect.deleteProperty(owner, key);
            else Object.defineProperty(owner, key, descriptor);
        };
    });
    return () => restores.forEach(restore => restore());
};

const touchesWhileImporting = async (module: string): Promise<ReadonlyArray<Touch>> => {
    vi.resetModules();
    const touches: Array<Touch> = [];
    const restore = replaceWatched(touches);
    try {
        // The specifier is only known at run time: the module list is read from disk.
        await import(/* @vite-ignore */ new URL(module, sourceDirectory).href);
    } catch (error) {
        if (touches.length === 0) throw error;
    } finally {
        restore();
    }
    return touches;
};

// Each test re-imports its module's whole graph after `vi.resetModules()`, and the first one also
// pays for transforming most of the package, which takes longer than Vitest's default 5 s on CI.
const importTimeout = 60_000;

for (const module of publicModules) {
    it(
        `${module} touches no timer, clock, random source or MessageChannel at import`,
        async () => {
            expect(await touchesWhileImporting(module)).toEqual([]);
        },
        importTimeout,
    );
}
