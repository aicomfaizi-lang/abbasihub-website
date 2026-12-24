import crypto from 'node:crypto';
import type { PaymentMethod } from './financialMath';

export type PakistanPriorityMethod = 'cod' | 'jazzcash' | 'easypaisa' | 'bank';

export type GatewayTransactionStatus =
  | 'initiated'
  | 'cod_pending'
  | 'pending_verification'
  | 'paid'
  | 'failed'
  | 'cancelled'
  | 'refunded';

export interface GatewayProviderReadiness {
  provider: 'cod' | 'jazzcash' | 'easypaisa' | 'bank' | 'stripe' | 'paypal';
  label: string;
  mode: 'operational' | 'manual_active_gateway_pending_credentials' | 'pending_credentials';
  gatewayReady: boolean;
  sandboxConfigured: boolean;
  environment: 'sandbox' | 'production' | 'manual';
  missingEnvVars: string[];
  notes: string;
}

export interface PaymentGatewayReadinessReport {
  cod: GatewayProviderReadiness;
  jazzcash: GatewayProviderReadiness;
  easypaisa: GatewayProviderReadiness;
  bank: GatewayProviderReadiness;
  stripe: GatewayProviderReadiness;
  paypal: GatewayProviderReadiness;
}

function readEnv(env: Record<string, string | undefined>, key: string): string {
  return String(env[key] || '').trim();
}

function safeEqualHex(aHex: string, bHex: string): boolean {
  const normA = aHex.trim().toLowerCase();
  const normB = bHex.trim().toLowerCase();
  if (!normA || !normB || normA.length !== normB.length) return false;
  if (!/^[0-9a-f]+$/.test(normA) || !/^[0-9a-f]+$/.test(normB)) return false;
  return crypto.timingSafeEqual(Buffer.from(normA, 'hex'), Buffer.from(normB, 'hex'));
}

