import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const FIREBASE_PROJECT_ID = 'abbaishub';
const SUPER_ADMIN_EMAILS = [
  'aicomfaizi@gmail.com',
  'faiziabbas51214@gmail.com',
];
const PORT = Number(process.env.PORT) || 3000;
const SPONSORED_SIGNING_SECRET =
  process.env.SPONSORED_SIGNING_SECRET || crypto.randomBytes(32).toString('hex');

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

/**
 * Always reads fresh from Firestore (never cached or from localStorage).
 * Grants access when users/{uid}.role === 'super_admin', roles includes 'super_admin', or isSuperAdmin === true.
 */
async function isSuperAdminInFirestore(
  uid: string,
  idToken: string,
): Promise<{ ok: boolean; role?: string; status?: number }> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
    return { ok: false };
  }
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_PROJECT_ID)}/databases/(default)/documents/users/${encodeURIComponent(uid)}`;
  const resp = await fetch(url, {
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
  decoded: { uid: string; email?: unknown; super_admin?: unknown; admin?: unknown },
  idToken: string,
): Promise<boolean> {
  const callerEmail = String(decoded.email || '').trim().toLowerCase();
  if (SUPER_ADMIN_EMAILS.includes(callerEmail)) {
    return true;
  }
  if (decoded.super_admin === true || decoded.admin === true) {
    return true;
  }
  const userCheck = await isSuperAdminInFirestore(decoded.uid, idToken).catch(() => ({ ok: false }));
  if (userCheck.ok) {
    return true;
  }
  const adminUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_PROJECT_ID)}/databases/(default)/documents/admins/${encodeURIComponent(decoded.uid)}`;
  const adminResp = await fetch(adminUrl, {
    method: 'GET',
    headers: { Authorization: `Bearer ${idToken}` },
  }).catch(() => null);
  if (!adminResp || !adminResp.ok) {
    return false;
  }
  const adminDoc = (await adminResp.json().catch(() => null)) as {
    fields?: { active?: { booleanValue?: unknown } };
  } | null;
  return adminDoc?.fields?.active?.booleanValue !== false;
}

