// The Effect adapter of the Schema kernel (CS-0002 Layer 4, departure 2): the Effect operations the
// kernel continues a deferred step with, and the conversions between kernel steps and `Effect`s.
// The kernel reaches it through the slot in ./parser.ts, filled by `loadEffectAdapter`, which every
// constructor of an effectful schema part and every Effect API calls.
import type * as Effect from "../../Effect.ts";
import type * as Exit from "../../Exit.ts";
import type * as SchemaIssue from "../../SchemaIssue.ts";

import * as core from "../core.ts";
import * as effect from "../effect.ts";
import { toEffect } from "./cause.ts";
import * as InternalParser from "./parser.ts";

type Step = InternalParser.Step;
type AnyEffect = InternalParser.Deferred;

const fromExit = (exit: Exit.Exit<unknown, unknown>): InternalParser.Result =>
    InternalParser.fromEffect(exit) as InternalParser.Result;

const continueIterator = (
    iterator: Iterator<Step, unknown, unknown>,
    value: unknown,
): AnyEffect => {
    while (true) {
        const state = iterator.next(value);
        if (state.done) return core.exitSucceed(state.value);
        const step = state.value;
        if (!InternalParser.isResult(step)) {
            return effect.flatMap(step, value => continueIterator(iterator, value));
        }
        if (step._tag === "Failure") return toEffect(step);
        value = step.value;
    }
};

const adapter: InternalParser.EffectAdapter = {
    flatMap: (self, f) => effect.flatMap(self, value => toEffect(f(value))),
    flatMapResult: (self, f) =>
        effect.flatMap(effect.exit(self), exit => toEffect(f(fromExit(exit)))),
    suspend: f => effect.suspend(() => toEffect(f())),
    catchFailure: (self, f) =>
        effect.catchCause(toEffect(self), cause => toEffect(f(InternalParser.failCause(cause)))),
    mapIssuesLazily: (self, f) =>
        effect.catchCause(toEffect(self), cause =>
            effect.failCauseSync(() => effect.causeMap(cause, f)),
        ),
    mapBoth: (self, onSuccess, onFailure) => effect.mapBoth(self, { onSuccess, onFailure }),
    resumeIterator: (pending, iterator, restart) => {
        let isFirstExecution = true;
        return effect.suspend(() => {
            if (isFirstExecution) {
                isFirstExecution = false;
                return effect.flatMap(pending, value => continueIterator(iterator, value));
            }
            return effect.suspend(() => continueIterator(restart(), undefined));
        });
    },
    iterateConcurrent: (options, state, items, start, end, concurrency, pending) =>
        effect.iterateConcurrent<typeof state, (typeof items)[number]>()({
            onItem: (s, item, index) =>
                index === 0 ? pending : toEffect(options.onItem(s, item, index + start)),
            step: (s, item, exit, index) => {
                const terminal = options.step(s, item, fromExit(exit), index + start);
                return terminal && (toEffect(terminal) as Exit.Exit<void, SchemaIssue.Issue>);
            },
        })(state, items.slice(start), { concurrency, end: end - start }),
    toOptionEffect: (step, current) =>
        InternalParser.isSame(step)
            ? core.exitSucceed(InternalParser.toOption(current))
            : effect.mapEager(toEffect(step), InternalParser.toOption),
    // Services are erased, as upstream's sync adapters erase them: a missing one is a defect.
    runSync: self =>
        fromExit(effect.runSyncExit(self as Effect.Effect<unknown, SchemaIssue.Issue>)),
    toEffect,
};

/**
 * Installs the adapter into the kernel's slot. Constructors of effectful schema parts and the
 * Effect APIs call it, so a program that can hand the kernel a deferred step has loaded it.
 *
 * @internal
 */
export const loadEffectAdapter = (): InternalParser.EffectAdapter => {
    InternalParser.installEffectAdapter(adapter);
    return adapter;
};
