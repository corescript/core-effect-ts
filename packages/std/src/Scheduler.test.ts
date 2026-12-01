/**
 * CS-0002 DEV-008: the default scheduler yields with `setImmediate`, else `scheduler.postTask`,
 * else one MessageChannel created on first use, else `setTimeout(f, 0)`. Each case imports a fresh
 * Scheduler module, because the `setImmediate` check is made when the module loads.
 */
import { afterEach, expect, it, vi } from "vitest";

import type * as SchedulerModule from "./Scheduler.ts";

class FakeChannel {
    static readonly instances: Array<FakeChannel> = [];
    readonly port1: { onmessage: (() => void) | null } = { onmessage: null };
    readonly posted: Array<unknown> = [];
    readonly port2 = { postMessage: (message: unknown) => this.posted.push(message) };
    constructor() {
        FakeChannel.instances.push(this);
    }
}

const freshScheduler = async () => {
    vi.resetModules();
    // The specifier is fixed, but the module must be evaluated again under the stubbed globals.
    return import("./Scheduler.ts");
};

const scheduleOn = (Scheduler: typeof SchedulerModule, task: () => void) =>
    new Scheduler.MixedScheduler().makeDispatcher().scheduleTask(task, 0);

afterEach(() => {
    vi.unstubAllGlobals();
    FakeChannel.instances.length = 0;
});

it("yields through one MessageChannel, created on first use, without setImmediate or postTask", async () => {
    vi.stubGlobal("setImmediate", undefined);
    vi.stubGlobal("scheduler", undefined);
    vi.stubGlobal("MessageChannel", FakeChannel);
    const setTimeout = vi.fn();
    vi.stubGlobal("setTimeout", setTimeout);
    const Scheduler = await freshScheduler();
    expect(FakeChannel.instances).toHaveLength(0);

    const ran: Array<string> = [];
    scheduleOn(Scheduler, () => ran.push("first"));
    scheduleOn(Scheduler, () => ran.push("second"));
    expect(FakeChannel.instances).toHaveLength(1);
    const [channel] = FakeChannel.instances;
    expect(channel.posted).toHaveLength(2);

    channel.port1.onmessage!();
    channel.port1.onmessage!();
    expect(ran).toEqual(["first", "second"]);
    scheduleOn(Scheduler, () => ran.push("third"));
    channel.port1.onmessage!();
    expect(ran).toEqual(["first", "second", "third"]);
    expect(FakeChannel.instances).toHaveLength(1);
    expect(setTimeout).not.toHaveBeenCalled();
});

it("keeps scheduler.postTask ahead of MessageChannel", async () => {
    vi.stubGlobal("setImmediate", undefined);
    const postTask = vi.fn();
    vi.stubGlobal("scheduler", { postTask });
    vi.stubGlobal("MessageChannel", FakeChannel);
    scheduleOn(await freshScheduler(), () => {});
    expect(postTask).toHaveBeenCalledOnce();
    expect(FakeChannel.instances).toHaveLength(0);
});

it("keeps setImmediate ahead of every other source", async () => {
    const setImmediate = vi.fn();
    vi.stubGlobal("setImmediate", setImmediate);
    vi.stubGlobal("MessageChannel", FakeChannel);
    scheduleOn(await freshScheduler(), () => {});
    expect(setImmediate).toHaveBeenCalledOnce();
    expect(FakeChannel.instances).toHaveLength(0);
});

it("falls back to setTimeout without MessageChannel", async () => {
    vi.stubGlobal("setImmediate", undefined);
    vi.stubGlobal("scheduler", undefined);
    vi.stubGlobal("MessageChannel", undefined);
    const setTimeout = vi.fn();
    vi.stubGlobal("setTimeout", setTimeout);
    scheduleOn(await freshScheduler(), () => {});
    expect(setTimeout).toHaveBeenCalledOnce();
    expect(setTimeout.mock.calls[0][1]).toBe(0);
});
