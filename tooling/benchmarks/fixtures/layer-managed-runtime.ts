// expect: Hello, Ada!
import { Context, Effect, Layer, ManagedRuntime } from "effect";

class Greeter extends Context.Service<Greeter, { readonly greet: (name: string) => string }>()(
    "Greeter",
) {}

const GreeterLive = Layer.succeed(Greeter, { greet: name => `Hello, ${name}!` });

const runtime = ManagedRuntime.make(GreeterLive);
const greeting = await runtime.runPromise(
    Effect.gen(function* () {
        const greeter = yield* Greeter;
        return greeter.greet("Ada");
    }),
);
await runtime.dispose();

console.log(greeting);
