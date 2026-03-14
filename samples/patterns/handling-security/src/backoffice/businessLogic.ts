import {
  EmmettError,
  IllegalStateError,
  type Command,
} from '@event-driven-io/emmett';
import {
  secured,
  type Role,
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

// Each handler calls `secured()` with its required roles before
// executing domain logic. This is the pattern from Chapter 40:
// roles in metadata are checked against required roles.

// @Secured("ROLE_CLERK")
export const assignClerk = (
  command: AssignClerk,
  state: Order,
): ClerkAssigned => {
  secured(['ROLE_CLERK'], command.metadata);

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
};

// @Secured("ROLE_CLERK")
export const packageOrder = (
  command: PackageOrder,
  state: Order,
): OrderPackaged => {
  secured(['ROLE_CLERK'], command.metadata);

  if (state.status !== 'Assigned')
    throw new IllegalStateError('Order is not assigned');

  return {
    type: 'OrderPackaged',
    data: {
      orderId: command.data.orderId,
      packagedAt: command.metadata.now,
    },
  };
};

// @Secured("ROLE_CLERK")
export const shipOrder = (
  command: ShipOrder,
  state: Order,
): OrderShipped => {
  secured(['ROLE_CLERK'], command.metadata);

  if (state.status !== 'Packaged')
    throw new IllegalStateError('Order is not packaged');

  return {
    type: 'OrderShipped',
    data: {
      orderId: command.data.orderId,
      shippedAt: command.metadata.now,
    },
  };
};

// @Secured("ROLE_CLERK")
export const cancelOrder = (
  command: CancelOrder,
  state: Order,
): OrderCancelled => {
  secured(['ROLE_CLERK'], command.metadata);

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
};

// @Secured("ROLE_ADMIN") — only admins can block customers
export const blockCustomer = (
  command: BlockCustomer,
  state: Order,
): CustomerBlocked => {
  secured(['ROLE_ADMIN'], command.metadata);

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
};

export const decide = (command: OrderCommand, state: Order) => {
  switch (command.type) {
    case 'AssignClerk':
      return assignClerk(command, state);
    case 'PackageOrder':
      return packageOrder(command, state);
    case 'ShipOrder':
      return shipOrder(command, state);
    case 'CancelOrder':
      return cancelOrder(command, state);
    case 'BlockCustomer':
      return blockCustomer(command, state);
    default: {
      const _exhaustive: never = command;
      throw new EmmettError('Unknown command type');
    }
  }
};
