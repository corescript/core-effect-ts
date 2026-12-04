/**
 * @title Recognized class factories instead of computed base classes (PORT-005)
 *
 * A native target recognizes a class declaration by its base. Extend one of
 * the recognized factories, or write an ordinary class; a base computed by any
 * other call, such as a mixin, is JavaScript-only.
 */
import { Data, Equal, Schema } from "@corescript/std";

// JavaScript-only: the base class is computed by a call.
const withTimestamps = <T extends new (...args: Array<any>) => object>(Base: T) =>
    class extends Base {
        createdAt = 0;
    };
class Entity {}
export class TimestampedEntity extends withTimestamps(Entity) {}
new TimestampedEntity().createdAt; // => 0

// Portable: an ordinary class.
export class PortableEntity {
    createdAt = 0;
}

// Portable: the recognized factories.
export class Point extends Data.Class<{ readonly x: number; readonly y: number }> {}
Equal.equals(new Point({ x: 1, y: 2 }), new Point({ x: 1, y: 2 })); // => true

export class NotFound extends Data.TaggedError("NotFound")<{ readonly url: string }> {}
new NotFound({ url: "/missing" })._tag; // => "NotFound"

export class User extends Schema.Class<User>("app/User")({ name: Schema.String }) {}
new User({ name: "Ada" }).name; // => "Ada"
