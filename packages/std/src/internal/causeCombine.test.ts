/**
 * CS-0002 DEV-006: the runtime combines causes with Equal and Hash once they are loaded, as
 * `Cause.combine` does, and otherwise drops only the reasons identical to an earlier one. The tests
 * run in order in this file's own module graph, which loads Equal only in the second.
 */
import { expect, it } from "vitest";

import { causeCombine, causeFromReasons, Die, Fail } from "./core.ts";
import * as slots from "./equal.ts";

const error = { message: "boom" };
const failed = causeFromReasons([new Fail(error)]);
const failedAgain = causeFromReasons([new Fail(error)]);
const failedAlike = causeFromReasons([new Fail({ message: "boom" })]);

it("drops only identical reasons while Equal is not loaded", () => {
    expect(slots.installedEquals).toBeUndefined();
    expect(slots.installedHashing).toBeUndefined();

    expect(causeCombine(failed, failedAgain)).toBe(failed);
    expect(causeCombine(failed, failedAlike).reasons).toEqual([
        failed.reasons[0],
        failedAlike.reasons[0],
    ]);
    const died = causeFromReasons([new Die(error)]);
    expect(causeCombine(failed, died).reasons).toEqual([failed.reasons[0], died.reasons[0]]);
});

it("compares reasons structurally once Equal is loaded, as Cause.combine does", async () => {
    // Cause.combine depends on Equal and Hash, so loading Cause installs them.
    const Cause = await import("../Cause.ts");
    expect(slots.installedEquals).toBeDefined();
    expect(slots.installedHashing).toBeDefined();

    expect(causeCombine(failed, failedAlike)).toBe(failed);
    expect(Cause.combine(failed, failedAlike)).toBe(failed);
    const other = causeFromReasons([new Fail({ message: "other" })]);
    expect(causeCombine(failed, other).reasons).toEqual(Cause.combine(failed, other).reasons);
});
