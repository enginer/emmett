import { type EventStore } from '@event-driven-io/emmett';
import {
  ApiE2ESpecification,
  expectResponse,
  getApplication,
  type TestRequest,
} from '@event-driven-io/emmett-expressjs';
import { getOpossumEventStore } from '@event-driven-io/emmett-opossum';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { backofficeApi } from './api';

void describe('Handling Security E2E', () => {
  let given: ApiE2ESpecification;
  let tempDir: string;
  const orderId = 'order-1';
  const now = new Date('2025-01-15T12:00:00Z');

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'opossum-e2e-'));

    const eventStore = await getOpossumEventStore({
      storeName: `test-${randomUUID()}`,
      rootPath: tempDir,
    });

    given = ApiE2ESpecification.for(
      () => eventStore,
      (eventStore: EventStore) =>
        getApplication({
          apis: [backofficeApi(eventStore, () => now)],
        }),
    );
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  // Helper: assign a clerk to the order (prerequisite for many tests)
  const assignedOrder: TestRequest = (request) =>
    request
      .post(`/orders/${orderId}/assign`)
      .set('X-User-Id', 'clerk-1')
      .set('X-User-Roles', 'ROLE_CLERK');

  void describe('Clerk actions (ROLE_CLERK)', () => {
    void it('clerk can assign themselves to an order', () => {
      return given()
        .when((request) =>
          request
            .post(`/orders/${orderId}/assign`)
            .set('X-User-Id', 'clerk-1')
            .set('X-User-Roles', 'ROLE_CLERK'),
        )
        .then([expectResponse(204)]);
    });

    void it('clerk can cancel an order', () => {
      return given(assignedOrder)
        .when((request) =>
          request
            .post(`/orders/${orderId}/cancel`)
            .set('X-User-Id', 'clerk-1')
            .set('X-User-Roles', 'ROLE_CLERK')
            .send({ reason: 'Out of stock' }),
        )
        .then([expectResponse(204)]);
    });
  });

  void describe('Admin actions (ROLE_ADMIN)', () => {
    void it('admin can block a customer', () => {
      return given(assignedOrder)
        .when((request) =>
          request
            .post(`/orders/${orderId}/block-customer`)
            .set('X-User-Id', 'admin-1')
            .set('X-User-Roles', 'ROLE_CLERK,ROLE_ADMIN')
            .send({ customerId: 'customer-1', reason: 'Unpaid orders' }),
        )
        .then([expectResponse(204)]);
    });
  });

  void describe('Access denied', () => {
    void it('unauthenticated user cannot assign', () => {
      return given()
        .when((request) =>
          request.post(`/orders/${orderId}/assign`),
        )
        .then([expectResponse(500)]);
    });

    void it('clerk cannot block a customer', () => {
      return given(assignedOrder)
        .when((request) =>
          request
            .post(`/orders/${orderId}/block-customer`)
            .set('X-User-Id', 'clerk-1')
            .set('X-User-Roles', 'ROLE_CLERK')
            .send({ customerId: 'customer-1', reason: 'Reason' }),
        )
        .then([expectResponse(500)]);
    });

    void it('user with no roles cannot cancel', () => {
      return given(assignedOrder)
        .when((request) =>
          request
            .post(`/orders/${orderId}/cancel`)
            .set('X-User-Id', 'user-1')
            .set('X-User-Roles', '')
            .send({ reason: 'Reason' }),
        )
        .then([expectResponse(500)]);
    });
  });
});
