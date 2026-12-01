import { Context, Effect, Layer, Ref } from "@corescript/std";
/**
 * @title Testing services with shared layers
 *
 * How to test Effect services that depend on other services.
 */
import { assert, describe, it, layer } from "@corescript/vitest";

export interface Todo {
    readonly id: number;
    readonly title: string;
}

// Create a test ref service that can be used to store and manipulate test data
// in layers.
export type TodoRepoTestRef = Ref.Ref<ReadonlyArray<Todo>>;
export const TodoRepoTestRef = Context.Service<TodoRepoTestRef>("app/TodoRepoTestRef");
export const TodoRepoTestRefLayer = Layer.effect(
    TodoRepoTestRef,
    Ref.make<ReadonlyArray<Todo>>([]),
);

export interface TodoRepo {
    create(title: string): Effect.Effect<Todo>;
    readonly list: Effect.Effect<ReadonlyArray<Todo>>;
}
export const TodoRepo = Context.Service<TodoRepo>("app/TodoRepo");

export const TodoRepoTest = Layer.effect(
    TodoRepo,
    Effect.gen(function* () {
        const store = yield* TodoRepoTestRef;

        const create = Effect.fn("TodoRepo.create")(function* (title: string) {
            const todos = yield* Ref.get(store);
            const todo = { id: todos.length + 1, title };
            yield* Ref.set(store, [...todos, todo]);
            return todo;
        });

        return TodoRepo.of({
            create,
            list: Ref.get(store),
        });
    }),
).pipe(
    // Provide the test ref layer as a dependency for the test repo layer.
    // Use Layer.provideMerge so the tests can also access the test ref directly
    // if needed.
    Layer.provideMerge(TodoRepoTestRefLayer),
);

export interface TodoService {
    addAndCount(title: string): Effect.Effect<number>;
    readonly titles: Effect.Effect<ReadonlyArray<string>>;
}
export const TodoService = Context.Service<TodoService>("app/TodoService");

export const TodoServiceNoDeps = Layer.effect(
    TodoService,
    Effect.gen(function* () {
        const repo = yield* TodoRepo;

        const addAndCount = Effect.fn("TodoService.addAndCount")(function* (title: string) {
            yield* repo.create(title);
            const todos = yield* repo.list;
            return todos.length;
        });

        return TodoService.of({
            addAndCount,
            titles: repo.list.pipe(Effect.map(todos => todos.map(todo => todo.title))),
        });
    }),
);

// You would also add a live layer that provides real dependencies for
// production code:
//
// export const TodoServiceLive = TodoServiceNoDeps.pipe(Layer.provide(TodoRepoLive))

export const TodoServiceTest = TodoServiceNoDeps.pipe(
    // Provide the test repo layer as a dependency for the test service layer.
    // Use `Layer.provideMerge` so the tests can also access the test repo
    // directly if needed, as well as the test ref through the repo layer.
    Layer.provideMerge(TodoRepoTest),
);

// `layer(...)` creates one shared layer for the block and tears it down in
// `afterAll`, so all tests inside can access the same service context.
layer(TodoRepoTest)("TodoRepo", it => {
    it.effect("tests repository behavior", () =>
        Effect.gen(function* () {
            const repo = yield* TodoRepo;
            const before = (yield* repo.list).length;
            assert.strictEqual(before, 0);

            yield* repo.create("Write docs");

            const after = (yield* repo.list).length;
            assert.strictEqual(after, 1);
        }),
    );

    it.effect("layer is shared", () =>
        Effect.gen(function* () {
            const repo = yield* TodoRepo;
            const before = (yield* repo.list).length;
            assert.strictEqual(before, 1);

            yield* repo.create("Write docs again");

            // because the layer is shared between tests, the todo created in the
            // previous test is still present, so the count should be 2, not 1
            const after = (yield* repo.list).length;
            assert.strictEqual(after, 2);
        }),
    );
});

describe("TodoService", () => {
    it.effect("tests higher-level service logic", () =>
        Effect.gen(function* () {
            const ref = yield* TodoRepoTestRef;
            const service = yield* TodoService;
            const count = yield* service.addAndCount("Review docs");
            const titles = yield* service.titles;

            assert.strictEqual(count, 1);
            assert.deepStrictEqual(titles, ["Review docs"]);

            // You can also access the test ref directly to make assertions about the
            // underlying data.
            const todos = yield* Ref.get(ref);
            assert.deepStrictEqual(todos, [{ id: 1, title: "Review docs" }]);
        }).pipe(Effect.provide(TodoServiceTest)),
    );
});
