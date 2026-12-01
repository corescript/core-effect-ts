// The synchronous parsing protocol of the Schema kernel (CS-0002 Layer 4, departure 1).
//
// A parser returns a `Step`: a kernel `Success` or `Failure`, or an `Effect` user code produced
// that is not an `Exit` (a *deferred* step). The kernel never builds an `Exit` or a `Cause`; it
// reads the ones user code returns by their shape, and the Effect adapter
// (internal/schema/effectAdapter.ts) converts at the boundary of the Effect world.
import type * as Cause from "../../Cause.ts";
import type * as Effect from "../../Effect.ts";
import type * as SchemaAST from "../../SchemaAST.ts";
import type * as SchemaIssue from "../../SchemaIssue.ts";

import * as Option from "../../Option.ts";
import { isIssue } from "../../SchemaIssue.ts";

/** @internal */
export const missing: unique symbol = Symbol.for("effect/schema/parser/missing");

// Brands both result prototypes with a string key, like `Exit`, so a module copy recognizes them.
const ResultTypeId = "~effect/schema/parser/Result";
// internal/core.ts's ExitTypeId: an `Exit` is read by its shape, without importing the runtime.
const ExitTypeId = "~effect/Exit";

/** A parser's synchronous success; `value` is `missing` for an absent key. @internal */
export interface Success<out A = unknown> {
    readonly _tag: "Success";
    readonly value: A;
}

/**
 * A parser's synchronous failure, standing for one `Cause`:
 *
 * - `Cause.fail(issue)` when `cause` is `undefined` and `issue` is set,
 * - `Cause.die(defect)` when both are `undefined`,
 * - `cause`, a cause user code failed with, whose Fail errors are passed through `map` first.
 *
 * `issue` is the issue upstream's `getSchemaIssue` finds in that cause: the first Fail error when
 * every reason is a Fail with a schema issue.
 *
 * @internal
 */
export interface Failure {
    readonly _tag: "Failure";
    readonly issue: SchemaIssue.Issue | undefined;
    readonly cause: Cause.Cause<unknown> | undefined;
    readonly map: ((error: unknown) => SchemaIssue.Issue) | undefined;
    readonly defect: unknown;
}

/** @internal */
export type Result<A = unknown> = Success<A> | Failure;

/**
 * An `Effect` user code returned that is not an `Exit`; its services are erased, as in
 * `SchemaParser.Parser`.
 *
 * @internal
 */
export type Deferred = Effect.Effect<unknown, SchemaIssue.Issue, any>;

/** @internal */
export type Step = Result | Deferred;

/** @internal */
export type Parser = (input: unknown, options: SchemaAST.ParseOptions) => Step;

class SuccessImpl implements Success {
    declare readonly _tag: "Success";
    readonly value: unknown;
    constructor(value: unknown) {
        this.value = value;
    }
    static {
        Object.assign(this.prototype, { _tag: "Success", [ResultTypeId]: true });
    }
}

class FailureImpl implements Failure {
    declare readonly _tag: "Failure";
    readonly issue: SchemaIssue.Issue | undefined;
    readonly cause: Cause.Cause<unknown> | undefined;
    readonly map: ((error: unknown) => SchemaIssue.Issue) | undefined;
    readonly defect: unknown;
    constructor(
        issue: SchemaIssue.Issue | undefined,
        cause: Cause.Cause<unknown> | undefined,
        map: ((error: unknown) => SchemaIssue.Issue) | undefined,
        defect: unknown,
    ) {
        this.issue = issue;
        this.cause = cause;
        this.map = map;
        this.defect = defect;
    }
    static {
        Object.assign(this.prototype, { _tag: "Failure", [ResultTypeId]: true });
    }
}

/** @internal */
export const succeed = (value: unknown): Success => new SuccessImpl(value);

/** @internal */
export const missingResult: Success = succeed(missing);

/**
 * The success of a parser that returns its present input unchanged. Its `value` is `missing`, so
 * resolve it against the input before it crosses a transformation or an Effect boundary.
 *
 * @internal
 */
