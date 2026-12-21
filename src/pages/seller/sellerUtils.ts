import { Product, ProductReview, SellerOrder, SellerStore } from '../../types/marketplace';

export type SellerTab =
  | 'overview'
  | 'analytics'
  | 'reports'
  | 'health'
  | 'add-product'
  | 'products'
  | 'inventory'
  | 'orders'
  | 'shipping'
  | 'returns'
  | 'payouts'
  | 'wallet'
  | 'transactions'
  | 'payout-history'
  | 'sponsored'
  | 'campaigns'
  | 'coupons'
  | 'messages'
  | 'reviews'
  | 'feedback'
  | 'verification'
  | 'settings'
  | 'team'
  | 'support'
  | 'notifications';

export type DateFilterPreset =
  | 'today'
  | 'yesterday'
  | 'last_7_days'
  | 'last_30_days'
  | 'this_month'
  | 'last_month'
  | 'custom';

export type OrderFilter =
  | 'all'
  | 'pending'
  | 'confirmed'
  | 'packed'
  | 'shipped'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';

export type ProductStockFilter = 'all' | 'active' | 'draft' | 'low_stock';

export const DATE_FILTER_OPTIONS: Array<{ id: DateFilterPreset; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'last_7_days', label: 'Last 7 Days' },
  { id: 'last_30_days', label: 'Last 30 Days' },
  { id: 'this_month', label: 'This Month' },
  { id: 'last_month', label: 'Last Month' },
  { id: 'custom', label: 'Custom Range' },
];

export interface DateRangeBounds {
  start: Date;
  end: Date;
  label: string;
}

export function getDateRangeBounds(
  preset: DateFilterPreset,
  customStart?: string,
  customEnd?: string,
): DateRangeBounds {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  switch (preset) {
    case 'today':
      return { start: startOfToday, end: endOfToday, label: 'Today' };
    case 'yesterday': {
      const start = new Date(startOfToday);
      start.setDate(start.getDate() - 1);
      const end = new Date(endOfToday);
      end.setDate(end.getDate() - 1);
      return { start, end, label: 'Yesterday' };
    }
    case 'last_7_days': {
      const start = new Date(startOfToday);
      start.setDate(start.getDate() - 6);
      return { start, end: endOfToday, label: 'Last 7 Days' };
    }
    case 'last_30_days': {
      const start = new Date(startOfToday);
      start.setDate(start.getDate() - 29);
      return { start, end: endOfToday, label: 'Last 30 Days' };
    }
    case 'this_month': {
      const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
      return { start, end: endOfToday, label: 'This Month' };
    }
    case 'last_month': {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
      const end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
      return { start, end, label: 'Last Month' };
    }
    case 'custom': {
      const parsedStart = customStart ? new Date(`${customStart}T00:00:00`) : new Date(startOfToday);
      const parsedEnd = customEnd ? new Date(`${customEnd}T23:59:59`) : new Date(endOfToday);
      const start = Number.isNaN(parsedStart.getTime()) ? startOfToday : parsedStart;
      const end = Number.isNaN(parsedEnd.getTime()) ? endOfToday : parsedEnd;
      if (start > end) {
        return { start: end, end: start, label: 'Custom Range' };
      }
      return { start, end, label: 'Custom Range' };
    }
  }
}

export function getPreviousRangeBounds(bounds: DateRangeBounds): DateRangeBounds {
  const spanMs = Math.max(24 * 60 * 60 * 1000, bounds.end.getTime() - bounds.start.getTime() + 1);
  const prevEnd = new Date(bounds.start.getTime() - 1);
  const prevStart = new Date(prevEnd.getTime() - spanMs + 1);
  return { start: prevStart, end: prevEnd, label: 'Previous Period' };
}

export function filterOrdersByRange(orders: SellerOrder[], bounds: DateRangeBounds): SellerOrder[] {
  const startMs = bounds.start.getTime();
  const endMs = bounds.end.getTime();
  return orders.filter((o) => {
    const t = new Date(o.createdAt).getTime();
    if (Number.isNaN(t)) return false;
    return t >= startMs && t <= endMs;
  });
}

export function computePercentDelta(current: number, previous: number): number | null {
  if (previous <= 0) {
    return null;
  }
  const pct = ((current - previous) / previous) * 100;
  return Number(pct.toFixed(1));
}

export interface SalesChartPoint {
  label: string;
  sales: number;
  net: number;
  orders: number;
}

