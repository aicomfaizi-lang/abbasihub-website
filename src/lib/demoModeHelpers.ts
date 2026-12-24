import {
  DEMO_ORDERS,
  DEMO_PRODUCTS,
  DEMO_REVIEWS,
  DEMO_SELLER_ORDERS,
  DEMO_SELLERS,
  isDemoOrderRecord,
  isDemoProductRecord,
  isDemoSellerRecord,
} from '../data/demoCatalog';
import {
  CartItem,
  MarketplaceOrder,
  Product,
  ProductReview,
  SellerOrder,
  SellerStore,
} from '../types/marketplace';

export function isDemoCartItem(item?: Partial<CartItem> | null): boolean {
  if (!item) return false;
  const pid = String(item.productId || '');
  const sid = String(item.sellerId || '');
  const owner = String(item.sellerOwnerId || '');
  return (
    pid.startsWith('demo-prod-') ||
    sid.startsWith('demo-seller-') ||
    owner.startsWith('demo-owner-') ||
    owner.startsWith('system-seller-')
  );
}

export function isDemoReviewRecord(rev?: Partial<ProductReview> | null): boolean {
  if (!rev) return false;
  const id = String(rev.id || '');
  const pid = String(rev.productId || '');
  return Boolean(rev.isDemo) || id.startsWith('demo-rev-') || pid.startsWith('demo-prod-');
}

export function mergeCatalogSellers(
  realSellers: SellerStore[],
  demoSellers: SellerStore[] = DEMO_SELLERS,
  demoMode = false,
): SellerStore[] {
  const realOnly = realSellers.filter((s) => !isDemoSellerRecord(s));
  if (!demoMode) return realOnly;

  const existingIds = new Set(realOnly.map((s) => s.sellerId));
  const extras = (demoSellers.length > 0 ? demoSellers : DEMO_SELLERS)
    .filter((s) => !existingIds.has(s.sellerId))
    .map((s) => ({ ...s, isSample: true }));
  return [...realOnly, ...extras];
}

export function mergeCatalogProducts(
  realProducts: Product[],
  demoProducts: Product[] = DEMO_PRODUCTS,
  demoMode = false,
): Product[] {
  const realOnly = realProducts.filter((p) => !isDemoProductRecord(p));
  if (!demoMode) return realOnly;

  const existingIds = new Set(realOnly.map((p) => p.id));
  const extras = (demoProducts.length > 0 ? demoProducts : DEMO_PRODUCTS)
    .filter((p) => !existingIds.has(p.id))
    .map((p) => ({ ...p, isSample: true }));
  return [...realOnly, ...extras];
}

export function mergeCatalogReviews(
  realReviews: ProductReview[],
  demoReviews: ProductReview[] = DEMO_REVIEWS,
  demoMode = false,
  productId?: string,
): ProductReview[] {
  const realOnly = realReviews.filter(
    (r) => !isDemoReviewRecord(r) && (!productId || r.productId === productId),
  );
  if (!demoMode) {
    return [...realOnly].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }

  const existingIds = new Set(realOnly.map((r) => r.id));
  const demoFiltered = (demoReviews.length > 0 ? demoReviews : DEMO_REVIEWS)
    .filter((r) => (!productId || r.productId === productId) && !existingIds.has(r.id))
    .map((r) => ({ ...r, isDemo: true }));

  return [...realOnly, ...demoFiltered].sort((a, b) =>
    (b.createdAt || '').localeCompare(a.createdAt || ''),
  );
}

export function mergeDisplayOrders(
  realOrders: MarketplaceOrder[],
  demoOrders: MarketplaceOrder[] = DEMO_ORDERS,
  demoSessionOrders: MarketplaceOrder[] = [],
  demoMode = false,
): MarketplaceOrder[] {
  const realOnly = realOrders.filter((o) => !isDemoOrderRecord(o));
  if (!demoMode) {
    return [...realOnly].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }

  const mergedMap = new Map<string, MarketplaceOrder>();
  for (const o of demoOrders.length > 0 ? demoOrders : DEMO_ORDERS) {
    mergedMap.set(o.id, { ...o, isDemo: true });
  }
  for (const o of realOnly) {
    mergedMap.set(o.id, o);
  }
  for (const o of demoSessionOrders) {
    mergedMap.set(o.id, { ...o, isDemo: true });
  }

  return Array.from(mergedMap.values()).sort((a, b) =>
    (b.createdAt || '').localeCompare(a.createdAt || ''),
  );
}

export function mergeDisplaySellerOrders(
  realSellerOrders: SellerOrder[],
  demoSellerOrders: SellerOrder[] = DEMO_SELLER_ORDERS,
  demoMode = false,
): SellerOrder[] {
  const realOnly = realSellerOrders.filter(
    (so) => !so.isDemo && !String(so.orderId || '').startsWith('ORD-DEMO-') && !String(so.id || '').startsWith('SO-DEMO-'),
  );
  if (!demoMode) return realOnly;

  const existingIds = new Set(realOnly.map((so) => so.id));
  const extras = (demoSellerOrders.length > 0 ? demoSellerOrders : DEMO_SELLER_ORDERS)
    .filter((so) => !existingIds.has(so.id))
    .map((so) => ({ ...so, isDemo: true }));
  return [...realOnly, ...extras];
}
