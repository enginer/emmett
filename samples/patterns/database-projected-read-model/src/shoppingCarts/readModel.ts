import type { ProjectionDefinition, ProjectionStore } from 'opossum-js';

/////////////////////////////////////////
////////// Read Model: Shopping Cart Short Info
/////////////////////////////////////////

// Step 1: Define the read model shape — a tailor-made,
// denormalized data structure optimized for querying.
// Each read model gets its own "table" (projection store).

export interface ShoppingCartShortInfo {
  shoppingCartId: string;
  clientId: string;
  status: 'Opened' | 'Confirmed' | 'Cancelled';
  productItemsCount: number;
  totalAmount: number;
}

// Step 2: Implement the Projector — maps events to read model state.
// The projection is called for every event and incrementally updates
// the persisted read model on disk.

export const shoppingCartShortInfoProjection: ProjectionDefinition<ShoppingCartShortInfo> =
  {
    name: 'shopping-cart-short-info',
    eventTypes: [
      'ProductItemAddedToShoppingCart',
      'ProductItemRemovedFromShoppingCart',
      'ShoppingCartConfirmed',
      'ShoppingCartCancelled',
    ],
    keySelector: (event) =>
      (event.event.event as Record<string, unknown>).shoppingCartId as string,
    apply: (state, event) => {
      const data = event.event.event as Record<string, unknown>;

      switch (event.event.eventType) {
        case 'ProductItemAddedToShoppingCart': {
          const productItem = data.productItem as {
            quantity: number;
            unitPrice: number;
          };

          return {
            shoppingCartId: data.shoppingCartId as string,
            clientId: (data.clientId as string) ?? state?.clientId ?? '',
            status: 'Opened',
            productItemsCount:
              (state?.productItemsCount ?? 0) + productItem.quantity,
            totalAmount:
              (state?.totalAmount ?? 0) +
              productItem.unitPrice * productItem.quantity,
          };
        }

        case 'ProductItemRemovedFromShoppingCart': {
          const productItem = data.productItem as {
            quantity: number;
            unitPrice: number;
          };

          return {
            shoppingCartId: data.shoppingCartId as string,
            clientId: state?.clientId ?? '',
            status: 'Opened',
            productItemsCount:
              (state?.productItemsCount ?? 0) - productItem.quantity,
            totalAmount:
              (state?.totalAmount ?? 0) -
              productItem.unitPrice * productItem.quantity,
          };
        }

        case 'ShoppingCartConfirmed':
          return {
            ...state!,
            status: 'Confirmed',
          };

        case 'ShoppingCartCancelled':
          return {
            ...state!,
            status: 'Cancelled',
          };

        default:
          return state!;
      }
    },
  };

/////////////////////////////////////////
////////// Read Model: Shopping Carts Summary
/////////////////////////////////////////

// A second read model that combines data from different streams
// into a single summary view — showing how projections can
// aggregate cross-stream data.

export interface ShoppingCartsSummary {
  totalOpened: number;
  totalConfirmed: number;
  totalCancelled: number;
  totalRevenue: number;
}

export const shoppingCartsSummaryProjection: ProjectionDefinition<ShoppingCartsSummary> =
  {
    name: 'shopping-carts-summary',
    eventTypes: [
      'ProductItemAddedToShoppingCart',
      'ShoppingCartConfirmed',
      'ShoppingCartCancelled',
    ],
    // Single key — all events fold into one summary document
    keySelector: () => 'global',
    apply: (state, event) => {
      const current = state ?? {
        totalOpened: 0,
        totalConfirmed: 0,
        totalCancelled: 0,
        totalRevenue: 0,
      };

      switch (event.event.eventType) {
        case 'ProductItemAddedToShoppingCart': {
          const data = event.event.event as Record<string, unknown>;
          const productItem = data.productItem as {
            quantity: number;
            unitPrice: number;
          };

          return {
            ...current,
            totalOpened: current.totalOpened + 1,
            totalRevenue:
              current.totalRevenue +
              productItem.unitPrice * productItem.quantity,
          };
        }

        case 'ShoppingCartConfirmed':
          return {
            ...current,
            totalConfirmed: current.totalConfirmed + 1,
          };

        case 'ShoppingCartCancelled':
          return {
            ...current,
            totalCancelled: current.totalCancelled + 1,
          };

        default:
          return current;
      }
    },
  };

/////////////////////////////////////////
////////// Step 3 & 4: Queries and Query Handlers
/////////////////////////////////////////

// Queries are handled by reading directly from the projection store.
// The projection store provides a simple key-value interface.

export const getShortInfoById = async (
  projectionStore: ProjectionStore<ShoppingCartShortInfo>,
  shoppingCartId: string,
): Promise<ShoppingCartShortInfo | undefined> => {
  return projectionStore.get(shoppingCartId);
};

export const getSummary = async (
  projectionStore: ProjectionStore<ShoppingCartsSummary>,
): Promise<ShoppingCartsSummary | undefined> => {
  return projectionStore.get('global');
};
