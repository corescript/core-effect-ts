/**
 * @title Test doubles instead of Layer.mock (PORT-003)
 *
 * `Layer.mock` fills in the members a test leaves out with a `Proxy`. Write the
 * test double out with `Layer.succeed`, and make the members a test never uses
 * die with a message.
 */
import { Context, Effect, Layer } from "@corescript/std";

export interface UserService {
    getUser(id: string): Effect.Effect<{ readonly id: string; readonly name: string }>;
    deleteUser(id: string): Effect.Effect<void>;
}
export const UserService = Context.Service<UserService>("app/UserService");

const greet = UserService.use(users => users.getUser("123")).pipe(
    Effect.map(user => `Hello, ${user.name}`),
);

// JavaScript-only: refused in portable code.
const MockUsers = Layer.mock(UserService, {
    getUser: id => Effect.succeed({ id, name: "Test User" }),
});
Effect.runSync(greet.pipe(Effect.provide(MockUsers))); // => "Hello, Test User"

// Portable: every member is written out.
export const TestUsers = Layer.succeed(
    UserService,
    UserService.of({
        getUser: id => Effect.succeed({ id, name: "Test User" }),
        deleteUser: () => Effect.die("UserService.deleteUser is not used by this test"),
    }),
);
Effect.runSync(greet.pipe(Effect.provide(TestUsers))); // => "Hello, Test User"
