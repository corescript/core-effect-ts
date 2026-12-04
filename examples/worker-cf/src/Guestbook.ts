import { Context, DateTime, Effect, Layer, Option, Schema, Stream } from "@corescript/std";

export const Entry = Schema.Struct({
    name: Schema.String,
    message: Schema.String,
    signedAt: Schema.String,
});
export type Entry = typeof Entry.Type;

/** The body of `POST /entries`. */
export const NewEntry = Schema.Struct({
    name: Schema.Trim.check(
        Schema.isNonEmpty({ message: "Sign with a name." }),
        Schema.isMaxLength(60, { message: "Keep the name under 60 characters." }),
    ),
    message: Schema.Trim.check(
        Schema.isNonEmpty({ message: "Leave a message." }),
        Schema.isMaxLength(500, { message: "Keep the message under 500 characters." }),
    ),
});
export type NewEntry = typeof NewEntry.Type;

export class StorageError extends Schema.TaggedError<StorageError>()("StorageError", {
    message: Schema.String,
}) {}

export interface Guestbook {
    readonly sign: (entry: NewEntry) => Effect.Effect<Entry, StorageError>;
    /** Every entry, oldest first. */
    readonly entries: Stream.Stream<Entry, StorageError>;
}

export const Guestbook = Context.Service<Guestbook>("worker-cf/Guestbook");

const decodeStored = Schema.decodeUnknownEffect(Schema.fromJsonString(Entry));

/**
 * A guestbook kept in a Workers KV namespace, one key per entry. A key starts with the time of
 * signing and KV lists keys in order, so listing them page by page reads the guestbook in order.
 */
export const layer = (
    namespace: KVNamespace,
    options: { readonly pageSize?: number } = {},
): Layer.Layer<Guestbook> => {
    const sign = Effect.fn("Guestbook.sign")(function* (entry: NewEntry) {
        const signed = { ...entry, signedAt: DateTime.formatIso(yield* DateTime.now) };
        yield* Effect.tryPromise({
            try: () =>
                namespace.put(
                    `entry/${signed.signedAt}/${crypto.randomUUID()}`,
                    JSON.stringify(signed),
                ),
            catch: () => new StorageError({ message: "The entry could not be saved." }),
        });
        return signed;
    });

    const keys = Stream.paginate<string | null, string, StorageError>(null, cursor =>
        Effect.tryPromise({
            try: () =>
                namespace.list({ prefix: "entry/", limit: options.pageSize ?? 1000, cursor }),
            catch: () => new StorageError({ message: "The guestbook could not be listed." }),
        }).pipe(
            Effect.map(page => {
                const next = page.list_complete ? Option.none() : Option.some(page.cursor);
                return [page.keys.map(key => key.name), next] as const;
            }),
        ),
    );

    const read = (key: string) =>
        Effect.tryPromise({
            try: () => namespace.get(key),
            catch: () => new StorageError({ message: `Entry ${key} could not be read.` }),
        }).pipe(
            Effect.flatMap(decodeStored),
            Effect.catchTag("SchemaError", () =>
                Effect.fail(new StorageError({ message: `Entry ${key} is corrupt.` })),
            ),
        );

    // Up to eight reads run at once; the stream still emits the entries in the order of the keys.
    const entries = keys.pipe(Stream.mapEffect(read, { concurrency: 8 }));

    return Layer.succeed(Guestbook, { sign, entries });
};
