import {
  getInMemoryMessageBus,
  type EventStore,
} from '@event-driven-io/emmett';
import {
  ApiE2ESpecification,
  expectResponse,
  getApplication,
  type TestRequest,
} from '@event-driven-io/emmett-expressjs';
import { getOpossumEventStore } from '@event-driven-io/emmett-opossum';
import {
  createEventStore,
  ProjectionManager,
  Query,
} from 'opossum-js';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { v4 as uuid } from 'uuid';
import { type ProductItem } from '.';
import { getShoppingCartId, shoppingCartApi } from './api';
import {
  shoppingCartShortInfoProjection,
  shoppingCartsSummaryProjection,
} from './readModel';

const getUnitPrice = () => {
  return Promise.resolve(100);
};

void describe('ShoppingCart E2E with Database Projected Read Model', () => {
  let clientId: string;
  let shoppingCartId: string;
  let given: ApiE2ESpecification;
  let tempDir: string;
  let projectionManager: ProjectionManager;
  let opossumStore: Awaited<ReturnType<typeof createEventStore>>;

  beforeEach(async () => {
    clientId = uuid();
    shoppingCartId = getShoppingCartId(clientId);
    tempDir = await mkdtemp(join(tmpdir(), 'opossum-e2e-'));

    const storeName = `test-${randomUUID()}`;

    const eventStore = await getOpossumEventStore({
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

    projectionManager.register(shoppingCartShortInfoProjection);
    projectionManager.register(shoppingCartsSummaryProjection);

    const inMemoryMessageBus = getInMemoryMessageBus();

    given = ApiE2ESpecification.for(
      () => eventStore,
      (eventStore: EventStore) =>
        getApplication({
          apis: [
            shoppingCartApi(
              eventStore,
              inMemoryMessageBus,
              projectionManager,
              getUnitPrice,
              () => now,
            ),
          ],
        }),
    );
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  void describe('When empty', () => {
    void it('should add product item', () => {
      return given()
        .when((request) =>
          request
            .post(`/clients/${clientId}/shopping-carts/current/product-items`)
            .send(productItem),
        )
        .then([expectResponse(204)]);
    });
  });

  void describe('When open', () => {
    void it('gets shopping cart details from projected read model', async () => {
      // First, add a product item via the API
      await given()
        .when((request) =>
          request
            .post(`/clients/${clientId}/shopping-carts/current/product-items`)
            .send(productItem),
        )
        .then([expectResponse(204)]);

      // Manually update projections so the read model is current
      // (in production the ProjectionDaemon does this automatically)
      const events = await opossumStore.read(Query.all());
      await projectionManager.update(events);

      // Now query the projected read model
      await given()
        .when((request) =>
          request.get(`/clients/${clientId}/shopping-carts/current`).send(),
        )
        .then([
          expectResponse(200, {
            body: {
              clientId,
              id: shoppingCartId,
              productItemsCount: productItem.quantity,
              totalAmount: unitPrice * productItem.quantity,
              status: 'Opened',
            },
          }),
        ]);
    });

    void it('gets shopping carts summary from cross-stream projection', async () => {
      // Add a product item
      await given()
        .when((request) =>
          request
            .post(`/clients/${clientId}/shopping-carts/current/product-items`)
            .send(productItem),
        )
        .then([expectResponse(204)]);

      // Update projections
      const events = await opossumStore.read(Query.all());
      await projectionManager.update(events);

      // Query the summary projection
      await given()
        .when((request) => request.get(`/shopping-carts/summary`).send())
        .then([
          expectResponse(200, {
            body: {
              totalOpened: 1,
              totalConfirmed: 0,
              totalCancelled: 0,
              totalRevenue: unitPrice * productItem.quantity,
            },
          }),
        ]);
    });
  });

  const now = new Date();
  const unitPrice = 100;

  const getRandomProduct = (): ProductItem => {
    return {
      productId: randomUUID(),
      quantity: Math.floor(Math.random() * 10) + 1,
    };
  };

  const productItem = getRandomProduct();
});
