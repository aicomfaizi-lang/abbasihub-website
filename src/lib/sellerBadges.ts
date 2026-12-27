import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from './firebase';
import {
  Product,
  ProductReview,
  SellerBadgeConfig,
  SellerBadgeLevel,
  SellerBadgeLevelConfig,
  SellerBadgeMetrics,
  SellerOrder,
  SellerStore,
} from '../types/marketplace';
import { resolveWebsiteName } from './websiteBranding';

export const SELLER_BADGES_CONFIG_DOC = 'sellerBadges';

export const DEFAULT_SELLER_BADGE_LEVELS: SellerBadgeLevelConfig[] = [
  {
    level: 1,
    name: 'New Seller',
    color: '#64748B',
    minCompletedOrders: 0,
    minRating: 0,
    maxCancelRate: 100,
    benefitLabel: 'Standard marketplace storefront',
  },
  {
    level: 2,
    name: 'Rising Seller',
    color: '#0B5ED7',
    minCompletedOrders: 3,
    minRating: 4.0,
    maxCancelRate: 100,
    benefitLabel: 'Unlock Website Chat',
  },
  {
    level: 3,
    name: 'Trusted Seller',
    color: '#059669',
    minCompletedOrders: 5,
    minRating: 4.5,
    maxCancelRate: 10,
    benefitLabel: 'Unlock WhatsApp button',
  },
  {
    level: 4,
    name: 'Premium Seller',
    color: '#D97706',
    minCompletedOrders: 25,
    minRating: 4.7,
    maxCancelRate: 10,
    benefitLabel: 'Unlock Golden Badge + Top Search & Category Ranking',
  },
];

export const DEFAULT_SELLER_BADGE_CONFIG: SellerBadgeConfig = {
  levels: DEFAULT_SELLER_BADGE_LEVELS.map((l) => ({ ...l })),
  whatsappStartLevel: 3,
  chatStartLevel: 2,
};

function clampBadgeLevel(value: unknown, fallback: SellerBadgeLevel): SellerBadgeLevel {
  const num = Number(value);
  if (num === 1 || num === 2 || num === 3 || num === 4) return num;
  return fallback;
}

function sanitizeHexColor(value: unknown, fallback: string): string {
  const raw = String(value || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw;
  return fallback;
}

function clampNonNegativeNumber(value: unknown, fallback: number, max = 100000): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.min(max, num);
}

export function normalizeSellerBadgeConfig(
  raw?: Partial<SellerBadgeConfig> | null,
): SellerBadgeConfig {
  const sourceLevels = Array.isArray(raw?.levels) ? raw.levels : [];
  const levels: SellerBadgeLevelConfig[] = DEFAULT_SELLER_BADGE_LEVELS.map((def) => {
    const found = sourceLevels.find((item) => Number(item?.level) === def.level);
    if (!found) return { ...def };
    const name = String(found.name || '').trim().slice(0, 40) || def.name;
    const color = sanitizeHexColor(found.color, def.color);
    const minCompletedOrders = Math.floor(
      clampNonNegativeNumber(found.minCompletedOrders, def.minCompletedOrders, 100000),
    );
    const minRating = Number(
      Math.min(5, clampNonNegativeNumber(found.minRating, def.minRating, 5)).toFixed(2),
    );
    const maxCancelRate = Number(
      Math.min(100, clampNonNegativeNumber(found.maxCancelRate, def.maxCancelRate, 100)).toFixed(1),
    );
    const benefitLabel =
      String(found.benefitLabel || '').trim().slice(0, 120) || def.benefitLabel;
    return {
      level: def.level,
      name,
      color,
      minCompletedOrders,
      minRating,
      maxCancelRate,
      benefitLabel,
    };
  });

  const whatsappStartLevel = clampBadgeLevel(
    raw?.whatsappStartLevel,
    DEFAULT_SELLER_BADGE_CONFIG.whatsappStartLevel,
  );
  const chatStartLevel = clampBadgeLevel(
    raw?.chatStartLevel,
    DEFAULT_SELLER_BADGE_CONFIG.chatStartLevel,
  );

  return {
    levels,
    whatsappStartLevel,
    chatStartLevel,
    ...(raw?.updatedAt ? { updatedAt: String(raw.updatedAt) } : {}),
    ...(raw?.updatedBy ? { updatedBy: String(raw.updatedBy) } : {}),
  };
}

