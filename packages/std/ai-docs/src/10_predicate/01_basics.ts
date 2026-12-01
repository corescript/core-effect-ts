/**
 * @title Using the Predicate module
 */
import { Predicate } from "@corescript/std";

export const describeThing = (thing: unknown): string => {
    if (Predicate.isObject(thing) && Predicate.hasProperty(thing, "a")) {
        if (Predicate.isNumber(thing.a)) {
            return `number ${thing.a}`;
        }
    }
    return "something else";
};

describeThing({ a: 1 }); // => "number 1"
describeThing({ a: "1" }); // => "something else"

// Compose predicates instead of writing new ones.
const isPositiveInteger = Predicate.and(Number.isInteger, (n: number) => n > 0);
[1, -1, 1.5].filter(isPositiveInteger); // => [1]
