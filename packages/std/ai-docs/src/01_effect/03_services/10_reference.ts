/**
 * @title Context.Reference
 *
 * For defining configuration values, feature flags, or any other service that has a default value.
 */
import { Context, Effect } from "@corescript/std";

export const FeatureFlag = Context.Reference<boolean>("myapp/FeatureFlag", {
    defaultValue: () => false,
});

// A reference never has to be provided: without a value, the default is used.
export const greeting = Effect.gen(function* () {
    const enabled = yield* FeatureFlag;
    return enabled ? "Hello from the new greeting" : "Hello";
});

await Effect.runPromise(greeting); // => "Hello"
await Effect.runPromise(greeting.pipe(Effect.provideService(FeatureFlag, true))); // => "Hello from the new greeting"