export function getLevelConfig(
  level: SellerBadgeLevel,
  config: SellerBadgeConfig = DEFAULT_SELLER_BADGE_CONFIG,
): SellerBadgeLevelConfig {
  const normalized = normalizeSellerBadgeConfig(config);
  return (
    normalized.levels.find((l) => l.level === level) ||
    normalized.levels[0] ||
    DEFAULT_SELLER_BADGE_LEVELS[0]
  );
}

export function computeSellerMetricsFromRecords(
  sellerOrders: Array<Pick<SellerOrder, 'fulfillmentStatus'>>,
  reviews: Array<Pick<ProductReview, 'rating'>>,
  fallbackSeller?: Pick<SellerStore, 'totalSales' | 'rating' | 'reviewCount' | 'badgeStats'>,
): SellerBadgeMetrics {
  const hasOrderRecords = Array.isArray(sellerOrders) && sellerOrders.length > 0;
  let completedOrders = 0;
  let cancelledOrders = 0;
  let totalOrders = 0;

  if (hasOrderRecords) {
    totalOrders = sellerOrders.length;
    for (const order of sellerOrders) {
      const status = String(order.fulfillmentStatus || '').toLowerCase();
      if (status === 'delivered') completedOrders += 1;
      else if (status === 'cancelled' || status === 'refunded') cancelledOrders += 1;
    }
  } else if (fallbackSeller?.badgeStats) {
    completedOrders = Math.max(0, Math.floor(Number(fallbackSeller.badgeStats.completedOrders) || 0));
    cancelledOrders = Math.max(0, Math.floor(Number(fallbackSeller.badgeStats.cancelledOrders) || 0));
    totalOrders = Math.max(
      completedOrders + cancelledOrders,
      Math.floor(Number(fallbackSeller.badgeStats.totalOrders) || 0),
    );
  } else if (fallbackSeller) {
    completedOrders = Math.max(0, Math.floor(Number(fallbackSeller.totalSales) || 0));
    totalOrders = completedOrders;
  }

  const denominator = completedOrders + cancelledOrders;
  const cancelRate =
    denominator > 0 ? Number(((cancelledOrders / denominator) * 100).toFixed(1)) : 0;

  const validReviews = (Array.isArray(reviews) ? reviews : []).filter(
    (r) => Number.isFinite(Number(r?.rating)) && Number(r.rating) > 0,
  );
  let avgRating = 0;
  let reviewCount = 0;

  if (validReviews.length > 0) {
    reviewCount = validReviews.length;
    const sum = validReviews.reduce((acc, r) => acc + Number(r.rating), 0);
    avgRating = Number((sum / reviewCount).toFixed(2));
  } else if (fallbackSeller?.badgeStats && fallbackSeller.badgeStats.reviewCount > 0) {
    reviewCount = Math.max(0, Math.floor(Number(fallbackSeller.badgeStats.reviewCount) || 0));
    avgRating = Number(Math.min(5, Math.max(0, Number(fallbackSeller.badgeStats.avgRating) || 0)).toFixed(2));
  } else if (fallbackSeller && (fallbackSeller.reviewCount || 0) > 0) {
    reviewCount = Math.max(0, Math.floor(Number(fallbackSeller.reviewCount) || 0));
    avgRating = Number(Math.min(5, Math.max(0, Number(fallbackSeller.rating) || 0)).toFixed(2));
  }

  return {
    completedOrders,
    cancelledOrders,
    totalOrders,
    avgRating,
    reviewCount,
    cancelRate,
    updatedAt: new Date().toISOString(),
  };
}

