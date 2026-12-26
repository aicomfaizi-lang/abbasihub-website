/**
 * Shared financial ledger, duplicate reference detection, commission breakdown,
 * settlement status derivation, and safe refund/reversal utilities for ABBASIHUB.
 *
 * Used by client fallback transactions, Admin/Seller/Buyer dashboards, and
 * automated tests. Mirrored in functions/src/financialMath.ts for Cloud Functions.
 */

export type LedgerWalletType = 'buyer' | 'seller';

export type LedgerTransactionType =
  | 'topup'
  | 'withdraw'
  | 'order_payment'
  | 'refund'
  | 'seller_earning'
  | 'seller_payout'
  | 'seller_reversal';

export type SellerSettlementStatus =
  | 'pending_payment'
  | 'pending_delivery'
  | 'pending_cod_reconciliation'
  | 'eligible'
  | 'credited'
  | 'reversed'
  | 'cancelled'
  | 'disputed';

export interface WalletLedgerEntryInput {
  id: string;
  userId: string;
  walletType: LedgerWalletType;
  type: LedgerTransactionType;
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
  createdAt?: string;
}

export interface WalletLedgerEntry extends WalletLedgerEntryInput {
  createdAt: string;
}

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

/**
 * Compute a safe non-negative wallet balance transition.
 * Throws if a debit would drive the balance below zero.
 */
export function computeSafeBalanceTransition(params: {
  previousBalance: number;
  amount: number;
  direction: 'credit' | 'debit';
}): { previousBalance: number; newBalance: number; amount: number } {
  const prev = Math.max(0, roundMoney(Number(params.previousBalance) || 0));
  const amt = roundMoney(Number(params.amount) || 0);
  if (!Number.isFinite(amt) || amt <= 0) {
    throw new Error('Transaction amount must be greater than zero.');
  }
  if (params.direction === 'debit') {
    if (amt > prev) {
      throw new Error(
        `Insufficient balance. Available: PKR ${prev.toLocaleString()}, Required: PKR ${amt.toLocaleString()}.`,
      );
    }
    return {
      previousBalance: prev,
      amount: amt,
      newBalance: Math.max(0, roundMoney(prev - amt)),
    };
  }
  return {
    previousBalance: prev,
    amount: amt,
    newBalance: roundMoney(prev + amt),
  };
}

/**
 * Build a normalized, auditable wallet ledger entry with previous/new balances,
 * linked order/deposit/payout ID, and acting admin ID where applicable.
 */
export function buildWalletLedgerEntry(input: WalletLedgerEntryInput): WalletLedgerEntry {
  const previousBalance = Math.max(0, roundMoney(Number(input.previousBalance) || 0));
  const newBalance = Math.max(0, roundMoney(Number(input.newBalance) || 0));
  const amount = Math.max(0, roundMoney(Number(input.amount) || 0));
  const entry: WalletLedgerEntry = {
    id: input.id.trim().slice(0, 128),
    userId: input.userId.trim(),
    walletType: input.walletType,
    type: input.type,
    amount,
    previousBalance,
    newBalance,
    method: (input.method || 'unknown').trim().slice(0, 48),
    status: input.status,
    createdAt: input.createdAt || new Date().toISOString(),
  };
  if (input.orderId) entry.orderId = input.orderId.trim().slice(0, 128);
  if (input.sellerOrderId) entry.sellerOrderId = input.sellerOrderId.trim().slice(0, 128);
  if (input.relatedId) entry.relatedId = input.relatedId.trim().slice(0, 128);
  if (input.tid) entry.tid = input.tid.trim().slice(0, 128);
  if (input.adminTid) entry.adminTid = input.adminTid.trim().slice(0, 128);
  if (input.adminId) entry.adminId = input.adminId.trim().slice(0, 128);
  if (input.remarks) entry.remarks = input.remarks.trim().slice(0, 400);
  if (input.note) entry.note = input.note.trim().slice(0, 400);
  return entry;
}

/**
 * Normalize a payment method + transaction reference ID for duplicate detection.
 */