export function buildSalesChartSeries(
  orders: SellerOrder[],
  bounds: DateRangeBounds,
): SalesChartPoint[] {
  const spanDays = Math.max(
    1,
    Math.round((bounds.end.getTime() - bounds.start.getTime()) / (24 * 60 * 60 * 1000)),
  );
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const validOrders = orders.filter(
    (o) =>
      o.fulfillmentStatus !== 'cancelled' &&
      o.fulfillmentStatus !== 'refunded',
  );

  // Single-day filter: show 6 four-hour intraday buckets
  if (spanDays <= 1) {
    const buckets: SalesChartPoint[] = [
      { label: '00:00', sales: 0, net: 0, orders: 0 },
      { label: '04:00', sales: 0, net: 0, orders: 0 },
      { label: '08:00', sales: 0, net: 0, orders: 0 },
      { label: '12:00', sales: 0, net: 0, orders: 0 },
      { label: '16:00', sales: 0, net: 0, orders: 0 },
      { label: '20:00', sales: 0, net: 0, orders: 0 },
    ];
    for (const o of validOrders) {
      const d = new Date(o.createdAt);
      if (Number.isNaN(d.getTime())) continue;
      const idx = Math.min(5, Math.floor(d.getHours() / 4));
      buckets[idx].sales += Number(o.subtotal) || 0;
      buckets[idx].net += Number(o.sellerNetAmount) || 0;
      buckets[idx].orders += 1;
    }
    return buckets;
  }

  // Up to 10 days: 1 bucket per day
  if (spanDays <= 10) {
    const map = new Map<string, SalesChartPoint>();
    const keys: string[] = [];
    const cursor = new Date(bounds.start.getFullYear(), bounds.start.getMonth(), bounds.start.getDate());
    const last = new Date(bounds.end.getFullYear(), bounds.end.getMonth(), bounds.end.getDate());
    while (cursor <= last) {
      const key = `${cursor.getFullYear()}-${cursor.getMonth()}-${cursor.getDate()}`;
      const label =
        spanDays <= 7
          ? dayNames[cursor.getDay()]
          : `${cursor.getDate()} ${cursor.toLocaleString('en-US', { month: 'short' })}`;
      keys.push(key);
      map.set(key, { label, sales: 0, net: 0, orders: 0 });
      cursor.setDate(cursor.getDate() + 1);
    }
    for (const o of validOrders) {
      const d = new Date(o.createdAt);
      if (Number.isNaN(d.getTime())) continue;
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      const entry = map.get(key);
      if (entry) {
        entry.sales += Number(o.subtotal) || 0;
        entry.net += Number(o.sellerNetAmount) || 0;
        entry.orders += 1;
      }
    }
    return keys.map((k) => map.get(k)!);
  }

  // Longer windows (e.g., 30 days / month / custom): group cleanly into up to 8 buckets
  const bucketCount = 7;
  const startMs = bounds.start.getTime();
  const totalMs = Math.max(1, bounds.end.getTime() - startMs);
  const bucketMs = totalMs / bucketCount;
  const buckets: SalesChartPoint[] = Array.from({ length: bucketCount }, (_, idx) => {
    const d = new Date(startMs + idx * bucketMs);
    return {
      label: `${d.getDate()} ${d.toLocaleString('en-US', { month: 'short' })}`,
      sales: 0,
      net: 0,
      orders: 0,
    };
  });
  for (const o of validOrders) {
    const t = new Date(o.createdAt).getTime();
    if (Number.isNaN(t)) continue;
    const idx = Math.min(bucketCount - 1, Math.max(0, Math.floor((t - startMs) / bucketMs)));
    buckets[idx].sales += Number(o.subtotal) || 0;
    buckets[idx].net += Number(o.sellerNetAmount) || 0;
    buckets[idx].orders += 1;
  }
  return buckets;
}

export function buildLast7DaysSparkline(
  orders: SellerOrder[],
  extractor: (o: SellerOrder) => number,
): number[] {
  const now = new Date();
  const points = [0, 0, 0, 0, 0, 0, 0];
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const dayMs = 24 * 60 * 60 * 1000;
  for (const o of orders) {
    const t = new Date(o.createdAt).getTime();
    if (Number.isNaN(t)) continue;
    const dayDiff = Math.floor((todayStart - new Date(new Date(t).getFullYear(), new Date(t).getMonth(), new Date(t).getDate()).getTime()) / dayMs);
    if (dayDiff >= 0 && dayDiff < 7) {
      points[6 - dayDiff] += extractor(o);
    }
  }
  return points;
}

export interface AccountHealthMetrics {
  score: number;
  statusLabel: 'Healthy' | 'Needs Attention' | 'At Risk';
  statusTone: 'emerald' | 'amber' | 'red';
  orderCompletionRate: number;
  cancellationRate: number;
  lateShipmentRate: number;
  customerRating: number;
  reviewCount: number;
  overdueOrdersCount: number;
  completedOrdersCount: number;
  cancelledOrdersCount: number;
  totalOrdersEvaluated: number;
}