export function evaluateSellerBadgeLevel(
  metrics: Pick<SellerBadgeMetrics, 'completedOrders' | 'avgRating' | 'cancelRate' | 'reviewCount'>,
  config: SellerBadgeConfig = DEFAULT_SELLER_BADGE_CONFIG,
): SellerBadgeLevel {
  const normalized = normalizeSellerBadgeConfig(config);
  const completed = Math.max(0, Number(metrics.completedOrders) || 0);
  const rating = Math.max(0, Number(metrics.avgRating) || 0);
  const cancelRate = Math.max(0, Number(metrics.cancelRate) || 0);

  for (let lvl = 4 as SellerBadgeLevel; lvl >= 1; lvl = (lvl - 1) as SellerBadgeLevel) {
    const req = getLevelConfig(lvl, normalized);
    if (lvl === 1) return 1;
    const meetsOrders = completed >= req.minCompletedOrders;
    const meetsRating = req.minRating <= 0 || (metrics.reviewCount > 0 && rating >= req.minRating);
    // "cancel rate under 10%" => strictly less than maxCancelRate when maxCancelRate < 100
    const meetsCancelRate = req.maxCancelRate >= 100 || cancelRate < req.maxCancelRate;
    if (meetsOrders && meetsRating && meetsCancelRate) {
      return lvl;
    }
  }
  return 1;
}

export interface ResolvedSellerBadgeInfo {
  level: SellerBadgeLevel;
  levelConfig: SellerBadgeLevelConfig;
  isManualOverride: boolean;
  metrics: SellerBadgeMetrics;
  canChat: boolean;
  canShowWhatsApp: boolean;
  whatsappAllowedByBadge: boolean;
}

export function resolveEffectiveSellerBadge(
  seller: Partial<SellerStore> | null | undefined,
  config: SellerBadgeConfig = DEFAULT_SELLER_BADGE_CONFIG,
  liveReviews?: Array<Pick<ProductReview, 'rating'>>,
  liveOrders?: Array<Pick<SellerOrder, 'fulfillmentStatus'>>,
): ResolvedSellerBadgeInfo {
  const normalized = normalizeSellerBadgeConfig(config);
  const metrics = computeSellerMetricsFromRecords(
    liveOrders || [],
    liveReviews || [],
    seller
      ? {
          totalSales: seller.totalSales ?? 0,
          rating: seller.rating ?? 0,
          reviewCount: seller.reviewCount ?? 0,
          badgeStats: seller.badgeStats,
        }
      : undefined,
  );

  const override = seller?.badgeOverrideLevel;
  const isManualOverride = override === 1 || override === 2 || override === 3 || override === 4;

  let level: SellerBadgeLevel = 1;
  if (isManualOverride) {
    level = override;
  } else if (
    (liveOrders && liveOrders.length > 0) ||
    (liveReviews && liveReviews.length > 0) ||
    seller?.badgeStats
  ) {
    level = evaluateSellerBadgeLevel(metrics, normalized);
  } else if (
    seller?.badgeLevel === 1 ||
    seller?.badgeLevel === 2 ||
    seller?.badgeLevel === 3 ||
    seller?.badgeLevel === 4
  ) {
    // Still downgrade immediately if stored rating drops below requirement
    const storedFallbackLevel = seller.badgeLevel;
    const req = getLevelConfig(storedFallbackLevel, normalized);
    const meetsStoredReq =
      storedFallbackLevel === 1 ||
      (metrics.completedOrders >= req.minCompletedOrders &&
        (req.minRating <= 0 || (metrics.reviewCount > 0 && metrics.avgRating >= req.minRating)) &&
        (req.maxCancelRate >= 100 || metrics.cancelRate < req.maxCancelRate));
    level = meetsStoredReq ? storedFallbackLevel : evaluateSellerBadgeLevel(metrics, normalized);
  } else {
    level = 1;
  }

  const levelConfig = getLevelConfig(level, normalized);
  const canChat = level >= normalized.chatStartLevel;
  const whatsappAllowedByBadge = level >= normalized.whatsappStartLevel;
  const hasWhatsappNumber = cleanWhatsAppDigits(seller?.whatsappNumber).length >= 7;
  const canShowWhatsApp =
    whatsappAllowedByBadge && Boolean(seller?.showWhatsappToBuyers) && hasWhatsappNumber;

  return {
    level,
    levelConfig,
    isManualOverride,
    metrics,
    canChat,
    canShowWhatsApp,
    whatsappAllowedByBadge,
  };
}

