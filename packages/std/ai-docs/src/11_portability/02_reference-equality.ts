/**
 * @title Reference equality instead of Equal.byReference (PORT-002)
 *
 * `Equal.byReference` wraps an object in a `Proxy` to compare it by reference.
 * Mark the object itself with `Equal.byReferenceUnsafe`, or wrap it in a class
 * of your own.
 */
import { Equal, Hash } from "@corescript/std";

const settings = { theme: "dark" };
const sameContents = { theme: "dark" };

// Plain objects compare structurally.
Equal.equals(settings, sameContents); // => true

// JavaScript-only: refused in portable code.
Equal.equals(Equal.byReference({ theme: "dark" }), sameContents); // => false

// Portable: mark the object itself. The mark is permanent, and the same object
// comes back.
const marked = Equal.byReferenceUnsafe(settings);
marked === settings; // => true
Equal.equals(settings, sameContents); // => false

// Portable too: a class that defines its own equality.
export class Handle implements Equal.Equal {
    readonly target: object;
    constructor(target: object) {
        this.target = target;
    }
    [Equal.symbol](that: Equal.Equal): boolean {
        return that instanceof Handle && that.target === this.target;
    }
    [Hash.symbol](): number {
        return Hash.random(this.target);
    }
}
Equal.equals(new Handle(sameContents), new Handle(sameContents)); // => true
Equal.equals(new Handle(sameContents), new Handle({ theme: "dark" })); // => false