async function startServer() {
  const app = express();
  const defaultJsonParser = express.json({ limit: '100kb' });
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
      const adminAuth = getAdminAuth();

      let decoded;
      try {
        decoded = await adminAuth.verifyIdToken(idToken);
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

      const roleCheck = await isSuperAdminInFirestore(decoded.uid, idToken);
      if (!roleCheck.ok) {
        res.status(403).json({
          ok: false,
          error: 'FORBIDDEN',
          message:
            roleCheck.status && roleCheck.status !== 200
              ? `Could not verify Super Admin role in Firestore users/${decoded.uid} (HTTP ${roleCheck.status}).`
              : `Access denied: users/${decoded.uid} role must be "super_admin".`,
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
        await adminAuth.deleteUser(targetUid);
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
      stripeWebhookReady: Boolean(process.env.STRIPE_WEBHOOK_SECRET),
      paypalWebhookReady: Boolean(process.env.PAYPAL_WEBHOOK_ID),
      note: 'Configure server-side webhook signing secrets as environment variables before enabling automated live payment capture or refunds.',
    });
  });

  // In-memory cache for translated payment instructions (no API key needed)
  const translationCache = new Map<string, string>();
  const ALLOWED_TARGET_LANGS = new Set([
    'ur', 'sd', 'pa', 'ar', 'hi', 'fr', 'es', 'de', 'tr', 'zh-CN',
    'pt', 'ru', 'ja', 'ko', 'it', 'nl', 'id', 'ms', 'th', 'vi', 'bn', 'fa',
  ]);

  app.post('/api/translate', async (req, res) => {
    try {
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

  app.post('/api/coupons/calculate', (req, res) => {
    const body = req.body ?? {};
    const subtotal = Number(body.subtotal);
    const discountType = body.discountType === 'fixed' ? 'fixed' : 'percentage';
    const discountValue = Number(body.discountValue);
    const minOrderAmount = Number(body.minOrderAmount || 0);
    const maxDiscount =
      body.maxDiscount !== undefined && body.maxDiscount !== null && body.maxDiscount !== ''
        ? Number(body.maxDiscount)
        : undefined;
    const isActive = body.active !== false;
    const expiresAt = typeof body.expiresAt === 'string' ? body.expiresAt.trim() : '';

    if (!Number.isFinite(subtotal) || subtotal < 0) {
      res.status(400).json({ ok: false, error: 'INVALID_SUBTOTAL', message: 'Subtotal must be a non-negative number.' });
      return;
    }
    if (!Number.isFinite(discountValue) || discountValue <= 0) {
      res.status(400).json({ ok: false, error: 'INVALID_DISCOUNT', message: 'Discount value must be greater than zero.' });
      return;
    }
    if (!isActive) {
      res.status(200).json({ ok: true, eligible: false, reason: 'Coupon is inactive.', discountAmount: 0, finalTotal: subtotal });
      return;
    }
    if (expiresAt) {
      const expiryMs = Date.parse(expiresAt);
      if (Number.isFinite(expiryMs) && expiryMs < Date.now()) {
        res.status(200).json({ ok: true, eligible: false, reason: 'Coupon has expired.', discountAmount: 0, finalTotal: subtotal });
        return;
      }
    }
    if (Number.isFinite(minOrderAmount) && subtotal < minOrderAmount) {
      res.status(200).json({
        ok: true,
        eligible: false,
        reason: `Minimum order amount of ${minOrderAmount} required.`,
        discountAmount: 0,
        finalTotal: subtotal,
      });
      return;
    }

    let rawDiscount =
      discountType === 'percentage'
        ? (subtotal * Math.min(100, discountValue)) / 100
        : discountValue;
    if (maxDiscount !== undefined && Number.isFinite(maxDiscount) && maxDiscount > 0) {
      rawDiscount = Math.min(rawDiscount, maxDiscount);
    }
    const discountAmount = Math.round(Math.max(0, Math.min(subtotal, rawDiscount)));
    const finalTotal = Math.round(Math.max(0, subtotal - discountAmount));

    res.status(200).json({
      ok: true,
      eligible: true,
      discountAmount,
      finalTotal,
    });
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

      const decoded = await getAdminAuth().verifyIdToken(match[1].trim()).catch(() => null);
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

      const decoded = await getAdminAuth().verifyIdToken(match[1].trim()).catch(() => null);
      if (!decoded?.uid) {
        res.status(401).json({ ok: false, error: 'INVALID_TOKEN', message: 'Invalid Firebase ID token.' });
        return;
      }

      const callerEmail = String(decoded.email || '').trim().toLowerCase();
      const isAuthorizedAdmin = await isAuthorizedAdminForServerAction(decoded, match[1].trim());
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

      const decoded = await getAdminAuth().verifyIdToken(match[1].trim()).catch(() => null);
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

      const isAuthorizedAdmin = await isAuthorizedAdminForServerAction(decoded, match[1].trim());
      let isAuthorizedSeller = false;
      if (!isAuthorizedAdmin && folder === 'abbasihub/products') {
        const userUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_PROJECT_ID)}/databases/(default)/documents/users/${encodeURIComponent(decoded.uid)}`;
        const userResp = await fetch(userUrl, {
          method: 'GET',
          headers: { Authorization: `Bearer ${match[1].trim()}` },
        }).catch(() => null);
        if (userResp && userResp.ok) {
          const uDoc = (await userResp.json().catch(() => null)) as {
            fields?: {
              role?: { stringValue?: unknown };
              sellerStatus?: { stringValue?: unknown };
              isSeller?: { booleanValue?: unknown };
            };
          } | null;
          const uRole = String(uDoc?.fields?.role?.stringValue || '');
          const uSellerStatus = String(uDoc?.fields?.sellerStatus?.stringValue || '');
          const uIsSeller = uDoc?.fields?.isSeller?.booleanValue === true;
          isAuthorizedSeller =
            uIsSeller ||
            uSellerStatus === 'approved' ||
            uRole === 'seller' ||
            uRole === 'approved_seller';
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

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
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

void startServer();
