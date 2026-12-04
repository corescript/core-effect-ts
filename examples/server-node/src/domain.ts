import { Schema } from "@corescript/std";

export const Todo = Schema.Struct({
    id: Schema.Int,
    title: Schema.String,
    done: Schema.Boolean,
});
export type Todo = typeof Todo.Type;

/** The body of `POST /todos`. */
export const NewTodo = Schema.Struct({
    title: Schema.Trim.check(
        Schema.isNonEmpty({ message: "A todo needs a title." }),
        Schema.isMaxLength(200, { message: "Keep the title under 200 characters." }),
    ),
});

/** A change to the list, as `GET /todos/events` sends it. */
export type TodoEvent =
    | { readonly _tag: "Created"; readonly todo: Todo }
    | { readonly _tag: "Completed"; readonly todo: Todo };
