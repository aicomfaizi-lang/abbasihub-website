import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { evaluateServerCoupon, type ServerCouponRecord } from './functions/src/financialMath.ts';
import {
  buildPaymentTransactionRecord,
  computeEasypaisaHash,
  computeJazzCashSecureHash,
  evaluateGatewayCallbackOutcome,
  getPaymentGatewayReadiness,
  verifyBankWebhookSignature,
  verifyEasypaisaCallbackHash,
  verifyJazzCashCallbackHash,
} from './functions/src/paymentGateways.ts';

const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID?.trim() || 'abbaishub';
const FIREBASE_DATABASE_ID = process.env.FIREBASE_DATABASE_ID?.trim() || '(default)';
const ADMIN_NOTIFICATION_EMAIL = 'faiziabbas51214@gmail.com';
const DEFAULT_SUPPORT_EMAIL = 'abbaskaghulam04@gmail.com';
const SUPER_ADMIN_EMAILS = [ADMIN_NOTIFICATION_EMAIL];
const PORT = Number(process.env.PORT) || 3000;
const SPONSORED_SIGNING_SECRET =
  process.env.SPONSORED_SIGNING_SECRET || crypto.randomBytes(32).toString('hex');

export interface VerifiedTokenPayload {
  uid: string;
  email?: string;
  email_verified?: boolean;
  super_admin?: unknown;
  admin?: unknown;
  adminRole?: unknown;
}

export interface StoredPaymentExpectation {
  id: string;
  orderId: string;
  buyerId: string;
  paymentMethod: string;
  expectedAmountPKR: number;
  currency: string;
  status: string;
  processedCallbacks?: string[];
  gatewayReference?: string;
  failureReason?: string;
}

export interface PaymentTransactionStore {
  get: (orderId: string) => Promise<StoredPaymentExpectation | null>;
  save: (record: StoredPaymentExpectation) => Promise<void>;
}

export interface ServerAppOptions {
  verifyIdToken?: (token: string) => Promise<VerifiedTokenPayload>;
  couponResolver?: (code: string, idToken: string) => Promise<ServerCouponRecord | null>;
  isSuperAdminCheck?: (
    decoded: VerifiedTokenPayload,
    idToken: string,
  ) => Promise<{ ok: boolean; role?: string; status?: number }>;
  isAuthorizedAdminCheck?: (decoded: VerifiedTokenPayload, idToken: string) => Promise<boolean>;
  deleteAuthUser?: (uid: string) => Promise<void>;
  sendAdminEmail?: (payload: {
    to: string;
    subject: string;
    text: string;
    html: string;
  }) => Promise<{ delivered: boolean; provider: string }>;
  sendSupportEmail?: (payload: {
    to: string;
    replyTo: string;
    subject: string;
    text: string;
    html: string;
  }) => Promise<{ delivered: boolean; provider: string; id?: string }>;
  paymentEnv?: Record<string, string | undefined>;
  paymentStore?: PaymentTransactionStore;
  rateLimitMaxRequests?: number;
  rateLimitWindowMs?: number;
  supportRateLimitMax?: number;
  supportRateLimitWindowMs?: number;
}

function firestoreDocUrl(collection: string, docId: string): string {
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_PROJECT_ID)}/databases/${encodeURIComponent(FIREBASE_DATABASE_ID)}/documents/${encodeURIComponent(collection)}/${encodeURIComponent(docId)}`;
}

function firestoreRunQueryUrl(): string {
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_PROJECT_ID)}/databases/${encodeURIComponent(FIREBASE_DATABASE_ID)}/documents:runQuery`;
}

function readFirestoreField(field: Record<string, unknown> | undefined): unknown {
  if (!field || typeof field !== 'object') return undefined;
  if ('stringValue' in field) return String(field.stringValue ?? '');
  if ('booleanValue' in field) return Boolean(field.booleanValue);
  if ('integerValue' in field) return Number(field.integerValue);
  if ('doubleValue' in field) return Number(field.doubleValue);
  return undefined;
}

function signSponsoredReceipt(payload: Record<string, unknown>): string {
  const serialized = JSON.stringify(payload);
  return crypto
    .createHmac('sha256', SPONSORED_SIGNING_SECRET)
    .update(serialized)
    .digest('hex');
}

function normalizeSponsoredTxId(raw: unknown): string {
  return String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
}

function getAdminAuth() {
  const adminApp = getApps().length
    ? getApp()
    : initializeApp({ projectId: FIREBASE_PROJECT_ID });
  return getAuth(adminApp);
}

async function fetchAdminRecordInFirestore(
  uid: string,
  idToken: string,
): Promise<{ exists: boolean; active: boolean; role: string } | null> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) return null;
  const resp = await fetch(firestoreDocUrl('admins', uid), {
    method: 'GET',
    headers: { Authorization: `Bearer ${idToken}` },
  }).catch(() => null);
  if (!resp || !resp.ok) return null;
  const adminDoc = (await resp.json().catch(() => null)) as {
    fields?: {
      active?: { booleanValue?: unknown };
      role?: { stringValue?: unknown };
    };
  } | null;
  if (!adminDoc?.fields) return null;
  return {
    exists: true,
    active: adminDoc.fields.active?.booleanValue !== false,
    role: typeof adminDoc.fields.role?.stringValue === 'string' ? adminDoc.fields.role.stringValue : '',
  };
}

/**
 * Always reads fresh from Firestore (never cached or from localStorage).
 * Grants access when not explicitly deactivated in admins/{uid} AND either:
 *   - custom claim super_admin === true,
 *   - admins/{uid}.role === 'super_admin' && active !== false, or
 *   - users/{uid}.role === 'super_admin' / roles includes 'super_admin' / isSuperAdmin === true.
 */
async function isSuperAdminInFirestore(
  decoded: VerifiedTokenPayload,
  idToken: string,
): Promise<{ ok: boolean; role?: string; status?: number }> {
  const uid = decoded.uid;
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
    return { ok: false };
  }
  const adminRec = await fetchAdminRecordInFirestore(uid, idToken);
  if (adminRec && !adminRec.active) {
    return { ok: false, status: 403 };
  }
  if (decoded.super_admin === true) {
    return { ok: true, role: 'super_admin', status: 200 };
  }
  if (adminRec && adminRec.active && adminRec.role === 'super_admin') {
    return { ok: true, role: 'super_admin', status: 200 };
  }
  const resp = await fetch(firestoreDocUrl('users', uid), {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });
  if (!resp.ok) {
    return { ok: false, status: resp.status };
  }
  const docData = (await resp.json().catch(() => null)) as {
    fields?: {
      role?: { stringValue?: unknown };
      isSuperAdmin?: { booleanValue?: unknown };
      roles?: { arrayValue?: { values?: Array<{ stringValue?: unknown }> } };
    };
  } | null;
  const role =
    typeof docData?.fields?.role?.stringValue === 'string'
      ? docData.fields.role.stringValue
      : '';
  const isSuperAdminFlag = docData?.fields?.isSuperAdmin?.booleanValue === true;
  const rolesArray = Array.isArray(docData?.fields?.roles?.arrayValue?.values)
    ? docData.fields.roles.arrayValue.values.map((v) => String(v?.stringValue || ''))
    : [];
  const ok = role === 'super_admin' || isSuperAdminFlag || rolesArray.includes('super_admin');
  return { ok, role, status: resp.status };
}

async function isAuthorizedAdminForServerAction(
  decoded: VerifiedTokenPayload,
  idToken: string,
): Promise<boolean> {
  const adminRec = await fetchAdminRecordInFirestore(decoded.uid, idToken);
  if (adminRec && !adminRec.active) {
    return false;
  }
  const callerEmail = String(decoded.email || '').trim().toLowerCase();
  if (decoded.email_verified === true && SUPER_ADMIN_EMAILS.includes(callerEmail)) {
    return true;
  }
  if (decoded.super_admin === true || decoded.admin === true) {
    return true;
  }
  if (adminRec && adminRec.active) {
    return true;
  }
  const userCheck = await isSuperAdminInFirestore(decoded, idToken).catch(() => ({ ok: false }));
  return Boolean(userCheck.ok);
}

