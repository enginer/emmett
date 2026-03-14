import type { Event } from '@event-driven-io/emmett';

/////////////////////////////////////////
////////// Events
/////////////////////////////////////////

export type ClerkAssigned = Event<
  'ClerkAssigned',
  {
    orderId: string;
    clerkId: string;
    assignedAt: Date;
  }
>;

export type OrderPackaged = Event<
  'OrderPackaged',
  {
    orderId: string;
    packagedAt: Date;
  }
>;

export type OrderShipped = Event<
  'OrderShipped',
  {
    orderId: string;
    shippedAt: Date;
  }
>;

export type OrderCancelled = Event<
  'OrderCancelled',
  {
    orderId: string;
    cancelledAt: Date;
    reason: string;
  }
>;

export type CustomerBlocked = Event<
  'CustomerBlocked',
  {
    orderId: string;
    customerId: string;
    blockedAt: Date;
    reason: string;
  }
>;

export type OrderEvent =
  | ClerkAssigned
  | OrderPackaged
  | OrderShipped
  | OrderCancelled
  | CustomerBlocked;

/////////////////////////////////////////
////////// State
/////////////////////////////////////////

export type NewOrder = {
  status: 'New';
};

export type AssignedOrder = {
  status: 'Assigned';
  clerkId: string;
};

export type PackagedOrder = {
  status: 'Packaged';
  clerkId: string;
};

export type ShippedOrder = {
  status: 'Shipped';
};

export type CancelledOrder = {
  status: 'Cancelled';
};

export type Order =
  | NewOrder
  | AssignedOrder
  | PackagedOrder
  | ShippedOrder
  | CancelledOrder;

export const initialState = (): Order => ({
  status: 'New',
});

/////////////////////////////////////////
////////// Evolve
/////////////////////////////////////////

export const evolve = (state: Order, event: OrderEvent): Order => {
  switch (event.type) {
    case 'ClerkAssigned':
      return {
        status: 'Assigned',
        clerkId: event.data.clerkId,
      };

    case 'OrderPackaged':
      if (state.status !== 'Assigned') return state;
      return {
        status: 'Packaged',
        clerkId: state.clerkId,
      };

    case 'OrderShipped':
      return { status: 'Shipped' };

    case 'OrderCancelled':
      return { status: 'Cancelled' };

    case 'CustomerBlocked':
      // Blocking a customer doesn't change the order state itself
      return state;

    default:
      return state;
  }
};
