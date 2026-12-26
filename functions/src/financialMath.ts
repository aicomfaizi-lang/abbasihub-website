export type PaymentMethod =
  | 'cod'
  | 'buyer_wallet'
  | 'jazzcash'
  | 'easypaisa'
  | 'card'
  | 'bank'
  | 'raast'
  | 'paypal'
  | 'apple_pay'
  | 'google_pay';

export const ALLOWED_PAYMENT_METHODS: PaymentMethod[] = [
  'cod',
  'buyer_wallet',
  'jazzcash',
  'easypaisa',
  'card',
  'bank',
  'raast',
  'paypal',
  'apple_pay',
  'google_pay',
];

export const ORDER_STATUS_TRANSITIONS: Record<string, string[]> = {
  pending: ['placed', 'confirmed', 'cancelled'],
  placed: ['confirmed', 'cancelled'],
  confirmed: ['packed', 'cancelled'],
  packed: ['shipped', 'cancelled'],
  shipped: ['out_for_delivery', 'delivered', 'refund_requested'],
  out_for_delivery: ['delivered', 'refund_requested'],
  delivered: ['refund_requested', 'refunded'],
  refund_requested: ['refunded', 'delivered'],
  cancelled: [],
  refunded: [],
};

export const SELLER_FULFILLMENT_TRANSITIONS: Record<string, string[]> = {
  pending: ['confirmed', 'cancelled'],
  placed: ['confirmed', 'cancelled'],
  confirmed: ['packed', 'cancelled'],
  packed: ['shipped', 'cancelled'],
  shipped: [],
  out_for_delivery: [],
  delivered: [],
  cancelled: [],
  return_requested: [],
  refunded: [],
};

export const PAYOUT_TRANSITIONS: Record<string, string[]> = {
  pending: ['approved', 'rejected'],
  approved: ['paid', 'rejected'],
  paid: [],
  rejected: [],
};

export function clampCommissionRate(rate: unknown, fallback = 10): number {
  const num = Number(rate);
  const safe = Number.isFinite(num) ? num : fallback;
  return Math.max(0, Math.min(50, safe));
}

export function resolveCommissionRate(params: {
  sellerRate?: unknown;
  categoryRate?: unknown;
  defaultRate?: unknown;
}): number {
  if (typeof params.sellerRate === 'number' && Number.isFinite(params.sellerRate)) {
    return clampCommissionRate(params.sellerRate);
  }
  if (typeof params.categoryRate === 'number' && Number.isFinite(params.categoryRate)) {
    return clampCommissionRate(params.categoryRate);
  }
  return clampCommissionRate(params.defaultRate, 10);
}

export function computeInitialPaymentState(paymentMethod: PaymentMethod): {
  paymentStatus: 'paid' | 'cod_pending' | 'payment_pending' | 'pending_verification';
  collectedByAdmin: boolean;
  paymentApprovedByAdmin: boolean;
} {
  if (paymentMethod === 'buyer_wallet') {
    // Only valid when the server atomically debits users/{uid}.buyerWalletBalance in the same tx.
    return {
      paymentStatus: 'paid',
      collectedByAdmin: true,
      paymentApprovedByAdmin: true,
    };
  }
  if (paymentMethod === 'cod') {
    return {
      paymentStatus: 'cod_pending',
      collectedByAdmin: false,
      paymentApprovedByAdmin: false,
    };
  }
  if (paymentMethod === 'jazzcash' || paymentMethod === 'easypaisa' || paymentMethod === 'bank') {
    return {
      paymentStatus: 'payment_pending',
      collectedByAdmin: true,
      paymentApprovedByAdmin: false,
    };
  }
  return {
    paymentStatus: 'pending_verification',
    collectedByAdmin: true,
    paymentApprovedByAdmin: false,
  };
}

export interface ShippingZoneRule {
  id?: string;
  region?: string;
  cities?: string[];
  flatFee?: number;
  freeShippingAbove?: number;
  sellerSpecific?: boolean;
  sellerId?: string;
  active?: boolean;
}