export function getPaymentGatewayReadiness(
  env: Record<string, string | undefined> = process.env,
): PaymentGatewayReadinessReport {
  const jcMissing: string[] = [];
  if (!readEnv(env, 'JAZZCASH_MERCHANT_ID')) jcMissing.push('JAZZCASH_MERCHANT_ID');
  if (!readEnv(env, 'JAZZCASH_PASSWORD')) jcMissing.push('JAZZCASH_PASSWORD');
  if (!readEnv(env, 'JAZZCASH_INTEGRITY_SALT')) jcMissing.push('JAZZCASH_INTEGRITY_SALT');
  if (!readEnv(env, 'JAZZCASH_CHECKOUT_URL')) jcMissing.push('JAZZCASH_CHECKOUT_URL');
  if (!readEnv(env, 'JAZZCASH_RETURN_URL')) jcMissing.push('JAZZCASH_RETURN_URL');
  const jcEnv = readEnv(env, 'JAZZCASH_ENV') === 'production' ? 'production' : 'sandbox';

  const epMissing: string[] = [];
  if (!readEnv(env, 'EASYPAISA_STORE_ID')) epMissing.push('EASYPAISA_STORE_ID');
  if (!readEnv(env, 'EASYPAISA_HASH_KEY')) epMissing.push('EASYPAISA_HASH_KEY');
  if (!readEnv(env, 'EASYPAISA_CHECKOUT_URL')) epMissing.push('EASYPAISA_CHECKOUT_URL');
  if (!readEnv(env, 'EASYPAISA_RETURN_URL')) epMissing.push('EASYPAISA_RETURN_URL');
  const epEnv = readEnv(env, 'EASYPAISA_ENV') === 'production' ? 'production' : 'sandbox';

  const bankMissing: string[] = [];
  if (!readEnv(env, 'BANK_TRANSFER_WEBHOOK_SECRET')) bankMissing.push('BANK_TRANSFER_WEBHOOK_SECRET');

  const stripeMissing: string[] = [];
  if (!readEnv(env, 'STRIPE_SECRET_KEY')) stripeMissing.push('STRIPE_SECRET_KEY');
  if (!readEnv(env, 'STRIPE_WEBHOOK_SECRET')) stripeMissing.push('STRIPE_WEBHOOK_SECRET');

  const paypalMissing: string[] = [];
  if (!readEnv(env, 'PAYPAL_CLIENT_ID')) paypalMissing.push('PAYPAL_CLIENT_ID');
  if (!readEnv(env, 'PAYPAL_CLIENT_SECRET')) paypalMissing.push('PAYPAL_CLIENT_SECRET');
  if (!readEnv(env, 'PAYPAL_WEBHOOK_ID')) paypalMissing.push('PAYPAL_WEBHOOK_ID');

  return {
    cod: {
      provider: 'cod',
      label: 'Cash on Delivery (COD)',
      mode: 'operational',
      gatewayReady: true,
      sandboxConfigured: true,
      environment: 'manual',
      missingEnvVars: [],
      notes: 'Operational for courier collection upon parcel delivery.',
    },
    jazzcash: {
      provider: 'jazzcash',
      label: 'JazzCash',
      mode: jcMissing.length === 0 ? 'operational' : 'manual_active_gateway_pending_credentials',
      gatewayReady: jcMissing.length === 0,
      sandboxConfigured: jcMissing.length === 0 && jcEnv === 'sandbox',
      environment: jcMissing.length === 0 ? jcEnv : 'manual',
      missingEnvVars: jcMissing,
      notes:
        jcMissing.length === 0
          ? `JazzCash Merchant API configured (${jcEnv}).`
          : 'Manual JazzCash TID + screenshot verification active. Configure official merchant sandbox/production credentials for automated checkout & callbacks.',
    },
    easypaisa: {
      provider: 'easypaisa',
      label: 'Easypaisa',
      mode: epMissing.length === 0 ? 'operational' : 'manual_active_gateway_pending_credentials',
      gatewayReady: epMissing.length === 0,
      sandboxConfigured: epMissing.length === 0 && epEnv === 'sandbox',
      environment: epMissing.length === 0 ? epEnv : 'manual',
      missingEnvVars: epMissing,
      notes:
        epMissing.length === 0
          ? `Easypaisa Merchant API configured (${epEnv}).`
          : 'Manual Easypaisa TID + screenshot verification active. Configure official merchant sandbox/production credentials for automated checkout & callbacks.',
    },
    bank: {
      provider: 'bank',
      label: 'Bank Transfer',
      mode: bankMissing.length === 0 ? 'operational' : 'manual_active_gateway_pending_credentials',
      gatewayReady: bankMissing.length === 0,
      sandboxConfigured: bankMissing.length === 0,
      environment: 'manual',
      missingEnvVars: bankMissing,
      notes:
        bankMissing.length === 0
          ? 'Manual IBAN transfer + signed reconciliation webhook enabled.'
          : 'Manual IBAN / Bank Transfer verification active. Configure BANK_TRANSFER_WEBHOOK_SECRET if connecting an automated bank reconciliation webhook.',
    },
    stripe: {
      provider: 'stripe',
      label: 'Stripe (Cards / Apple Pay / Google Pay)',
      mode: stripeMissing.length === 0 ? 'operational' : 'pending_credentials',
      gatewayReady: stripeMissing.length === 0,
      sandboxConfigured: stripeMissing.length === 0 && readEnv(env, 'STRIPE_SECRET_KEY').startsWith('sk_test_'),
      environment: readEnv(env, 'STRIPE_SECRET_KEY').startsWith('sk_live_') ? 'production' : 'sandbox',
      missingEnvVars: stripeMissing,
      notes:
        stripeMissing.length === 0
          ? 'Stripe server credentials and webhook secret configured.'
          : 'Configure Stripe test/live secrets server-side before activating automated card checkout.',
    },
    paypal: {
      provider: 'paypal',
      label: 'PayPal',
      mode: paypalMissing.length === 0 ? 'operational' : 'pending_credentials',
      gatewayReady: paypalMissing.length === 0,
      sandboxConfigured: paypalMissing.length === 0 && readEnv(env, 'PAYPAL_ENV') !== 'production',
      environment: readEnv(env, 'PAYPAL_ENV') === 'production' ? 'production' : 'sandbox',
      missingEnvVars: paypalMissing,
      notes:
        paypalMissing.length === 0
          ? 'PayPal server credentials and webhook verification configured.'
          : 'Configure PayPal REST client credentials and webhook ID before activating automated PayPal checkout.',
    },
  };
}

