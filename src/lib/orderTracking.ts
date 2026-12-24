import { MarketplaceOrder, SellerOrder } from '../types/marketplace';

export type OrderTimelineStage =
  | 'placed'
  | 'confirmed'
  | 'packed'
  | 'shipped'
  | 'out_for_delivery'
  | 'delivered';

export interface OrderTimelineStep {
  key: OrderTimelineStage;
  label: string;
}

export const ORDER_TIMELINE_STEPS: OrderTimelineStep[] = [
  { key: 'placed', label: 'Placed' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'packed', label: 'Packed' },
  { key: 'shipped', label: 'Shipped' },
  { key: 'delivered', label: 'Delivered' },
];

export const ORDER_TIMELINE_STEPS_WITH_OFD: OrderTimelineStep[] = [
  { key: 'placed', label: 'Placed' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'packed', label: 'Packed' },
  { key: 'shipped', label: 'Shipped' },
  { key: 'out_for_delivery', label: 'Out for Delivery' },
  { key: 'delivered', label: 'Delivered' },
];

/**
 * Returns the live timeline steps. Out for Delivery is included ONLY when
 * tracking/order status explicitly reports `out_for_delivery`.
 */
export function getOrderTimelineSteps(status?: string): OrderTimelineStep[] {
  if (status === 'out_for_delivery') {
    return ORDER_TIMELINE_STEPS_WITH_OFD;
  }
  return ORDER_TIMELINE_STEPS;
}

const STAGE_RANK: Record<string, number> = {
  pending: 0,
  placed: 0,
  confirmed: 1,
  packed: 2,
  shipped: 3,
  out_for_delivery: 4,
  delivered: 5,
};

export function normalizeTrackingStage(status?: string): OrderTimelineStage | null {
  if (!status) return 'placed';
  if (status === 'pending' || status === 'placed') return 'placed';
  if (
    status === 'confirmed' ||
    status === 'packed' ||
    status === 'shipped' ||
    status === 'out_for_delivery' ||
    status === 'delivered'
  ) {
    return status;
  }
  return null;
}

export function getEffectiveOrderStatus(
  order: MarketplaceOrder,
  relatedSellerOrders: SellerOrder[] = [],
): string {
  // Respect terminal / exception statuses on the parent order first
  if (
    order.orderStatus === 'cancelled' ||
    order.orderStatus === 'refund_requested' ||
    order.orderStatus === 'refunded'
  ) {
    return order.orderStatus;
  }

  let bestStatus: string = order.orderStatus || 'placed';
  let bestRank = STAGE_RANK[bestStatus] ?? 0;

  for (const so of relatedSellerOrders) {
    if (so.fulfillmentStatus === 'return_requested') {
      return 'refund_requested';
    }
    if (so.fulfillmentStatus === 'refunded') {
      return 'refunded';
    }
    if (so.fulfillmentStatus === 'cancelled' && relatedSellerOrders.length === 1) {
      return 'cancelled';
    }
    const rank = STAGE_RANK[so.fulfillmentStatus];
    if (typeof rank === 'number' && rank > bestRank) {
      bestRank = rank;
      bestStatus = so.fulfillmentStatus;
    }
  }

  return bestStatus;
}

export function getOrderStatusLabel(status: string): string {
  switch (status) {
    case 'pending':
    case 'placed':
      return 'Placed';
    case 'confirmed':
      return 'Confirmed';
    case 'packed':
      return 'Packed';
    case 'shipped':
      return 'Shipped';
    case 'out_for_delivery':
      return 'Out for Delivery';
    case 'delivered':
      return 'Delivered';
    case 'cancelled':
      return 'Cancelled';
    case 'refund_requested':
    case 'return_requested':
      return 'Return / Refund Requested';
    case 'refunded':
      return 'Refunded';
    default:
      return status.replace(/_/g, ' ');
  }
}

export function getOrderStageIndex(status: string, steps?: OrderTimelineStep[]): number {
  const normalized = status === 'pending' ? 'placed' : status;
  const activeSteps = steps || getOrderTimelineSteps(normalized);
  return activeSteps.findIndex((s) => s.key === normalized);
}

export function isWithinSevenDays(dateIso?: string): boolean {
  if (!dateIso) return true;
  const ts = new Date(dateIso).getTime();
  if (Number.isNaN(ts)) return true;
  const diffDays = (Date.now() - ts) / (1000 * 60 * 60 * 24);
  return diffDays <= 7;
}
