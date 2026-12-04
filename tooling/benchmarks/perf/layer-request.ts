/**
 * The request path of a service application: one `ManagedRuntime.runPromise` per request, of an
 * effect that reads two services its Layer provides. An operation is one request.
 */
import { Context, Effect, Layer, ManagedRuntime } from "effect";

import { benchmark } from "./shared/harness.ts";

class Users extends Context.Service<Users, { readonly name: (id: number) => string }>()("Users") {}

class Greeter extends Context.Service<Greeter, { readonly greet: (name: string) => string }>()(
    "Greeter",
) {}

const requests = 30_000;

const runtime = ManagedRuntime.make(
    Layer.mergeAll(
        Layer.succeed(Users, { name: id => `user-${id}` }),
        Layer.succeed(Greeter, { greet: name => `Hello, ${name}!` }),
    ),
);

const handle = (id: number) =>
    Effect.gen(function* () {
        const users = yield* Users;
        const greeter = yield* Greeter;
        return greeter.greet(users.name(id));
    });

await benchmark([
    {
        name: "run-promise",
        operations: requests,
        run: async () => {
            let length = 0;
            for (let id = 0; id < requests; id++)
                length += (await runtime.runPromise(handle(id))).length;
            return length;
        },
        expected: Array.from({ length: requests }, (_, id) => `Hello, user-${id}!`.length).reduce(
            (sum, length) => sum + length,
        ),
    },
]);

await runtime.dispose();
