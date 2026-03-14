import {
  CommandHandler,
  assertNotEmptyString,
  type EventStore,
} from '@event-driven-io/emmett';
import {
  NoContent,
  on,
  type WebApiSetup,
} from '@event-driven-io/emmett-expressjs';
import { type Request, type Router } from 'express';
import {
  AccessDeniedError,
  extractSecurityMetadata,
} from '../security';
import {
  assignClerk,
  blockCustomer,
  cancelOrder,
  packageOrder,
  shipOrder,
  type AssignClerk,
  type BlockCustomer,
  type CancelOrder,
  type PackageOrder,
  type ShipOrder,
} from './businessLogic';
import { evolve, initialState } from './order';

const handle = CommandHandler({ evolve, initialState });

const getOrderStreamName = (orderId: string) =>
  `order:${assertNotEmptyString(orderId)}`;

export const backofficeApi =
  (
    eventStore: EventStore,
    getCurrentTime: () => Date,
  ): WebApiSetup =>
  (router: Router) => {
    // Assign Clerk — requires ROLE_CLERK
    router.post(
      '/orders/:orderId/assign',
      on(async (request: Request) => {
        const security = extractSecurityMetadata(request);
        const orderId = assertNotEmptyString(request.params.orderId);

        const command: AssignClerk = {
          type: 'AssignClerk',
          data: { orderId },
          metadata: { ...security, now: getCurrentTime() },
        };

        await handle(eventStore, getOrderStreamName(orderId), (state) =>
          assignClerk(command, state),
        );

        return NoContent();
      }),
    );

    // Package Order — requires ROLE_CLERK
    router.post(
      '/orders/:orderId/package',
      on(async (request: Request) => {
        const security = extractSecurityMetadata(request);
        const orderId = assertNotEmptyString(request.params.orderId);

        const command: PackageOrder = {
          type: 'PackageOrder',
          data: { orderId },
          metadata: { ...security, now: getCurrentTime() },
        };

        await handle(eventStore, getOrderStreamName(orderId), (state) =>
          packageOrder(command, state),
        );

        return NoContent();
      }),
    );

    // Ship Order — requires ROLE_CLERK
    router.post(
      '/orders/:orderId/ship',
      on(async (request: Request) => {
        const security = extractSecurityMetadata(request);
        const orderId = assertNotEmptyString(request.params.orderId);

        const command: ShipOrder = {
          type: 'ShipOrder',
          data: { orderId },
          metadata: { ...security, now: getCurrentTime() },
        };

        await handle(eventStore, getOrderStreamName(orderId), (state) =>
          shipOrder(command, state),
        );

        return NoContent();
      }),
    );

    // Cancel Order — requires ROLE_CLERK
    router.post(
      '/orders/:orderId/cancel',
      on(async (request: Request) => {
        const security = extractSecurityMetadata(request);
        const orderId = assertNotEmptyString(request.params.orderId);
        const reason = assertNotEmptyString(request.body.reason);

        const command: CancelOrder = {
          type: 'CancelOrder',
          data: { orderId, reason },
          metadata: { ...security, now: getCurrentTime() },
        };

        await handle(eventStore, getOrderStreamName(orderId), (state) =>
          cancelOrder(command, state),
        );

        return NoContent();
      }),
    );

    // Block Customer — requires ROLE_ADMIN
    router.post(
      '/orders/:orderId/block-customer',
      on(async (request: Request) => {
        const security = extractSecurityMetadata(request);
        const orderId = assertNotEmptyString(request.params.orderId);
        const customerId = assertNotEmptyString(request.body.customerId);
        const reason = assertNotEmptyString(request.body.reason);

        const command: BlockCustomer = {
          type: 'BlockCustomer',
          data: { orderId, customerId, reason },
          metadata: { ...security, now: getCurrentTime() },
        };

        await handle(eventStore, getOrderStreamName(orderId), (state) =>
          blockCustomer(command, state),
        );

        return NoContent();
      }),
    );
  };
