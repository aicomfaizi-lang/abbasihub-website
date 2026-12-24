import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  clampCommissionRate,
  resolveCommissionRate,
  computeInitialPaymentState,
  computeServerShipping,
  evaluateServerCoupon,
  computeSellerSubOrderFinancials,
  isValidManualTopupAmount,
  isValidSellerPayoutAmount,
  canTransitionStatus,
  ORDER_STATUS_TRANSITIONS,
  SELLER_FULFILLMENT_TRANSITIONS,
  PAYOUT_TRANSITIONS,
  normalizeTxLockId,
} from '../functions/src/financialMath.ts';
import {
  getPaymentGatewayReadiness,
  computeJazzCashSecureHash,
  verifyJazzCashCallbackHash,
  computeEasypaisaHash,
  verifyEasypaisaCallbackHash,
  computeBankWebhookSignature,
  verifyBankWebhookSignature,
  evaluateGatewayCallbackOutcome,
} from '../functions/src/paymentGateways.ts';
import { createExpressApp, type VerifiedTokenPayload } from '../server.ts';

async function startTestServer(app: ReturnType<typeof createExpressApp>): Promise<{
  baseUrl: string;
  close: () => Promise<void>;
}> {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind ephemeral port.');
  }
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

describe('AbbasiHub Financial Validation Math', () => {
  it('clamps and resolves commissions with precedence seller > category > default', () => {
    assert.equal(clampCommissionRate(-10), 0);
    assert.equal(clampCommissionRate(99), 50);
    assert.equal(clampCommissionRate(Number.NaN, 12), 12);

    assert.equal(resolveCommissionRate({ sellerRate: 14, categoryRate: 8, defaultRate: 10 }), 14);
    assert.equal(resolveCommissionRate({ categoryRate: 8, defaultRate: 10 }), 8);
    assert.equal(resolveCommissionRate({ defaultRate: 11 }), 11);
    assert.equal(resolveCommissionRate({}), 10);
  });

  it('never trusts non-wallet orders as pre-paid on initial creation', () => {
    assert.deepEqual(computeInitialPaymentState('cod'), {
      paymentStatus: 'cod_pending',
      collectedByAdmin: false,
      paymentApprovedByAdmin: false,
    });
    assert.deepEqual(computeInitialPaymentState('jazzcash'), {
      paymentStatus: 'payment_pending',
      collectedByAdmin: true,
      paymentApprovedByAdmin: false,
    });
    assert.deepEqual(computeInitialPaymentState('card'), {
      paymentStatus: 'pending_verification',
      collectedByAdmin: true,
      paymentApprovedByAdmin: false,
    });
    assert.deepEqual(computeInitialPaymentState('buyer_wallet'), {
      paymentStatus: 'paid',
      collectedByAdmin: true,
      paymentApprovedByAdmin: true,
    });
  });

  it('computes zone-aware shipping with city, seller specificity, and free-shipping threshold', () => {
    const res = computeServerShipping({
      city: 'Lahore',
      country: 'Pakistan',
      freeShippingThreshold: 10000,
      defaultDeliveryCharge: 200,
      sellerGroups: [
        { sellerId: 's1', subtotal: 2000, maxItemShippingFee: 150 },
        { sellerId: 's2', subtotal: 1000, maxItemShippingFee: 100 },
      ],
      shippingZones: [
        {
          id: 'z_lhr_s1',
          sellerSpecific: true,
          sellerId: 's1',
          cities: ['Lahore'],
          flatFee: 250,
          active: true,
        },
        {
          id: 'z_lhr_all',
          sellerSpecific: false,
          cities: ['Lahore'],
          flatFee: 180,
          active: true,
        },
      ],
    });
    assert.equal(res.perSellerShipping.s1, 250);
    assert.equal(res.perSellerShipping.s2, 180);
    assert.equal(res.totalShipping, 430);

    const freeRes = computeServerShipping({
      city: 'Lahore',
      country: 'Pakistan',
      freeShippingThreshold: 5000,
      defaultDeliveryCharge: 200,
      sellerGroups: [{ sellerId: 's1', subtotal: 5000, maxItemShippingFee: 200 }],
      shippingZones: [],
    });
    assert.equal(freeRes.totalShipping, 0);
  });

  it('evaluates coupons strictly server-side with expiry, cap, usage limit, and store scoping', () => {
    const pct = evaluateServerCoupon({
      coupon: {
        code: 'SAVE10',
        type: 'percentage',
        value: 10,
        maxDiscount: 300,
        minOrderAmount: 1000,
        active: true,
      },
      subtotal: 5000,
    });
    assert.deepEqual(pct, { eligible: true, discountAmount: 300, finalTotal: 4700 });

    const expired = evaluateServerCoupon({
      coupon: {
        code: 'OLD',
        type: 'fixed',
        value: 500,
        expiresAt: '2020-01-01T00:00:00.000Z',
        active: true,
      },
      subtotal: 2000,
      nowMs: Date.parse('2026-01-01T00:00:00.000Z'),
    });
    assert.equal(expired.eligible, false);
    assert.equal(expired.discountAmount, 0);

    const exhausted = evaluateServerCoupon({
      coupon: { code: 'MAXED', type: 'fixed', value: 200, usageLimit: 5, usedCount: 5, active: true },
      subtotal: 2000,
    });
    assert.equal(exhausted.eligible, false);

    const storeScoped = evaluateServerCoupon({
      coupon: { code: 'STORE1', type: 'fixed', value: 300, sellerId: 's1', active: true },
      subtotal: 4000,
      sellerSubtotals: { s2: 4000 },
    });
    assert.equal(storeScoped.eligible, false);
    assert.equal(storeScoped.discountAmount, 0);
  });

  it('calculates seller sub-order commission & net amounts accurately', () => {
    const ledger = computeSellerSubOrderFinancials({
      sellerCommissionRate: 10,
      items: [
        { price: 1500, quantity: 2 },
        { price: 1000, quantity: 1, commissionRate: 15 },
      ],
    });
    assert.deepEqual(ledger, {
      subtotal: 4000,
      commissionAmount: 450,
      sellerNetAmount: 3550,
    });
  });

  it('validates wallet topup bounds, payout overdraft checks, transitions, and TID normalization', () => {
    assert.equal(isValidManualTopupAmount(0), false);
    assert.equal(isValidManualTopupAmount(500001), false);
    assert.equal(isValidManualTopupAmount(2500), true);

    assert.equal(isValidSellerPayoutAmount(5000, 4000), false);
    assert.equal(isValidSellerPayoutAmount(-100, 4000), false);
    assert.equal(isValidSellerPayoutAmount(4000, 4000), true);

    assert.equal(canTransitionStatus(ORDER_STATUS_TRANSITIONS, 'cancelled', 'delivered'), false);
    assert.equal(canTransitionStatus(SELLER_FULFILLMENT_TRANSITIONS, 'delivered', 'pending'), false);
    assert.equal(canTransitionStatus(PAYOUT_TRANSITIONS, 'paid', 'rejected'), false);
    assert.equal(canTransitionStatus(PAYOUT_TRANSITIONS, 'pending', 'approved'), true);

    assert.equal(normalizeTxLockId(' EasyPaisa ', ' tid 998-877 '), 'easypaisa_TID998-877');
    assert.equal(normalizeTxLockId('jazzcash', 'ab'), '');
  });
});

