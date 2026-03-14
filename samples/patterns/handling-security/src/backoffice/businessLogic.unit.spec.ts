import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import type { Role } from '../security';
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
import type { Order } from './order';

const now = new Date('2025-01-15T12:00:00Z');

const isAccessDenied = (err: unknown): boolean =>
  err instanceof Error && err.name === 'AccessDeniedError';

// Metadata for a clerk (business role: Clerk)
const clerkMetadata = {
  userId: 'clerk-1',
  roles: ['ROLE_CLERK' as const],
  now,
};

// Metadata for an admin (business role: Admin = ROLE_CLERK + ROLE_ADMIN)
const adminMetadata = {
  userId: 'admin-1',
  roles: ['ROLE_CLERK' as const, 'ROLE_ADMIN' as const],
  now,
};

// Metadata with no roles (unauthenticated or missing permissions)
const noRolesMetadata = {
  userId: 'user-1',
  roles: [] as Role[],
  now,
};

void describe('Handling Security — Business Logic', () => {
  void describe('AssignClerk', () => {
    const newOrder: Order = { status: 'New' };

    void it('clerk can assign themselves', () => {
      const command: AssignClerk = {
        type: 'AssignClerk',
        data: { orderId: 'order-1' },
        metadata: clerkMetadata,
      };

      const event = assignClerk(command, newOrder);

      assert.equal(event.type, 'ClerkAssigned');
      assert.equal(event.data.clerkId, 'clerk-1');
      assert.equal(event.data.orderId, 'order-1');
    });

    void it('admin can assign themselves (admin has ROLE_CLERK)', () => {
      const command: AssignClerk = {
        type: 'AssignClerk',
        data: { orderId: 'order-1' },
        metadata: adminMetadata,
      };

      const event = assignClerk(command, newOrder);
      assert.equal(event.data.clerkId, 'admin-1');
    });

    void it('rejects user without ROLE_CLERK', () => {
      const command: AssignClerk = {
        type: 'AssignClerk',
        data: { orderId: 'order-1' },
        metadata: noRolesMetadata,
      };

      assert.throws(() => assignClerk(command, newOrder), isAccessDenied);
    });
  });

  void describe('BlockCustomer', () => {
    const assignedOrder: Order = { status: 'Assigned', clerkId: 'clerk-1' };

    void it('admin can block a customer', () => {
      const command: BlockCustomer = {
        type: 'BlockCustomer',
        data: {
          orderId: 'order-1',
          customerId: 'customer-1',
          reason: 'Too many unpaid orders',
        },
        metadata: adminMetadata,
      };

      const event = blockCustomer(command, assignedOrder);

      assert.equal(event.type, 'CustomerBlocked');
      assert.equal(event.data.customerId, 'customer-1');
    });

    void it('clerk cannot block a customer (requires ROLE_ADMIN)', () => {
      const command: BlockCustomer = {
        type: 'BlockCustomer',
        data: {
          orderId: 'order-1',
          customerId: 'customer-1',
          reason: 'Too many unpaid orders',
        },
        metadata: clerkMetadata,
      };

      assert.throws(
        () => blockCustomer(command, assignedOrder),
        (err: unknown) => {
          assert.ok(isAccessDenied(err));
          assert.ok(
            (err as Error).message.includes('ROLE_ADMIN'),
            'Error should mention required ROLE_ADMIN',
          );
          assert.ok(
            (err as Error).message.includes('ROLE_CLERK'),
            'Error should mention actual ROLE_CLERK',
          );
          return true;
        },
      );
    });

    void it('user with no roles cannot block a customer', () => {
      const command: BlockCustomer = {
        type: 'BlockCustomer',
        data: {
          orderId: 'order-1',
          customerId: 'customer-1',
          reason: 'Reason',
        },
        metadata: noRolesMetadata,
      };

      assert.throws(
        () => blockCustomer(command, assignedOrder),
        isAccessDenied,
      );
    });
  });

  void describe('CancelOrder', () => {
    const assignedOrder: Order = { status: 'Assigned', clerkId: 'clerk-1' };

    void it('clerk can cancel an order', () => {
      const command: CancelOrder = {
        type: 'CancelOrder',
        data: { orderId: 'order-1', reason: 'Out of stock' },
        metadata: clerkMetadata,
      };

      const event = cancelOrder(command, assignedOrder);
      assert.equal(event.type, 'OrderCancelled');
    });

    void it('rejects user without ROLE_CLERK', () => {
      const command: CancelOrder = {
        type: 'CancelOrder',
        data: { orderId: 'order-1', reason: 'Out of stock' },
        metadata: noRolesMetadata,
      };

      assert.throws(
        () => cancelOrder(command, assignedOrder),
        isAccessDenied,
      );
    });
  });

  void describe('Full order lifecycle with security', () => {
    void it('clerk can assign, package, and ship an order', () => {
      const assign: AssignClerk = {
        type: 'AssignClerk',
        data: { orderId: 'order-1' },
        metadata: clerkMetadata,
      };

      const pkg: PackageOrder = {
        type: 'PackageOrder',
        data: { orderId: 'order-1' },
        metadata: clerkMetadata,
      };

      const ship: ShipOrder = {
        type: 'ShipOrder',
        data: { orderId: 'order-1' },
        metadata: clerkMetadata,
      };

      const assigned = assignClerk(assign, { status: 'New' });
      assert.equal(assigned.type, 'ClerkAssigned');

      const packaged = packageOrder(pkg, {
        status: 'Assigned',
        clerkId: 'clerk-1',
      });
      assert.equal(packaged.type, 'OrderPackaged');

      const shipped = shipOrder(ship, {
        status: 'Packaged',
        clerkId: 'clerk-1',
      });
      assert.equal(shipped.type, 'OrderShipped');
    });
  });
});
