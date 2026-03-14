import { CommandHandler, type EventStore } from '@event-driven-io/emmett';
import type { ProjectionManager, ProjectionStore } from 'opossum-js';
import type { ExpireTodo } from './businessLogic';
import { getTodosToExpire, type TodoToExpireReadModel } from './readModel';
import { evolve, initialState } from './todo';

/////////////////////////////////////////
////////// Polling Processor
////////// (the Processor that works through the TODO-List)
/////////////////////////////////////////

// The processor periodically:
// 1. Queries the "Todos to Expire" read model for open tasks
// 2. Issues an ExpireTodo command for each item
// 3. The resulting TodoExpired event feeds back into the
//    read model and checks off the item

const handle = CommandHandler({ evolve, initialState });

export interface ExpirationProcessorOptions {
  eventStore: EventStore;
  projectionManager: ProjectionManager;
  pollingIntervalMs?: number;
  getCurrentTime?: () => Date;
  onError?: (error: unknown) => void;
  onExpired?: (todoId: string) => void;
}

export class ExpirationProcessor {
  private readonly eventStore: EventStore;
  private readonly projectionStore: ProjectionStore<TodoToExpireReadModel>;
  private readonly pollingIntervalMs: number;
  private readonly getCurrentTime: () => Date;
  private readonly onError: (error: unknown) => void;
  private readonly onExpired: (todoId: string) => void;
  private timer: ReturnType<typeof setInterval> | undefined;
  private _isRunning = false;

  constructor(options: ExpirationProcessorOptions) {
    this.eventStore = options.eventStore;
    this.projectionStore =
      options.projectionManager.getStore<TodoToExpireReadModel>(
        'todos-to-expire',
      );
    this.pollingIntervalMs = options.pollingIntervalMs ?? 1000;
    this.getCurrentTime = options.getCurrentTime ?? (() => new Date());
    this.onError = options.onError ?? (() => {});
    this.onExpired = options.onExpired ?? (() => {});
  }

  start(): void {
    if (this._isRunning) return;
    this._isRunning = true;

    this.timer = setInterval(() => {
      void this.tick();
    }, this.pollingIntervalMs);
  }

  stop(): void {
    if (this.timer !== undefined) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
    this._isRunning = false;
  }

  get isRunning(): boolean {
    return this._isRunning;
  }

  // Exposed for testing — run one cycle of the processor
  async runOnce(): Promise<string[]> {
    const now = this.getCurrentTime();
    const todosToExpire = await getTodosToExpire(this.projectionStore, now);
    const expiredIds: string[] = [];

    for (const item of todosToExpire) {
      try {
        const command: ExpireTodo = {
          type: 'ExpireTodo',
          data: { todoId: item.todoId },
          metadata: { now },
        };

        const streamName = `todo:${item.todoId}`;

        await handle(this.eventStore, streamName, (state) => {
            if (state.status === 'Expired' || state.status === 'Resolved')
              return [];
            if (state.status === 'NonExisting') return [];

            return {
              type: 'TodoExpired' as const,
              data: {
                todoId: command.data.todoId,
                expiredAt: command.metadata.now,
              },
            };
          },
        );

        expiredIds.push(item.todoId);
        this.onExpired(item.todoId);
      } catch (error) {
        this.onError(error);
      }
    }

    return expiredIds;
  }

  private async tick(): Promise<void> {
    try {
      await this.runOnce();
    } catch (error) {
      this.onError(error);
    }
  }
}

