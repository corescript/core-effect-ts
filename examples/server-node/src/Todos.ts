import { Context, Effect, Layer, PubSub, Ref, Schema, Stream } from "@corescript/std";

import type { Todo, TodoEvent } from "./domain.ts";

export class TodoNotFound extends Schema.TaggedError<TodoNotFound>()("TodoNotFound", {
    id: Schema.Int,
}) {}

export interface Todos {
    readonly list: Effect.Effect<ReadonlyArray<Todo>>;
    readonly create: (title: string) => Effect.Effect<Todo>;
    readonly complete: (id: number) => Effect.Effect<Todo, TodoNotFound>;
    /** Every change from the moment the stream starts, until the service shuts down. */
    readonly changes: Stream.Stream<TodoEvent>;
}

export const Todos = Context.Service<Todos>("server-node/Todos");

/** Todos kept in memory. Releasing the layer shuts down `changes` for every subscriber. */
export const layer: Layer.Layer<Todos> = Layer.effect(
    Todos,
    Effect.gen(function* () {
        const todos = yield* Ref.make<ReadonlyArray<Todo>>([]);
        const changes = yield* Effect.acquireRelease(
            PubSub.unbounded<TodoEvent>(),
            PubSub.shutdown,
        );
        const publish = (event: TodoEvent) => PubSub.publish(changes, event);

        const create = Effect.fn("Todos.create")(function* (title: string) {
            const todo = yield* Ref.modify(todos, list => {
                const todo = { id: list.length + 1, title, done: false };
                return [todo, [...list, todo]];
            });
            yield* publish({ _tag: "Created", todo });
            return todo;
        });

        const complete = Effect.fn("Todos.complete")(function* (id: number) {
            const todo = yield* Ref.modify(todos, list => {
                const index = list.findIndex(todo => todo.id === id);
                if (index === -1) return [undefined, list];
                const todo = { ...list[index]!, done: true };
                return [todo, list.with(index, todo)];
            });
            if (todo === undefined) return yield* new TodoNotFound({ id });
            yield* publish({ _tag: "Completed", todo });
            return todo;
        });

        return { list: Ref.get(todos), create, complete, changes: Stream.fromPubSub(changes) };
    }),
);