export function computeAccountHealth(
  orders: SellerOrder[],
  reviews: ProductReview[],
  sellerStore: SellerStore | null,
): AccountHealthMetrics {
  const total = orders.length;
  const completed = orders.filter(
    (o) =>
      o.fulfillmentStatus !== 'cancelled' &&
      o.fulfillmentStatus !== 'refunded',
  ).length;
  const cancelled = orders.filter(
    (o) => o.fulfillmentStatus === 'cancelled' || o.fulfillmentStatus === 'refunded',
  ).length;

  const nowMs = Date.now();
  const fortyEightHoursMs = 48 * 60 * 60 * 1000;
  const overdue = orders.filter((o) => {
    if (!['pending', 'placed', 'confirmed', 'packed'].includes(o.fulfillmentStatus)) {
      return false;
    }
    const createdMs = new Date(o.createdAt).getTime();
    return !Number.isNaN(createdMs) && nowMs - createdMs > fortyEightHoursMs;
  }).length;

  const orderCompletionRate = total > 0 ? Number(((completed / total) * 100).toFixed(1)) : 100;
  const cancellationRate = total > 0 ? Number(((cancelled / total) * 100).toFixed(1)) : 0;
  const lateShipmentRate = total > 0 ? Number(((overdue / total) * 100).toFixed(1)) : 0;

  const avgReviewRating =
    reviews.length > 0
      ? Number((reviews.reduce((sum, r) => sum + (Number(r.rating) || 0), 0) / reviews.length).toFixed(1))
      : sellerStore && sellerStore.reviewCount > 0 && sellerStore.rating > 0
        ? Number(sellerStore.rating.toFixed(1))
        : 0;
  const reviewCount = reviews.length > 0 ? reviews.length : sellerStore?.reviewCount || 0;

  // Transparent rule-based score calculation (0 - 100)
  let score = 100;
  if (total > 0) {
    score -= cancellationRate * 1.5;
    score -= lateShipmentRate * 1.8;
  }
  if (reviewCount > 0 && avgReviewRating > 0 && avgReviewRating < 4.5) {
    score -= (4.5 - avgReviewRating) * 10;
  }
  const roundedScore = Math.max(0, Math.min(100, Math.round(score)));

  const statusLabel: AccountHealthMetrics['statusLabel'] =
    roundedScore >= 85 ? 'Healthy' : roundedScore >= 65 ? 'Needs Attention' : 'At Risk';
  const statusTone: AccountHealthMetrics['statusTone'] =
    roundedScore >= 85 ? 'emerald' : roundedScore >= 65 ? 'amber' : 'red';

  return {
    score: roundedScore,
    statusLabel,
    statusTone,
    orderCompletionRate,
    cancellationRate,
    lateShipmentRate,
    customerRating: avgReviewRating,
    reviewCount,
    overdueOrdersCount: overdue,
    completedOrdersCount: completed,
    cancelledOrdersCount: cancelled,
    totalOrdersEvaluated: total,
  };
}

export interface TopSellingProductEntry {
  productId: string;
  title: string;
  imageUrl?: string;
  unitsSold: number;
  revenue: number;
  stock: number;
  sparkline: number[];
  product?: Product;
}

export function computeTopSellingProducts(
  orders: SellerOrder[],
  products: Product[],
): TopSellingProductEntry[] {
  const productMap = new Map<string, Product>();
  for (const p of products) {
    productMap.set(p.id, p);
  }

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const dayMs = 24 * 60 * 60 * 1000;

  const agg = new Map<string, TopSellingProductEntry>();

  for (const o of orders) {
    if (o.fulfillmentStatus === 'cancelled' || o.fulfillmentStatus === 'refunded') continue;
    const t = new Date(o.createdAt).getTime();
    const dayDiff = Number.isNaN(t)
      ? -1
      : Math.floor(
          (todayStart -
            new Date(new Date(t).getFullYear(), new Date(t).getMonth(), new Date(t).getDate()).getTime()) /
            dayMs,
        );

    for (const item of o.items || []) {
      const pid = item.productId;
      const existingProd = productMap.get(pid);
      const qty = Number(item.quantity) || 1;
      const rev = (Number(item.price) || 0) * qty;
      let entry = agg.get(pid);
      if (!entry) {
        entry = {
          productId: pid,
          title: existingProd?.title || item.title,
          imageUrl: existingProd?.images?.[0] || existingProd?.imageUrl || item.imageUrl,
          unitsSold: 0,
          revenue: 0,
          stock: existingProd ? Number(existingProd.stock) || 0 : 0,
          sparkline: [0, 0, 0, 0, 0, 0, 0],
          product: existingProd,
        };
        agg.set(pid, entry);
      }
      entry.unitsSold += qty;
      entry.revenue += rev;
      if (dayDiff >= 0 && dayDiff < 7) {
        entry.sparkline[6 - dayDiff] += qty;
      }
    }
  }

  return Array.from(agg.values()).sort((a, b) => b.unitsSold - a.unitsSold || b.revenue - a.revenue);
}

export function getGreetingPhrase(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good Morning';
  if (hr < 17) return 'Good Afternoon';
  return 'Good Evening';
}

export function formatLastLogin(raw?: string): string {
  if (!raw) return 'Active Session';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return 'Active Session';
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const timeStr = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return sameDay ? `Today, ${timeStr}` : `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${timeStr}`;
}
