import type { ProjectionDefinition, ProjectionStore } from 'opossum-js';

/////////////////////////////////////////
////////// Read Model: "Todos to Expire"
////////// (the Processor-TODO-List)
/////////////////////////////////////////

// This read model provides the Processor-TODO-List.
// It tracks which todos need to be expired by the processor.

export interface TodoToExpireReadModel {
  todoId: string;
  todo: string;
  expiresAt: string; // ISO date string
  expired: boolean;
  resolved: boolean;
}

// The projection builds the Processor-TODO-List from events.
// - TodoAdded: adds an item to the list with its expiration date
// - TodoExpired: checks off the item (sets expired = true)
// - TodoResolved: checks off the item (sets resolved = true)

export const todosToExpireProjection: ProjectionDefinition<TodoToExpireReadModel> =
  {
    name: 'todos-to-expire',
    eventTypes: ['TodoAdded', 'TodoExpired', 'TodoResolved'],
    keySelector: (event) =>
      (event.event.event as Record<string, unknown>).todoId as string,
    apply: (state, event) => {
      const data = event.event.event as Record<string, unknown>;

      switch (event.event.eventType) {
        case 'TodoAdded':
          return {
            todoId: data.todoId as string,
            todo: data.todo as string,
            expiresAt:
              typeof data.expiresAt === 'string'
                ? data.expiresAt
                : (data.expiresAt as Date).toISOString(),
            expired: false,
            resolved: false,
          };

        // Back-channel: TodoExpired feeds back to check off the item
        case 'TodoExpired':
          return {
            ...state!,
            expired: true,
          };

        // TodoResolved also checks off the item — no need to expire it
        case 'TodoResolved':
          return {
            ...state!,
            resolved: true,
          };

        default:
          return state!;
      }
    },
  };

/////////////////////////////////////////
////////// Query: Items to Expire
/////////////////////////////////////////

// SELECT * FROM todos WHERE expiresAt < NOW() AND expired = false AND resolved = false
export const getTodosToExpire = async (
  projectionStore: ProjectionStore<TodoToExpireReadModel>,
  now: Date,
): Promise<TodoToExpireReadModel[]> => {
  const all = await projectionStore.getAll();
  const result: TodoToExpireReadModel[] = [];

  for (const [, item] of all) {
    if (
      !item.expired &&
      !item.resolved &&
      new Date(item.expiresAt) < now
    ) {
      result.push(item);
    }
  }

  return result;
};

/////////////////////////////////////////
////////// Read Model: Todo Details
/////////////////////////////////////////

export interface TodoDetails {
  todoId: string;
  todo: string;
  status: 'Pending' | 'Resolved' | 'Expired';
  addedAt: string;
  expiresAt: string;
}

export const todoDetailsProjection: ProjectionDefinition<TodoDetails> = {
  name: 'todo-details',
  eventTypes: ['TodoAdded', 'TodoExpired', 'TodoResolved'],
  keySelector: (event) =>
    (event.event.event as Record<string, unknown>).todoId as string,
  apply: (state, event) => {
    const data = event.event.event as Record<string, unknown>;

    switch (event.event.eventType) {
      case 'TodoAdded':
        return {
          todoId: data.todoId as string,
          todo: data.todo as string,
          status: 'Pending',
          addedAt:
            typeof data.addedAt === 'string'
              ? data.addedAt
              : (data.addedAt as Date).toISOString(),
          expiresAt:
            typeof data.expiresAt === 'string'
              ? data.expiresAt
              : (data.expiresAt as Date).toISOString(),
        };

      case 'TodoResolved':
        return { ...state!, status: 'Resolved' };

      case 'TodoExpired':
        return { ...state!, status: 'Expired' };

      default:
        return state!;
    }
  },
};