/**
 * Canonical JazzCash SecureHash generator:
 * Sorts non-empty pp_* parameters alphabetically (excluding pp_SecureHash),
 * prepends IntegritySalt separated by '&', and computes HMAC-SHA256 uppercase hex.
 */
export function computeJazzCashSecureHash(
  fields: Record<string, string | number | undefined | null>,
  integritySalt: string,
): string {
  const salt = integritySalt.trim();
  if (!salt) {
    throw new Error('JazzCash integrity salt is required.');
  }
  const sortedKeys = Object.keys(fields)
    .filter((k) => k !== 'pp_SecureHash' && k.startsWith('pp_'))
    .sort((a, b) => a.localeCompare(b));

  const values: string[] = [];
  for (const key of sortedKeys) {
    const raw = fields[key];
    if (raw === undefined || raw === null) continue;
    const str = String(raw);
    if (str.length > 0) values.push(str);
  }
  const hashInput = `${salt}&${values.join('&')}`;
  return crypto.createHmac('sha256', salt).update(hashInput, 'utf8').digest('hex').toUpperCase();
}

export function verifyJazzCashCallbackHash(
  callbackPayload: Record<string, string | number | undefined | null>,
  integritySalt: string,
): boolean {
  const providedHash = String(callbackPayload.pp_SecureHash || '').trim();
  if (!providedHash || !integritySalt.trim()) return false;
  const expectedHash = computeJazzCashSecureHash(callbackPayload, integritySalt);
  return safeEqualHex(providedHash, expectedHash);
}

/**
 * Canonical Easypaisa HMAC-SHA256 signature helper over sorted non-empty fields.
 */
export function computeEasypaisaHash(
  fields: Record<string, string | number | undefined | null>,
  hashKey: string,
): string {
  const secret = hashKey.trim();
  if (!secret) {
    throw new Error('Easypaisa hash key is required.');
  }
  const sortedPairs = Object.keys(fields)
    .filter((k) => k !== 'merchantHashedReq' && k !== 'signature')
    .sort((a, b) => a.localeCompare(b))
    .map((k) => {
      const val = fields[k];
      return val === undefined || val === null || String(val) === '' ? '' : `${k}=${String(val)}`;
    })
    .filter(Boolean);

  const canonical = sortedPairs.join('&');
  return crypto.createHmac('sha256', secret).update(canonical, 'utf8').digest('hex').toLowerCase();
}

export function verifyEasypaisaCallbackHash(
  callbackPayload: Record<string, string | number | undefined | null>,
  hashKey: string,
): boolean {
  const providedHash = String(
    callbackPayload.signature || callbackPayload.merchantHashedReq || '',
  ).trim();
  if (!providedHash || !hashKey.trim()) return false;
  const expectedHash = computeEasypaisaHash(callbackPayload, hashKey);
  return safeEqualHex(providedHash, expectedHash);
}

/**
 * Bank Transfer / Generic Webhook HMAC-SHA256 verification.
 */
export function computeBankWebhookSignature(rawPayload: string, secret: string): string {
  const key = secret.trim();
  if (!key) throw new Error('Webhook signing secret is required.');
  return crypto.createHmac('sha256', key).update(rawPayload, 'utf8').digest('hex').toLowerCase();
}

export function verifyBankWebhookSignature(
  rawPayload: string,
  signatureHeader: string,
  secret: string,
): boolean {
  const cleanedHeader = String(signatureHeader || '')
    .trim()
    .replace(/^sha256=/i, '');
  if (!cleanedHeader || !secret.trim()) return false;
  const expected = computeBankWebhookSignature(rawPayload, secret);
  return safeEqualHex(cleanedHeader, expected);
}