export function normalizePaymentReferenceKey(method: string, tid: string): string {
  const normMethod = String(method || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  const normTid = String(tid || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!normMethod || !normTid) return '';
  return `${normMethod}__${normTid}`;
}

export interface DuplicateReferenceRecord {
  id: string;
  method?: string;
  tid?: string;
  paymentTid?: string;
  status?: string;
}

/**
 * Returns a map of normalized reference key -> list of record IDs sharing it.
 * Keys with length > 1 represent duplicate transaction references.
 */
export function findDuplicatePaymentReferences(
  records: DuplicateReferenceRecord[],
): Map<string, string[]> {
  const byKey = new Map<string, string[]>();
  for (const rec of records) {
    if (rec.status === 'rejected' || rec.status === 'payment_rejected') continue;
    const rawTid = rec.tid || rec.paymentTid || '';
    const key = normalizePaymentReferenceKey(rec.method || '', rawTid);
    if (!key) continue;
    const list = byKey.get(key) || [];
    list.push(rec.id);
    byKey.set(key, list);
  }
  const dupes = new Map<string, string[]>();
  for (const [key, ids] of byKey.entries()) {
    if (ids.length > 1) dupes.set(key, ids);
  }
  return dupes;
}

export function isDuplicatePaymentReference(
  records: DuplicateReferenceRecord[],
  method: string,
  tid: string,
  excludeId?: string,
): DuplicateReferenceRecord | null {
  const targetKey = normalizePaymentReferenceKey(method, tid);
  if (!targetKey) return null;
  for (const rec of records) {
    if (excludeId && rec.id === excludeId) continue;
    if (rec.status === 'rejected' || rec.status === 'payment_rejected') continue;
    const rawTid = rec.tid || rec.paymentTid || '';
    if (normalizePaymentReferenceKey(rec.method || '', rawTid) === targetKey) {
      return rec;
    }
  }
  return null;
}

/**
 * Derive explicit settlement status for a seller sub-order.
 */
export function deriveSellerSettlementStatus(params: {
  fulfillmentStatus: string;
  paymentMethod?: string;
  paymentStatus?: string;
  sellerWalletCredited?: boolean;
  sellerWalletReversed?: boolean;
  codReconciled?: boolean;
  hasActiveDispute?: boolean;
}): SellerSettlementStatus {
  const fStatus = String(params.fulfillmentStatus || 'pending').toLowerCase();
  const pMethod = String(params.paymentMethod || '').toLowerCase();
  const pStatus = String(params.paymentStatus || '').toLowerCase();

  if (params.sellerWalletReversed) return 'reversed';
  if (fStatus === 'refunded' || pStatus === 'refunded') return 'reversed';
  if (fStatus === 'cancelled') return 'cancelled';
  if (params.hasActiveDispute || fStatus === 'return_requested') return 'disputed';
  if (params.sellerWalletCredited) return 'credited';

  if (pMethod === 'cod') {
    if (fStatus === 'delivered' && !params.codReconciled && pStatus !== 'paid') {
      return 'pending_cod_reconciliation';
    }
    if (fStatus === 'delivered' && (params.codReconciled || pStatus === 'paid')) {
      return 'eligible';
    }
    return 'pending_delivery';
  }

  if (pStatus !== 'paid') return 'pending_payment';
  if (fStatus !== 'delivered') return 'pending_delivery';
  return 'eligible';
}

/**
 * Compute per-item commission breakdown and seller sub-order totals.
 */
export function computePerItemCommissionBreakdown<
  T extends { price: number; quantity: number; commissionRate?: number },
>(items: T[], defaultRate: number): {
  items: Array<T & { commissionRate: number; commissionAmount: number; sellerNetAmount: number }>;
  subtotal: number;
  commissionAmount: number;
  sellerNetAmount: number;
  effectiveCommissionRate: number;
} {
  const fallback = Number.isFinite(defaultRate) ? Math.max(0, Math.min(50, defaultRate)) : 10;
  let subtotal = 0;
  let commissionAmount = 0;

  const enriched = items.map((item) => {
    const qty = Math.max(0, Number(item.quantity) || 0);
    const unitPrice = Math.max(0, Number(item.price) || 0);
    const lineTotal = roundMoney(unitPrice * qty);
    const rate =
      typeof item.commissionRate === 'number' && Number.isFinite(item.commissionRate)
        ? Math.max(0, Math.min(50, item.commissionRate))
        : fallback;
    const lineCommission = roundMoney((lineTotal * rate) / 100);
    const lineNet = roundMoney(Math.max(0, lineTotal - lineCommission));
    subtotal = roundMoney(subtotal + lineTotal);
    commissionAmount = roundMoney(commissionAmount + lineCommission);
    return {
      ...item,
      commissionRate: rate,
      commissionAmount: lineCommission,
      sellerNetAmount: lineNet,
    };
  });

  const sellerNetAmount = roundMoney(Math.max(0, subtotal - commissionAmount));
  const effectiveCommissionRate =
    subtotal > 0 ? roundMoney((commissionAmount / subtotal) * 100) : fallback;

  return {
    items: enriched,
    subtotal,
    commissionAmount,
    sellerNetAmount,
    effectiveCommissionRate,
  };
}

/**
 * Validate and calculate a safe refund amount. Never allows double-refunding
 * or refunding more than the paid order grand total.
 */
export function validateRefundCalculation(params: {
  orderGrandTotal: number;
  paymentStatus: string;
  alreadyRefunded?: boolean;
  requestedAmount?: number;
}): {
  allowed: boolean;
  reason?: string;
  refundAmount: number;
  isFullRefund: boolean;
} {
  const total = Math.max(0, roundMoney(Number(params.orderGrandTotal) || 0));
  const pStatus = String(params.paymentStatus || '').toLowerCase();

  if (params.alreadyRefunded || pStatus === 'refunded') {
    return {
      allowed: false,
      reason: 'This order has already been refunded.',
      refundAmount: 0,
      isFullRefund: false,
    };
  }
  if (pStatus !== 'paid') {
    return {
      allowed: false,
      reason: 'Cannot issue a wallet refund for an unpaid order.',
      refundAmount: 0,
      isFullRefund: false,
    };
  }
  if (total <= 0) {
    return {
      allowed: false,
      reason: 'Order total is zero; no refund amount to credit.',
      refundAmount: 0,
      isFullRefund: false,
    };
  }
  const requested =
    typeof params.requestedAmount === 'number' && Number.isFinite(params.requestedAmount) && params.requestedAmount > 0
      ? roundMoney(params.requestedAmount)
      : total;
  if (requested > total) {
    return {
      allowed: false,
      reason: `Refund amount (PKR ${requested.toLocaleString()}) cannot exceed paid order total (PKR ${total.toLocaleString()}).`,
      refundAmount: 0,
      isFullRefund: false,
    };
  }
  return {
    allowed: true,
    refundAmount: requested,
    isFullRefund: requested >= total,
  };
}

/**
 * Compute seller wallet reversal when a previously credited order is refunded/cancelled.
 * Clamps the new seller balance at >= 0 and records any shortfall if already withdrawn.
 */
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
  const newBalance = Math.max(0, roundMoney(prev - debited));
  const shortfall = Math.max(0, roundMoney(net - debited));
  return {
    shouldReverse: true,
    previousBalance: prev,
    debitedAmount: debited,
    newBalance,
    shortfallAmount: shortfall,
  };
}

/**
 * Validate whether a payout status transition is permitted.
 */
export const PAYOUT_STATUS_TRANSITIONS: Record<string, string[]> = {
  pending: ['approved', 'paid', 'rejected'],
  approved: ['paid', 'rejected'],
  paid: [],
  rejected: [],
};

export function canTransitionPayoutStatus(current: string, next: string): boolean {
  const allowed = PAYOUT_STATUS_TRANSITIONS[String(current || '')];
  return Array.isArray(allowed) && allowed.includes(String(next || ''));
}

/**
 * Escape a CSV cell safely against spreadsheet formula injection.
 */
export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}