export interface SellerBadgeProgress {
  currentLevel: SellerBadgeLevel;
  nextLevelConfig: SellerBadgeLevelConfig | null;
  progressPct: number;
  summaryText: string;
  nextBenefitText: string;
  ordersDone: number;
  ordersReq: number;
  ratingValue: number;
  ratingReq: number;
  cancelRate: number;
  maxCancelRate: number;
}

export function getNextBadgeBenefitText(
  nextLevel: SellerBadgeLevelConfig,
  config: SellerBadgeConfig = DEFAULT_SELLER_BADGE_CONFIG,
): string {
  const perks: string[] = [];
  if (nextLevel.level === config.chatStartLevel) {
    perks.push('Website chat');
  }
  if (nextLevel.level === config.whatsappStartLevel) {
    perks.push('WhatsApp button');
  }
  if (nextLevel.level === 4) {
    perks.push('Golden badge & top search/category placement');
  }
  if (perks.length > 0) return `Unlock ${perks.join(' + ')}`;
  return nextLevel.benefitLabel || `Unlock ${nextLevel.name}`;
}

export function getSellerBadgeProgress(
  metrics: SellerBadgeMetrics,
  currentLevel: SellerBadgeLevel,
  config: SellerBadgeConfig = DEFAULT_SELLER_BADGE_CONFIG,
): SellerBadgeProgress {
  const normalized = normalizeSellerBadgeConfig(config);
  if (currentLevel >= 4) {
    return {
      currentLevel,
      nextLevelConfig: null,
      progressPct: 100,
      summaryText: `${metrics.completedOrders} orders completed, Rating ${metrics.avgRating.toFixed(1)}, Cancel rate ${metrics.cancelRate.toFixed(1)}%`,
      nextBenefitText: 'Maximum badge achieved — Golden Badge & priority placement active',
      ordersDone: metrics.completedOrders,
      ordersReq: getLevelConfig(4, normalized).minCompletedOrders,
      ratingValue: metrics.avgRating,
      ratingReq: getLevelConfig(4, normalized).minRating,
      cancelRate: metrics.cancelRate,
      maxCancelRate: getLevelConfig(4, normalized).maxCancelRate,
    };
  }

  const nextLevelNum = (currentLevel + 1) as SellerBadgeLevel;
  const nextReq = getLevelConfig(nextLevelNum, normalized);

  const ordersRatio =
    nextReq.minCompletedOrders > 0
      ? Math.min(1, metrics.completedOrders / nextReq.minCompletedOrders)
      : 1;
  const ratingRatio =
    nextReq.minRating > 0 ? Math.min(1, metrics.avgRating / nextReq.minRating) : 1;
  const cancelRatio =
    nextReq.maxCancelRate >= 100 ? 1 : metrics.cancelRate < nextReq.maxCancelRate ? 1 : 0;

  const progressPct = Math.round(
    (nextReq.maxCancelRate < 100
      ? ordersRatio * 0.5 + ratingRatio * 0.35 + cancelRatio * 0.15
      : ordersRatio * 0.6 + ratingRatio * 0.4) * 100,
  );

  const parts = [
    `${metrics.completedOrders}/${nextReq.minCompletedOrders} orders completed`,
  ];
  if (nextReq.minRating > 0) {
    parts.push(`Rating ${metrics.avgRating.toFixed(1)}/${nextReq.minRating.toFixed(1)}`);
  }
  if (nextReq.maxCancelRate < 100) {
    parts.push(`Cancel rate ${metrics.cancelRate.toFixed(1)}% (<${nextReq.maxCancelRate}%)`);
  }

  return {
    currentLevel,
    nextLevelConfig: nextReq,
    progressPct: Math.max(0, Math.min(100, progressPct)),
    summaryText: parts.join(', '),
    nextBenefitText: getNextBadgeBenefitText(nextReq, normalized),
    ordersDone: metrics.completedOrders,
    ordersReq: nextReq.minCompletedOrders,
    ratingValue: metrics.avgRating,
    ratingReq: nextReq.minRating,
    cancelRate: metrics.cancelRate,
    maxCancelRate: nextReq.maxCancelRate,
  };
}