export const same: Success = succeed(missing);

/** @internal */
export const voidResult: Success = succeed(undefined);

/** @internal */
export const fail = (issue: SchemaIssue.Issue): Failure =>
    new FailureImpl(issue, undefined, undefined, undefined);

/** @internal */
export const die = (defect: unknown): Failure =>
    new FailureImpl(undefined, undefined, undefined, defect);

const firstIssue = (
    cause: Cause.Cause<unknown>,
    map: ((error: unknown) => SchemaIssue.Issue) | undefined,
): SchemaIssue.Issue | undefined => {
    let issue: SchemaIssue.Issue | undefined;
    for (const reason of cause.reasons) {
        if (reason._tag !== "Fail") return undefined;
        const error = map === undefined ? reason.error : map(reason.error);
        if (!isIssue(error)) return undefined;
        issue ??= error;
    }
    return issue;
};

/** A failure with a cause user code produced. @internal */
export const failCause = (cause: Cause.Cause<unknown>): Failure =>
    new FailureImpl(firstIssue(cause, undefined), cause, undefined, undefined);

/** @internal */
export const isResult = (u: unknown): u is Result =>
    typeof u === "object" && u !== null && ResultTypeId in u;

/** @internal */
export const isSame = (step: unknown): boolean => step === same;

/** `Cause.map(failure, f)`: applies `f` to every schema failure, keeps defects. @internal */
export const mapIssues = (
    failure: Failure,
    f: (issue: SchemaIssue.Issue) => SchemaIssue.Issue,
): Failure => {
    const cause = failure.cause;
    if (cause === undefined) {
        return failure.issue === undefined ? failure : fail(f(failure.issue));
    }
    const previous = failure.map;
    const map =
        previous === undefined
            ? (f as (error: unknown) => SchemaIssue.Issue)
            : (error: unknown) => f(previous(error));
    return new FailureImpl(firstIssue(cause, map), cause, map, undefined);
};

/** Whether the failure stands for a cause without reasons. @internal */
export const isEmptyFailure = (failure: Failure): boolean =>
    failure.cause !== undefined && failure.cause.reasons.length === 0;

interface ExitShape {
    readonly _tag: "Success" | "Failure";
    readonly value: unknown;
    readonly cause: Cause.Cause<unknown>;
}

const isExit = (u: unknown): u is ExitShape =>
    typeof u === "object" && u !== null && ExitTypeId in u;

/**
 * Reads what user code returned where an `Effect` is expected: a kernel result stays, an `Exit`
 * becomes a result, anything else is deferred to the Effect adapter.
 *
 * @internal
 */
export const fromEffect = (effect: unknown): Step => {
    if (isResult(effect)) return effect;
    if (isExit(effect)) {
        if (effect._tag === "Failure") return failCause(effect.cause);
        // Upstream's cached success for an unchanged input, built by a module copy.
        return missing in effect && effect[missing] === true ? same : succeed(effect.value);
    }
    return effect as Deferred;
};

/** @internal */
export const toOption = <A>(value: A | typeof missing): Option.Option<A> =>
    value === missing ? Option.none() : Option.some(value as A);

/** @internal */
export const fromOption = <A>(option: Option.Option<A>): Success =>
    option._tag === "None" ? missingResult : succeed(option.value);

// -----------------------------------------------------------------------------
// The Effect adapter slot
// -----------------------------------------------------------------------------

/**
 * The Effect operations the kernel needs once user code hands it a deferred step. Each mirrors the
 * upstream combinator named in its comment; continuations return kernel steps. The adapter module
 * installs itself when a program builds anything that can produce such a step (an effectful
 * getter, a middleware, a declaration, a constructor default, a compiled decoder) or uses an
 * Effect API.
 *
 * @internal
 */
