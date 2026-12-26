import { getApp } from 'firebase/app';
import { getFunctions, httpsCallable } from 'firebase/functions';
import type {
  MarketplaceOrder,
  PaymentMethod,
  Product,
  SellerOrder,
  AdminRoleKey,
} from '../types/marketplace';

/**
 * Set `VITE_USE_CLOUD_FUNCTIONS=true` in your production `.env` AFTER deploying
 * the `functions/` directory to Firebase (requires Blaze plan) and publishing
 * `firestore.rules.production`.
 */
export const USE_CLOUD_FUNCTIONS =
  import.meta.env.VITE_USE_CLOUD_FUNCTIONS === 'true';

export function generateIdempotencyKey(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}-${Date.now()}-${rand}`;
}

function getCallable<Req, Res>(name: string) {
  const functions = getFunctions(getApp());
  return httpsCallable<Req, Res>(functions, name);
}

// -------------------------------------------------------------------------
// Orders
// -------------------------------------------------------------------------
export interface CreateOrderRequest {
  buyerName: string;
  buyerPhone: string;
  shippingAddress: string;
  city: string;
  country?: string;
  postalCode?: string;
  currency?: string;
  easyReturn?: boolean;
  paymentMethod: PaymentMethod;
  couponCode?: string;
  tid?: string;
  paymentScreenshotUrl?: string;
  idempotencyKey: string;
  items: Array<{ productId: string; quantity: number; variant?: string }>;
}

export async function callCreateOrder(
  payload: CreateOrderRequest,
): Promise<{ order: MarketplaceOrder; deduplicated: boolean }> {
  const fn = getCallable<CreateOrderRequest, { order: MarketplaceOrder; deduplicated: boolean }>(
    'createOrder',
  );
  const res = await fn(payload);
  return res.data;
}

export async function callInitiateOrderPayment(payload: {
  orderId: string;
}): Promise<{
  ok: boolean;
  mode: string;
  status?: string;
  checkoutUrl?: string;
  signedPayload?: Record<string, string>;
  missingEnvVars?: string[];
  message?: string;
}> {
  const fn = getCallable<
    { orderId: string },
    {
      ok: boolean;
      mode: string;
      status?: string;
      checkoutUrl?: string;
      signedPayload?: Record<string, string>;
      missingEnvVars?: string[];
      message?: string;
    }
  >('initiateOrderPayment');
  const res = await fn(payload);
  return res.data;
}

// -------------------------------------------------------------------------
// Wallet
// -------------------------------------------------------------------------
export async function callRequestWalletTopUp(payload: {
  amountPKR: number;
  paymentMethod: string;
  referenceId?: string;
  tid?: string;
  screenshotUrl?: string;
  remarks?: string;
  displayCurrency?: string;
  displayAmount?: number;
  idempotencyKey: string;
}): Promise<{ txId: string; status: 'pending'; deduplicated: boolean }> {
  const fn = getCallable<typeof payload, { txId: string; status: 'pending'; deduplicated: boolean }>(
    'requestWalletTopUp',
  );
  const res = await fn(payload);
  return res.data;
}

export async function callAdminApproveWalletTopUp(payload: {
  txId: string;
  decision: 'completed' | 'failed' | 'approved' | 'rejected';
  adminNote?: string;
}): Promise<{ ok: boolean; userId: string; amountPKR: number; newBalance: number; decision: string }> {
  const fn = getCallable<
    typeof payload,
    { ok: boolean; userId: string; amountPKR: number; newBalance: number; decision: string }
  >('adminApproveWalletTopUp');
  const res = await fn(payload);
  return res.data;
}

// -------------------------------------------------------------------------
// Payouts
// -------------------------------------------------------------------------
export async function callRequestSellerPayout(payload: {
  sellerId: string;
  amount: number;
  payoutMethod: 'jazzcash' | 'easypaisa' | 'bank';
  accountTitle: string;
  ibanOrAccount: string;
  bankName?: string;
  idempotencyKey: string;
}): Promise<{ payoutId: string; status: 'pending'; availableAfter?: number; deduplicated: boolean }> {
  const fn = getCallable<
    typeof payload,
    { payoutId: string; status: 'pending'; availableAfter?: number; deduplicated: boolean }
  >('requestSellerPayout');
  const res = await fn(payload);
  return res.data;
}

export async function callAdminProcessPayout(payload: {
  payoutId: string;
  status: 'approved' | 'paid' | 'rejected';
  paidVia?: string;
  adminTid?: string;
  proofUrl?: string;
  adminNote?: string;
}): Promise<{ ok: boolean; payoutId: string; status: string; paidVia?: string }> {
  const fn = getCallable<
    typeof payload,
    { ok: boolean; payoutId: string; status: string; paidVia?: string }
  >('adminProcessPayout');
  const res = await fn(payload);
  return res.data;
}

// -------------------------------------------------------------------------
// Seller Verification, Orders, Payment Verification & Refunds
// -------------------------------------------------------------------------
export async function callAdminReviewSellerRequest(payload: {
  reqId: string;
  status: 'approved' | 'rejected';
  adminNote?: string;
  commissionRate?: number;
}): Promise<{ ok: boolean; status: 'approved' | 'rejected'; sellerId: string }> {
  const fn = getCallable<
    typeof payload,
    { ok: boolean; status: 'approved' | 'rejected'; sellerId: string }
  >('adminReviewSellerRequest');
  const res = await fn(payload);
  return res.data;
}

export async function callAdminVerifyOrderPayment(payload: {
  orderId: string;
  decision: 'approve' | 'reject';
}): Promise<{ ok: boolean; orderId: string; paymentStatus: string }> {
  const fn = getCallable<
    typeof payload,
    { ok: boolean; orderId: string; paymentStatus: string }
  >('adminVerifyOrderPayment');
  const res = await fn(payload);
  return res.data;
}

export async function callSellerUpdateFulfillment(payload: {
  sellerOrderId: string;
  fulfillmentStatus: SellerOrder['fulfillmentStatus'];
  courierName?: string;
  trackingNumber?: string;
}): Promise<{ ok: boolean; sellerOrderId: string; fulfillmentStatus: string; creditedAmount?: number; updatedAt: string }> {
  const fn = getCallable<
    typeof payload,
    { ok: boolean; sellerOrderId: string; fulfillmentStatus: string; creditedAmount?: number; updatedAt: string }
  >('sellerUpdateFulfillment');
  const res = await fn(payload);
  return res.data;
}

export async function callAdminUpdateOrderStatus(payload: {
  orderId: string;
  orderStatus: MarketplaceOrder['orderStatus'];
  note?: string;
}): Promise<{ ok: boolean; orderId: string; previousStatus: string; nextStatus: string; refundedAmount?: number }> {
  const fn = getCallable<
    typeof payload,
    { ok: boolean; orderId: string; previousStatus: string; nextStatus: string; refundedAmount?: number }
  >('adminUpdateOrderStatus');
  const res = await fn(payload);
  return res.data;
}

export async function callAdminProcessRefund(payload: {
  orderId: string;
  disputeId?: string;
  approve: boolean;
  note?: string;
  refundReferenceId?: string;
  refundAmount?: number;
}): Promise<{ ok: boolean; orderId: string; buyerId: string; refundedAmount: number; approved: boolean }> {
  const fn = getCallable<
    typeof payload,
    { ok: boolean; orderId: string; buyerId: string; refundedAmount: number; approved: boolean }
  >('adminProcessRefund');
  const res = await fn(payload);
  return res.data;
}

export async function callAdminReconcileCodOrder(payload: {
  orderId: string;
  note?: string;
}): Promise<{ ok: boolean; orderId: string; codReconciled: boolean; creditedSellers: number }> {
  const fn = getCallable<
    typeof payload,
    { ok: boolean; orderId: string; codReconciled: boolean; creditedSellers: number }
  >('adminReconcileCodOrder');
  const res = await fn(payload);
  return res.data;
}

export async function callSellerRespondDispute(payload: {
  disputeId: string;
  sellerResponse: string;
}): Promise<{ ok: boolean; disputeId: string; updatedAt: string }> {
  const fn = getCallable<
    typeof payload,
    { ok: boolean; disputeId: string; updatedAt: string }
  >('sellerRespondDispute');
  const res = await fn(payload);
  return res.data;
}

export async function callSellerReplyReview(payload: {
  reviewId: string;
  sellerReply: string;
}): Promise<{ ok: boolean; reviewId: string; sellerRepliedAt: string }> {
  const fn = getCallable<
    typeof payload,
    { ok: boolean; reviewId: string; sellerRepliedAt: string }
  >('sellerReplyReview');
  const res = await fn(payload);
  return res.data;
}

// -------------------------------------------------------------------------
// Product Moderation & Admin Claims
// -------------------------------------------------------------------------
export async function callAdminModerateProduct(payload: {
  productId: string;
  action: 'approved' | 'rejected' | 'suspended';
}): Promise<{ ok: boolean; productId: string; status: Product['status']; moderationStatus: string }> {
  const fn = getCallable<
    typeof payload,
    { ok: boolean; productId: string; status: Product['status']; moderationStatus: string }
  >('adminModerateProduct');
  const res = await fn(payload);
  return res.data;
}

export async function callSetAdminRoleClaim(payload: {
  targetUid: string;
  role: AdminRoleKey | 'revoke';
  permissions?: string[];
}): Promise<{ ok: boolean; targetUid: string; role: string }> {
  const fn = getCallable<typeof payload, { ok: boolean; targetUid: string; role: string }>(
    'setAdminRoleClaim',
  );
  const res = await fn(payload);
  return res.data;
}