export interface GatewayCallbackDecision {
  accepted: boolean;
  deduplicated: boolean;
  nextStatus: 'paid' | 'failed';
  callbackKey: string;
  reason?: string;
}

const GATEWAY_SUCCESS_CODES = new Set(['000', '0000', 'PAID', 'SUCCESS', 'COMPLETED']);

export function evaluateGatewayCallbackOutcome(params: {
  provider: 'jazzcash' | 'easypaisa' | 'bank';
  transactionRef: string;
  responseCode: string;
  paidAmountPKR: number;
  expectedAmountPKR: number;
  currency: string;
  currentStatus?: string;
  alreadyProcessedCallback?: boolean;
}): GatewayCallbackDecision {
  const cleanRef = String(params.transactionRef || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const cleanCode = String(params.responseCode || '').trim().toUpperCase();
  const callbackKey = `${params.provider}_${cleanRef || 'UNKNOWN'}_${cleanCode || 'NONE'}`;

  if (params.alreadyProcessedCallback) {
    return {
      accepted: true,
      deduplicated: true,
      nextStatus: params.currentStatus === 'paid' ? 'paid' : 'failed',
      callbackKey,
      reason: 'Duplicate callback already processed.',
    };
  }

  if (params.currentStatus === 'paid') {
    return {
      accepted: true,
      deduplicated: true,
      nextStatus: 'paid',
      callbackKey,
      reason: 'Transaction already settled as paid; duplicate callback ignored.',
    };
  }

  const paid = Number(params.paidAmountPKR);
  const expected = Number(params.expectedAmountPKR);
  if (!Number.isFinite(paid) || !Number.isFinite(expected) || paid <= 0 || Math.round(paid) !== Math.round(expected)) {
    return {
      accepted: false,
      deduplicated: false,
      nextStatus: 'failed',
      callbackKey,
      reason: `Amount mismatch: expected ${expected}, received ${paid}.`,
    };
  }

  if (String(params.currency || '').trim().toUpperCase() !== 'PKR') {
    return {
      accepted: false,
      deduplicated: false,
      nextStatus: 'failed',
      callbackKey,
      reason: `Unsupported currency "${params.currency}" for Pakistan gateway settlement.`,
    };
  }

  if (!GATEWAY_SUCCESS_CODES.has(cleanCode)) {
    return {
      accepted: true,
      deduplicated: false,
      nextStatus: 'failed',
      callbackKey,
      reason: `Gateway returned non-success response code "${cleanCode || 'UNKNOWN'}".`,
    };
  }

  return {
    accepted: true,
    deduplicated: false,
    nextStatus: 'paid',
    callbackKey,
  };
}

export interface PaymentTransactionRecordInput {
  id: string;
  orderId: string;
  buyerId: string;
  paymentMethod: PaymentMethod;
  amountPKR: number;
  currency?: string;
  status: GatewayTransactionStatus;
  gatewayReference?: string;
  failureReason?: string;
  verifiedBy?: string;
  nowIso: string;
}

export function buildPaymentTransactionRecord(input: PaymentTransactionRecordInput) {
  return {
    id: input.id,
    orderId: input.orderId,
    buyerId: input.buyerId,
    paymentMethod: input.paymentMethod,
    provider: input.paymentMethod,
    amountPKR: Math.round(Math.max(0, Number(input.amountPKR) || 0)),
    currency: String(input.currency || 'PKR').trim().toUpperCase().slice(0, 12),
    status: input.status,
    ...(input.gatewayReference ? { gatewayReference: input.gatewayReference.slice(0, 128) } : {}),
    ...(input.failureReason ? { failureReason: input.failureReason.slice(0, 400) } : {}),
    ...(input.verifiedBy ? { verifiedBy: input.verifiedBy.slice(0, 128) } : {}),
    createdAt: input.nowIso,
    updatedAt: input.nowIso,
  };
}
