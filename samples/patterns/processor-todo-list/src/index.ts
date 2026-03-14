import { getApplication, startAPI } from '@event-driven-io/emmett-expressjs';
import { getOpossumEventStore } from '@event-driven-io/emmett-opossum';
import {
  createEventStore,
  ProjectionDaemon,
  ProjectionManager,
} from 'opossum-js';
import type { Application } from 'express';
import { todosApi } from './todos/api';
import { ExpirationProcessor } from './todos/processor';
import {
  todoDetailsProjection,
  todosToExpireProjection,
} from './todos/readModel';

const storeName = process.env.OPOSSUM_STORE_NAME ?? 'emmett_todos';
const rootPath = process.env.OPOSSUM_ROOT_PATH;

// Create the emmett event store (for command handling)
const eventStore = await getOpossumEventStore({
  storeName,
  ...(rootPath !== undefined ? { rootPath } : {}),
});

// Create a raw opossum store (for projection manager)
const opossumStore = await createEventStore({
  storeName,
  ...(rootPath !== undefined ? { rootPath } : {}),
});

// Set up projections
const projectionManager = new ProjectionManager({
  eventStore: opossumStore,
  basePath: `${rootPath ?? 'OpossumStore'}/${storeName}`,
});

projectionManager.register(todosToExpireProjection);
projectionManager.register(todoDetailsProjection);

// Start the Projection Daemon — keeps read models up to date
const projectionDaemon = new ProjectionDaemon(projectionManager, {
  pollingIntervalMs: 1000,
  batchSize: 100,
  onError: (err) => console.error('Projection error:', err),
});

projectionDaemon.start();

// Start the Expiration Processor — the polling processor
// that works through the Processor-TODO-List
const expirationProcessor = new ExpirationProcessor({
  eventStore,
  projectionManager,
  pollingIntervalMs: 5000,
  onError: (err) => console.error('Expiration processor error:', err),
  onExpired: (todoId) => console.log(`Todo expired: ${todoId}`),
});

expirationProcessor.start();

const application: Application = getApplication({
  apis: [todosApi(eventStore, projectionManager, () => new Date())],
});

startAPI(application);

// Clean shutdown
process.on('SIGTERM', () => {
  expirationProcessor.stop();
  projectionDaemon.stop();
});
process.on('SIGINT', () => {
  expirationProcessor.stop();
  projectionDaemon.stop();
});
