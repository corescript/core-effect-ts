import type { Effect, Option } from "effect";
import type { Query } from "effect/ui";

/** What the walk, the fetch and the reload Command need to know about a cell. */
export interface Registered {
    readonly name: string;
    readonly blocking: boolean;
    /** The cell's view component, which the walk renders with a loader result. */
    readonly view: unknown;
    /** The loader's result for `props`, once the cell's blocking subtree has loaded. */
    readonly get: (props: unknown) => Effect.Effect<unknown, unknown, Query.Cache>;
    /** The view's props the entry for `props` holds, without fetching: none unless it has loaded them. */
    readonly shown: (props: unknown) => Effect.Effect<Option.Option<unknown>, never, Query.Cache>;
    /** Marks the entry for `props` stale; a watched entry refetches. */
    readonly invalidate: (props: unknown) => Effect.Effect<void, never, Query.Cache>;
    /** Marks every entry of the cell stale. */
    readonly invalidateAll: Effect.Effect<void, never, Query.Cache>;
}

// Keyed by the component a view places, which is what the walk finds.
const byComponent = new WeakMap<object, Registered>();
// Keyed by name, for the reload Command, whose args are Schema data. A redefinition (as a module
// reloads in development) replaces the earlier one.
const byName = new Map<string, Registered>();

export const register = (component: object, cell: Registered): void => {
    byComponent.set(component, cell);
    byName.set(cell.name, cell);
};

export const ofComponent = (component: unknown): Registered | undefined =>
    (typeof component === "function" || typeof component === "object") && component !== null
        ? byComponent.get(component)
        : undefined;

export const ofName = (name: string): Registered | undefined => byName.get(name);
