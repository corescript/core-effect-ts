import { Context, Effect, Layer, Queue, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";

// What the app can show, and how the cells ask the root to show something else.

/** The notes, with one note open or none, or the archive. */
export const Place = UiSchema.TaggedEnum({
    Notes: { selected: Schema.NullOr(Schema.String) },
    Archive: {},
});
export type Place = typeof Place.Type;

export const isSamePlace = (self: Place, that: Place): boolean =>
    self._tag === "Notes"
        ? that._tag === "Notes" && that.selected === self.selected
        : that._tag === self._tag;

/** A request to open `place`, with a notice to show once it has opened. */
export interface Request {
    readonly place: Place;
    readonly notice: string | null;
}

/** Requests from inside the tree, which the root takes in order. */
export class Requests extends Context.Service<Requests, Queue.Queue<Request>>()(
    "example/Requests",
) {
    static readonly layer = Layer.effect(this, Queue.unbounded<Request>());
}

/** Asks the root to open `place`. The root shows it once the place's blocking cells have loaded. */
export class Open extends Command.Service<Open>()("example/Open", { args: { place: Place } }) {
    static readonly layer = this.toLayer(
        Effect.map(
            Requests,
            requests =>
                ({ place }: { readonly place: Place }) =>
                    Queue.offer(requests, { place, notice: null }).pipe(Effect.as(Component.noop)),
        ),
    );
}