async function fetchActiveCouponFromFirestore(
  normalizedCode: string,
  idToken: string,
): Promise<ServerCouponRecord | null> {
  const resp = await fetch(firestoreRunQueryUrl(), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'coupons' }],
        where: {
          compositeFilter: {
            op: 'AND',
            filters: [
              {
                fieldFilter: {
                  field: { fieldPath: 'code' },
                  op: 'EQUAL',
                  value: { stringValue: normalizedCode },
                },
              },
              {
                fieldFilter: {
                  field: { fieldPath: 'active' },
                  op: 'EQUAL',
                  value: { booleanValue: true },
                },
              },
            ],
          },
        },
        limit: 1,
      },
    }),
  }).catch(() => null);
  if (!resp || !resp.ok) return null;
  const rows = (await resp.json().catch(() => [])) as Array<{
    document?: { fields?: Record<string, Record<string, unknown>> };
  }>;
  const fields = rows.find((r) => r.document?.fields)?.document?.fields;
  if (!fields) return null;
  return {
    code: String(readFirestoreField(fields.code) || normalizedCode),
    type: String(readFirestoreField(fields.type) || 'percentage'),
    value: Number(readFirestoreField(fields.value) || 0),
    minOrderAmount: Number(readFirestoreField(fields.minOrderAmount ?? fields.minOrder) || 0),
    maxDiscount:
      fields.maxDiscount !== undefined ? Number(readFirestoreField(fields.maxDiscount) || 0) : undefined,
    usageLimit:
      fields.usageLimit !== undefined ? Number(readFirestoreField(fields.usageLimit) || 0) : undefined,
    usedCount:
      fields.usedCount !== undefined ? Number(readFirestoreField(fields.usedCount) || 0) : undefined,
    expiresAt: fields.expiresAt ? String(readFirestoreField(fields.expiresAt) || '') : undefined,
    sellerId: fields.sellerId ? String(readFirestoreField(fields.sellerId) || '') : undefined,
    active: Boolean(readFirestoreField(fields.active)),
  };
}

