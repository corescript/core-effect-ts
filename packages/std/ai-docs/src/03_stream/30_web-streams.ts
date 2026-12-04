/**
 * @title Decoding and encoding Web Streams
 *
 * Read a `ReadableStream` (a `fetch` response body, a file, a socket) as a
 * Stream of validated records with `Stream.fromReadableStream` and `Schema`,
 * and write a Stream back out with `Stream.toReadableStream`. Both work the
 * same in browsers, Node and Cloudflare Workers.
 */
import { DateTime, Effect, Schema, Stream } from "@corescript/std";

// A log entry schema representing structured log events, one JSON document per
// line (NDJSON). `DateTimeUtcFromString` decodes an ISO-8601 string into a
// `DateTime.Utc`.
export const LogEntry = Schema.Struct({
    timestamp: Schema.DateTimeUtcFromString,
    level: Schema.Literals(["info", "warn", "error"]),
    message: Schema.String,
});
export type LogEntry = typeof LogEntry.Type;

// `fromJsonString` parses a JSON string, then decodes it with the schema.
const LogEntryFromJson = Schema.fromJsonString(LogEntry);

export class ReadError extends Schema.TaggedError<ReadError>()("ReadError", {
    cause: Schema.Defect(),
}) {}

// Decode a byte stream into validated log entries: bytes to text, text to lines,
// each line to a `LogEntry`. A line that does not decode fails the stream with
// a typed `SchemaError`.
export const decodeLogEntries = (body: ReadableStream<Uint8Array>) =>
    Stream.fromReadableStream({
        evaluate: () => body,
        onError: cause => new ReadError({ cause }),
    }).pipe(
        Stream.decodeText,
        Stream.splitLines,
        Stream.filter(line => line.trim() !== ""),
        Stream.mapEffect(line => Schema.decodeUnknownEffect(LogEntryFromJson)(line)),
    );

// Encode entries back into NDJSON bytes, as a `ReadableStream` that can be a
// `Response` body.
export const encodeLogEntries = (entries: Stream.Stream<LogEntry>) =>
    Stream.toReadableStream(
        entries.pipe(
            Stream.mapEffect(entry => Schema.encodeEffect(LogEntryFromJson)(entry)),
            Stream.map(line => `${line}\n`),
            Stream.encodeText,
            // A Response body cannot carry a typed error, so make failures defects.
            Stream.orDie,
        ),
    );

const ndjson =
    '{"timestamp":"2025-06-01T00:00:00.000Z","level":"info","message":"ok"}\n' +
    '{"timestamp":"2025-06-01T00:00:01.000Z","level":"error","message":"fail"}\n';

// A realistic pipeline: decode, keep the errors, re-encode.
const errorsOnly = decodeLogEntries(new Response(ndjson).body!).pipe(
    Stream.filter(entry => entry.level === "error"),
);
const entries = await Effect.runPromise(Stream.runCollect(errorsOnly));
entries.map(entry => DateTime.formatIso(entry.timestamp)); // => ["2025-06-01T00:00:01.000Z"]

await new Response(encodeLogEntries(Stream.fromIterable(entries))).text(); // => '{"timestamp":"2025-06-01T00:00:01.000Z","level":"error","message":"fail"}\n'

// Invalid input fails with a typed error you can handle.
const invalid = await Effect.runPromise(
    Stream.runCollect(decodeLogEntries(new Response('{"level":"fatal"}\n').body!)).pipe(
        Effect.flip,
    ),
);
invalid._tag; // => "SchemaError"