export function computeServerShipping(params: {
  sellerGroups: Array<{ sellerId: string; subtotal: number; maxItemShippingFee: number }>;
  shippingZones?: ShippingZoneRule[];
  city?: string;
  country?: string;
  freeShippingThreshold?: number;
  defaultDeliveryCharge?: number;
}): { totalShipping: number; perSellerShipping: Record<string, number> } {
  const cityLower = String(params.city || '').trim().toLowerCase();
  const countryLower = String(params.country || '').trim().toLowerCase();
  const activeZones = (params.shippingZones || []).filter((z) => z.active === true);
  const globalSubtotal = params.sellerGroups.reduce((s, g) => s + Math.max(0, g.subtotal), 0);
  const globalThreshold = Math.max(0, Number(params.freeShippingThreshold ?? 10000));

  const pickMatchingZone = (sellerId: string): ShippingZoneRule | undefined => {
    const candidates = activeZones.filter((z) => !z.sellerSpecific || z.sellerId === sellerId);
    const bySellerCity = candidates.find(
      (z) =>
        z.sellerId === sellerId &&
        Array.isArray(z.cities) &&
        z.cities.some((c) => c.trim().toLowerCase() === cityLower),
    );
    if (bySellerCity) return bySellerCity;

    const byCity = candidates.find(
      (z) =>
        Array.isArray(z.cities) &&
        z.cities.some((c) => c.trim().toLowerCase() === cityLower),
    );
    if (byCity) return byCity;

    const bySeller = candidates.find((z) => z.sellerSpecific && z.sellerId === sellerId);
    if (bySeller) return bySeller;

    const byRegion = candidates.find(
      (z) => !z.sellerSpecific && z.region && z.region.trim().toLowerCase() === countryLower,
    );
    if (byRegion) return byRegion;

    return candidates.find((z) => !z.sellerSpecific && (!z.cities || z.cities.length === 0));
  };

  if (globalThreshold > 0 && globalSubtotal >= globalThreshold) {
    const zeroMap: Record<string, number> = {};
    for (const g of params.sellerGroups) zeroMap[g.sellerId] = 0;
    return { totalShipping: 0, perSellerShipping: zeroMap };
  }

  let totalShipping = 0;
  const perSellerShipping: Record<string, number> = {};

  for (const g of params.sellerGroups) {
    const zone = pickMatchingZone(g.sellerId);
    const fallbackItemShip = Math.max(0, Number(g.maxItemShippingFee || 0));
    const defaultCharge = Math.max(0, Number(params.defaultDeliveryCharge || 0));

    let sellerShip = fallbackItemShip > 0 ? fallbackItemShip : defaultCharge;
    if (zone) {
      const zoneThreshold = Math.max(0, Number(zone.freeShippingAbove || 0));
      if (zoneThreshold > 0 && globalSubtotal >= zoneThreshold) {
        sellerShip = 0;
      } else {
        sellerShip = Math.max(fallbackItemShip, Math.max(0, Number(zone.flatFee || 0)));
      }
    }
    sellerShip = Math.round(sellerShip);
    perSellerShipping[g.sellerId] = sellerShip;
    totalShipping += sellerShip;
  }

  return { totalShipping, perSellerShipping };
}

export interface ServerCouponRecord {
  code?: string;
  type?: string;
  value?: number;
  minOrderAmount?: number;
  minOrder?: number;
  maxDiscount?: number;
  usageLimit?: number;
  usedCount?: number;
  expiresAt?: string;
  sellerId?: string;
  active?: boolean;
}

