import {
  EmmettError,
  IllegalStateError,
  type Command,
} from '@event-driven-io/emmett';
import {
  Secured,
  type SecurityMetadata,
} from '../security';
import {
  type ClerkAssigned,
  type CustomerBlocked,
  type Order,
  type OrderCancelled,
  type OrderEvent,
  type OrderPackaged,
  type OrderShipped,
} from './order';

/////////////////////////////////////////
////////// Command Metadata
/////////////////////////////////////////

// Security metadata is carried on every command.
// Roles come from the logged-in user (extracted from auth token/headers).

export type OrderCommandMetadata = SecurityMetadata & {
  now: Date;
};

/////////////////////////////////////////
////////// Commands
/////////////////////////////////////////

export type AssignClerk = Command<
  'AssignClerk',
  { orderId: string },
  OrderCommandMetadata
>;

export type PackageOrder = Command<
  'PackageOrder',
  { orderId: string },
  OrderCommandMetadata
>;

export type ShipOrder = Command<
  'ShipOrder',
  { orderId: string },
  OrderCommandMetadata
>;

export type CancelOrder = Command<
  'CancelOrder',
  { orderId: string; reason: string },
  OrderCommandMetadata
>;

export type BlockCustomer = Command<
  'BlockCustomer',
  { orderId: string; customerId: string; reason: string },
  OrderCommandMetadata
>;

export type OrderCommand =
  | AssignClerk
  | PackageOrder
  | ShipOrder
  | CancelOrder
  | BlockCustomer;

/////////////////////////////////////////
////////// Secured Command Handlers
/////////////////////////////////////////

// The @Secured decorator checks the required roles from command metadata
// before executing the handler — matching the book's Kotlin/Axon pattern.
// This keeps domain logic free from security concerns.

export class OrderCommandHandlers {
  @Secured('ROLE_CLERK')
  assignClerk(command: AssignClerk, state: Order): ClerkAssigned {
    if (state.status !== 'New')
      throw new IllegalStateError('Order already assigned');

    return {
      type: 'ClerkAssigned',
      data: {
        orderId: command.data.orderId,
        clerkId: command.metadata.userId,
        assignedAt: command.metadata.now,
      },
    };
  }

  @Secured('ROLE_CLERK')
  packageOrder(command: PackageOrder, state: Order): OrderPackaged {
    if (state.status !== 'Assigned')
      throw new IllegalStateError('Order is not assigned');

    return {
      type: 'OrderPackaged',
      data: {
        orderId: command.data.orderId,
        packagedAt: command.metadata.now,
      },
    };
  }

  @Secured('ROLE_CLERK')
  shipOrder(command: ShipOrder, state: Order): OrderShipped {
    if (state.status !== 'Packaged')
      throw new IllegalStateError('Order is not packaged');

    return {
      type: 'OrderShipped',
      data: {
        orderId: command.data.orderId,
        shippedAt: command.metadata.now,
      },
    };
  }

  @Secured('ROLE_CLERK')
  cancelOrder(command: CancelOrder, state: Order): OrderCancelled {
    if (state.status === 'Shipped' || state.status === 'Cancelled')
      throw new IllegalStateError('Order cannot be cancelled');

    return {
      type: 'OrderCancelled',
      data: {
        orderId: command.data.orderId,
        cancelledAt: command.metadata.now,
        reason: command.data.reason,
      },
    };
  }

  @Secured('ROLE_ADMIN')
  blockCustomer(command: BlockCustomer, state: Order): CustomerBlocked {
    if (state.status === 'Cancelled')
      throw new IllegalStateError('Order already cancelled');

    return {
      type: 'CustomerBlocked',
      data: {
        orderId: command.data.orderId,
        customerId: command.data.customerId,
        blockedAt: command.metadata.now,
        reason: command.data.reason,
      },
    };
  }
}

// Singleton instance for use in handlers
export const handlers = new OrderCommandHandlers();

// Convenience re-exports for backward compatibility
export const assignClerk = handlers.assignClerk.bind(handlers);
export const packageOrder = handlers.packageOrder.bind(handlers);
export const shipOrder = handlers.shipOrder.bind(handlers);
export const cancelOrder = handlers.cancelOrder.bind(handlers);
export const blockCustomer = handlers.blockCustomer.bind(handlers);

export const decide = (command: OrderCommand, state: Order) => {
  switch (command.type) {
    case 'AssignClerk':
      return handlers.assignClerk(command, state);
    case 'PackageOrder':
      return handlers.packageOrder(command, state);
    case 'ShipOrder':
      return handlers.shipOrder(command, state);
    case 'CancelOrder':
      return handlers.cancelOrder(command, state);
    case 'BlockCustomer':
      return handlers.blockCustomer(command, state);
    default: {
      const _exhaustive: never = command;
      throw new EmmettError('Unknown command type');
    }
  }
};