describe('AbbasiHub Express API Security', async () => {
  const tokenMap: Record<string, VerifiedTokenPayload> = {
    'buyer-token': { uid: 'buyer_1', email: 'buyer@example.com', email_verified: true },
    'admin-token': { uid: 'admin_1', email: 'admin@example.com', email_verified: true, super_admin: true },
  };

  const deletedUsers: string[] = [];

  const app = createExpressApp({
    verifyIdToken: async (token) => {
      const user = tokenMap[token];
      if (!user) throw new Error('Invalid token');
      return user;
    },
    isSuperAdminCheck: async (decoded) => ({
      ok: decoded.super_admin === true,
      role: decoded.super_admin === true ? 'super_admin' : 'buyer',
      status: 200,
    }),
    isAuthorizedAdminCheck: async (decoded) => decoded.super_admin === true,
    couponResolver: async (code) => {
      if (code === 'SAVE10') {
        return {
          code: 'SAVE10',
          type: 'percentage',
          value: 10,
          maxDiscount: 300,
          minOrderAmount: 1000,
          active: true,
        };
      }
      return null;
    },
    deleteAuthUser: async (uid) => {
      deletedUsers.push(uid);
    },
    rateLimitMaxRequests: 2,
    rateLimitWindowMs: 60_000,
  });

  const server = await startTestServer(app);
  after(async () => {
    await server.close();
  });

  it('rejects unauthenticated access to protected endpoints with 401', async () => {
    const endpoints = [
      '/api/coupons/calculate',
      '/api/admin/delete-user',
      '/api/sponsored/prepare-submission',
      '/api/sponsored/authorize-review',
      '/api/media/upload',
    ];
    for (const ep of endpoints) {
      const resp = await fetch(`${server.baseUrl}${ep}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(resp.status, 401, `${ep} must return 401 without Bearer token`);
    }
  });

  it('rejects non-admin buyer from admin endpoints with 403', async () => {
    const adminResp = await fetch(`${server.baseUrl}/api/admin/delete-user`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer buyer-token',
      },
      body: JSON.stringify({ targetUid: 'buyer_2' }),
    });
    assert.equal(adminResp.status, 403);

    const reviewResp = await fetch(`${server.baseUrl}/api/sponsored/authorize-review`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer buyer-token',
      },
      body: JSON.stringify({
        campaignId: 'camp_1',
        currentStatus: 'payment_submitted',
        action: 'approve',
        durationDays: 7,
        hasProof: true,
        hasTxId: true,
      }),
    });
    assert.equal(reviewResp.status, 403);
  });

  it('ignores client-tampered discount params in /api/coupons/calculate', async () => {
    const resp = await fetch(`${server.baseUrl}/api/coupons/calculate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer buyer-token',
      },
      body: JSON.stringify({
        couponCode: 'SAVE10',
        subtotal: 5000,
        discountType: 'fixed',
        discountValue: 4999,
      }),
    });
    assert.equal(resp.status, 200);
    const data = (await resp.json()) as {
      ok: boolean;
      eligible: boolean;
      discountAmount: number;
      finalTotal: number;
    };
    assert.equal(data.ok, true);
    assert.equal(data.eligible, true);
    assert.equal(data.discountAmount, 300);
    assert.equal(data.finalTotal, 4700);

    const missingResp = await fetch(`${server.baseUrl}/api/coupons/calculate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer buyer-token',
      },
      body: JSON.stringify({
        couponCode: 'FAKE99',
        subtotal: 5000,
        discountValue: 5000,
      }),
    });
    assert.equal(missingResp.status, 200);
    const missingData = (await missingResp.json()) as { eligible: boolean; discountAmount: number };
    assert.equal(missingData.eligible, false);
    assert.equal(missingData.discountAmount, 0);
  });

  it('blocks admin self-deletion and permits valid target deletion', async () => {
    const selfResp = await fetch(`${server.baseUrl}/api/admin/delete-user`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer admin-token',
      },
      body: JSON.stringify({ targetUid: 'admin_1' }),
    });
    assert.equal(selfResp.status, 400);

    const okResp = await fetch(`${server.baseUrl}/api/admin/delete-user`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer admin-token',
      },
      body: JSON.stringify({ targetUid: 'buyer_2' }),
    });
    assert.equal(okResp.status, 200);
    assert.deepEqual(deletedUsers, ['buyer_2']);
  });

  it('enforces proof and state transitions on /api/sponsored/authorize-review', async () => {
    const missingProofResp = await fetch(`${server.baseUrl}/api/sponsored/authorize-review`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer admin-token',
      },
      body: JSON.stringify({
        campaignId: 'camp_1',
        currentStatus: 'payment_submitted',
        action: 'approve',
        durationDays: 7,
        hasProof: false,
        hasTxId: true,
      }),
    });
    assert.equal(missingProofResp.status, 400);

    const badTransitionResp = await fetch(`${server.baseUrl}/api/sponsored/authorize-review`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer admin-token',
      },
      body: JSON.stringify({
        campaignId: 'camp_1',
        currentStatus: 'rejected',
        action: 'approve',
        durationDays: 7,
        hasProof: true,
        hasTxId: true,
      }),
    });
    assert.equal(badTransitionResp.status, 400);
  });

  it('enforces validation and per-IP rate limiting on /api/translate', async () => {
    const badLang = await fetch(`${server.baseUrl}/api/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Pay now', target: 'xx' }),
    });
    assert.equal(badLang.status, 400);

    const badText = await fetch(`${server.baseUrl}/api/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '', target: 'ur' }),
    });
    assert.equal(badText.status, 400);

    const limited = await fetch(`${server.baseUrl}/api/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Pay now', target: 'ur' }),
    });
    assert.equal(limited.status, 429);
  });

  it('returns clean health and webhook readiness without leaking secrets', async () => {
    const healthResp = await fetch(`${server.baseUrl}/api/admin/health`);
    assert.equal(healthResp.status, 200);
    const healthText = await healthResp.text();
    assert.equal(healthText.includes('SECRET'), false);

    const webhookResp = await fetch(`${server.baseUrl}/api/payments/webhook-info`);
    assert.equal(webhookResp.status, 200);
  });
});

