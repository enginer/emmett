import {
  CommandHandler,
  assertNotEmptyString,
  type EventStore,
} from '@event-driven-io/emmett';
import {
  NoContent,
  NotFound,
  OK,
  on,
  type WebApiSetup,
} from '@event-driven-io/emmett-expressjs';
import { type Request, type Router } from 'express';
import type { ProjectionManager } from 'opossum-js';
import { addTodo, resolveTodo, type AddTodo, type ResolveTodo } from './businessLogic';
import {
  getTodosToExpire,
  type TodoDetails,
  type TodoToExpireReadModel,
} from './readModel';
import { evolve, initialState } from './todo';

const handle = CommandHandler({ evolve, initialState });

export const getTodoStreamName = (todoId: string) =>
  `todo:${assertNotEmptyString(todoId)}`;

export const todosApi =
  (
    eventStore: EventStore,
    projectionManager: ProjectionManager,
    getCurrentTime: () => Date,
  ): WebApiSetup =>
  (router: Router) => {
    // Add a Todo
    router.post(
      '/todos',
      on(async (request: AddTodoRequest) => {
        const todoId = assertNotEmptyString(request.body.todoId);
        const todo = assertNotEmptyString(request.body.todo);
        const streamName = getTodoStreamName(todoId);

        const command: AddTodo = {
          type: 'AddTodo',
          data: { todoId, todo },
          metadata: { now: getCurrentTime() },
        };

        await handle(eventStore, streamName, (state) =>
          addTodo(command, state),
        );

        return NoContent();
      }),
    );

    // Resolve a Todo
    router.post(
      '/todos/:todoId/resolve',
      on(async (request: Request) => {
        const todoId = assertNotEmptyString(request.params.todoId);
        const streamName = getTodoStreamName(todoId);

        const command: ResolveTodo = {
          type: 'ResolveTodo',
          data: { todoId },
          metadata: { now: getCurrentTime() },
        };

        await handle(eventStore, streamName, (state) =>
          resolveTodo(command, state),
        );

        return NoContent();
      }),
    );

    // Get a Todo by ID (from projected read model)
    router.get(
      '/todos/:todoId',
      on(async (request: Request) => {
        const todoId = assertNotEmptyString(request.params.todoId);
        const store =
          projectionManager.getStore<TodoDetails>('todo-details');
        const details = await store.get(todoId);

        if (details === undefined) return NotFound();

        return OK({ body: details });
      }),
    );

    // Get all todos pending expiration (the Processor-TODO-List)
    router.get(
      '/todos-to-expire',
      on(async () => {
        const store =
          projectionManager.getStore<TodoToExpireReadModel>('todos-to-expire');
        const items = await getTodosToExpire(store, getCurrentTime());

        return OK({ body: items });
      }),
    );
  };

type AddTodoRequest = Request<
  unknown,
  unknown,
  Partial<{ todoId: string; todo: string }>
>;
