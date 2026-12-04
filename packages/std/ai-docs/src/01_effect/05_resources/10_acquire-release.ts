/**
 * @title Acquiring resources with Effect.acquireRelease
 *
 * Define a service that uses `Effect.acquireRelease` to manage the lifecycle of
 * a resource, ensuring that it is properly cleaned up when the service is no
 * longer needed.
 */
import { Context, Effect, Layer, Schema } from "@corescript/std";

// A stand-in for a client library's connection, such as an SMTP transport.
class Transport {
    readonly sent: Array<string> = [];
    open = true;
    send(to: string, subject: string): Promise<void> {
        if (!this.open) return Promise.reject(new Error("The transport is closed"));
        this.sent.push(`${to}: ${subject}`);
        return Promise.resolve();
    }
    close(): void {
        this.open = false;
    }
}

export class SmtpError extends Schema.TaggedError<SmtpError>()("SmtpError", {
    cause: Schema.Defect(),
}) {}

export interface Message {
    readonly to: string;
    readonly subject: string;
}

export interface Smtp {
    send(message: Message): Effect.Effect<void, SmtpError>;
}
export const Smtp = Context.Service<Smtp>("app/Smtp");

// Kept so the example can show what happened to the transport.
export const transports: Array<Transport> = [];

export const SmtpLive = Layer.effect(
    Smtp,
    Effect.gen(function* () {
        // Use `Effect.acquireRelease` to manage the lifecycle of the transport.
        //
        // When the Layer is built, the transport will be created. When the
        // Layer is torn down, the transport will be closed, ensuring that
        // resources are always cleaned up properly.
        const transport = yield* Effect.acquireRelease(
            Effect.sync(() => {
                const transport = new Transport();
                transports.push(transport);
                return transport;
            }),
            transport => Effect.sync(() => transport.close()),
        );

        const send = Effect.fn("Smtp.send")((message: Message) =>
            Effect.tryPromise({
                try: () => transport.send(message.to, message.subject),
                catch: cause => new SmtpError({ cause }),
            }),
        );

        return Smtp.of({ send });
    }),
);

// We can then use the `Smtp` service in another service, and the transport
// will be properly managed by the Layer system.

export class MailerError extends Schema.TaggedError<MailerError>()("MailerError", {
    reason: SmtpError,
}) {}

export interface Mailer {
    sendWelcomeEmail(to: string): Effect.Effect<void, MailerError>;
}
export const Mailer = Context.Service<Mailer>("app/Mailer");

export const MailerNoDeps = Layer.effect(
    Mailer,
    Effect.gen(function* () {
        const smtp = yield* Smtp;

        const sendWelcomeEmail = Effect.fn("Mailer.sendWelcomeEmail")(function* (to: string) {
            yield* smtp
                .send({ to, subject: "Welcome to Acme Cloud!" })
                .pipe(Effect.mapError(reason => new MailerError({ reason })));
            yield* Effect.logInfo(`Sent welcome email to ${to}`);
        });

        return Mailer.of({ sendWelcomeEmail });
    }),
);

// Locally provide the Smtp layer to the Mailer layer, to eliminate all the
// requirements
export const MailerLive = MailerNoDeps.pipe(Layer.provide(SmtpLive));

await Effect.runPromise(
    Mailer.use(mailer => mailer.sendWelcomeEmail("ada@example.com")).pipe(
        Effect.provide(MailerLive),
    ),
);

// The layer opened one transport, used it, and closed it when the program ended.
transports.map(transport => [transport.sent, transport.open]); // => [[["ada@example.com: Welcome to Acme Cloud!"], false]]
