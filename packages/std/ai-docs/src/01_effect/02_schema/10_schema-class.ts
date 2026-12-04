/**
 * @title Schema.Class, the class spelling
 *
 * `Schema.Class` defines a schema and a TypeScript class at once. Use it when a
 * model should be a class, for example to add methods. It is one of the class
 * factories every CoreScript target recognizes.
 */
import { Effect, Schema } from "@corescript/std";

// The identifier should include the package name and the path to the module.
export class User extends Schema.Class<User>("myapp/domain/User")({
    id: Schema.Int,
    name: Schema.NonEmptyString,
    email: Schema.String,
    role: Schema.Literals(["admin", "member"]),
}) {
    get isAdmin(): boolean {
        return this.role === "admin";
    }
}

// `UserType` will be the type `User`, as schema classes use the class type as
// the validated type.
export type UserType = (typeof User)["Type"];

// Access the encoded type with `typeof YourSchema["Encoded"]`.
export type UserEncoded = (typeof User)["Encoded"];

export const decodeUser = Schema.decodeUnknownEffect(User);
export const encodeUser = Schema.encodeEffect(User);

// Decoding produces instances of the class.
const user = await Effect.runPromise(
    decodeUser({ id: 1, name: "Ada", email: "ada@example.com", role: "admin" }),
);
user instanceof User; // => true
user.isAdmin; // => true

// Encoding turns an instance back into plain data.
await Effect.runPromise(encodeUser(user)); // => { id: 1, name: "Ada", email: "ada@example.com", role: "admin" }
