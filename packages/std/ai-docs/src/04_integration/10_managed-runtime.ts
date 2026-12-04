/**
 * @title Using ManagedRuntime in a fetch handler
 *
 * Use `ManagedRuntime` to run Effect programs from a `fetch` handler, the shape
 * of a Cloudflare Worker, a service worker or most JavaScript servers, while
 * keeping your domain logic in services and Layers.
 */
import { Context, Effect, Layer, ManagedRuntime, Ref, Result, Schema } from "@corescript/std";

export const Todo = Schema.Struct({
    id: Schema.Int,
    title: Schema.String,
    completed: Schema.Boolean,
});
export type Todo = typeof Todo.Type;

export const CreateTodoPayload = Schema.Struct({
    title: Schema.String,
});
export type CreateTodoPayload = typeof CreateTodoPayload.Type;

export class TodoNotFound extends Schema.TaggedError<TodoNotFound>()("TodoNotFound", {
    id: Schema.Int,
}) {}

export interface TodoRepo {
    readonly getAll: Effect.Effect<ReadonlyArray<Todo>>;
    getById(id: number): Effect.Effect<Todo, TodoNotFound>;
    create(payload: CreateTodoPayload): Effect.Effect<Todo>;
}
export const TodoRepo = Context.Service<TodoRepo>("app/TodoRepo");

export const TodoRepoLive = Layer.effect(
    TodoRepo,
    Effect.gen(function* () {
        const store = new Map<number, Todo>();
        const nextId = yield* Ref.make(1);

        const getAll = Effect.sync(() => Array.from(store.values())).pipe(
            Effect.withSpan("TodoRepo.getAll"),
        );

        const getById = Effect.fn("TodoRepo.getById")(function* (id: number) {
            const todo = store.get(id);
            if (todo === undefined) {
                return yield* new TodoNotFound({ id });
            }
            return todo;
        });

        const create = Effect.fn("TodoRepo.create")(function* (payload: CreateTodoPayload) {
            const id = yield* Ref.getAndUpdate(nextId, current => current + 1);
            const todo = { id, title: payload.title, completed: false };
            store.set(id, todo);
            return todo;
        });

        return TodoRepo.of({ getAll, getById, create });
    }),
);

// Create a global memo map that can be shared across the app. This is necessary
// for memoization to work correctly across ManagedRuntime instances.
export const appMemoMap = Layer.makeMemoMapUnsafe();

// Create a ManagedRuntime for the TodoRepo layer. This runtime can be shared
// across all requests, and it will manage the lifecycle of the TodoRepo
// service and any resources it uses.
export const runtime = ManagedRuntime.make(TodoRepoLive, {
    memoMap: appMemoMap,
});

const decodeCreateTodoPayload = Schema.decodeUnknownResult(CreateTodoPayload);

// The edge of the application: plain `Request` in, plain `Response` out. In a
// Cloudflare Worker, `export default { fetch: handleRequest }`.
export const handleRequest = async (request: Request): Promise<Response> => {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/todos") {
        const todos = await runtime.runPromise(TodoRepo.use(repo => repo.getAll));
        return Response.json(todos);
    }

    const todoPath = /^\/todos\/(\d+)$/.exec(url.pathname);
    if (request.method === "GET" && todoPath !== null) {
        const id = Number(todoPath[1]);
        const todo = await runtime.runPromise(
            TodoRepo.use(repo => repo.getById(id)).pipe(
                Effect.catchTag("TodoNotFound", () => Effect.succeed(null)),
            ),
        );
        return todo === null
            ? Response.json({ message: "Todo not found" }, { status: 404 })
            : Response.json(todo);
    }

    if (request.method === "POST" && url.pathname === "/todos") {
        const payload = decodeCreateTodoPayload(await request.json());
        if (Result.isFailure(payload)) {
            return Response.json({ message: "Invalid request body" }, { status: 400 });
        }
        const todo = await runtime.runPromise(TodoRepo.use(repo => repo.create(payload.success)));
        return Response.json(todo, { status: 201 });
    }

    return new Response(null, { status: 404 });
};

// Use `runtime.runSync` for synchronous edges or `runtime.runCallback` for
// callback-only APIs.

const created = await handleRequest(
    new Request("https://todos.example.com/todos", {
        method: "POST",
        body: JSON.stringify({ title: "Write docs" }),
    }),
);
created.status; // => 201
await created.json(); // => { id: 1, title: "Write docs", completed: false }
(await handleRequest(new Request("https://todos.example.com/todos/2"))).status; // => 404

// When the application shuts down, dispose the runtime to release the
// resources of every service it built.
await runtime.dispose();
