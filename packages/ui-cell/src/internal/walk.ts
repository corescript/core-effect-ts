import type { Component, View } from "effect/ui";

import type { Registered } from "./registry.ts";

import { ofComponent } from "./registry.ts";

/** A cell a view places, with the props it passes. */
export interface Placed {
    readonly cell: Registered;
    readonly props: unknown;
}

type Walkable = Pick<Component.Mountable.Members<unknown, unknown>, "init" | "view">;

const isWalkable = (component: unknown): component is Walkable =>
    (typeof component === "function" || typeof component === "object") &&
    component !== null &&
    "init" in component &&
    typeof component.init === "function" &&
    "view" in component &&
    typeof component.view === "function";

const isNode = (input: unknown): input is View.Node<unknown, unknown> =>
    typeof input === "object" && input !== null && "_tag" in input;

/**
 * The cells `component`'s first render places, rendered with `props`, as `Router.prefetch`'s
 * private walk finds a page's queries (UPSTREAM UI-28): `init` (its Commands dropped), then `view`
 * with no query results, into component children and the content passed to their slots. A cell is
 * recorded and not entered: its own fetch walks it.
 *
 * Reads of the nearest cell see it ready; other optional owners are absent. It doesn't run
 * headless components' closures, enter lazy components that haven't loaded or features, or go
 * further into a component whose `init` or `view` throws.
 */
export const placedCells = (
    component: unknown,
    props: unknown,
    nearestCell: object,
): ReadonlyArray<Placed> => {
    const found: Array<Placed> = [];
    const shared: Component.SharedLookup = (owner, optional) => {
        if (owner === nearestCell) return { status: "ready" };
        if (optional === true) return undefined;
        throw new Error("A required owner other than the nearest cell isn't above the walk");
    };
    const visitComponent = (component: unknown, props: unknown): void => {
        const cell = ofComponent(component);
        if (cell !== undefined) {
            found.push({ cell, props });
            return;
        }
        if (!isWalkable(component)) return;
        let rendered: View.Node<unknown, unknown>;
        try {
            const model = component.init(props).model;
            rendered = component.view(
                model,
                props,
                undefined,
                undefined,
                undefined,
                shared,
            ) as View.Node<unknown, unknown>;
        } catch {
            return;
        }
        visitNode(rendered);
    };
    const visitInput = (input: unknown): void => {
        if (Array.isArray(input)) {
            for (const item of input) visitInput(item);
        } else if (isNode(input)) {
            visitNode(input);
        }
    };
    const visitNode = (node: View.Node<unknown, unknown>): void => {
        switch (node._tag) {
            case "Text":
            case "Outlet":
                return;
            case "Element":
                for (const child of node.children) visitNode(child);
                return;
            case "Child":
                // What a parent passes for a child's slots is the parent's content.
                for (const input of Object.values(node.slots ?? {})) visitInput(input);
                // A headless child's view is a closure over its parts, which this walk doesn't run.
                if (node.view !== undefined) return;
                visitComponent(node.component, node.props);
                return;
        }
    };
    visitComponent(component, props);
    return found;
};