export function evaluateServerCoupon(params: {
  coupon: ServerCouponRecord | null | undefined;
  subtotal: number;
  sellerSubtotals?: Record<string, number>;
  nowMs?: number;
}): {
  eligible: boolean;
  reason?: string;
  discountAmount: number;
  finalTotal: number;
} {
  const subtotal = Math.max(0, Number(params.subtotal) || 0);
  const coupon = params.coupon;
  if (!coupon) {
    return { eligible: false, reason: 'Coupon not found.', discountAmount: 0, finalTotal: subtotal };
  }
  if (coupon.active !== true) {
    return { eligible: false, reason: 'Coupon is inactive.', discountAmount: 0, finalTotal: subtotal };
  }
  const nowMs = params.nowMs ?? Date.now();
  if (coupon.expiresAt) {
    const expiryMs = Date.parse(String(coupon.expiresAt));
    if (Number.isFinite(expiryMs) && expiryMs < nowMs) {
      return { eligible: false, reason: 'Coupon has expired.', discountAmount: 0, finalTotal: subtotal };
    }
  }
  const usageLimit = Number(coupon.usageLimit || 0);
  const usedCount = Number(coupon.usedCount || 0);
  if (usageLimit > 0 && usedCount >= usageLimit) {
    return { eligible: false, reason: 'Coupon usage limit reached.', discountAmount: 0, finalTotal: subtotal };
  }

  const scopedSellerId = typeof coupon.sellerId === 'string' ? coupon.sellerId.trim() : '';
  const eligibleSubtotal =
    scopedSellerId && params.sellerSubtotals
      ? Math.max(0, Number(params.sellerSubtotals[scopedSellerId] || 0))
      : subtotal;

  if (scopedSellerId && eligibleSubtotal <= 0) {
    return {
      eligible: false,
      reason: 'This coupon only applies to products from the designated store.',
      discountAmount: 0,
      finalTotal: subtotal,
    };
  }

  const minOrder = Math.max(0, Number(coupon.minOrderAmount ?? coupon.minOrder ?? 0));
  if (eligibleSubtotal < minOrder) {
    return {
      eligible: false,
      reason: `Minimum order amount of ${minOrder} required.`,
      discountAmount: 0,
      finalTotal: subtotal,
    };
  }

  const rawValue = Number(coupon.value || 0);
  if (!Number.isFinite(rawValue) || rawValue <= 0) {
    return { eligible: false, reason: 'Invalid coupon value.', discountAmount: 0, finalTotal: subtotal };
  }

  const isPercent = coupon.type === 'percentage' || coupon.type === 'percent';
  let discount = isPercent
    ? (eligibleSubtotal * Math.min(100, rawValue)) / 100
    : rawValue;

  const maxDiscount = Number(coupon.maxDiscount || 0);
  if (Number.isFinite(maxDiscount) && maxDiscount > 0) {
    discount = Math.min(discount, maxDiscount);
  }

  const discountAmount = Math.round(Math.max(0, Math.min(eligibleSubtotal, discount)));
  const finalTotal = Math.round(Math.max(0, subtotal - discountAmount));
  return { eligible: true, discountAmount, finalTotal };
}

export function computeSellerSubOrderFinancials(params: {
  items: Array<{ price: number; quantity: number; commissionRate?: number }>;
  sellerCommissionRate: number;
}): { subtotal: number; commissionAmount: number; sellerNetAmount: number } {
  let subtotal = 0;
  let commissionAmount = 0;

  for (const item of params.items) {
    const lineTotal = Math.max(0, Number(item.price) || 0) * Math.max(0, Math.floor(Number(item.quantity) || 0));
    const rate = clampCommissionRate(item.commissionRate ?? params.sellerCommissionRate);
    subtotal += lineTotal;
    commissionAmount += (lineTotal * rate) / 100;
  }

  const roundedSubtotal = Math.round(subtotal);
  const roundedCommission = Math.round(commissionAmount);
  const sellerNetAmount = Math.max(0, roundedSubtotal - roundedCommission);
  return { subtotal: roundedSubtotal, commissionAmount: roundedCommission, sellerNetAmount };
}

export function isValidManualTopupAmount(amount: number): boolean {
  return Number.isFinite(amount) && amount >= 1 && amount <= 500000;
}

export function isValidSellerPayoutAmount(amount: number, availableBalance: number): boolean {
  return (
    Number.isFinite(amount) &&
    amount >= 1 &&
    amount <= 50000000 &&
    Number.isFinite(availableBalance) &&
    amount <= availableBalance
  );
}

export function canTransitionStatus(
  table: Record<string, string[]>,
  current: string,
  next: string,
): boolean {
  if (current === next) return true;
  const allowed = table[current] || [];
  return allowed.includes(next);
}