describe('AbbasiHub Pakistan Payment Gateways (Phase 4)', async () => {
  it('computes and verifies JazzCash, Easypaisa, and Bank signatures using timing-safe checks', () => {
    const jcSalt = 'test_jc_salt_123';
    const jcFields = {
      pp_Amount: '250000',
      pp_BillReference: 'ORD-1001',
      pp_Language: 'EN',
      pp_MerchantID: 'MC_TEST',
      pp_ResponseCode: '000',
      pp_TxnCurrency: 'PKR',
      pp_TxnRefNo: 'T1001',
    };
    const jcHash = computeJazzCashSecureHash(jcFields, jcSalt);
    assert.equal(verifyJazzCashCallbackHash({ ...jcFields, pp_SecureHash: jcHash }, jcSalt), true);
    assert.equal(
      verifyJazzCashCallbackHash({ ...jcFields, pp_Amount: '100', pp_SecureHash: jcHash }, jcSalt),
      false,
    );
    assert.equal(verifyJazzCashCallbackHash({ ...jcFields, pp_SecureHash: 'deadbeef' }, jcSalt), false);

    const epKey = 'test_ep_hash_key_456';
    const epFields = {
      amount: '1500.00',
      currency: 'PKR',
      orderRefNum: 'ORD-2002',
      responseCode: '0000',
      transactionRefNumber: 'EP-9988',
    };
    const epSig = computeEasypaisaHash(epFields, epKey);
    assert.equal(verifyEasypaisaCallbackHash({ ...epFields, signature: epSig }, epKey), true);
    assert.equal(
      verifyEasypaisaCallbackHash({ ...epFields, orderRefNum: 'ORD-TAMPER', signature: epSig }, epKey),
      false,
    );

    const bankSecret = 'test_bank_secret_789';
    const rawBody = JSON.stringify({ orderId: 'ORD-3003', amountPKR: 5000, status: 'COMPLETED' });
    const bankSig = computeBankWebhookSignature(rawBody, bankSecret);
    assert.equal(verifyBankWebhookSignature(rawBody, `sha256=${bankSig}`, bankSecret), true);
    assert.equal(verifyBankWebhookSignature(`${rawBody} `, `sha256=${bankSig}`, bankSecret), false);
  });

  it('enforces amount/currency match, non-success failures, and duplicate callback protection', () => {
    const paid = evaluateGatewayCallbackOutcome({
      provider: 'jazzcash',
      transactionRef: 'T-555',
      responseCode: '000',
      paidAmountPKR: 2500,
      expectedAmountPKR: 2500,
      currency: 'PKR',
      currentStatus: 'initiated',
    });
    assert.equal(paid.accepted, true);
    assert.equal(paid.deduplicated, false);
    assert.equal(paid.nextStatus, 'paid');

    const mismatch = evaluateGatewayCallbackOutcome({
      provider: 'easypaisa',
      transactionRef: 'EP-1',
      responseCode: '0000',
      paidAmountPKR: 500,
      expectedAmountPKR: 2500,
      currency: 'PKR',
      currentStatus: 'initiated',
    });
    assert.equal(mismatch.accepted, false);
    assert.equal(mismatch.nextStatus, 'failed');

    const badCurrency = evaluateGatewayCallbackOutcome({
      provider: 'bank',
      transactionRef: 'BNK-1',
      responseCode: 'PAID',
      paidAmountPKR: 2500,
      expectedAmountPKR: 2500,
      currency: 'USD',
      currentStatus: 'initiated',
    });
    assert.equal(badCurrency.accepted, false);
    assert.equal(badCurrency.nextStatus, 'failed');

    const replay = evaluateGatewayCallbackOutcome({
      provider: 'jazzcash',
      transactionRef: 'T-555',
      responseCode: '999',
      paidAmountPKR: 2500,
      expectedAmountPKR: 2500,
      currency: 'PKR',
      currentStatus: 'paid',
    });
    assert.equal(replay.deduplicated, true);
    assert.equal(replay.nextStatus, 'paid');

    const readinessEmpty = getPaymentGatewayReadiness({});
    assert.equal(readinessEmpty.cod.gatewayReady, true);
    assert.equal(readinessEmpty.jazzcash.gatewayReady, false);
    assert.ok(readinessEmpty.jazzcash.missingEnvVars.includes('JAZZCASH_INTEGRITY_SALT'));
    assert.equal(readinessEmpty.easypaisa.gatewayReady, false);
    assert.ok(readinessEmpty.easypaisa.missingEnvVars.includes('EASYPAISA_HASH_KEY'));
  });

  const tokenMap: Record<string, VerifiedTokenPayload> = {
    'buyer-1-token': { uid: 'buyer_1', email: 'buyer1@example.com', email_verified: true },
    'buyer-2-token': { uid: 'buyer_2', email: 'buyer2@example.com', email_verified: true },
    'admin-token': { uid: 'admin_1', email: 'admin@example.com', email_verified: true, super_admin: true },
  };

  const sandboxEnv = {
    JAZZCASH_ENV: 'sandbox',
    JAZZCASH_MERCHANT_ID: 'MC_SANDBOX_01',
    JAZZCASH_PASSWORD: 'sandbox_secret_password',
    JAZZCASH_INTEGRITY_SALT: 'sandbox_salt_98765',
    JAZZCASH_CHECKOUT_URL: 'https://sandbox.example.invalid/jazzcash/checkout',
    JAZZCASH_RETURN_URL: 'https://abbaishub.example.invalid/api/payments/webhook/jazzcash',
    EASYPAISA_ENV: 'sandbox',
    EASYPAISA_STORE_ID: 'EP_SANDBOX_01',
    EASYPAISA_HASH_KEY: 'sandbox_ep_key_54321',
    EASYPAISA_CHECKOUT_URL: 'https://sandbox.example.invalid/easypaisa/checkout',
    EASYPAISA_RETURN_URL: 'https://abbaishub.example.invalid/api/payments/webhook/easypaisa',
    BANK_TRANSFER_WEBHOOK_SECRET: 'sandbox_bank_hmac_secret',
  };

  const unconfiguredApp = createExpressApp({
    verifyIdToken: async (token) => {
      const user = tokenMap[token];
      if (!user) throw new Error('Invalid token');
      return user;
    },
    isAuthorizedAdminCheck: async (decoded) => decoded.super_admin === true,
    paymentEnv: {},
  });

  const sandboxApp = createExpressApp({
    verifyIdToken: async (token) => {
      const user = tokenMap[token];
      if (!user) throw new Error('Invalid token');
      return user;
    },
    isAuthorizedAdminCheck: async (decoded) => decoded.super_admin === true,
    paymentEnv: sandboxEnv,
  });

  const unconfiguredServer = await startTestServer(unconfiguredApp);
  const sandboxServer = await startTestServer(sandboxApp);
  after(async () => {
    await unconfiguredServer.close();
    await sandboxServer.close();
  });

  it('reports gateway readiness without exposing secrets and falls back safely when unconfigured', async () => {
    const statusResp = await fetch(`${sandboxServer.baseUrl}/api/payments/gateway-status`);
    assert.equal(statusResp.status, 200);
    const statusText = await statusResp.text();
    assert.equal(statusText.includes(sandboxEnv.JAZZCASH_INTEGRITY_SALT), false);
    assert.equal(statusText.includes(sandboxEnv.JAZZCASH_PASSWORD), false);
    assert.equal(statusText.includes(sandboxEnv.EASYPAISA_HASH_KEY), false);
    assert.equal(statusText.includes(sandboxEnv.BANK_TRANSFER_WEBHOOK_SECRET), false);
    const statusData = JSON.parse(statusText) as {
      ok: boolean;
      gateways: ReturnType<typeof getPaymentGatewayReadiness>;
    };
    assert.equal(statusData.gateways.jazzcash.sandboxConfigured, true);
    assert.equal(statusData.gateways.easypaisa.sandboxConfigured, true);

    const unauthInit = await fetch(`${unconfiguredServer.baseUrl}/api/payments/initiate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: 'ORD-UNAUTH', paymentMethod: 'cod', amountPKR: 1200 }),
    });
    assert.equal(unauthInit.status, 401);

    const unconfInit = await fetch(`${unconfiguredServer.baseUrl}/api/payments/initiate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer buyer-1-token',
      },
      body: JSON.stringify({ orderId: 'ORD-MANUAL-1', paymentMethod: 'jazzcash', amountPKR: 2500 }),
    });
    assert.equal(unconfInit.status, 200);
    const unconfData = (await unconfInit.json()) as {
      mode: string;
      status: string;
      missingEnvVars: string[];
    };
    assert.equal(unconfData.mode, 'manual_verification_required');
    assert.equal(unconfData.status, 'pending_verification');
    assert.ok(unconfData.missingEnvVars.includes('JAZZCASH_INTEGRITY_SALT'));

    const unconfWebhook = await fetch(`${unconfiguredServer.baseUrl}/api/payments/webhook/jazzcash`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pp_BillReference: 'ORD-MANUAL-1' }),
    });
    assert.equal(unconfWebhook.status, 503);
  });

  it('initiates COD and signed JazzCash/Easypaisa checkout payloads without leaking password', async () => {
    const codResp = await fetch(`${sandboxServer.baseUrl}/api/payments/initiate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer buyer-1-token',
      },
      body: JSON.stringify({ orderId: 'ORD-COD-1', paymentMethod: 'cod', amountPKR: 1999 }),
    });
    assert.equal(codResp.status, 200);
    const codData = (await codResp.json()) as { mode: string; status: string };
    assert.equal(codData.mode, 'cod');
    assert.equal(codData.status, 'cod_pending');

    const jcResp = await fetch(`${sandboxServer.baseUrl}/api/payments/initiate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer buyer-1-token',
      },
      body: JSON.stringify({ orderId: 'ORD-JC-1', paymentMethod: 'jazzcash', amountPKR: 3200 }),
    });
    assert.equal(jcResp.status, 200);
    const jcData = (await jcResp.json()) as {
      mode: string;
      checkoutUrl: string;
      signedPayload: Record<string, string>;
    };
    assert.equal(jcData.mode, 'gateway_redirect');
    assert.equal(jcData.checkoutUrl, sandboxEnv.JAZZCASH_CHECKOUT_URL);
    assert.ok(jcData.signedPayload.pp_SecureHash);
    assert.equal('pp_Password' in jcData.signedPayload, false);

    const epResp = await fetch(`${sandboxServer.baseUrl}/api/payments/initiate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer buyer-1-token',
      },
      body: JSON.stringify({ orderId: 'ORD-EP-1', paymentMethod: 'easypaisa', amountPKR: 4500 }),
    });
    assert.equal(epResp.status, 200);
    const epData = (await epResp.json()) as {
      mode: string;
      signedPayload: Record<string, string>;
    };
    assert.equal(epData.mode, 'gateway_redirect');
    assert.ok(epData.signedPayload.signature);
  });

  it('verifies webhook signatures, blocks forged callbacks, deduplicates replays, and rejects client paid spoofing', async () => {
    const forgedResp = await fetch(`${sandboxServer.baseUrl}/api/payments/webhook/jazzcash`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pp_BillReference: 'ORD-JC-1',
        pp_TxnRefNo: 'T-JC-FORGED',
        pp_ResponseCode: '000',
        pp_Amount: '320000',
        pp_TxnCurrency: 'PKR',
        pp_SecureHash: '000000',
      }),
    });
    assert.equal(forgedResp.status, 401);

    const jcCallbackFields = {
      pp_BillReference: 'ORD-JC-1',
      pp_TxnRefNo: 'T-JC-9001',
      pp_ResponseCode: '000',
      pp_Amount: '320000',
      pp_TxnCurrency: 'PKR',
    };
    const jcCallbackHash = computeJazzCashSecureHash(jcCallbackFields, sandboxEnv.JAZZCASH_INTEGRITY_SALT);

    const validJcResp = await fetch(`${sandboxServer.baseUrl}/api/payments/webhook/jazzcash`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...jcCallbackFields, pp_SecureHash: jcCallbackHash }),
    });
    assert.equal(validJcResp.status, 200);
    const jcOutcome = (await validJcResp.json()) as { status: string; deduplicated: boolean };
    assert.equal(jcOutcome.status, 'paid');
    assert.equal(jcOutcome.deduplicated, false);

    // Duplicate callback replay must be deduplicated
    const replayJcResp = await fetch(`${sandboxServer.baseUrl}/api/payments/webhook/jazzcash`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...jcCallbackFields, pp_SecureHash: jcCallbackHash }),
    });
    assert.equal(replayJcResp.status, 200);
    const replayOutcome = (await replayJcResp.json()) as { status: string; deduplicated: boolean };
    assert.equal(replayOutcome.status, 'paid');
    assert.equal(replayOutcome.deduplicated, true);

    // Failed Easypaisa gateway callback
    const epFailFields = {
      orderRefNum: 'ORD-EP-1',
      transactionRefNumber: 'EP-FAIL-1',
      responseCode: '999',
      amount: '4500.00',
      currency: 'PKR',
    };
    const epFailSig = computeEasypaisaHash(epFailFields, sandboxEnv.EASYPAISA_HASH_KEY);
    const epFailResp = await fetch(`${sandboxServer.baseUrl}/api/payments/webhook/easypaisa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...epFailFields, signature: epFailSig }),
    });
    assert.equal(epFailResp.status, 200);
    const epFailOutcome = (await epFailResp.json()) as { status: string; reason?: string };
    assert.equal(epFailOutcome.status, 'failed');
    assert.ok(epFailOutcome.reason);

    // Bank transfer signed webhook
    await fetch(`${sandboxServer.baseUrl}/api/payments/initiate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer buyer-1-token',
      },
      body: JSON.stringify({ orderId: 'ORD-BNK-1', paymentMethod: 'bank', amountPKR: 8800 }),
    });
    const bankBody = JSON.stringify({
      orderId: 'ORD-BNK-1',
      transactionRef: 'IBFT-7766',
      status: 'COMPLETED',
      amountPKR: 8800,
      currency: 'PKR',
    });
    const bankSig = computeBankWebhookSignature(bankBody, sandboxEnv.BANK_TRANSFER_WEBHOOK_SECRET);
    const bankResp = await fetch(`${sandboxServer.baseUrl}/api/payments/webhook/bank`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-signature': `sha256=${bankSig}`,
      },
      body: bankBody,
    });
    assert.equal(bankResp.status, 200);
    const bankOutcome = (await bankResp.json()) as { status: string };
    assert.equal(bankOutcome.status, 'paid');

    // /api/payments/verify must reject client-claimed paid assertions
    const spoofVerify = await fetch(`${sandboxServer.baseUrl}/api/payments/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer buyer-1-token',
      },
      body: JSON.stringify({ orderId: 'ORD-COD-1', clientClaimPaid: true, status: 'paid' }),
    });
    assert.equal(spoofVerify.status, 400);

    // Cross-buyer read forbidden
    const forbiddenVerify = await fetch(`${sandboxServer.baseUrl}/api/payments/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer buyer-2-token',
      },
      body: JSON.stringify({ orderId: 'ORD-JC-1' }),
    });
    assert.equal(forbiddenVerify.status, 403);

    // Owner read returns authoritative paid state
    const validVerify = await fetch(`${sandboxServer.baseUrl}/api/payments/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer buyer-1-token',
      },
      body: JSON.stringify({ orderId: 'ORD-JC-1' }),
    });
    assert.equal(validVerify.status, 200);
    const validData = (await validVerify.json()) as { verifiedPaid: boolean; status: string };
    assert.equal(validData.verifiedPaid, true);
    assert.equal(validData.status, 'paid');
  });

  it('requires authentication for /api/notifications/new-seller-request and notifies faiziabbas51214@gmail.com', async () => {
    const sentEmails: Array<{ to: string; subject: string; text: string }> = [];
    const notifApp = createExpressApp({
      verifyIdToken: async (token) => {
        if (token === 'seller-token') {
          return { uid: 'seller-uid-1', email: 'newstore@gmail.com', email_verified: true };
        }
        throw new Error('Invalid token');
      },
      sendAdminEmail: async (payload) => {
        sentEmails.push({ to: payload.to, subject: payload.subject, text: payload.text });
        return { delivered: true, provider: 'smtp' };
      },
    });
    const srv = await startTestServer(notifApp);
    try {
      const unauth = await fetch(`${srv.baseUrl}/api/notifications/new-seller-request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sellerEmail: 'newstore@gmail.com', sellerName: 'Ali' }),
      });
      assert.equal(unauth.status, 401);

      const okRes = await fetch(`${srv.baseUrl}/api/notifications/new-seller-request`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer seller-token',
        },
        body: JSON.stringify({
          sellerEmail: 'newstore@gmail.com',
          sellerName: 'Ali Traders',
          storeName: 'Ali Electronics',
          source: 'signup',
        }),
      });
      assert.equal(okRes.status, 200);
      const data = (await okRes.json()) as {
        ok: boolean;
        to: string;
        subject: string;
        delivered: boolean;
      };
      assert.equal(data.ok, true);
      assert.equal(data.to, 'faiziabbas51214@gmail.com');
      assert.equal(data.subject, 'New Seller Request');
      assert.equal(data.delivered, true);
      assert.equal(sentEmails.length, 1);
      assert.equal(sentEmails[0].to, 'faiziabbas51214@gmail.com');
      assert.equal(sentEmails[0].subject, 'New Seller Request');
      assert.ok(sentEmails[0].text.includes('newstore@gmail.com'));
    } finally {
      await srv.close();
    }
  });

  it('validates, rate-limits, rejects spam, returns 503 when unconfigured, and delivers /api/support/contact with Reply-To', async () => {
    const savedResend = process.env.RESEND_API_KEY;
    const savedSmtpHost = process.env.SMTP_HOST;
    const savedSmtpUser = process.env.SMTP_USER;
    const savedSmtpPass = process.env.SMTP_PASS;
    delete process.env.RESEND_API_KEY;
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;

    const unconfiguredSupportApp = createExpressApp({
      supportRateLimitMax: 10,
      supportRateLimitWindowMs: 60_000,
    });
    const unconfSrv = await startTestServer(unconfiguredSupportApp);

    const captured: Array<{ to: string; replyTo: string; subject: string; text: string; html: string }> = [];
    const configuredSupportApp = createExpressApp({
      supportRateLimitMax: 2,
      supportRateLimitWindowMs: 60_000,
      sendSupportEmail: async (payload) => {
        captured.push(payload);
        return { delivered: true, provider: 'resend', id: 'msg_test_123' };
      },
    });
    const confSrv = await startTestServer(configuredSupportApp);

    try {
      // Guest submission with no credentials configured must return 503 (never fake success)
      const unconfResp = await fetch(`${unconfSrv.baseUrl}/api/support/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Hamza Tariq',
          email: 'hamza@example.com',
          subject: 'Order status inquiry',
          message: 'Please share the delivery update for order #12345.',
          website: '',
          formStartedAt: Date.now() - 5000,
        }),
      });
      assert.equal(unconfResp.status, 503);
      const unconfData = (await unconfResp.json()) as { ok: boolean; error: string };
      assert.equal(unconfData.ok, false);
      assert.equal(unconfData.error, 'EMAIL_NOT_CONFIGURED');

      // Honeypot spam blocked
      const spamResp = await fetch(`${unconfSrv.baseUrl}/api/support/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Bot',
          email: 'bot@example.com',
          subject: 'Buy cheap links',
          message: 'Visit this spam website for free money today.',
          website: 'https://spam.example.invalid',
          formStartedAt: Date.now() - 5000,
        }),
      });
      assert.equal(spamResp.status, 400);

      // CRLF header injection blocked
      const crlfResp = await fetch(`${unconfSrv.baseUrl}/api/support/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Bad User',
          email: 'bad@example.com',
          subject: 'Hello\r\nBcc: victim@example.com',
          message: 'Attempting header injection test payload.',
          website: '',
          formStartedAt: Date.now() - 5000,
        }),
      });
      assert.equal(crlfResp.status, 400);

      // Valid submission delivers to abbaskaghulam04@gmail.com with Reply-To and escaped HTML
      const okResp = await fetch(`${confSrv.baseUrl}/api/support/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Ayesha Khan',
          email: 'ayesha@example.com',
          subject: 'Return request <urgent>',
          message: 'My order arrived damaged and I need a replacement please.',
          website: '',
          formStartedAt: Date.now() - 5000,
        }),
      });
      assert.equal(okResp.status, 200);
      const okData = (await okResp.json()) as {
        ok: boolean;
        delivered: boolean;
        provider: string;
        referenceId: string;
      };
      assert.equal(okData.ok, true);
      assert.equal(okData.delivered, true);
      assert.equal(okData.provider, 'resend');
      assert.ok(okData.referenceId.startsWith('SUP-'));
      assert.equal(captured.length, 1);
      assert.equal(captured[0].to, 'abbaskaghulam04@gmail.com');
      assert.equal(captured[0].replyTo, 'ayesha@example.com');
      assert.ok(captured[0].html.includes('&lt;urgent&gt;'));
      assert.equal(captured[0].html.includes('<urgent>'), false);

      // Second request allowed, third request rate-limited (429)
      await fetch(`${confSrv.baseUrl}/api/support/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Ayesha',
          email: 'bad-email',
          subject: 'Short',
          message: 'Too short',
          website: '',
          formStartedAt: Date.now() - 5000,
        }),
      });
      const rateLimitedResp = await fetch(`${confSrv.baseUrl}/api/support/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Ayesha Khan',
          email: 'ayesha@example.com',
          subject: 'Third request',
          message: 'Testing rate limiting threshold for spam protection.',
          website: '',
          formStartedAt: Date.now() - 5000,
        }),
      });
      assert.equal(rateLimitedResp.status, 429);
    } finally {
      if (savedResend !== undefined) process.env.RESEND_API_KEY = savedResend;
      if (savedSmtpHost !== undefined) process.env.SMTP_HOST = savedSmtpHost;
      if (savedSmtpUser !== undefined) process.env.SMTP_USER = savedSmtpUser;
      if (savedSmtpPass !== undefined) process.env.SMTP_PASS = savedSmtpPass;
      await unconfSrv.close();
      await confSrv.close();
    }
  });
});