export interface EffectAdapter {
    /** `Effect.flatMap(self, f)` */
    readonly flatMap: (self: Deferred, f: (value: unknown) => Step) => Deferred;
    /** `Effect.flatMap(Effect.exit(self), exit => f(result))` */
    readonly flatMapResult: (self: Deferred, f: (result: Result) => Step) => Deferred;
    /** `Effect.suspend(f)` */
    readonly suspend: (f: () => Step) => Deferred;
    /** `Effect.catchCause(self, cause => f(failure))` */
    readonly catchFailure: (self: Failure | Deferred, f: (failure: Failure) => Step) => Deferred;
    /** `Effect.catchCause(self, cause => Effect.failCauseSync(() => Cause.map(cause, f)))` */
    readonly mapIssuesLazily: (
        self: Failure | Deferred,
        f: (issue: SchemaIssue.Issue) => SchemaIssue.Issue,
    ) => Deferred;
    /** `Effect.mapBoth(self, { onSuccess, onFailure })` */
    readonly mapBoth: (
        self: Deferred,
        onSuccess: (value: unknown) => unknown,
        onFailure: (issue: SchemaIssue.Issue) => SchemaIssue.Issue,
    ) => Deferred;
    /** `fromIteratorEagerUnsafe`'s continuation after a deferred step */
    readonly resumeIterator: (
        self: Deferred,
        iterator: Iterator<Step, unknown, unknown>,
        restart: () => Iterator<Step, unknown, unknown>,
    ) => Deferred;
    /** `iterateConcurrent` continued at `start`, whose item produced `pending` */
    readonly iterateConcurrent: <S, A>(
        options: IterateOptions<S, A>,
        state: S,
        items: ReadonlyArray<A>,
        start: number,
        end: number,
        concurrency: number,
        pending: Deferred,
    ) => Step | undefined;
    /**
     * A middleware's input: `Exit.succeed(toOption(current))` for an unchanged input, otherwise
     * `Effect.mapEager(step, toOption)`.
     */
    readonly toOptionEffect: (
        step: Step,
        current: unknown,
    ) => Effect.Effect<Option.Option<unknown>, SchemaIssue.Issue, unknown>;
    /** `Effect.runSyncExit(self)` */
    readonly runSync: (self: Deferred) => Result;
    /** The `Effect` a step stands for. */
    readonly toEffect: (step: Step) => Effect.Effect<unknown, SchemaIssue.Issue, unknown>;
}

/** @internal */
export interface IterateOptions<S, A> {
    readonly onItem: (state: S, item: A, index: number) => Step;
    readonly step: (state: S, item: A, result: Result, index: number) => Result | void;
}

let installed: EffectAdapter | undefined;

/** @internal */
export const installEffectAdapter = (adapter: EffectAdapter): void => {
    installed = adapter;
};

/** The adapter, when the program has loaded it. @internal */
export const effectAdapter = (): EffectAdapter | undefined => installed;

/** @internal */
export const adapterNotLoaded = (): Failure =>
    die(
        new Error(
            "Schema got an Effect that is not an Exit, which needs the Schema Effect adapter, and this program never loaded it. Build effectful schema parts with Schema.declare, SchemaGetter, SchemaTransformation or Schema.withConstructorDefault rather than constructing SchemaAST nodes or getters directly, or use an Effect API such as SchemaParser.decodeUnknownEffect, which load it.",
        ),
    );

/**
 * Hands a deferred step to the adapter, or dies with {@link adapterNotLoaded} in a program that
 * never loaded it.
 *
 * @internal
 */
export const withAdapter = (f: (adapter: EffectAdapter) => Step): Step =>
    installed === undefined ? adapterNotLoaded() : f(installed);

/**
 * What a built-in getter or declaration of the sync kernel returns where upstream returns an
 * `Exit`: that `Exit` once the adapter is loaded, the kernel result otherwise, when only the kernel
 * can consume it.
 *
 * @internal
 */
export const effectResult = (result: Result): Effect.Effect<any, SchemaIssue.Issue> =>
    (installed === undefined ? result : installed.toEffect(result)) as Effect.Effect<
        any,
        SchemaIssue.Issue
    >;