export function normalizeTxLockId(method: string, rawTid: string): string {
  const cleanMethod = String(method || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  const cleanTid = String(rawTid || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!cleanMethod || cleanTid.length < 3) return '';
  return `${cleanMethod}_${cleanTid}`.slice(0, 120);
}

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export interface ServerLedgerEntryInput {
  id: string;
  userId: string;
  walletType: 'buyer' | 'seller';
  type:
    | 'topup'
    | 'withdraw'
    | 'order_payment'
    | 'refund'
    | 'seller_earning'
    | 'seller_payout'
    | 'seller_reversal';
  amount: number;
  previousBalance: number;
  newBalance: number;
  method: string;
  status: 'completed' | 'pending' | 'rejected';
  orderId?: string;
  sellerOrderId?: string;
  relatedId?: string;
  tid?: string;
  adminTid?: string;
  adminId?: string;
  remarks?: string;
  note?: string;
  createdAt: string;
}

export function buildServerLedgerEntry(input: ServerLedgerEntryInput): Record<string, unknown> {
  return {
    id: input.id.slice(0, 128),
    userId: input.userId,
    walletType: input.walletType,
    type: input.type,
    amount: Math.max(0, roundMoney(input.amount)),
    previousBalance: Math.max(0, roundMoney(input.previousBalance)),
    newBalance: Math.max(0, roundMoney(input.newBalance)),
    method: String(input.method || 'unknown').slice(0, 48),
    status: input.status,
    ...(input.orderId ? { orderId: input.orderId.slice(0, 128) } : {}),
    ...(input.sellerOrderId ? { sellerOrderId: input.sellerOrderId.slice(0, 128) } : {}),
    ...(input.relatedId ? { relatedId: input.relatedId.slice(0, 128) } : {}),
    ...(input.tid ? { tid: input.tid.slice(0, 128) } : {}),
    ...(input.adminTid ? { adminTid: input.adminTid.slice(0, 128) } : {}),
    ...(input.adminId ? { adminId: input.adminId.slice(0, 128) } : {}),
    ...(input.remarks ? { remarks: input.remarks.slice(0, 400) } : {}),
    ...(input.note ? { note: input.note.slice(0, 400) } : {}),
    createdAt: input.createdAt,
  };
}

export function computeSellerEarningReversal(params: {
  sellerWalletBalance: number;
  creditedNetAmount: number;
  sellerWalletCredited?: boolean;
  sellerWalletReversed?: boolean;
}): {
  shouldReverse: boolean;
  previousBalance: number;
  debitedAmount: number;
  newBalance: number;
  shortfallAmount: number;
} {
  const prev = Math.max(0, roundMoney(Number(params.sellerWalletBalance) || 0));
  const net = Math.max(0, roundMoney(Number(params.creditedNetAmount) || 0));
  if (!params.sellerWalletCredited || params.sellerWalletReversed || net <= 0) {
    return {
      shouldReverse: false,
      previousBalance: prev,
      debitedAmount: 0,
      newBalance: prev,
      shortfallAmount: 0,
    };
  }
  const debited = Math.min(prev, net);
  return {
    shouldReverse: true,
    previousBalance: prev,
    debitedAmount: debited,
    newBalance: Math.max(0, roundMoney(prev - debited)),
    shortfallAmount: Math.max(0, roundMoney(net - debited)),
  };
}

export function validateRefundAmount(params: {
  orderGrandTotal: number;
  paymentStatus: string;
  alreadyRefunded?: boolean;
  requestedAmount?: number;
}): { allowed: boolean; reason?: string; refundAmount: number; isFullRefund: boolean } {
  const total = Math.max(0, roundMoney(Number(params.orderGrandTotal) || 0));
  const pStatus = String(params.paymentStatus || '').toLowerCase();
  if (params.alreadyRefunded || pStatus === 'refunded') {
    return { allowed: false, reason: 'Order has already been refunded.', refundAmount: 0, isFullRefund: false };
  }
  if (pStatus !== 'paid') {
    return { allowed: false, reason: 'Cannot refund an unpaid order.', refundAmount: 0, isFullRefund: false };
  }
  const req =
    typeof params.requestedAmount === 'number' && Number.isFinite(params.requestedAmount) && params.requestedAmount > 0
      ? roundMoney(params.requestedAmount)
      : total;
  if (req <= 0 || req > total) {
    return {
      allowed: false,
      reason: 'Refund amount must be between PKR 1 and the paid order total.',
      refundAmount: 0,
      isFullRefund: false,
    };
  }
  return { allowed: true, refundAmount: req, isFullRefund: req >= total };
}

