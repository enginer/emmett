import type { Event } from '@event-driven-io/emmett';

/////////////////////////////////////////
////////// Events
/////////////////////////////////////////

export type TodoAdded = Event<
  'TodoAdded',
  {
    todoId: string;
    todo: string;
    addedAt: Date;
    expiresAt: Date;
  }
>;

export type TodoResolved = Event<
  'TodoResolved',
  {
    todoId: string;
    resolvedAt: Date;
  }
>;

export type TodoExpired = Event<
  'TodoExpired',
  {
    todoId: string;
    expiredAt: Date;
  }
>;

export type TodoEvent = TodoAdded | TodoResolved | TodoExpired;

/////////////////////////////////////////
////////// State
/////////////////////////////////////////

export type PendingTodo = {
  status: 'Pending';
  todo: string;
  expiresAt: Date;
};

export type ResolvedTodo = {
  status: 'Resolved';
};

export type ExpiredTodo = {
  status: 'Expired';
};

export type NonExistingTodo = {
  status: 'NonExisting';
};

export type Todo = NonExistingTodo | PendingTodo | ResolvedTodo | ExpiredTodo;

export const initialState = (): Todo => ({
  status: 'NonExisting',
});

/////////////////////////////////////////
////////// Evolve
/////////////////////////////////////////

export const evolve = (state: Todo, event: TodoEvent): Todo => {
  const { type } = event;

  switch (type) {
    case 'TodoAdded':
      return {
        status: 'Pending',
        todo: event.data.todo,
        expiresAt: event.data.expiresAt,
      };

    case 'TodoResolved':
      return { status: 'Resolved' };

    case 'TodoExpired':
      return { status: 'Expired' };

    default:
      return state;
  }
};
