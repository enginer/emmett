import { getInMemoryMessageBus } from '@event-driven-io/emmett';
import { getApplication, startAPI } from '@event-driven-io/emmett-expressjs';
import { getOpossumEventStore } from '@event-driven-io/emmett-opossum';
import { createEventStore, ProjectionDaemon, ProjectionManager } from 'opossum-js';
import type { Application } from 'express';
import {
  shoppingCartApi,
  shoppingCartShortInfoProjection,
  shoppingCartsSummaryProjection,
  type ShoppingCartConfirmed,
} from './shoppingCarts';

const storeName =
  process.env.OPOSSUM_STORE_NAME ?? 'emmett_shopping_carts';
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

// Set up the Projection Manager and register read model projections
const projectionManager = new ProjectionManager({
  eventStore: opossumStore,
  basePath: `${rootPath ?? 'OpossumStore'}/${storeName}`,
});

projectionManager.register(shoppingCartShortInfoProjection);
projectionManager.register(shoppingCartsSummaryProjection);

// Start the Projection Daemon — polls for new events
// and incrementally updates all registered projections
const projectionDaemon = new ProjectionDaemon(projectionManager, {
  pollingIntervalMs: 1000,
  batchSize: 100,
  onError: (err) => console.error('Projection error:', err),
});

projectionDaemon.start();

const inMemoryMessageBus = getInMemoryMessageBus();

// dummy example to show subscription
inMemoryMessageBus.subscribe((event: ShoppingCartConfirmed) => {
  console.log('Shopping Cart confirmed: ' + JSON.stringify(event));
}, 'ShoppingCartConfirmed');

const getUnitPrice = (_productId: string) => {
  return Promise.resolve(100);
};

const application: Application = getApplication({
  apis: [
    shoppingCartApi(
      eventStore,
      inMemoryMessageBus,
      projectionManager,
      getUnitPrice,
      () => new Date(),
    ),
  ],
});

startAPI(application);

// Clean shutdown
process.on('SIGTERM', () => projectionDaemon.stop());
process.on('SIGINT', () => projectionDaemon.stop());
