import { type EventStore } from '@event-driven-io/emmett';
import {
  ApiE2ESpecification,
  expectResponse,
  getApplication,
} from '@event-driven-io/emmett-expressjs';
import { getOpossumEventStore } from '@event-driven-io/emmett-opossum';
import { createEventStore, ProjectionManager, Query } from 'opossum-js';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { todosApi } from './api';
import { ExpirationProcessor } from './processor';
import { todoDetailsProjection, todosToExpireProjection } from './readModel';

void describe('Processor-TODO-List Pattern E2E', () => {
  let given: ApiE2ESpecification;
  let tempDir: string;
  let projectionManager: ProjectionManager;
  let opossumStore: Awaited<ReturnType<typeof createEventStore>>;
  let emmettEventStore: EventStore;
  let now: Date;

  const updateProjections = async () => {
    const events = await opossumStore.read(Query.all());
    await projectionManager.update(events);
  };

  beforeEach(async () => {
    now = new Date('2025-01-15T12:00:00Z');
    tempDir = await mkdtemp(join(tmpdir(), 'opossum-e2e-'));

    const storeName = `test-${randomUUID()}`;

    emmettEventStore = await getOpossumEventStore({
      storeName,
      rootPath: tempDir,
    });

    opossumStore = await createEventStore({
      storeName,
      rootPath: tempDir,
    });

    projectionManager = new ProjectionManager({
      eventStore: opossumStore,
      basePath: join(tempDir, storeName),
    });

    projectionManager.register(todosToExpireProjection);
    projectionManager.register(todoDetailsProjection);

    given = ApiE2ESpecification.for(
      () => emmettEventStore,
      (eventStore: EventStore) =>
        getApplication({
          apis: [todosApi(eventStore, projectionManager, () => now)],
        }),
    );
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  void describe('Adding and querying todos', () => {
    void it('should add a todo', () => {
      return given()
        .when((request) =>
          request
            .post('/todos')
            .send({ todoId: 'todo-1', todo: 'Buy groceries' }),
        )
        .then([expectResponse(204)]);
    });

    void it('should get todo details from projected read model', async () => {
      await given()
        .when((request) =>
          request
            .post('/todos')
            .send({ todoId: 'todo-1', todo: 'Buy groceries' }),
        )
        .then([expectResponse(204)]);

      await updateProjections();

      await given()
        .when((request) => request.get('/todos/todo-1').send())
        .then([
          expectResponse(200, {
            body: {
              todoId: 'todo-1',
              todo: 'Buy groceries',
              status: 'Pending',
            },
          }),
        ]);
    });

    void it('should resolve a todo', async () => {
      await given()
        .when((request) =>
          request
            .post('/todos')
            .send({ todoId: 'todo-1', todo: 'Buy groceries' }),
        )
        .then([expectResponse(204)]);

      await given()
        .when((request) => request.post('/todos/todo-1/resolve').send())
        .then([expectResponse(204)]);

      await updateProjections();

      await given()
        .when((request) => request.get('/todos/todo-1').send())
        .then([
          expectResponse(200, {
            body: {
              todoId: 'todo-1',
              todo: 'Buy groceries',
              status: 'Resolved',
            },
          }),
        ]);
    });
  });

  void describe('Processor-TODO-List: expiration', () => {
    void it('should not list unexpired todos for expiration', async () => {
      // Add a todo at 12:00 — expires at 12:00 + 24h
      await given()
        .when((request) =>
          request
            .post('/todos')
            .send({ todoId: 'todo-1', todo: 'Buy groceries' }),
        )
        .then([expectResponse(204)]);

      await updateProjections();

      // At 12:00, the todo has not expired yet
      await given()
        .when((request) => request.get('/todos-to-expire').send())
        .then([expectResponse(200, { body: [] })]);
    });

    void it('should list expired todos for processing', async () => {
      // Add a todo at 12:00
      await given()
        .when((request) =>
          request
            .post('/todos')
            .send({ todoId: 'todo-1', todo: 'Buy groceries' }),
        )
        .then([expectResponse(204)]);

      await updateProjections();

      // Advance time past the 24h expiration
      now = new Date('2025-01-16T13:00:00Z');

      await given()
        .when((request) => request.get('/todos-to-expire').send())
        .then([
          expectResponse(200, {
            body: [
              {
                todoId: 'todo-1',
                todo: 'Buy groceries',
                expired: false,
                resolved: false,
              },
            ],
          }),
        ]);
    });

    void it('should not list resolved todos for expiration', async () => {
      await given()
        .when((request) =>
          request
            .post('/todos')
            .send({ todoId: 'todo-1', todo: 'Buy groceries' }),
        )
        .then([expectResponse(204)]);

      // Resolve before expiration
      await given()
        .when((request) => request.post('/todos/todo-1/resolve').send())
        .then([expectResponse(204)]);

      await updateProjections();

      // Advance past expiration time
      now = new Date('2025-01-16T13:00:00Z');

      // Resolved todos should not appear in the Processor-TODO-List
      await given()
        .when((request) => request.get('/todos-to-expire').send())
        .then([expectResponse(200, { body: [] })]);
    });

    void it('processor should expire todos and check them off the list', async () => {
      // Add a todo at 12:00
      await given()
        .when((request) =>
          request
            .post('/todos')
            .send({ todoId: 'todo-1', todo: 'Buy groceries' }),
        )
        .then([expectResponse(204)]);

      await updateProjections();

      // Advance time past 24h expiration
      now = new Date('2025-01-16T13:00:00Z');

      // Run the processor — it reads the TODO-List and issues ExpireTodo commands
      const processor = new ExpirationProcessor({
        eventStore: emmettEventStore,
        projectionManager,
        getCurrentTime: () => now,
      });

      const expiredIds = await processor.runOnce();

      // Processor should have expired the todo
      expect(expiredIds).toContain('todo-1');

      // Update projections to reflect the TodoExpired event (back-channel)
      await updateProjections();

      // The todo should now be checked off the Processor-TODO-List
      await given()
        .when((request) => request.get('/todos-to-expire').send())
        .then([expectResponse(200, { body: [] })]);

      // The todo details should show Expired status
      await given()
        .when((request) => request.get('/todos/todo-1').send())
        .then([
          expectResponse(200, {
            body: {
              todoId: 'todo-1',
              todo: 'Buy groceries',
              status: 'Expired',
            },
          }),
        ]);
    });
  });
});

// Simple expect helper for non-supertest assertions
function expect<T>(value: T) {
  return {
    toContain(item: unknown) {
      if (!Array.isArray(value) || !value.includes(item)) {
        throw new Error(
          `Expected ${JSON.stringify(value)} to contain ${JSON.stringify(item)}`,
        );
      }
    },
  };
}