export function cleanWhatsAppDigits(raw?: string | null): string {
  if (!raw) return '';
  let digits = String(raw).replace(/[^\d]/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('03')) {
    digits = `92${digits.slice(1)}`;
  }
  return digits;
}

export function buildSellerWhatsAppUrl(params: {
  phone?: string | null;
  productTitle: string;
  formattedPrice: string;
  websiteName?: string | null;
}): string {
  const digits = cleanWhatsAppDigits(params.phone);
  if (digits.length < 7) return '';
  const site = resolveWebsiteName(params.websiteName);
  const message = `Hello, I want this product: "${params.productTitle}" (${params.formattedPrice}) on ${site}. Is it available?`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

/**
 * Places Level 4 (Premium Seller) products first in search, category, and featured lists
 * while preserving the original relative order within each tier.
 */
export function sortProductsWithPremiumFirst(
  products: Product[],
  getBadgeLevel: (sellerId: string) => SellerBadgeLevel,
): Product[] {
  return [...products].sort((a, b) => {
    const aPremium = getBadgeLevel(a.sellerId) >= 4 ? 1 : 0;
    const bPremium = getBadgeLevel(b.sellerId) >= 4 ? 1 : 0;
    return bPremium - aPremium;
  });
}

/**
 * Best-effort recalculation of a seller's badge stats and automatic badge level.
 * Respects admin manual override (`badgeOverrideLevel`) and never modifies checkout,
 * payment, wallet, or order records.
 */
export async function recalculateAndSaveSellerBadge(
  sellerId: string,
  config: SellerBadgeConfig = DEFAULT_SELLER_BADGE_CONFIG,
  sellerFallback?: Partial<SellerStore> | null,
): Promise<SellerBadgeMetrics | null> {
  if (!sellerId) return null;
  try {
    const [ordersSnap, reviewsSnap] = await Promise.all([
      getDocs(query(collection(db, 'sellerOrders'), where('sellerId', '==', sellerId), limit(300))).catch(
        () => null,
      ),
      getDocs(query(collection(db, 'reviews'), where('sellerId', '==', sellerId), limit(300))).catch(
        () => null,
      ),
    ]);

    const ordersList = ordersSnap
      ? ordersSnap.docs.map((d) => d.data() as SellerOrder)
      : [];
    const reviewsList = reviewsSnap
      ? reviewsSnap.docs.map((d) => d.data() as ProductReview)
      : [];

    const metrics = computeSellerMetricsFromRecords(
      ordersList,
      reviewsList,
      sellerFallback
        ? {
            totalSales: sellerFallback.totalSales ?? 0,
            rating: sellerFallback.rating ?? 0,
            reviewCount: sellerFallback.reviewCount ?? 0,
            badgeStats: sellerFallback.badgeStats,
          }
        : undefined,
    );
    const computedLevel = evaluateSellerBadgeLevel(metrics, config);

    const hasOverride =
      sellerFallback?.badgeOverrideLevel === 1 ||
      sellerFallback?.badgeOverrideLevel === 2 ||
      sellerFallback?.badgeOverrideLevel === 3 ||
      sellerFallback?.badgeOverrideLevel === 4;

    const patch: Record<string, unknown> = {
      badgeStats: metrics,
      updatedAt: new Date().toISOString(),
    };
    if (!hasOverride) {
      patch.badgeLevel = computedLevel;
    }

    await updateDoc(doc(db, 'sellers', sellerId), patch);
    return metrics;
  } catch (err) {
    // Non-blocking: UI still computes live badge level dynamically from reviews & stats
    console.warn('Could not persist automatic seller badge update:', err);
    return null;
  }
}