export function createExpressApp(options: ServerAppOptions = {}): express.Express {
  const app = express();
  const verifyToken =
    options.verifyIdToken ??
    (async (token: string) => getAdminAuth().verifyIdToken(token) as Promise<VerifiedTokenPayload>);
  const checkSuperAdmin = options.isSuperAdminCheck ?? isSuperAdminInFirestore;
  const checkAuthorizedAdmin = options.isAuthorizedAdminCheck ?? isAuthorizedAdminForServerAction;
  const resolveCoupon = options.couponResolver ?? fetchActiveCouponFromFirestore;
  const deleteUserFn =
    options.deleteAuthUser ?? (async (uid: string) => getAdminAuth().deleteUser(uid));

  const paymentEnv = options.paymentEnv ?? process.env;
  const inMemoryPayments = new Map<string, StoredPaymentExpectation>();
  const paymentStore: PaymentTransactionStore = options.paymentStore ?? {
    async get(orderId: string) {
      return inMemoryPayments.get(orderId) || null;
    },
    async save(record: StoredPaymentExpectation) {
      inMemoryPayments.set(record.orderId, record);
    },
  };

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.status(200).json({
      ok: true,
      service: 'abbasihub-marketplace',
      firebaseProjectId: FIREBASE_PROJECT_ID,
      timestamp: new Date().toISOString(),
    });
  });

  const defaultJsonParser = express.json({
    limit: '100kb',
    verify: (req, _res, buf) => {
      (req as express.Request & { rawBody?: string }).rawBody = buf.toString('utf8');
    },
  });
  app.use((req, res, next) => {
    if (req.path === '/api/media/upload') {
      next();
      return;
    }
    defaultJsonParser(req, res, next);
  });

  app.post('/api/admin/delete-user', async (req, res) => {
    try {
      const authHeader = String(req.headers.authorization || '');
      const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
      if (!match || !match[1]) {
        res.status(401).json({
          ok: false,
          error: 'UNAUTHORIZED',
          message: 'Missing Authorization Bearer token.',
        });
        return;
      }

      const idToken = match[1].trim();
      let decoded: VerifiedTokenPayload;
      try {
        decoded = await verifyToken(idToken);
      } catch (verifyErr) {
        res.status(401).json({
          ok: false,
          error: 'INVALID_TOKEN',
          message:
            verifyErr instanceof Error
              ? verifyErr.message
              : 'Could not verify Firebase ID token.',
        });
        return;
      }

      const roleCheck = await checkSuperAdmin(decoded, idToken);
      if (!roleCheck.ok) {
        res.status(403).json({
          ok: false,
          error: 'FORBIDDEN',
          message:
            roleCheck.status && roleCheck.status !== 200
              ? `Could not verify Super Admin role in Firestore users/${decoded.uid} (HTTP ${roleCheck.status}).`
              : `Access denied: Super Admin privileges are required.`,
        });
        return;
      }

      const targetUid =
        typeof req.body?.targetUid === 'string' ? req.body.targetUid.trim() : '';
      if (!/^[a-zA-Z0-9_.:-]{2,128}$/.test(targetUid)) {
        res.status(400).json({
          ok: false,
          error: 'INVALID_TARGET_UID',
          message: 'A valid target user UID is required.',
        });
        return;
      }

      if (targetUid === decoded.uid) {
        res.status(400).json({
          ok: false,
          error: 'SELF_DELETE_NOT_ALLOWED_HERE',
          message: 'Use the User Account page to delete your own account.',
        });
        return;
      }

      try {
        await deleteUserFn(targetUid);
        res.status(200).json({
          ok: true,
          authDeleted: true,
          targetUid,
        });
      } catch (delErr: unknown) {
        const code =
          typeof delErr === 'object' && delErr !== null && 'code' in delErr
            ? String((delErr as { code?: unknown }).code || '')
            : '';
        const msg = delErr instanceof Error ? delErr.message : String(delErr);

        if (code === 'auth/user-not-found' || msg.includes('user-not-found')) {
          res.status(200).json({
            ok: true,
            authDeleted: true,
            alreadyMissing: true,
            targetUid,
          });
          return;
        }

        if (
          code === 'auth/insufficient-permission' ||
          msg.includes('PERMISSION_DENIED') ||
          msg.includes('insufficient permission') ||
          msg.includes('SERVICE_DISABLED') ||
          msg.includes('identitytoolkit.googleapis.com') ||
          msg.includes('has not been used in project') ||
          msg.includes('API has not been used') ||
          msg.includes('403')
        ) {
          res.status(403).json({
            ok: false,
            error: 'FIREBASE_AUTH_IAM_REQUIRED',
            message:
              'Firebase Auth user deletion is unavailable from this preview server (Identity Toolkit API is disabled on the preview sandbox project 333517142795, or the server lacks roles/firebaseauth.admin on abbaishub). You can delete all Firestore data & products now below, or delete the Auth account via Firebase Console / a deployed Cloud Function.',
          });
          return;
        }

        res.status(500).json({
          ok: false,
          error: 'AUTH_DELETE_FAILED',
          message: 'Failed to delete user from Firebase Auth. You can still delete their Firestore data directly.',
        });
      }
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: 'SERVER_ERROR',
        message: err instanceof Error ? err.message : 'Unexpected server error.',
      });
    }
  });

  app.get('/api/admin/health', (_req, res) => {
    res.status(200).json({
      ok: true,
      projectId: FIREBASE_PROJECT_ID,
      timestamp: new Date().toISOString(),
      integrations: {
        stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
        paypalConfigured: Boolean(process.env.PAYPAL_CLIENT_SECRET),
        smtpConfigured: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER),
        smsConfigured: Boolean(process.env.TWILIO_ACCOUNT_SID || process.env.SMS_API_KEY),
      },
    });
  });

  app.get('/api/payments/webhook-info', (_req, res) => {
    res.status(200).json({
      ok: true,
      stripeWebhookReady: Boolean(paymentEnv.STRIPE_WEBHOOK_SECRET),
      paypalWebhookReady: Boolean(paymentEnv.PAYPAL_WEBHOOK_ID),
      jazzcashWebhookReady: Boolean(paymentEnv.JAZZCASH_INTEGRITY_SALT),
      easypaisaWebhookReady: Boolean(paymentEnv.EASYPAISA_HASH_KEY),
      bankWebhookReady: Boolean(paymentEnv.BANK_TRANSFER_WEBHOOK_SECRET),
      note: 'Configure server-side webhook signing secrets as environment variables before enabling automated live payment capture or refunds.',
    });
  });

  app.get('/api/payments/gateway-status', (_req, res) => {
    res.status(200).json({
      ok: true,
      gateways: getPaymentGatewayReadiness(paymentEnv),
    });
  });

  app.post('/api/payments/initiate', async (req, res) => {
    try {
      const authHeader = String(req.headers.authorization || '');
      const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
      if (!match || !match[1]) {
        res.status(401).json({ ok: false, error: 'UNAUTHORIZED', message: 'Sign-in token required.' });
        return;
      }
      const decoded = await verifyToken(match[1].trim()).catch(() => null);
      if (!decoded?.uid) {
        res.status(401).json({ ok: false, error: 'INVALID_TOKEN', message: 'Could not verify user session.' });
        return;
      }

      const body = req.body ?? {};
      const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
      const paymentMethod = typeof body.paymentMethod === 'string' ? body.paymentMethod.trim() : '';
      const amountPKR = Math.round(Number(body.amountPKR));
      const currency = String(body.currency || 'PKR').trim().toUpperCase();

      if (!/^[a-zA-Z0-9_-]{3,128}$/.test(orderId)) {
        res.status(400).json({ ok: false, error: 'INVALID_ORDER_ID', message: 'A valid orderId is required.' });
        return;
      }
      if (!['cod', 'jazzcash', 'easypaisa', 'bank', 'buyer_wallet'].includes(paymentMethod)) {
        res.status(400).json({ ok: false, error: 'INVALID_PAYMENT_METHOD', message: 'Unsupported payment method.' });
        return;
      }
      if (!Number.isFinite(amountPKR) || amountPKR <= 0 || amountPKR > 50_000_000) {
        res.status(400).json({ ok: false, error: 'INVALID_AMOUNT', message: 'Valid positive PKR amount is required.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const txId = `PTX-${orderId}`.slice(0, 128);
      const readiness = getPaymentGatewayReadiness(paymentEnv);

      if (paymentMethod === 'cod') {
        const record = buildPaymentTransactionRecord({
          id: txId,
          orderId,
          buyerId: decoded.uid,
          paymentMethod: 'cod',
          amountPKR,
          currency,
          status: 'cod_pending',
          nowIso,
        });
        await paymentStore.save({
          id: txId,
          orderId,
          buyerId: decoded.uid,
          paymentMethod: 'cod',
          expectedAmountPKR: amountPKR,
          currency,
          status: 'cod_pending',
          processedCallbacks: [],
        });
        res.status(200).json({ ok: true, mode: 'cod', status: 'cod_pending', transactionRecord: record });
        return;
      }

      if (paymentMethod === 'buyer_wallet') {
        const record = buildPaymentTransactionRecord({
          id: txId,
          orderId,
          buyerId: decoded.uid,
          paymentMethod: 'buyer_wallet',
          amountPKR,
          currency,
          status: 'initiated',
          nowIso,
        });
        res.status(200).json({
          ok: true,
          mode: 'wallet',
          status: 'initiated',
          requiresCallable: 'createOrder',
          transactionRecord: record,
        });
        return;
      }

      if (paymentMethod === 'jazzcash') {
        const jc = readiness.jazzcash;
        const status = jc.gatewayReady ? 'initiated' : 'pending_verification';
        const record = buildPaymentTransactionRecord({
          id: txId,
          orderId,
          buyerId: decoded.uid,
          paymentMethod: 'jazzcash',
          amountPKR,
          currency: 'PKR',
          status,
          nowIso,
        });
        await paymentStore.save({
          id: txId,
          orderId,
          buyerId: decoded.uid,
          paymentMethod: 'jazzcash',
          expectedAmountPKR: amountPKR,
          currency: 'PKR',
          status,
          processedCallbacks: [],
        });
        if (!jc.gatewayReady) {
          res.status(200).json({
            ok: true,
            mode: 'manual_verification_required',
            status: 'pending_verification',
            missingEnvVars: jc.missingEnvVars,
            message: jc.notes,
            transactionRecord: record,
          });
          return;
        }
        const txnRefNo = `T${Date.now()}${orderId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8)}`.slice(0, 20);
        const rawPayload: Record<string, string> = {
          pp_Version: '1.1',
          pp_TxnType: 'MWALLET',
          pp_Language: 'EN',
          pp_MerchantID: String(paymentEnv.JAZZCASH_MERCHANT_ID || '').trim(),
          pp_Password: String(paymentEnv.JAZZCASH_PASSWORD || '').trim(),
          pp_TxnRefNo: txnRefNo,
          pp_Amount: String(amountPKR * 100),
          pp_TxnCurrency: 'PKR',
          pp_TxnDateTime: nowIso.replace(/[-:TZ.]/g, '').slice(0, 14),
          pp_BillReference: orderId.slice(0, 20),
          pp_Description: `AbbasiHub Order ${orderId}`.slice(0, 100),
          pp_ReturnURL: String(paymentEnv.JAZZCASH_RETURN_URL || '').trim(),
        };
        const secureHash = computeJazzCashSecureHash(
          rawPayload,
          String(paymentEnv.JAZZCASH_INTEGRITY_SALT || ''),
        );
        const { pp_Password: _redacted, ...safeSignedFields } = rawPayload;
        res.status(200).json({
          ok: true,
          mode: 'gateway_redirect',
          environment: jc.environment,
          checkoutUrl: String(paymentEnv.JAZZCASH_CHECKOUT_URL || '').trim(),
          signedPayload: { ...safeSignedFields, pp_SecureHash: secureHash },
          transactionRecord: record,
        });
        return;
      }

      if (paymentMethod === 'easypaisa') {
        const ep = readiness.easypaisa;
        const status = ep.gatewayReady ? 'initiated' : 'pending_verification';
        const record = buildPaymentTransactionRecord({
          id: txId,
          orderId,
          buyerId: decoded.uid,
          paymentMethod: 'easypaisa',
          amountPKR,
          currency: 'PKR',
          status,
          nowIso,
        });
        await paymentStore.save({
          id: txId,
          orderId,
          buyerId: decoded.uid,
          paymentMethod: 'easypaisa',
          expectedAmountPKR: amountPKR,
          currency: 'PKR',
          status,
          processedCallbacks: [],
        });
        if (!ep.gatewayReady) {
          res.status(200).json({
            ok: true,
            mode: 'manual_verification_required',
            status: 'pending_verification',
            missingEnvVars: ep.missingEnvVars,
            message: ep.notes,
            transactionRecord: record,
          });
          return;
        }
        const signedFields: Record<string, string> = {
          amount: String(amountPKR.toFixed(2)),
          orderRefNum: orderId,
          postBackURL: String(paymentEnv.EASYPAISA_RETURN_URL || '').trim(),
          storeId: String(paymentEnv.EASYPAISA_STORE_ID || '').trim(),
        };
        const signature = computeEasypaisaHash(
          signedFields,
          String(paymentEnv.EASYPAISA_HASH_KEY || ''),
        );
        res.status(200).json({
          ok: true,
          mode: 'gateway_redirect',
          environment: ep.environment,
          checkoutUrl: String(paymentEnv.EASYPAISA_CHECKOUT_URL || '').trim(),
          signedPayload: { ...signedFields, signature },
          transactionRecord: record,
        });
        return;
      }

      // Bank Transfer
      const record = buildPaymentTransactionRecord({
        id: txId,
        orderId,
        buyerId: decoded.uid,
        paymentMethod: 'bank',
        amountPKR,
        currency: 'PKR',
        status: 'pending_verification',
        nowIso,
      });
      await paymentStore.save({
        id: txId,
        orderId,
        buyerId: decoded.uid,
        paymentMethod: 'bank',
        expectedAmountPKR: amountPKR,
        currency: 'PKR',
        status: 'pending_verification',
        processedCallbacks: [],
      });
      res.status(200).json({
        ok: true,
        mode: 'manual_verification_required',
        status: 'pending_verification',
        missingEnvVars: readiness.bank.missingEnvVars,
        message: readiness.bank.notes,
        transactionRecord: record,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: 'PAYMENT_INIT_FAILED',
        message: err instanceof Error ? err.message : 'Unexpected payment initiation error.',
      });
    }
  });

  app.post('/api/payments/webhook/:provider', async (req, res) => {
    try {
      const provider = String(req.params.provider || '').trim().toLowerCase();
      if (provider !== 'jazzcash' && provider !== 'easypaisa' && provider !== 'bank') {
        res.status(400).json({ ok: false, error: 'UNSUPPORTED_PROVIDER', message: 'Unsupported payment webhook provider.' });
        return;
      }

      const payload = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      let orderId = '';
      let transactionRef = '';
      let responseCode = '';
      let paidAmountPKR = 0;
      let currency = 'PKR';

      if (provider === 'jazzcash') {
        const salt = String(paymentEnv.JAZZCASH_INTEGRITY_SALT || '').trim();
        if (!salt) {
          res.status(503).json({
            ok: false,
            error: 'GATEWAY_NOT_CONFIGURED',
            missingEnvVars: ['JAZZCASH_INTEGRITY_SALT'],
            message: 'JazzCash integrity salt is not configured on the server.',
          });
          return;
        }
        const verified = verifyJazzCashCallbackHash(
          payload as Record<string, string | number | undefined | null>,
          salt,
        );
        if (!verified) {
          res.status(401).json({ ok: false, error: 'INVALID_SIGNATURE', message: 'JazzCash SecureHash verification failed.' });
          return;
        }
        orderId = String(payload.pp_BillReference || payload.orderId || '').trim();
        transactionRef = String(payload.pp_TxnRefNo || payload.pp_RetreivalReferenceNo || '').trim();
        responseCode = String(payload.pp_ResponseCode || '').trim();
        // JazzCash transmits pp_Amount in paisas (1/100 PKR) unless explicit paidAmountPKR is passed in tests
        paidAmountPKR =
          payload.pp_Amount !== undefined ? Number(payload.pp_Amount) / 100 : Number(payload.amountPKR || 0);
        currency = String(payload.pp_TxnCurrency || 'PKR');
      } else if (provider === 'easypaisa') {
        const hashKey = String(paymentEnv.EASYPAISA_HASH_KEY || '').trim();
        if (!hashKey) {
          res.status(503).json({
            ok: false,
            error: 'GATEWAY_NOT_CONFIGURED',
            missingEnvVars: ['EASYPAISA_HASH_KEY'],
            message: 'Easypaisa hash key is not configured on the server.',
          });
          return;
        }
        const verified = verifyEasypaisaCallbackHash(
          payload as Record<string, string | number | undefined | null>,
          hashKey,
        );
        if (!verified) {
          res.status(401).json({ ok: false, error: 'INVALID_SIGNATURE', message: 'Easypaisa callback signature verification failed.' });
          return;
        }
        orderId = String(payload.orderRefNum || payload.orderId || '').trim();
        transactionRef = String(payload.transactionRefNumber || payload.txnRef || '').trim();
        responseCode = String(payload.responseCode || payload.status || '').trim();
        paidAmountPKR = Number(payload.amount || payload.paidAmountPKR || 0);
        currency = String(payload.currency || 'PKR');
      } else {
        const bankSecret = String(paymentEnv.BANK_TRANSFER_WEBHOOK_SECRET || '').trim();
        if (!bankSecret) {
          res.status(503).json({
            ok: false,
            error: 'GATEWAY_NOT_CONFIGURED',
            missingEnvVars: ['BANK_TRANSFER_WEBHOOK_SECRET'],
            message: 'Bank webhook signing secret is not configured on the server.',
          });
          return;
        }
        const rawBody =
          (req as express.Request & { rawBody?: string }).rawBody ?? JSON.stringify(payload);
        const sigHeader = String(
          req.headers['x-webhook-signature'] || req.headers['x-abbasihub-signature'] || '',
        );
        if (!verifyBankWebhookSignature(rawBody, sigHeader, bankSecret)) {
          res.status(401).json({ ok: false, error: 'INVALID_SIGNATURE', message: 'Bank webhook signature verification failed.' });
          return;
        }
        orderId = String(payload.orderId || '').trim();
        transactionRef = String(payload.transactionRef || payload.tid || '').trim();
        responseCode = String(payload.status || payload.responseCode || '').trim();
        paidAmountPKR = Number(payload.amountPKR || payload.amount || 0);
        currency = String(payload.currency || 'PKR');
      }

      if (!orderId) {
        res.status(400).json({ ok: false, error: 'MISSING_ORDER_REF', message: 'Order reference missing in callback.' });
        return;
      }

      const existing = await paymentStore.get(orderId);
      if (!existing) {
        res.status(404).json({ ok: false, error: 'TRANSACTION_NOT_FOUND', message: 'No initiated payment record matches this orderId.' });
        return;
      }

      const candidateCode = responseCode.trim().toUpperCase();
      const candidateKey = `${provider}_${transactionRef.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '') || 'UNKNOWN'}_${candidateCode || 'NONE'}`;
      const alreadyProcessed = Boolean(existing.processedCallbacks?.includes(candidateKey));

      const outcome = evaluateGatewayCallbackOutcome({
        provider,
        transactionRef,
        responseCode,
        paidAmountPKR,
        expectedAmountPKR: existing.expectedAmountPKR,
        currency,
        currentStatus: existing.status,
        alreadyProcessedCallback: alreadyProcessed,
      });

      if (!outcome.deduplicated) {
        const nextCallbacks = Array.from(new Set([...(existing.processedCallbacks || []), outcome.callbackKey]));
        await paymentStore.save({
          ...existing,
          status: outcome.nextStatus,
          gatewayReference: transactionRef || existing.gatewayReference,
          failureReason: outcome.nextStatus === 'failed' ? outcome.reason : undefined,
          processedCallbacks: nextCallbacks,
        });
      }

      res.status(200).json({
        ok: true,
        accepted: outcome.accepted,
        deduplicated: outcome.deduplicated,
        status: outcome.nextStatus,
        callbackKey: outcome.callbackKey,
        ...(outcome.reason ? { reason: outcome.reason } : {}),
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: 'WEBHOOK_ERROR',
        message: err instanceof Error ? err.message : 'Unexpected webhook error.',
      });
    }
  });

  app.post('/api/payments/verify', async (req, res) => {
    try {
      const authHeader = String(req.headers.authorization || '');
      const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
      if (!match || !match[1]) {
        res.status(401).json({ ok: false, error: 'UNAUTHORIZED', message: 'Sign-in token required.' });
        return;
      }
      const decoded = await verifyToken(match[1].trim()).catch(() => null);
      if (!decoded?.uid) {
        res.status(401).json({ ok: false, error: 'INVALID_TOKEN', message: 'Invalid Firebase ID token.' });
        return;
      }

      const body = req.body ?? {};
      const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
      if (!/^[a-zA-Z0-9_-]{3,128}$/.test(orderId)) {
        res.status(400).json({ ok: false, error: 'INVALID_ORDER_ID', message: 'Valid orderId required.' });
        return;
      }

      // Never trust client-submitted success/paid status assertions
      if (body.clientClaimPaid === true || String(body.status || '').toLowerCase() === 'paid') {
        res.status(400).json({
          ok: false,
          error: 'CLIENT_STATUS_UNTRUSTED',
          message: 'Online payment status cannot be marked paid by client assertions; server verification or admin approval is required.',
        });
        return;
      }

      const record = await paymentStore.get(orderId);
      if (!record) {
        res.status(404).json({ ok: false, error: 'TRANSACTION_NOT_FOUND', message: 'Payment record not found.' });
        return;
      }

      const isAdmin = await checkAuthorizedAdmin(decoded, match[1].trim());
      if (record.buyerId !== decoded.uid && !isAdmin) {
        res.status(403).json({ ok: false, error: 'FORBIDDEN', message: 'Access denied to this payment record.' });
        return;
      }

      res.status(200).json({
        ok: true,
        orderId: record.orderId,
        paymentMethod: record.paymentMethod,
        status: record.status,
        verifiedPaid: record.status === 'paid',
        gatewayReference: record.gatewayReference || null,
        failureReason: record.failureReason || null,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: 'VERIFY_ERROR',
        message: err instanceof Error ? err.message : 'Unexpected verification error.',
      });
    }
  });

  // In-memory cache + per-IP sliding window limiter for translated payment instructions
  const translationCache = new Map<string, string>();
  const translateRateHits = new Map<string, number[]>();
  const rateMax = options.rateLimitMaxRequests ?? 40;
  const rateWindowMs = options.rateLimitWindowMs ?? 60_000;
  const ALLOWED_TARGET_LANGS = new Set([
    'ur', 'sd', 'pa', 'ar', 'hi', 'fr', 'es', 'de', 'tr', 'zh-CN',
    'pt', 'ru', 'ja', 'ko', 'it', 'nl', 'id', 'ms', 'th', 'vi', 'bn', 'fa',
  ]);

  app.post('/api/translate', async (req, res) => {
    try {
      const clientIp = String(req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 64);
      const now = Date.now();
      const recentHits = (translateRateHits.get(clientIp) || []).filter((ts) => now - ts < rateWindowMs);
      if (recentHits.length >= rateMax) {
        res.status(429).json({ ok: false, error: 'RATE_LIMITED', message: 'Too many translation requests.' });
        return;
      }
      recentHits.push(now);
      if (translateRateHits.size > 1000) {
        const oldestIp = translateRateHits.keys().next().value;
        if (oldestIp) translateRateHits.delete(oldestIp);
      }
      translateRateHits.set(clientIp, recentHits);

      const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      const target = typeof req.body?.target === 'string' ? req.body.target.trim() : '';
      if (!rawText || rawText.length > 600) {
        res.status(400).json({ ok: false, error: 'INVALID_TEXT' });
        return;
      }
      if (!ALLOWED_TARGET_LANGS.has(target)) {
        res.status(400).json({ ok: false, error: 'UNSUPPORTED_TARGET' });
        return;
      }
      const cacheKey = `${target}::${rawText.toLowerCase()}`;
      const hit = translationCache.get(cacheKey);
      if (hit) {
        res.status(200).json({ ok: true, translated: hit, cached: true });
        return;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      try {
        const apiUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(rawText)}&langpair=en|${encodeURIComponent(target)}`;
        const upstream = await fetch(apiUrl, { signal: controller.signal });
        if (!upstream.ok) {
          res.status(200).json({ ok: false, translated: rawText });
          return;
        }
        const data = (await upstream.json().catch(() => null)) as {
          responseStatus?: number;
          responseData?: { translatedText?: string };
        } | null;
        const translated =
          typeof data?.responseData?.translatedText === 'string'
            ? data.responseData.translatedText.trim()
            : '';
        if (translated && Number(data?.responseStatus || 200) === 200) {
          if (translationCache.size > 500) {
            const firstKey = translationCache.keys().next().value;
            if (firstKey) translationCache.delete(firstKey);
          }
          translationCache.set(cacheKey, translated);
          res.status(200).json({ ok: true, translated });
          return;
        }
        res.status(200).json({ ok: false, translated: rawText });
      } finally {
        clearTimeout(timer);
      }
    } catch {
      res.status(200).json({ ok: false, translated: typeof req.body?.text === 'string' ? req.body.text : '' });
    }
  });

  app.post('/api/coupons/calculate', async (req, res) => {
    try {
      const authHeader = String(req.headers.authorization || '');
      const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
      if (!match || !match[1]) {
        res.status(401).json({ ok: false, error: 'UNAUTHORIZED', message: 'Sign-in token required to evaluate coupons.' });
        return;
      }
      const idToken = match[1].trim();
      const decoded = await verifyToken(idToken).catch(() => null);
      if (!decoded?.uid) {
        res.status(401).json({ ok: false, error: 'INVALID_TOKEN', message: 'Could not verify user session.' });
        return;
      }

      const body = req.body ?? {};
      const couponCode =
        typeof body.couponCode === 'string'
          ? body.couponCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '')
          : typeof body.code === 'string'
            ? body.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '')
            : '';
      const subtotal = Number(body.subtotal);

      if (!couponCode || couponCode.length < 2 || couponCode.length > 40) {
        res.status(400).json({ ok: false, error: 'INVALID_COUPON_CODE', message: 'Valid coupon code is required.' });
        return;
      }
      if (!Number.isFinite(subtotal) || subtotal < 0) {
        res.status(400).json({ ok: false, error: 'INVALID_SUBTOTAL', message: 'Subtotal must be a non-negative number.' });
        return;
      }

      const sellerSubtotals: Record<string, number> | undefined =
        body.sellerSubtotals && typeof body.sellerSubtotals === 'object' && !Array.isArray(body.sellerSubtotals)
          ? Object.entries(body.sellerSubtotals as Record<string, unknown>).reduce<Record<string, number>>(
              (acc, [k, v]) => {
                const n = Number(v);
                if (/^[a-zA-Z0-9_-]{1,128}$/.test(k) && Number.isFinite(n) && n >= 0) {
                  acc[k] = n;
                }
                return acc;
              },
              {},
            )
          : undefined;

      // Authoritative server lookup from Firestore coupons collection; ignores any client-submitted discount params.
      const coupon = await resolveCoupon(couponCode, idToken);
      const result = evaluateServerCoupon({
        coupon,
        subtotal,
        sellerSubtotals,
      });

      res.status(200).json({
        ok: true,
        couponCode,
        eligible: result.eligible,
        reason: result.reason,
        discountAmount: result.discountAmount,
        finalTotal: result.finalTotal,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: 'SERVER_ERROR',
        message: err instanceof Error ? err.message : 'Unexpected coupon calculation error.',
      });
    }
  });

  // =========================================================================
  // Sponsored Campaigns: Server-Side Authorized Submission & Review Actions
  // (Uses verifyIdToken only — no IAM needed; enforces strict state transitions)
  // =========================================================================
  app.post('/api/sponsored/prepare-submission', async (req, res) => {
    try {
      const authHeader = String(req.headers.authorization || '');
      const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
      if (!match || !match[1]) {
        res.status(401).json({ ok: false, error: 'UNAUTHORIZED', message: 'Sign-in token required.' });
        return;
      }

      const decoded = await verifyToken(match[1].trim()).catch(() => null);
      if (!decoded?.uid) {
        res.status(401).json({ ok: false, error: 'INVALID_TOKEN', message: 'Could not verify user session.' });
        return;
      }

      const body = req.body ?? {};
      const productId = typeof body.productId === 'string' ? body.productId.trim() : '';
      const durationDays = Number(body.durationDays);
      const paymentMethod = typeof body.paymentMethod === 'string' ? body.paymentMethod.trim() : '';
      const normalizedTxId = normalizeSponsoredTxId(body.transactionId);
      const proofStorageType =
        body.proofStorageType === 'private_subcollection'
          ? 'private_subcollection'
          : 'firebase_storage';

      if (!/^[a-zA-Z0-9_-]{2,128}$/.test(productId)) {
        res.status(400).json({ ok: false, error: 'INVALID_PRODUCT', message: 'Please select a valid product.' });
        return;
      }
      if (![7, 15, 30].includes(durationDays)) {
        res.status(400).json({ ok: false, error: 'INVALID_DURATION', message: 'Duration must be 7, 15, or 30 days.' });
        return;
      }
      if (!['easypaisa', 'jazzcash', 'bank'].includes(paymentMethod)) {
        res.status(400).json({ ok: false, error: 'INVALID_PAYMENT_METHOD', message: 'Choose Easypaisa, JazzCash, or Bank Transfer.' });
        return;
      }
      if (!/^[A-Z0-9][A-Z0-9\-_]{3,63}$/.test(normalizedTxId)) {
        res.status(400).json({
          ok: false,
          error: 'INVALID_TRANSACTION_ID',
          message: 'Transaction ID must be 4–64 alphanumeric characters (letters, digits, dashes, underscores).',
        });
        return;
      }

      const txLockId = `${paymentMethod}_${normalizedTxId.replace(/[^A-Z0-9\-_]/g, '')}`.slice(0, 120);
      const submittedAt = new Date().toISOString();
      const serverReceipt = signSponsoredReceipt({
        kind: 'submission',
        actorId: decoded.uid,
        productId,
        durationDays,
        paymentMethod,
        txLockId,
        proofStorageType,
        submittedAt,
      });

      res.status(200).json({
        ok: true,
        actorId: decoded.uid,
        normalizedTxId,
        txLockId,
        status: 'payment_submitted',
        submittedAt,
        serverReceipt,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: 'SERVER_ERROR',
        message: err instanceof Error ? err.message : 'Unexpected server error.',
      });
    }
  });

  app.post('/api/sponsored/authorize-review', async (req, res) => {
    try {
      const authHeader = String(req.headers.authorization || '');
      const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
      if (!match || !match[1]) {
        res.status(401).json({ ok: false, error: 'UNAUTHORIZED', message: 'Admin sign-in token required.' });
        return;
      }

      const decoded = await verifyToken(match[1].trim()).catch(() => null);
      if (!decoded?.uid) {
        res.status(401).json({ ok: false, error: 'INVALID_TOKEN', message: 'Invalid Firebase ID token.' });
        return;
      }

      const callerEmail = String(decoded.email || '').trim().toLowerCase();
      const isAuthorizedAdmin = await checkAuthorizedAdmin(decoded, match[1].trim());
      if (!isAuthorizedAdmin) {
        res.status(403).json({
          ok: false,
          error: 'FORBIDDEN',
          message: 'Access denied: Admin or Super Admin role required to manage sponsored campaigns.',
        });
        return;
      }

      const body = req.body ?? {};
      const campaignId = typeof body.campaignId === 'string' ? body.campaignId.trim() : '';
      const currentStatus = typeof body.currentStatus === 'string' ? body.currentStatus.trim() : '';
      const action = typeof body.action === 'string' ? body.action.trim() : '';
      const durationDays = Number(body.durationDays);
      const rejectionReason =
        typeof body.rejectionReason === 'string' ? body.rejectionReason.trim().slice(0, 500) : '';
      const hasProof = body.hasProof === true;
      const hasTxId = body.hasTxId === true;

      if (!/^[a-zA-Z0-9_-]{2,128}$/.test(campaignId)) {
        res.status(400).json({ ok: false, error: 'INVALID_CAMPAIGN', message: 'Valid campaign ID required.' });
        return;
      }
      if (![7, 15, 30].includes(durationDays)) {
        res.status(400).json({ ok: false, error: 'INVALID_DURATION', message: 'Invalid campaign duration.' });
        return;
      }

      const allowedTransitions: Record<string, string[]> = {
        under_review: ['payment_submitted'],
        approve: ['payment_submitted', 'under_review', 'approved'],
        reject: ['payment_submitted', 'under_review', 'approved', 'pending_payment'],
        cancel: ['pending_payment', 'payment_submitted', 'under_review', 'approved', 'active'],
        mark_expired: ['active', 'approved'],
        update_dates: ['approved', 'active', 'expired'],
      };

      const validFrom = allowedTransitions[action];
      if (!validFrom) {
        res.status(400).json({ ok: false, error: 'INVALID_ACTION', message: 'Unsupported campaign review action.' });
        return;
      }
      if (!validFrom.includes(currentStatus)) {
        res.status(400).json({
          ok: false,
          error: 'INVALID_TRANSITION',
          message: `Cannot perform "${action}" while campaign status is "${currentStatus}".`,
        });
        return;
      }

      const now = new Date();
      let nextStatus = currentStatus;
      let startDate: string | undefined;
      let expiresAt: string | undefined;
      let productSponsoredActive = false;

      if (action === 'under_review') {
        nextStatus = 'under_review';
      } else if (action === 'approve') {
        if (!hasProof || !hasTxId) {
          res.status(400).json({
            ok: false,
            error: 'MISSING_PAYMENT_PROOF',
            message: 'Both a payment screenshot and Transaction ID are required before approving.',
          });
          return;
        }
        const customStart = typeof body.startDate === 'string' && body.startDate.trim() ? new Date(body.startDate) : now;
        if (Number.isNaN(customStart.getTime())) {
          res.status(400).json({ ok: false, error: 'INVALID_START_DATE', message: 'Invalid start date.' });
          return;
        }
        const customEnd =
          typeof body.expiresAt === 'string' && body.expiresAt.trim()
            ? new Date(body.expiresAt)
            : new Date(customStart.getTime() + durationDays * 24 * 60 * 60 * 1000);
        if (Number.isNaN(customEnd.getTime()) || customEnd.getTime() <= customStart.getTime()) {
          res.status(400).json({ ok: false, error: 'INVALID_EXPIRY_DATE', message: 'Expiry date must be after start date.' });
          return;
        }
        startDate = customStart.toISOString();
        expiresAt = customEnd.toISOString();
        const isLiveNow = customStart.getTime() <= now.getTime() + 60_000 && customEnd.getTime() > now.getTime();
        nextStatus = isLiveNow ? 'active' : 'approved';
        productSponsoredActive = isLiveNow;
      } else if (action === 'reject') {
        if (rejectionReason.length < 5) {
          res.status(400).json({
            ok: false,
            error: 'REASON_REQUIRED',
            message: 'Please provide a clear rejection reason (at least 5 characters).',
          });
          return;
        }
        nextStatus = 'rejected';
        productSponsoredActive = false;
      } else if (action === 'cancel') {
        nextStatus = 'cancelled';
        productSponsoredActive = false;
      } else if (action === 'mark_expired') {
        nextStatus = 'expired';
        productSponsoredActive = false;
      } else if (action === 'update_dates') {
        const startObj = new Date(String(body.startDate || ''));
        const endObj = new Date(String(body.expiresAt || ''));
        if (
          Number.isNaN(startObj.getTime()) ||
          Number.isNaN(endObj.getTime()) ||
          endObj.getTime() <= startObj.getTime()
        ) {
          res.status(400).json({
            ok: false,
            error: 'INVALID_DATES',
            message: 'Both start and expiry dates must be valid, with expiry after start.',
          });
          return;
        }
        startDate = startObj.toISOString();
        expiresAt = endObj.toISOString();
        if (endObj.getTime() <= now.getTime()) {
          nextStatus = 'expired';
          productSponsoredActive = false;
        } else if (startObj.getTime() <= now.getTime()) {
          nextStatus = 'active';
          productSponsoredActive = true;
        } else {
          nextStatus = 'approved';
          productSponsoredActive = false;
        }
      }

      const reviewedAt = now.toISOString();
      const serverReceipt = signSponsoredReceipt({
        kind: 'review',
        campaignId,
        action,
        fromStatus: currentStatus,
        toStatus: nextStatus,
        startDate: startDate || null,
        expiresAt: expiresAt || null,
        reviewedById: decoded.uid,
        reviewedByEmail: callerEmail,
        reviewedAt,
      });

      res.status(200).json({
        ok: true,
        nextStatus,
        productSponsoredActive,
        startDate,
        expiresAt,
        rejectionReason: action === 'reject' ? rejectionReason : undefined,
        reviewedAt,
        reviewedById: decoded.uid,
        reviewedByEmail: callerEmail,
        serverReceipt,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: 'SERVER_ERROR',
        message: err instanceof Error ? err.message : 'Unexpected server error.',
      });
    }
  });

  // =========================================================================
  // Free-Tier External Image Hosting Proxy (Cloudinary / ImgBB)
  // Keeps API secrets strictly server-side; avoids Firebase Blaze billing
  // =========================================================================
  app.get('/api/media/status', (_req, res) => {
    res.status(200).json({
      ok: true,
      cloudinaryServerReady: Boolean(
        process.env.CLOUDINARY_CLOUD_NAME &&
          process.env.CLOUDINARY_API_KEY &&
          process.env.CLOUDINARY_API_SECRET,
      ),
      imgbbServerReady: Boolean(process.env.IMGBB_API_KEY),
    });
  });

  app.post('/api/media/upload', express.json({ limit: '8mb' }), async (req, res) => {
    try {
      const authHeader = String(req.headers.authorization || '');
      const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
      if (!match || !match[1]) {
        res.status(401).json({ ok: false, error: 'UNAUTHORIZED', message: 'Admin sign-in token required.' });
        return;
      }

      const decoded = await verifyToken(match[1].trim()).catch(() => null);
      if (!decoded?.uid) {
        res.status(401).json({ ok: false, error: 'INVALID_TOKEN', message: 'Could not verify Admin session.' });
        return;
      }
      const body = req.body ?? {};
      const provider = body.provider === 'cloudinary' ? 'cloudinary' : 'imgbb';
      const imageDataUrl = typeof body.imageDataUrl === 'string' ? body.imageDataUrl.trim() : '';
      const folder =
        typeof body.folder === 'string'
          ? body.folder.replace(/[^a-zA-Z0-9_\-/]/g, '').slice(0, 80) || 'abbasihub/banners'
          : 'abbasihub/banners';

      const isAuthorizedAdmin = await checkAuthorizedAdmin(decoded, match[1].trim());
      let isAuthorizedSeller = false;
      if (!isAuthorizedAdmin && folder === 'abbasihub/products') {
        const userResp = await fetch(firestoreDocUrl('users', decoded.uid), {
          method: 'GET',
          headers: { Authorization: `Bearer ${match[1].trim()}` },
        }).catch(() => null);
        if (userResp && userResp.ok) {
          const uDoc = (await userResp.json().catch(() => null)) as {
            fields?: {
              role?: { stringValue?: unknown };
              sellerStatus?: { stringValue?: unknown };
              isSeller?: { booleanValue?: unknown };
              accountStatus?: { stringValue?: unknown };
            };
          } | null;
          const uSellerStatus = String(uDoc?.fields?.sellerStatus?.stringValue || '');
          const uIsSeller = uDoc?.fields?.isSeller?.booleanValue === true;
          const uAccountStatus = String(uDoc?.fields?.accountStatus?.stringValue || 'active');
          isAuthorizedSeller =
            uAccountStatus !== 'blocked' &&
            uSellerStatus === 'approved' &&
            (uIsSeller || uSellerStatus === 'approved');
        }
      }
      if (!isAuthorizedAdmin && !isAuthorizedSeller) {
        res.status(403).json({
          ok: false,
          error: 'FORBIDDEN',
          message: 'Access denied: Admin or approved Seller role required to upload images.',
        });
        return;
      }

      const dataUrlMatch = /^data:image\/(jpeg|jpg|png|webp|gif);base64,([A-Za-z0-9+/=]+)$/.exec(
        imageDataUrl,
      );
      if (!dataUrlMatch) {
        res.status(400).json({
          ok: false,
          error: 'INVALID_IMAGE',
          message: 'Only JPG, PNG, WEBP, or GIF image uploads are accepted.',
        });
        return;
      }
      const base64Payload = dataUrlMatch[2];
      const approxBytes = Math.ceil((base64Payload.length * 3) / 4);
      if (approxBytes > 5 * 1024 * 1024) {
        res.status(413).json({
          ok: false,
          error: 'IMAGE_TOO_LARGE',
          message: 'Optimized image must be 5MB or smaller.',
        });
        return;
      }

      if (provider === 'cloudinary') {
        const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim() || '';
        const apiKey = process.env.CLOUDINARY_API_KEY?.trim() || '';
        const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim() || '';
        if (!cloudName || !apiKey || !apiSecret) {
          res.status(503).json({
            ok: false,
            error: 'CLOUDINARY_NOT_CONFIGURED',
            message:
              'Cloudinary server keys are not configured. Paste a permanent https:// Banner Image URL in the Desktop Banner Image URL field and click Save Changes.',
          });
          return;
        }
        const timestamp = String(Math.floor(Date.now() / 1000));
        const signatureBase = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
        const signature = crypto.createHash('sha1').update(signatureBase).digest('hex');

        const form = new URLSearchParams();
        form.set('file', imageDataUrl);
        form.set('api_key', apiKey);
        form.set('timestamp', timestamp);
        form.set('folder', folder);
        form.set('signature', signature);

        const upstream = await fetch(
          `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: form.toString(),
          },
        );
        const upstreamData = (await upstream.json().catch(() => ({}))) as {
          secure_url?: string;
          error?: { message?: string };
        };
        if (!upstream.ok || !upstreamData.secure_url) {
          res.status(502).json({
            ok: false,
            error: 'CLOUDINARY_UPLOAD_FAILED',
            message: upstreamData?.error?.message || 'Cloudinary rejected the uploaded image.',
          });
          return;
        }
        res.status(200).json({ ok: true, provider: 'cloudinary', url: upstreamData.secure_url });
        return;
      }

      // ImgBB upload
      const imgbbKey = process.env.IMGBB_API_KEY?.trim() || '';
      if (!imgbbKey) {
        res.status(503).json({
          ok: false,
          error: 'IMGBB_NOT_CONFIGURED',
          message:
            'External image hosting key (IMGBB_API_KEY) is not configured. Paste a permanent https:// Banner Image URL in the Desktop Banner Image URL field and click Save Changes.',
        });
        return;
      }
      const form = new URLSearchParams();
      form.set('key', imgbbKey);
      form.set('image', base64Payload);

      const upstream = await fetch('https://api.imgbb.com/1/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      });
      const upstreamData = (await upstream.json().catch(() => ({}))) as {
        success?: boolean;
        data?: { url?: string; display_url?: string };
        error?: { message?: string };
      };
      const finalUrl = upstreamData?.data?.url || upstreamData?.data?.display_url || '';
      if (!upstream.ok || !finalUrl.startsWith('https://')) {
        res.status(502).json({
          ok: false,
          error: 'IMGBB_UPLOAD_FAILED',
          message: upstreamData?.error?.message || 'ImgBB rejected the uploaded image.',
        });
        return;
      }
      res.status(200).json({ ok: true, provider: 'imgbb', url: finalUrl });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: 'UPLOAD_ERROR',
        message: err instanceof Error ? err.message : 'Unexpected upload error.',
      });
    }
  });

  // =========================================================================
  // NEW SELLER REQUEST EMAIL NOTIFICATION -> faiziabbas51214@gmail.com
  // =========================================================================
  app.post('/api/notifications/new-seller-request', async (req, res) => {
    try {
      const authHeader = String(req.headers.authorization || '');
      const match = /^Bearer\s+(.+)$/i.exec(authHeader);
      if (!match) {
        res.status(401).json({ ok: false, error: 'UNAUTHORIZED', message: 'Missing Bearer token.' });
        return;
      }

      const idToken = match[1].trim();
      const decoded = await verifyToken(idToken).catch(() => null);
      if (!decoded?.uid) {
        res.status(401).json({ ok: false, error: 'INVALID_TOKEN', message: 'Could not verify user session.' });
        return;
      }

      const body = req.body ?? {};
      const sellerEmail = String(decoded.email || body.sellerEmail || '').trim().toLowerCase().slice(0, 180);
      const sellerName = String(body.sellerName || sellerEmail || 'New Seller').trim().slice(0, 120);
      const storeName = String(body.storeName || '').trim().slice(0, 120);
      const source = String(body.source || 'signup').trim().slice(0, 40);

      if (!sellerEmail || !sellerEmail.includes('@')) {
        res.status(400).json({ ok: false, error: 'INVALID_EMAIL', message: 'Valid seller email is required.' });
        return;
      }

      const subject = 'New Seller Request';
      const nowIso = new Date().toISOString();
      const text = [
        'New Seller Request on ABBASIHUB',
        `Seller Name: ${sellerName}`,
        `Seller Email: ${sellerEmail}`,
        ...(storeName ? [`Store Name: ${storeName}`] : []),
        `User UID: ${decoded.uid}`,
        `Source: ${source}`,
        `Timestamp: ${nowIso}`,
      ].join('\n');

      const escapeHtml = (v: string) =>
        v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

      const html = `
        <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; padding: 24px;">
          <h2 style="margin: 0 0 12px; color: #0B1F3A;">New Seller Request</h2>
          <p style="margin: 0 0 16px; color: #475569; font-size: 14px;">A new seller has registered on ABBASIHUB and requires Admin review.</p>
          <table style="width: 100%; border-collapse: collapse; font-size: 13px; color: #0f172a;">
            <tr><td style="padding: 6px 0; color: #64748b;">Seller Name:</td><td style="padding: 6px 0; font-weight: bold;">${escapeHtml(sellerName)}</td></tr>
            <tr><td style="padding: 6px 0; color: #64748b;">Seller Email:</td><td style="padding: 6px 0; font-weight: bold;">${escapeHtml(sellerEmail)}</td></tr>
            ${storeName ? `<tr><td style="padding: 6px 0; color: #64748b;">Store Name:</td><td style="padding: 6px 0; font-weight: bold;">${escapeHtml(storeName)}</td></tr>` : ''}
            <tr><td style="padding: 6px 0; color: #64748b;">User UID:</td><td style="padding: 6px 0; font-family: monospace;">${escapeHtml(decoded.uid)}</td></tr>
            <tr><td style="padding: 6px 0; color: #64748b;">Source:</td><td style="padding: 6px 0;">${escapeHtml(source)}</td></tr>
            <tr><td style="padding: 6px 0; color: #64748b;">Submitted At:</td><td style="padding: 6px 0;">${escapeHtml(nowIso)}</td></tr>
          </table>
        </div>
      `;

      let delivered = false;
      let provider = 'none';

      if (options.sendAdminEmail) {
        const result = await options.sendAdminEmail({
          to: ADMIN_NOTIFICATION_EMAIL,
          subject,
          text,
          html,
        });
        delivered = result.delivered;
        provider = result.provider;
      } else {
        const dispatched = await dispatchServerEmail({
          to: ADMIN_NOTIFICATION_EMAIL,
          subject,
          text,
          html,
        }).catch(() => ({ configured: true, delivered: false, provider: 'none' }));
        delivered = dispatched.delivered;
        provider = dispatched.provider;
      }

      if (!delivered) {
        console.info(`[Admin Alert] ${subject} for ${sellerName} (${sellerEmail}) -> ${ADMIN_NOTIFICATION_EMAIL} (provider not configured)`);
      }

      res.status(200).json({
        ok: true,
        to: ADMIN_NOTIFICATION_EMAIL,
        subject,
        delivered,
        provider,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: 'NOTIFICATION_ERROR',
        message: err instanceof Error ? err.message : 'Failed to process seller notification.',
      });
    }
  });

  // Shared transactional email dispatcher (Resend API + SMTP/Nodemailer fallback)
  async function dispatchServerEmail(payload: {
    to: string;
    replyTo?: string;
    subject: string;
    text: string;
    html: string;
  }): Promise<{ configured: boolean; delivered: boolean; provider: string; id?: string }> {
    const resendKey = process.env.RESEND_API_KEY?.trim() || '';
    const smtpHost = process.env.SMTP_HOST?.trim() || '';
    const smtpUser = process.env.SMTP_USER?.trim() || '';
    const smtpPass = process.env.SMTP_PASS?.trim() || '';
    const smtpPort = Number(process.env.SMTP_PORT || 587);
    const hasSmtp = Boolean(smtpHost && smtpUser && smtpPass);
    const hasResend = Boolean(resendKey);

    if (!hasResend && !hasSmtp) {
      return { configured: false, delivered: false, provider: 'none' };
    }

    const fromEmail =
      process.env.SUPPORT_FROM_EMAIL?.trim() ||
      process.env.SMTP_FROM?.trim() ||
      smtpUser ||
      'ABBASIHUB Support <onboarding@resend.dev>';

    let lastError: unknown = null;

    if (hasResend) {
      try {
        const resendBody: Record<string, unknown> = {
          from: fromEmail,
          to: [payload.to],
          subject: payload.subject,
          text: payload.text,
          html: payload.html,
        };
        if (payload.replyTo) {
          resendBody.reply_to = payload.replyTo;
        }
        const emailResp = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${resendKey}`,
          },
          body: JSON.stringify(resendBody),
        });
        if (emailResp.ok) {
          const respJson = (await emailResp.json().catch(() => ({}))) as { id?: string };
          return {
            configured: true,
            delivered: true,
            provider: 'resend',
            id: typeof respJson?.id === 'string' ? respJson.id : undefined,
          };
        }
        lastError = new Error(`Resend API responded with HTTP ${emailResp.status}`);
      } catch (err) {
        lastError = err;
      }
    }

    if (hasSmtp) {
      try {
        const transporter = nodemailer.createTransport({
          host: smtpHost,
          port: Number.isFinite(smtpPort) ? smtpPort : 587,
          secure: smtpPort === 465,
          auth: { user: smtpUser, pass: smtpPass },
        });
        const info = await transporter.sendMail({
          from: fromEmail,
          to: payload.to,
          ...(payload.replyTo ? { replyTo: payload.replyTo } : {}),
          subject: payload.subject,
          text: payload.text,
          html: payload.html,
        });
        return {
          configured: true,
          delivered: true,
          provider: 'smtp',
          id: typeof info?.messageId === 'string' ? info.messageId : undefined,
        };
      } catch (err) {
        lastError = err;
      }
    }

    if (lastError) {
      console.error('[Email Dispatch Error]', lastError instanceof Error ? lastError.message : String(lastError));
    }
    return { configured: true, delivered: false, provider: 'none' };
  }

  // =========================================================================
  // PUBLIC CUSTOMER SUPPORT CONTACT FORM -> abbaskaghulam04@gmail.com
  // No login required. Strict validation, spam protection & real delivery.
  // =========================================================================
  const supportRateHits = new Map<string, number[]>();
  const supportRateMax = options.supportRateLimitMax ?? 5;
  const supportRateWindowMs = options.supportRateLimitWindowMs ?? 15 * 60 * 1000;
  const STRICT_EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
  const hasCrlf = (value: string) => /[\r\n]/.test(value);
  const escapeSupportHtml = (value: string) =>
    value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  app.post('/api/support/contact', async (req, res) => {
    try {
      const clientIp = String(req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 64);
      const now = Date.now();
      const recentHits = (supportRateHits.get(clientIp) || []).filter(
        (ts) => now - ts < supportRateWindowMs,
      );
      if (recentHits.length >= supportRateMax) {
        res.status(429).json({
          ok: false,
          error: 'RATE_LIMITED',
          message: 'Too many support messages sent recently. Please wait a few minutes and try again.',
        });
        return;
      }
      recentHits.push(now);
      if (supportRateHits.size > 1000) {
        const oldestIp = supportRateHits.keys().next().value;
        if (oldestIp) supportRateHits.delete(oldestIp);
      }
      supportRateHits.set(clientIp, recentHits);

      const body = req.body ?? {};
      const honeypot = typeof body.website === 'string' ? body.website.trim() : '';
      if (honeypot.length > 0) {
        res.status(400).json({
          ok: false,
          error: 'SPAM_DETECTED',
          message: 'Submission rejected by spam protection.',
        });
        return;
      }

      if (body.formStartedAt !== undefined && body.formStartedAt !== null && body.formStartedAt !== '') {
        const startedAt = Number(body.formStartedAt);
        if (Number.isFinite(startedAt) && startedAt > 0 && now - startedAt < 1200) {
          res.status(400).json({
            ok: false,
            error: 'SUBMITTED_TOO_FAST',
            message: 'Please take a moment to complete the form before submitting.',
          });
          return;
        }
      }

      const rawName = typeof body.name === 'string' ? body.name.trim() : '';
      const rawEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const rawSubject = typeof body.subject === 'string' ? body.subject.trim() : '';
      const rawMessage = typeof body.message === 'string' ? body.message.trim() : '';

      if (!rawName || rawName.length < 2 || rawName.length > 100 || hasCrlf(rawName)) {
        res.status(400).json({
          ok: false,
          error: 'INVALID_NAME',
          message: 'Please enter your full name (2 to 100 characters).',
        });
        return;
      }
      if (!rawEmail || rawEmail.length > 180 || hasCrlf(rawEmail) || !STRICT_EMAIL_RE.test(rawEmail)) {
        res.status(400).json({
          ok: false,
          error: 'INVALID_EMAIL',
          message: 'Please enter a valid email address so we can reply to you.',
        });
        return;
      }
      if (!rawSubject || rawSubject.length < 3 || rawSubject.length > 150 || hasCrlf(rawSubject)) {
        res.status(400).json({
          ok: false,
          error: 'INVALID_SUBJECT',
          message: 'Please enter a subject (3 to 150 characters).',
        });
        return;
      }
      if (!rawMessage || rawMessage.length < 10 || rawMessage.length > 3000) {
        res.status(400).json({
          ok: false,
          error: 'INVALID_MESSAGE',
          message: 'Please enter a message (10 to 3000 characters).',
        });
        return;
      }

      const toEmailRaw = process.env.SUPPORT_EMAIL_TO?.trim() || DEFAULT_SUPPORT_EMAIL;
      const toEmail = STRICT_EMAIL_RE.test(toEmailRaw) ? toEmailRaw : DEFAULT_SUPPORT_EMAIL;
      const referenceId = `SUP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const submittedAt = new Date().toISOString();
      const emailSubject = `[ABBASIHUB Support #${referenceId}] ${rawSubject}`;

      const text = [
        'New Customer Support Message — ABBASIHUB',
        `Reference ID: ${referenceId}`,
        `Customer Name: ${rawName}`,
        `Customer Email: ${rawEmail}`,
        `Subject: ${rawSubject}`,
        `Submitted At: ${submittedAt}`,
        '',
        'Message:',
        rawMessage,
      ].join('\n');

      const html = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
          <div style="background: #0B1F3A; color: #ffffff; padding: 18px 24px;">
            <h2 style="margin: 0; font-size: 18px;">ABBASIHUB Customer Support Message</h2>
            <p style="margin: 4px 0 0; font-size: 12px; color: #cbd5e1;">Reference: ${escapeSupportHtml(referenceId)}</p>
          </div>
          <div style="padding: 24px; color: #0f172a;">
            <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 18px;">
              <tr><td style="padding: 6px 0; color: #64748b; width: 130px;">Customer Name:</td><td style="padding: 6px 0; font-weight: bold;">${escapeSupportHtml(rawName)}</td></tr>
              <tr><td style="padding: 6px 0; color: #64748b;">Customer Email:</td><td style="padding: 6px 0;"><a href="mailto:${escapeSupportHtml(rawEmail)}" style="color: #0B5ED7; font-weight: bold;">${escapeSupportHtml(rawEmail)}</a></td></tr>
              <tr><td style="padding: 6px 0; color: #64748b;">Subject:</td><td style="padding: 6px 0; font-weight: bold;">${escapeSupportHtml(rawSubject)}</td></tr>
              <tr><td style="padding: 6px 0; color: #64748b;">Submitted At:</td><td style="padding: 6px 0;">${escapeSupportHtml(submittedAt)}</td></tr>
            </table>
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px;">
              <div style="font-size: 11px; font-weight: bold; text-transform: uppercase; color: #64748b; margin-bottom: 8px;">Message</div>
              <div style="font-size: 14px; line-height: 1.6; white-space: pre-wrap;">${escapeSupportHtml(rawMessage)}</div>
            </div>
            <p style="margin: 16px 0 0; font-size: 12px; color: #64748b;">Reply directly to this email to respond to ${escapeSupportHtml(rawName)} (${escapeSupportHtml(rawEmail)}).</p>
          </div>
        </div>
      `;

      let configured = true;
      let delivered = false;
      let provider = 'none';
      let providerId: string | undefined;

      if (options.sendSupportEmail) {
        const result = await options.sendSupportEmail({
          to: toEmail,
          replyTo: rawEmail,
          subject: emailSubject,
          text,
          html,
        });
        delivered = result.delivered;
        provider = result.provider;
        providerId = result.id;
      } else {
        const result = await dispatchServerEmail({
          to: toEmail,
          replyTo: rawEmail,
          subject: emailSubject,
          text,
          html,
        });
        configured = result.configured;
        delivered = result.delivered;
        provider = result.provider;
        providerId = result.id;
      }

      if (!configured) {
        res.status(503).json({
          ok: false,
          error: 'EMAIL_NOT_CONFIGURED',
          message: `Email delivery service is not configured yet. Please email ${toEmail} directly or contact us on WhatsApp.`,
        });
        return;
      }

      if (!delivered) {
        res.status(502).json({
          ok: false,
          error: 'EMAIL_DELIVERY_FAILED',
          message: `We could not send your message right now. Please try again or email ${toEmail} directly.`,
        });
        return;
      }

      res.status(200).json({
        ok: true,
        delivered: true,
        provider,
        referenceId,
        ...(providerId ? { messageId: providerId } : {}),
        message: 'Your message has been sent to ABBASIHUB Customer Support. We will reply to your email shortly.',
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: 'EMAIL_DELIVERY_FAILED',
        message: `We could not send your message right now. Please email ${DEFAULT_SUPPORT_EMAIL} directly.`,
      });
    }
  });

  return app;
}

export async function startServer() {
  const app = createExpressApp();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: !disableHmr,
        ...(disableHmr ? { ws: false } : {}),
      },
      appType: 'spa',
    });
    if (disableHmr) {
      // Vite 8 still calls transport.connect() inside /@vite/client even when hmr/ws are false.
      app.get('/@vite/client', async (_req, res, next) => {
        try {
          const transformed = await vite.transformRequest('/@vite/client');
          if (!transformed?.code) {
            next();
            return;
          }
          const patched = transformed.code
            .replace(
              'transport.connect(createHMRHandler(handleMessage));',
              '/* HMR WebSocket disabled via DISABLE_HMR=true */',
            )
            .replace(
              'else throw new SendBeforeConnectError("send was called before connect");',
              'else return;',
            )
            .replace(
              'else throw new SendBeforeConnectError("invoke was called before connect");',
              'else return;',
            );
          res.status(200).type('application/javascript').send(patched);
        } catch {
          next();
        }
      });
    }
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(import.meta.dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ABBASIHUB server running on http://0.0.0.0:${PORT}`);
  });
}

const isDirectExecution = Boolean(
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url),
);

if (isDirectExecution && process.env.ABBASI_NO_AUTOSTART !== '1' && process.env.NODE_ENV !== 'test') {
  void startServer();
}
