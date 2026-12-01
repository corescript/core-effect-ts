// The `Cause` a kernel failure stands for, built from internal/core.ts alone, so synchronous APIs
// report defects exactly as upstream without the fiber runtime.
import type * as Cause from "../../Cause.ts";
import type * as Exit from "../../Exit.ts";
import type * as SchemaIssue from "../../SchemaIssue.ts";

import * as core from "../core.ts";
import * as InternalParser from "./parser.ts";

/** `Cause.map` @internal */
export const mapCause = <E, E2>(cause: Cause.Cause<E>, f: (error: E) => E2): Cause.Cause<E2> => {
    let hasFail = false;
    const reasons = cause.reasons.map(reason => {
        if (reason._tag === "Fail") {
            hasFail = true;
            return new core.Fail(f(reason.error), reason.annotations);
        }
        return reason;
    });
    return hasFail ? core.causeFromReasons(reasons) : (cause as Cause.Cause<never>);
};

/** @internal */
export const toCause = (failure: InternalParser.Failure): Cause.Cause<unknown> => {
    const cause = failure.cause;
    if (cause !== undefined) {
        return failure.map === undefined ? cause : mapCause(cause, failure.map);
    }
    return failure.issue !== undefined
        ? core.causeFail(failure.issue)
        : core.causeDie(failure.defect);
};

// Upstream's cached success for an unchanged input. The missing symbol brands it, so a module
// copy's kernel reads it as unchanged too.
const sameExit: Exit.Exit<unknown> = Object.assign(core.exitSucceed(InternalParser.missing), {
    [InternalParser.missing]: true,
});

/**
 * The `Effect` a kernel step stands for: the `Exit` of a result, built from internal/core.ts, or
 * the deferred step itself.
 *
 * @internal
 */
export const toEffect = (step: InternalParser.Step): InternalParser.Deferred => {
    if (!InternalParser.isResult(step)) return step;
    if (step._tag === "Failure")
        return core.exitFailCause(toCause(step)) as InternalParser.Deferred;
    return InternalParser.isSame(step) ? sameExit : core.exitSucceed(step.value);
};

/** @internal */
export const getSchemaIssue = (
    cause: Cause.Cause<SchemaIssue.Issue>,
): SchemaIssue.Issue | undefined => InternalParser.failCause(cause).issue;

/** upstream's `getSchemaIssueOrThrow` for a kernel failure @internal */
export function getSchemaIssueOrThrow(
    failure: InternalParser.Failure,
    message: string,
): SchemaIssue.Issue {
    const issue = failure.issue;
    if (issue === undefined) {
        throw new Error(message, { cause: toCause(failure) });
    }
    return issue;
}

/**
 * The `Error` `getSchemaIssueOrThrow` throws for a failure that is a defect alone, for callers
 * that catch the defect themselves, such as standalone AOT codecs.
 *
 * @internal
 */
export const defectError = (defect: unknown, message: string): Error =>
    new Error(message, { cause: core.causeDie(defect) });

/**
 * Applies `f` to the failure's first Fail error when every reason is a Fail, as upstream's sync
 * adapters do after `Cause.map(cause, f)`; `undefined` otherwise.
 *
 * @internal
 */
export const mapFirstError = <A>(
    failure: InternalParser.Failure,
    f: (error: unknown) => A,
): A | undefined => {
    const cause = failure.cause;
    if (cause === undefined) {
        return failure.issue === undefined ? undefined : f(failure.issue);
    }
    const reasons = cause.reasons;
    if (reasons.length === 0 || reasons.some(reason => reason._tag !== "Fail")) return undefined;
    const error = (reasons[0] as Cause.Fail<unknown>).error;
    return f(failure.map === undefined ? error : failure.map(error));
};
