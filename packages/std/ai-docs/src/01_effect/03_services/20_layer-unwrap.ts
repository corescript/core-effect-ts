/**
 * @title Creating Layers from configuration and/or Effects
 *
 * Build a layer dynamically from an Effect / Config with `Layer.unwrap`.
 */
import { Config, ConfigProvider, Context, Effect, Layer, Schema } from "@corescript/std";

export class MessageStoreError extends Schema.TaggedError<MessageStoreError>()(
    "MessageStoreError",
    { cause: Schema.Defect() },
) {}

export interface MessageStore {
    append(message: string): Effect.Effect<void>;
    readonly all: Effect.Effect<ReadonlyArray<string>>;
}
export const MessageStore = Context.Service<MessageStore>("myapp/MessageStore");

export const MessageStoreInMemory = Layer.effect(
    MessageStore,
    Effect.sync(() => {
        const messages: Array<string> = [];

        return MessageStore.of({
            append: message =>
                Effect.sync(() => {
                    messages.push(message);
                }),
            all: Effect.sync(() => [...messages]),
        });
    }),
);

export const messageStoreRemote = (url: URL) =>
    Layer.effect(
        MessageStore,
        Effect.try({
            try: () => {
                // In a real app this is where you would open a network connection.
                const messages: Array<string> = [];

                return MessageStore.of({
                    append: message =>
                        Effect.sync(() => {
                            messages.push(`[${url.host}] ${message}`);
                        }),
                    all: Effect.sync(() => [...messages]),
                });
            },
            catch: cause => new MessageStoreError({ cause }),
        }),
    );

export const MessageStoreLive = Layer.unwrap(
    Effect.gen(function* () {
        // Read config inside an Effect, then choose which concrete layer to use.
        const useInMemory = yield* Config.Boolean("MESSAGE_STORE_IN_MEMORY").pipe(
            Config.withDefault(false),
        );

        if (useInMemory) {
            return MessageStoreInMemory;
        }

        const remoteUrl = yield* Config.URL("MESSAGE_STORE_URL");
        return messageStoreRemote(remoteUrl);
    }),
);

const program = Effect.gen(function* () {
    const store = yield* MessageStore;
    yield* store.append("hello");
    return yield* store.all;
});

// Configuration comes from the current ConfigProvider, environment variables
// by default. Provide another one to choose the configuration explicitly.
const withConfig = (config: Record<string, string>) =>
    program.pipe(
        Effect.provide(MessageStoreLive),
        Effect.provide(ConfigProvider.layer(ConfigProvider.fromUnknown(config))),
    );

await Effect.runPromise(withConfig({ MESSAGE_STORE_IN_MEMORY: "true" })); // => ["hello"]
await Effect.runPromise(withConfig({ MESSAGE_STORE_URL: "https://messages.example.com" })); // => ["[messages.example.com] hello"]
