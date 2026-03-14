import {
  EmmettError,
  IllegalStateError,
  type Command,
  type Decider,
  type DefaultCommandMetadata,
} from '@event-driven-io/emmett';
import {
  evolve,
  initialState,
  type Todo,
  type TodoAdded,
  type TodoEvent,
  type TodoExpired,
  type TodoResolved,
} from './todo';

const EXPIRATION_HOURS = 24;

/////////////////////////////////////////
////////// Commands
/////////////////////////////////////////

export type AddTodo = Command<
  'AddTodo',
  {
    todoId: string;
    todo: string;
  },
  DefaultCommandMetadata
>;

export type ResolveTodo = Command<
  'ResolveTodo',
  {
    todoId: string;
  },
  DefaultCommandMetadata
>;

export type ExpireTodo = Command<
  'ExpireTodo',
  {
    todoId: string;
  },
  DefaultCommandMetadata
>;

export type TodoCommand = AddTodo | ResolveTodo | ExpireTodo;

/////////////////////////////////////////
////////// Business Logic
/////////////////////////////////////////

export const addTodo = (command: AddTodo, state: Todo): TodoAdded => {
  if (state.status !== 'NonExisting')
    throw new IllegalStateError('Todo already exists');

  const {
    data: { todoId, todo },
    metadata,
  } = command;

  const addedAt = metadata.now;
  const expiresAt = new Date(addedAt.getTime() + EXPIRATION_HOURS * 60 * 60 * 1000);

  return {
    type: 'TodoAdded',
    data: {
      todoId,
      todo,
      addedAt,
      expiresAt,
    },
  };
};

export const resolveTodo = (
  command: ResolveTodo,
  state: Todo,
): TodoResolved => {
  if (state.status !== 'Pending')
    throw new IllegalStateError('Todo is not pending');

  return {
    type: 'TodoResolved',
    data: {
      todoId: command.data.todoId,
      resolvedAt: command.metadata.now,
    },
  };
};

export const expireTodo = (command: ExpireTodo, state: Todo): TodoExpired => {
  // Idempotent: if already expired, just return the event again
  // This handles the race condition mentioned in the chapter
  if (state.status === 'Expired')
    throw new IllegalStateError('Todo already expired');

  if (state.status === 'Resolved')
    throw new IllegalStateError('Todo already resolved');

  if (state.status === 'NonExisting')
    throw new IllegalStateError('Todo does not exist');

  return {
    type: 'TodoExpired',
    data: {
      todoId: command.data.todoId,
      expiredAt: command.metadata.now,
    },
  };
};

export const decide = (command: TodoCommand, state: Todo) => {
  const { type } = command;

  switch (type) {
    case 'AddTodo':
      return addTodo(command, state);
    case 'ResolveTodo':
      return resolveTodo(command, state);
    case 'ExpireTodo':
      return expireTodo(command, state);
    default: {
      const _notExistingCommandType: never = type;
      throw new EmmettError('Unknown command type');
    }
  }
};

export const decider: Decider<Todo, TodoCommand, TodoEvent> = {
  decide,
  evolve,
  initialState,
};
