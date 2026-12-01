/**
 * @title Customizing logging
 *
 * Configure loggers & log-level filtering for production applications.
 */
import { Config, Effect, Layer, Logger, References } from "@corescript/std";

// Build a logger layer that emits one JSON line per log entry.
export const JsonLoggerLayer = Logger.layer([Logger.consoleJson]);

// Raise the minimum level to "Warn" to skip debug/info logs.
export const WarnAndAbove = Layer.succeed(References.MinimumLogLevel, "Warn");

// Define a custom logger for app-specific formatting and routing.
export const appLogger = Effect.gen(function* () {
    // Here you could initialize a connection to an external logging service.
    yield* Effect.logDebug("initializing app logger");

    return yield* Logger.batched(Logger.formatStructured, {
        window: "1 second",
        flush: Effect.fn(function* (batch) {
            // In a real implementation, this is where you would send the batch of
            // log entries to an external logging service.
            yield* Effect.logDebug(`Flushing ${batch.length} log entries`);
        }),
    });
});

export const AppLoggerLayer = Logger.layer([appLogger]).pipe(
    Layer.provideMerge(WarnAndAbove), // Start with "Warn" level for the app logger.
);

// Create a logger layer that uses the default logger for development, and the
// custom logger for production
export const LoggerLayer = Layer.unwrap(
    Effect.gen(function* () {
        const env = yield* Config.String("APP_ENV").pipe(Config.withDefault("development"));
        if (env === "production") {
            return AppLoggerLayer;
        }
        return Logger.layer([Logger.defaultLogger]);
    }),
);

// Example effect that logs at various levels during a checkout flow.
export const logCheckoutFlow = Effect.gen(function* () {
    yield* Effect.logDebug("loading checkout state");

    yield* Effect.logInfo("validating cart");
    yield* Effect.logWarning("inventory is low for one line item");
    yield* Effect.logError("payment provider timeout");
}).pipe(
    // Attach structured metadata to all log lines emitted by this effect.
    Effect.annotateLogs({
        service: "checkout-api",
        route: "POST /checkout",
    }),
    // Add a duration span so each log line includes checkout=<N>ms metadata.
    Effect.withLogSpan("checkout"),
);

// A logger is a function of each log entry, so one that records what it
// receives shows what the layers above do.
const recorded: Array<string> = [];
const RecordingLogger = Logger.layer([
    // `message` holds every argument the log call received.
    Logger.make(({ logLevel, message }) => {
        const text = Array.isArray(message) ? message.join(" ") : String(message);
        recorded.push(`${logLevel}: ${text}`);
    }),
]);

await Effect.runPromise(
    logCheckoutFlow.pipe(Effect.provide(RecordingLogger), Effect.provide(WarnAndAbove)),
);
recorded; // => ["Warn: inventory is low for one line item", "Error: payment provider timeout"]
