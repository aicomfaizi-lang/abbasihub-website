import { onCall, onRequest, HttpsError } from 'firebase-functions/v2/https';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import {
  adminAuth,
  adminDb,
  AdminRoleKey,
  cleanText,
  isValidId,
  requireAdmin,
  requireAuth,
  requireSuperAdmin,
  VALID_ADMIN_ROLES,
  writeActivityLog,
} from './auth';
import {
  ALLOWED_PAYMENT_METHODS,
  buildServerLedgerEntry,
  canTransitionStatus,
  computeInitialPaymentState,
  computeSellerEarningReversal,
  computeSellerSubOrderFinancials,
  computeServerShipping,
  evaluateServerCoupon,
  isValidManualTopupAmount,
  isValidSellerPayoutAmount,
  normalizeTxLockId,
  ORDER_STATUS_TRANSITIONS,
  PAYOUT_TRANSITIONS,
  PaymentMethod,
  resolveCommissionRate,
  SELLER_FULFILLMENT_TRANSITIONS,
  ShippingZoneRule,
  validateRefundAmount,
} from './financialMath';
import {
  buildPaymentTransactionRecord,
  computeEasypaisaHash,
  computeJazzCashSecureHash,
  evaluateGatewayCallbackOutcome,
  GatewayTransactionStatus,
  getPaymentGatewayReadiness,
  verifyBankWebhookSignature,
  verifyEasypaisaCallbackHash,
  verifyJazzCashCallbackHash,
} from './paymentGateways';

function sanitizeKey(raw: unknown, fallbackPrefix: string): string {
  if (typeof raw === 'string' && /^[a-zA-Z0-9_-]{8,96}$/.test(raw.trim())) {
    return raw.trim();
  }
  return `${fallbackPrefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function sanitizeImageOrDataUrl(raw: unknown, maxLen = 450000): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > maxLen) return '';
  if (trimmed.startsWith('https://') || /^data:image\/(jpeg|jpg|png|webp|gif);base64,/.test(trimmed)) {
    return trimmed;
  }
  return '';
}

// =========================================================================
// 1. Trusted Order Creation (Server Pricing, Zones, Coupons, Buyer Wallet Debit & Escrow)
// =========================================================================
export const createOrder = onCall({ maxInstances: 20 }, async (request) => {
  const { uid, email } = requireAuth(request);
  const data = (request.data || {}) as Record<string, unknown>;

  const buyerName = cleanText(data.buyerName, 120);
  const rawBuyerPhone = cleanText(data.buyerPhone, 32);
  const shippingAddress = cleanText(data.shippingAddress, 300);
  const city = cleanText(data.city, 80);
  const country = cleanText(data.country || 'Pakistan', 60) || 'Pakistan';
  const postalCode = cleanText(data.postalCode || '', 20);
  const currency = cleanText(data.currency || 'PKR', 8) || 'PKR';
  const easyReturn = typeof data.easyReturn === 'boolean' ? data.easyReturn : true;
  const paymentMethod = String(data.paymentMethod || '') as PaymentMethod;
  const couponCode = cleanText(data.couponCode || '', 40).toUpperCase();
  const tid = cleanText(data.tid || data.paymentTid || '', 128);
  const paymentScreenshotUrl = sanitizeImageOrDataUrl(
    data.paymentScreenshotUrl || data.screenshotUrl,
    450000,
  );
  const idempotencyKey = sanitizeKey(data.idempotencyKey, 'ord');

  if (!buyerName || !rawBuyerPhone || !shippingAddress || !city) {
    throw new HttpsError('invalid-argument', 'Required shipping fields are missing.');
  }
  const syntheticUs555Re =
    /^(?:\+?1[\s\-.()]*)?(?:\(?555\)?[\s\-.()]*\d{3}[\s\-.()]*\d{4}|(?:\(\d{3}\)|\d{3})[\s\-.()]*555[\s\-.()]*\d{4})$/;
  if (syntheticUs555Re.test(rawBuyerPhone)) {
    throw new HttpsError('invalid-argument', 'Please provide a real phone number instead of a placeholder.');
  }
  const compactPhone = rawBuyerPhone.replace(/[\s\-()]/g, '');
  let buyerPhone = '';
  if (/^\+92/.test(compactPhone) || /^0092/.test(compactPhone) || /^03\d{9}$/.test(compactPhone)) {
    const pkNormalized = compactPhone.startsWith('0092')
      ? `+92${compactPhone.slice(4)}`
      : compactPhone.startsWith('+92')
        ? compactPhone
        : `+92${compactPhone.slice(1)}`;
    if (!/^\+923\d{9}$/.test(pkNormalized)) {
      throw new HttpsError(
        'invalid-argument',
        'Please provide a valid Pakistani mobile number (10 digits starting with 3, e.g. +923161234567).',
      );
    }
    buyerPhone = pkNormalized;
  } else {
    const normalizedCountry = country.trim().toLowerCase();
    const isPakistanOrder = !normalizedCountry || normalizedCountry === 'pk' || normalizedCountry === 'pakistan';
    if (isPakistanOrder && !compactPhone.startsWith('+')) {
      throw new HttpsError(
        'invalid-argument',
        'Please provide a valid Pakistani mobile number (10 digits starting with 3, e.g. +923161234567).',
      );
    }
    const intlNormalized = compactPhone.startsWith('00')
      ? `+${compactPhone.slice(2)}`
      : compactPhone.startsWith('+')
        ? compactPhone
        : `+${compactPhone}`;
    if (!/^\+[1-9]\d{6,14}$/.test(intlNormalized)) {
      throw new HttpsError('invalid-argument', 'Please provide a valid international phone number.');
    }
    buyerPhone = intlNormalized;
  }
  if (!ALLOWED_PAYMENT_METHODS.includes(paymentMethod)) {
    throw new HttpsError('invalid-argument', 'Invalid payment method.');
  }
  if (['jazzcash', 'easypaisa', 'bank'].includes(paymentMethod) && (!tid || !paymentScreenshotUrl)) {
    throw new HttpsError(
      'invalid-argument',
      'Transaction ID (TID) and payment screenshot are required for manual transfer orders.',
    );
  }

  const rawItems = Array.isArray(data.items) ? data.items : [];
  if (rawItems.length === 0 || rawItems.length > 50) {
    throw new HttpsError('invalid-argument', 'Order must contain between 1 and 50 items.');
  }

  // Merge duplicate productIds and validate integer quantities
  const requestedQtyMap = new Map<string, { quantity: number; variant?: string }>();
  for (const item of rawItems) {
    if (!item || typeof item !== 'object') {
      throw new HttpsError('invalid-argument', 'Invalid order item.');
    }
    const obj = item as Record<string, unknown>;
    const productId = String(obj.productId || obj.id || '');
    const qty = Math.floor(Number(obj.quantity));
    if (!isValidId(productId) || !Number.isFinite(qty) || qty < 1 || qty > 100) {
      throw new HttpsError('invalid-argument', 'Invalid productId or quantity in order.');
    }
    const prev = requestedQtyMap.get(productId);
    requestedQtyMap.set(productId, {
      quantity: (prev?.quantity || 0) + qty,
      variant: cleanText(obj.variant || prev?.variant || '', 80) || undefined,
    });
  }

  const isManualOrderPayment = ['jazzcash', 'easypaisa', 'bank'].includes(paymentMethod);
  const manualTidLockId = isManualOrderPayment ? normalizeTxLockId(paymentMethod, tid) : '';
  if (isManualOrderPayment && !manualTidLockId) {
    throw new HttpsError(
      'invalid-argument',
      'A valid Transaction ID (TID) is required for manual transfer orders.',
    );
  }
  const manualTidLockRef = manualTidLockId
    ? adminDb.doc(`paymentTxLocks/${manualTidLockId}`)
    : null;

  const lockRef = adminDb.doc(`orderIdempotency/${uid}_${idempotencyKey}`);

  // Pre-fetch active shippingZones (read inside transaction keeps consistency with config)
  const shippingZonesQuery = adminDb.collection('shippingZones').where('active', '==', true);

  const result = await adminDb.runTransaction(async (tx) => {
    const existingLock = await tx.get(lockRef);
    if (existingLock.exists) {
      const existingOrderId = String(existingLock.data()?.orderId || '');
      if (existingOrderId) {
        const existingOrderSnap = await tx.get(adminDb.doc(`orders/${existingOrderId}`));
        if (existingOrderSnap.exists) {
          return {
            order: existingOrderSnap.data(),
            deduplicated: true,
          };
        }
      }
    }

    if (manualTidLockRef) {
      const existingTidLock = await tx.get(manualTidLockRef);
      if (existingTidLock.exists) {
        throw new HttpsError(
          'already-exists',
          'This Transaction ID (TID) has already been used for another order.',
        );
      }
    }

    const [configSnap, zonesSnap, buyerUserSnap] = await Promise.all([
      tx.get(adminDb.doc('config/marketplace')),
      tx.get(shippingZonesQuery),
      tx.get(adminDb.doc(`users/${uid}`)),
    ]);

    // Check caller isn't blocked or deleted
    if (buyerUserSnap.exists && buyerUserSnap.data()?.accountStatus === 'blocked') {
      throw new HttpsError('permission-denied', 'This account is blocked from placing orders.');
    }

    const configData = configSnap.exists ? configSnap.data() || {} : {};
    const defaultCommRate = Number(configData.defaultCommissionRate ?? 10);
    const categoryRates =
      configData.categoryCommissionRates && typeof configData.categoryCommissionRates === 'object'
        ? (configData.categoryCommissionRates as Record<string, unknown>)
        : {};
    const freeShippingThreshold = Math.max(0, Number(configData.freeShippingThreshold ?? 10000));
    const defaultDeliveryCharge = Math.max(0, Number(configData.defaultDeliveryCharge ?? 0));
    const shippingZones = zonesSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as ShippingZoneRule);

    const productIds = Array.from(requestedQtyMap.keys());
    const productSnaps = await Promise.all(
      productIds.map((pid) => tx.get(adminDb.doc(`products/${pid}`))),
    );

    const verifiedItems: Array<Record<string, unknown>> = [];
    const sellerIds = new Set<string>();
    const stockUpdates: Array<{ ref: FirebaseFirestore.DocumentReference; nextStock: number }> = [];

    for (let i = 0; i < productIds.length; i++) {
      const pid = productIds[i];
      const snap = productSnaps[i];
      const reqItem = requestedQtyMap.get(pid)!;

      if (!snap.exists) {
        throw new HttpsError('not-found', `Product ${pid} does not exist.`);
      }
      const p = snap.data() || {};
      if (
        p.status !== 'active' ||
        p.moderationStatus === 'rejected' ||
        p.moderationStatus === 'suspended'
      ) {
        throw new HttpsError('failed-precondition', `Product "${p.title || pid}" is unavailable.`);
      }
      const unitPrice = Number(p.price);
      const currentStock = Number(p.stock);
      if (!Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice > 50000000) {
        throw new HttpsError('failed-precondition', `Invalid server price for "${p.title || pid}".`);
      }
      if (!Number.isFinite(currentStock) || currentStock < reqItem.quantity) {
        throw new HttpsError(
          'failed-precondition',
          `Insufficient stock for "${p.title || pid}". Available: ${Math.max(0, Math.floor(currentStock))}.`,
        );
      }

      const sellerId = String(p.sellerId || '');
      if (!isValidId(sellerId)) {
        throw new HttpsError('failed-precondition', `Product "${p.title || pid}" has invalid seller.`);
      }
      sellerIds.add(sellerId);

      stockUpdates.push({
        ref: snap.ref,
        nextStock: currentStock - reqItem.quantity,
      });

      const resolvedImages = Array.isArray(p.images)
        ? p.images.filter((img): img is string => typeof img === 'string' && img.length > 0)
        : [];
      const primaryImage = resolvedImages[0] || (typeof p.imageUrl === 'string' ? p.imageUrl : '');

      verifiedItems.push({
        productId: pid,
        title: String(p.title || ''),
        categoryId: String(p.categoryId || ''),
        price: unitPrice,
        quantity: reqItem.quantity,
        shippingFee: Math.max(0, Number(p.shippingFee ?? 0)),
        sellerId,
        sellerOwnerId: String(p.ownerId || ''),
        sellerName: String(p.sellerName || 'Store'),
        imageUrl: primaryImage,
        visualKey: typeof p.visualKey === 'string' ? p.visualKey : 'office',
        ...(reqItem.variant ? { variant: reqItem.variant } : {}),
      });
    }

    // Verify seller docs directly from Firestore
    const sellerIdList = Array.from(sellerIds);
    const sellerSnaps = await Promise.all(
      sellerIdList.map((sid) => tx.get(adminDb.doc(`sellers/${sid}`))),
    );
    const sellerMap = new Map<string, Record<string, unknown>>();
    for (let i = 0; i < sellerIdList.length; i++) {
      const sid = sellerIdList[i];
      const snap = sellerSnaps[i];
      if (!snap.exists) {
        throw new HttpsError('failed-precondition', `Seller store ${sid} no longer exists.`);
      }
      const sData = snap.data() || {};
      if (
        sData.status === 'suspended' ||
        sData.status === 'rejected' ||
        sData.status === 'pending' ||
        sData.isBlocked === true
      ) {
        throw new HttpsError('failed-precondition', `Seller "${sData.storeName || sid}" is currently unavailable.`);
      }
      sellerMap.set(sid, sData);
    }

    // Group verified items by seller and compute all financials on server
    const groups = new Map<string, Array<Record<string, unknown>>>();
    const sellerSubtotals: Record<string, number> = {};
    let serverSubtotal = 0;

    for (const item of verifiedItems) {
      const sid = String(item.sellerId);
      const seller = sellerMap.get(sid)!;
      const realOwnerId = String(seller.ownerId || item.sellerOwnerId || '');
      const catId = String(item.categoryId || '');
      const realCommRate = resolveCommissionRate({
        sellerRate: seller.commissionRate,
        categoryRate: catId ? categoryRates[catId] : undefined,
        defaultRate: defaultCommRate,
      });

      item.sellerOwnerId = realOwnerId;
      item.sellerName = String(seller.storeName || item.sellerName || 'Store');
      item.commissionRate = realCommRate;

      const lineTotal = Number(item.price) * Number(item.quantity);
      serverSubtotal += lineTotal;
      sellerSubtotals[sid] = (sellerSubtotals[sid] || 0) + lineTotal;

      const list = groups.get(sid) || [];
      list.push(item);
      groups.set(sid, list);
    }

    const sellerGroupInputs = Array.from(groups.entries()).map(([sellerId, sellerItems]) => ({
      sellerId,
      subtotal: sellerSubtotals[sellerId] || 0,
      maxItemShippingFee: Math.max(0, ...sellerItems.map((i) => Number(i.shippingFee || 0))),
    }));

    const { totalShipping: serverShipping, perSellerShipping } = computeServerShipping({
      sellerGroups: sellerGroupInputs,
      shippingZones,
      city,
      country,
      freeShippingThreshold,
      defaultDeliveryCharge,
    });

    // Optional server-side coupon validation (never trust client discount values)
    let discountAmount = 0;
    let appliedCouponId: string | null = null;
    if (couponCode) {
      const couponQuery = await tx.get(
        adminDb.collection('coupons').where('code', '==', couponCode).limit(1),
      );
      if (!couponQuery.empty) {
        const cDoc = couponQuery.docs[0];
        const evalRes = evaluateServerCoupon({
          coupon: cDoc.data(),
          subtotal: serverSubtotal,
          sellerSubtotals,
        });
        if (evalRes.eligible && evalRes.discountAmount > 0) {
          discountAmount = evalRes.discountAmount;
          appliedCouponId = cDoc.id;
        }
      }
    }

    const grandTotal = Math.max(0, Math.round(serverSubtotal + serverShipping - discountAmount));
    const now = new Date().toISOString();
    const orderId = `ORD-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

    // NEVER trust client-supplied paymentStatus: only buyer_wallet (when atomically debited here) starts 'paid'.
    const paymentState = computeInitialPaymentState(paymentMethod);

    if (paymentMethod === 'buyer_wallet') {
      if (!buyerUserSnap.exists) {
        throw new HttpsError('failed-precondition', 'Buyer Wallet account not found.');
      }
      const userData = buyerUserSnap.data() || {};
      const currentBuyerBal = Math.max(
        0,
        Number(userData.buyerWalletBalance ?? userData.walletBalance ?? 0) || 0,
      );
      if (currentBuyerBal < grandTotal) {
        throw new HttpsError(
          'failed-precondition',
          `Insufficient Buyer Wallet balance (Available: PKR ${Math.floor(currentBuyerBal)}).`,
        );
      }
      const nextBuyerBal = Math.max(0, Math.round((currentBuyerBal - grandTotal) * 100) / 100);
      tx.update(buyerUserSnap.ref, {
        buyerWalletBalance: nextBuyerBal,
        updatedAt: now,
      });
      tx.set(
        adminDb.doc(`wallet_transactions/WTX-ORD-${orderId}`),
        buildServerLedgerEntry({
          id: `WTX-ORD-${orderId}`,
          userId: uid,
          walletType: 'buyer',
          type: 'order_payment',
          amount: grandTotal,
          previousBalance: currentBuyerBal,
          newBalance: nextBuyerBal,
          orderId,
          relatedId: orderId,
          method: 'buyer_wallet',
          note: `Order payment #${orderId}`,
          status: 'completed',
          createdAt: now,
        }),
      );
    }

    const orderDoc = {
      id: orderId,
      buyerId: uid,
      buyerName,
      buyerEmail: email,
      buyerPhone,
      shippingAddress,
      city,
      country,
      postalCode,
      paymentMethod,
      paymentStatus: paymentState.paymentStatus,
      paymentApprovedByAdmin: paymentState.paymentApprovedByAdmin,
      ...(tid ? { tid, paymentTid: tid } : {}),
      ...(paymentScreenshotUrl
        ? { paymentScreenshotUrl, screenshotUrl: paymentScreenshotUrl }
        : {}),
      orderStatus: 'pending',
      easyReturn,
      collectedByAdmin: paymentState.collectedByAdmin,
      subtotal: Math.round(serverSubtotal),
      shippingTotal: serverShipping,
      discountTotal: discountAmount,
      discountAmount,
      ...(appliedCouponId ? { couponCode, couponId: appliedCouponId } : {}),
      grandTotal,
      currency,
      items: verifiedItems,
      buyerWalletRefunded: false,
      stockRestored: false,
      createdAt: now,
      updatedAt: now,
    };

    // Apply stock decrements atomically
    for (const u of stockUpdates) {
      tx.update(u.ref, { stock: u.nextStock, updatedAt: now });
    }
    if (appliedCouponId) {
      tx.update(adminDb.doc(`coupons/${appliedCouponId}`), {
        usedCount: FieldValue.increment(1),
      });
    }

    tx.set(adminDb.doc(`orders/${orderId}`), orderDoc);

    // Generate corresponding seller sub-orders with server-side commission math
    for (const [sellerId, sItems] of groups.entries()) {
      const seller = sellerMap.get(sellerId)!;
      const commRate = resolveCommissionRate({
        sellerRate: seller.commissionRate,
        defaultRate: defaultCommRate,
      });
      const fin = computeSellerSubOrderFinancials({
        items: sItems.map((i) => ({
          price: Number(i.price),
          quantity: Number(i.quantity),
          commissionRate: Number(i.commissionRate ?? commRate),
        })),
        sellerCommissionRate: commRate,
      });
      const sellerShipFee = perSellerShipping[sellerId] ?? 0;
      const sellerOrderId = `SO-${Date.now()}-${sellerId.slice(-6)}-${Math.random()
        .toString(36)
        .slice(2, 5)
        .toUpperCase()}`;

      tx.set(adminDb.doc(`sellerOrders/${sellerOrderId}`), {
        id: sellerOrderId,
        orderId,
        sellerId,
        sellerOwnerId: String(seller.ownerId || ''),
        sellerName: String(seller.storeName || 'Store'),
        buyerId: uid,
        buyerName,
        city,
        items: sItems,
        subtotal: fin.subtotal,
        shippingFee: sellerShipFee,
        commissionRate: commRate,
        commissionAmount: fin.commissionAmount,
        sellerNetAmount: fin.sellerNetAmount,
        paymentMethod,
        paymentStatus: paymentState.paymentStatus,
        collectedByAdmin: paymentState.collectedByAdmin,
        sellerWalletCredited: false,
        settlementStatus:
          paymentState.paymentStatus === 'paid' || paymentMethod === 'cod'
            ? 'pending_delivery'
            : 'pending_payment',
        stockRestored: false,
        fulfillmentStatus: 'pending',
        createdAt: now,
        updatedAt: now,
      });
    }

    const paymentTxStatus: GatewayTransactionStatus =
      paymentState.paymentStatus === 'paid'
        ? 'paid'
        : paymentState.paymentStatus === 'cod_pending'
          ? 'cod_pending'
          : paymentState.paymentStatus === 'payment_pending' ||
              paymentState.paymentStatus === 'pending_verification'
            ? 'pending_verification'
            : 'initiated';
    const paymentTxId = `PTX-${orderId}`.slice(0, 128);
    tx.set(
      adminDb.doc(`paymentTransactions/${paymentTxId}`),
      buildPaymentTransactionRecord({
        id: paymentTxId,
        orderId,
        buyerId: uid,
        paymentMethod,
        amountPKR: grandTotal,
        currency,
        status: paymentTxStatus,
        ...(tid ? { gatewayReference: tid } : {}),
        nowIso: now,
      }),
    );

    if (manualTidLockRef && manualTidLockId) {
      tx.set(manualTidLockRef, {
        txLockId: manualTidLockId,
        orderId,
        buyerId: uid,
        method: paymentMethod,
        tid,
        createdAt: now,
      });
    }

    tx.set(lockRef, {
      orderId,
      buyerId: uid,
      createdAt: now,
    });

    return { order: orderDoc, deduplicated: false };
  });

  return result;
});

// =========================================================================
// 2. Wallet Security (Pending Top-Up Request + Duplicate TID Lock + Admin Approval)
// =========================================================================
export const requestWalletTopUp = onCall({ maxInstances: 10 }, async (request) => {
  const { uid, email } = requireAuth(request);
  const data = (request.data || {}) as Record<string, unknown>;
  const amountPKR = Math.round(Number(data.amountPKR ?? data.amount));
  const rawMethod = cleanText(data.paymentMethod || data.method || 'jazzcash', 40).toLowerCase();
  const paymentMethod = rawMethod === 'bank_transfer' ? 'bank' : rawMethod;
  const referenceId = cleanText(data.tid || data.referenceId || '', 128);
  const screenshotUrl = sanitizeImageOrDataUrl(data.screenshotUrl, 450000);
  const remarks = cleanText(data.remarks || '', 400);
  const displayCurrency = cleanText(data.displayCurrency || '', 12);
  const displayAmount = Number(data.displayAmount);
  const idempotencyKey = sanitizeKey(data.idempotencyKey, 'wtx');

  if (!isValidManualTopupAmount(amountPKR)) {
    throw new HttpsError('invalid-argument', 'Amount must be between PKR 1 and PKR 500,000.');
  }
  const allowedMethods = ['jazzcash', 'easypaisa', 'bank'];
  if (!allowedMethods.includes(paymentMethod)) {
    throw new HttpsError('invalid-argument', 'Unsupported wallet top-up method.');
  }
  if (!referenceId || referenceId.length < 3) {
    throw new HttpsError('invalid-argument', 'A valid Transaction ID (TID) is required.');
  }

  const txLockId = normalizeTxLockId(paymentMethod, referenceId);
  if (!txLockId) {
    throw new HttpsError('invalid-argument', 'Invalid Transaction ID format.');
  }

  const lockRef = adminDb.doc(`walletTxIdempotency/${uid}_${idempotencyKey}`);
  const tidLockRef = adminDb.doc(`walletTopupTxLocks/${txLockId}`);

  return adminDb.runTransaction(async (tx) => {
    const [existingLock, existingTidLock, userSnap] = await Promise.all([
      tx.get(lockRef),
      tx.get(tidLockRef),
      tx.get(adminDb.doc(`users/${uid}`)),
    ]);
    if (existingLock.exists) {
      return {
        txId: existingLock.data()?.txId,
        status: 'pending' as const,
        deduplicated: true,
      };
    }
    if (existingTidLock.exists) {
      throw new HttpsError(
        'already-exists',
        'This Transaction ID (TID) has already been submitted.',
      );
    }

    const userData = userSnap.exists ? userSnap.data() || {} : {};
    const topupId = `TOPUP-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const now = new Date().toISOString();

    tx.set(adminDb.doc(`wallet_topups/${topupId}`), {
      id: topupId,
      userId: uid,
      userName: cleanText(userData.displayName || 'Buyer', 120),
      userEmail: cleanText(email || userData.email || '', 180),
      amount: amountPKR,
      ...(displayCurrency && Number.isFinite(displayAmount) && displayAmount > 0
        ? { displayCurrency, displayAmount }
        : {}),
      method: paymentMethod,
      tid: referenceId,
      screenshotUrl,
      ...(remarks ? { remarks } : {}),
      status: 'pending',
      createdAt: now,
    });

    tx.set(tidLockRef, {
      txLockId,
      topupId,
      userId: uid,
      method: paymentMethod,
      tid: referenceId,
      createdAt: now,
    });
    tx.set(lockRef, { txId: topupId, userId: uid, createdAt: now });

    return { txId: topupId, status: 'pending' as const, deduplicated: false };
  });
});

export const adminApproveWalletTopUp = onCall({ maxInstances: 10 }, async (request) => {
  const admin = await requireAdmin(request, ['super_admin', 'finance_manager'], 'payments');
  const data = (request.data || {}) as Record<string, unknown>;
  const txId = String(data.txId || '');
  const decision = String(data.decision || '');
  const adminNote = cleanText(data.adminNote || '', 400);

  if (!isValidId(txId) || !['completed', 'failed', 'approved', 'rejected'].includes(decision)) {
    throw new HttpsError(
      'invalid-argument',
      'Valid txId and decision (approved|rejected|completed|failed) are required.',
    );
  }

  const normalizedApproved = decision === 'completed' || decision === 'approved';
  const topupRef = adminDb.doc(`wallet_topups/${txId}`);
  const legacyTxRef = adminDb.doc(`walletTransactions/${txId}`);

  const outcome = await adminDb.runTransaction(async (tx) => {
    const [topupSnap, legacySnap] = await Promise.all([tx.get(topupRef), tx.get(legacyTxRef)]);
    const now = new Date().toISOString();

    if (topupSnap.exists) {
      const topup = topupSnap.data() || {};
      if (topup.status !== 'pending') {
        throw new HttpsError('failed-precondition', `Deposit request is already ${topup.status}.`);
      }
      const userId = String(topup.userId || '');
      const amountPKR = Number(topup.amount || 0);
      if (!isValidId(userId) || !Number.isFinite(amountPKR) || amountPKR <= 0) {
        throw new HttpsError('failed-precondition', 'Invalid wallet top-up payload.');
      }

      const userRef = adminDb.doc(`users/${userId}`);
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists) {
        throw new HttpsError('not-found', 'User account not found.');
      }

      const currentBal = Math.max(
        0,
        Number(userSnap.data()?.buyerWalletBalance ?? userSnap.data()?.walletBalance ?? 0) || 0,
      );
      let newBalance = currentBal;

      if (normalizedApproved) {
        newBalance = Math.min(10000000, Math.round((currentBal + amountPKR) * 100) / 100);
        tx.update(userRef, {
          buyerWalletBalance: newBalance,
          updatedAt: now,
        });
        tx.update(topupRef, {
          status: 'approved',
          approvedBy: admin.email || admin.uid,
          approvedAt: now,
          ...(adminNote ? { adminNote } : {}),
        });
        const ledgerId = `WTX-TOPUP-${txId}`;
        tx.set(
          adminDb.doc(`wallet_transactions/${ledgerId}`),
          buildServerLedgerEntry({
            id: ledgerId,
            userId,
            walletType: 'buyer',
            type: 'topup',
            amount: amountPKR,
            previousBalance: currentBal,
            newBalance,
            relatedId: txId,
            method: String(topup.method || 'jazzcash'),
            tid: String(topup.tid || ''),
            adminId: admin.uid,
            ...(topup.remarks ? { remarks: String(topup.remarks) } : {}),
            ...(adminNote ? { note: adminNote } : { note: `Approved deposit ${txId}` }),
            status: 'completed',
            createdAt: now,
          }),
        );
      } else {
        tx.update(topupRef, {
          status: 'rejected',
          rejectedBy: admin.email || admin.uid,
          rejectedAt: now,
          ...(adminNote ? { adminNote } : {}),
        });
      }

      return {
        source: 'wallet_topups',
        userId,
        amountPKR,
        newBalance,
        decision: normalizedApproved ? 'approved' : 'rejected',
      };
    }

    if (!legacySnap.exists) {
      throw new HttpsError('not-found', 'Wallet top-up request not found.');
    }

    const txData = legacySnap.data() || {};
    if (txData.type !== 'topup') {
      throw new HttpsError('failed-precondition', 'Only top-up requests can be approved here.');
    }
    if (txData.status !== 'pending') {
      throw new HttpsError('failed-precondition', `Transaction is already ${txData.status}.`);
    }

    const userId = String(txData.userId || '');
    const amountPKR = Number(txData.amountPKR || 0);
    if (!isValidId(userId) || !Number.isFinite(amountPKR) || amountPKR <= 0) {
      throw new HttpsError('failed-precondition', 'Invalid wallet transaction payload.');
    }

    let newBalance = 0;
    if (normalizedApproved) {
      const walletRef = adminDb.doc(`wallets/${userId}`);
      const userRef = adminDb.doc(`users/${userId}`);
      const [walletSnap, userSnap] = await Promise.all([tx.get(walletRef), tx.get(userRef)]);
      const currentBal = walletSnap.exists
        ? Math.max(0, Number(walletSnap.data()?.balancePKR || 0))
        : 0;
      newBalance = Math.min(10000000, currentBal + amountPKR);
      tx.set(
        walletRef,
        { userId, balancePKR: newBalance, updatedAt: now },
        { merge: true },
      );
      if (userSnap.exists) {
        const curUserBal = Math.max(
          0,
          Number(userSnap.data()?.buyerWalletBalance ?? userSnap.data()?.walletBalance ?? 0) || 0,
        );
        tx.update(userRef, {
          buyerWalletBalance: Math.min(10000000, curUserBal + amountPKR),
          updatedAt: now,
        });
      }
    }

    tx.update(legacyTxRef, {
      status: normalizedApproved ? 'completed' : 'failed',
      verifiedBy: admin.uid,
      verifiedAt: now,
      ...(adminNote ? { adminNote } : {}),
    });

    return {
      source: 'walletTransactions',
      userId,
      amountPKR,
      newBalance,
      decision: normalizedApproved ? 'completed' : 'failed',
    };
  });

  await writeActivityLog({
    adminId: admin.uid,
    adminEmail: admin.email,
    adminRole: admin.role,
    action: normalizedApproved ? 'wallet_topup_approved' : 'wallet_topup_rejected',
    module: 'payments',
    targetType: outcome.source,
    targetId: txId,
    details: `${normalizedApproved ? 'Credited' : 'Rejected'} PKR ${outcome.amountPKR} for user ${outcome.userId}. ${adminNote}`,
  });

  const notifId = `NTF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  await adminDb.doc(`notifications/${notifId}`).set({
    id: notifId,
    audience: 'customer',
    recipientId: outcome.userId,
    type: 'payout',
    title: normalizedApproved ? 'Wallet Deposit Approved' : 'Wallet Deposit Rejected',
    message: normalizedApproved
      ? `PKR ${outcome.amountPKR.toLocaleString()} has been added to your Buyer Wallet.`
      : `Your wallet top-up of PKR ${outcome.amountPKR.toLocaleString()} was rejected.${adminNote ? ` Reason: ${adminNote}` : ''}`,
    read: false,
    deliveryChannel: 'in_app',
    createdAt: new Date().toISOString(),
  });

  return { ok: true, ...outcome };
});

// =========================================================================
// 3. Seller Payouts (Atomic Seller Wallet Hold + Settlement/Refund on Reject)
// =========================================================================
export const requestSellerPayout = onCall({ maxInstances: 10 }, async (request) => {
  const { uid } = requireAuth(request);
  const data = (request.data || {}) as Record<string, unknown>;
  const sellerId = String(data.sellerId || '');
  const amount = Math.round(Number(data.amount));
  const payoutMethod = String(data.payoutMethod || '');
  const accountTitle = cleanText(data.accountTitle || '', 120);
  const ibanOrAccount = cleanText(data.ibanOrAccount || '', 64);
  const bankName = cleanText(data.bankName || '', 100);
  const idempotencyKey = sanitizeKey(data.idempotencyKey, 'po');

  if (!isValidId(sellerId)) {
    throw new HttpsError('invalid-argument', 'Valid sellerId is required.');
  }
  if (!Number.isFinite(amount) || amount <= 0 || amount > 50000000) {
    throw new HttpsError('invalid-argument', 'Enter a valid payout amount.');
  }
  if (!['jazzcash', 'easypaisa', 'bank'].includes(payoutMethod)) {
    throw new HttpsError('invalid-argument', 'Invalid payout method.');
  }
  if (!accountTitle || !ibanOrAccount) {
    throw new HttpsError('invalid-argument', 'Account title and number are required.');
  }

  const lockRef = adminDb.doc(`payoutIdempotency/${uid}_${idempotencyKey}`);

  return adminDb.runTransaction(async (tx) => {
    const [existingLock, sellerSnap, userSnap] = await Promise.all([
      tx.get(lockRef),
      tx.get(adminDb.doc(`sellers/${sellerId}`)),
      tx.get(adminDb.doc(`users/${uid}`)),
    ]);

    if (existingLock.exists) {
      return {
        payoutId: existingLock.data()?.payoutId,
        status: 'pending' as const,
        deduplicated: true,
      };
    }

    if (!sellerSnap.exists) {
      throw new HttpsError('not-found', 'Seller store not found.');
    }
    const sellerData = sellerSnap.data() || {};
    if (sellerData.ownerId !== uid) {
      throw new HttpsError('permission-denied', 'You can only request payouts for your own store.');
    }
    if (sellerData.status !== 'approved' || sellerData.isBlocked === true) {
      throw new HttpsError('failed-precondition', 'Only approved active sellers may request payouts.');
    }

    // Verify available Seller Wallet balance strictly on server:
    // Primary source is users/{uid}.sellerWalletBalance; fallback reconciles delivered sellerOrders - payouts if field unset.
    const userData = userSnap.exists ? userSnap.data() || {} : {};
    const hasSellerWalletField = typeof userData.sellerWalletBalance === 'number';
    let available = 0;

    if (hasSellerWalletField) {
      available = Math.max(0, Number(userData.sellerWalletBalance || 0));
    } else {
      const [deliveredOrdersSnap, existingPayoutsSnap] = await Promise.all([
        tx.get(
          adminDb
            .collection('sellerOrders')
            .where('sellerId', '==', sellerId)
            .where('fulfillmentStatus', '==', 'delivered'),
        ),
        tx.get(adminDb.collection('payoutRequests').where('sellerId', '==', sellerId)),
      ]);
      const deliveredNet = deliveredOrdersSnap.docs
        .filter((d) => {
          const sd = d.data() || {};
          return (
            sd.sellerWalletReversed !== true &&
            sd.paymentStatus === 'paid' &&
            sd.settlementStatus !== 'disputed' &&
            sd.settlementStatus !== 'reversed' &&
            sd.settlementStatus !== 'cancelled'
          );
        })
        .reduce((sum, d) => sum + Math.max(0, Number(d.data().sellerNetAmount || 0)), 0);
      const reservedOrPaid = existingPayoutsSnap.docs
        .filter((d) => ['pending', 'approved', 'paid'].includes(String(d.data().status || '')))
        .reduce((sum, d) => sum + Math.max(0, Number(d.data().amount || 0)), 0);
      available = Math.max(0, deliveredNet - reservedOrPaid);
    }

    if (!isValidSellerPayoutAmount(amount, available)) {
      throw new HttpsError(
        'failed-precondition',
        `Requested amount exceeds available Seller Wallet balance (PKR ${Math.floor(available)}).`,
      );
    }

    const now = new Date().toISOString();
    const payoutId = `PO-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const resolvedChannel =
      payoutMethod === 'jazzcash'
        ? 'JazzCash'
        : payoutMethod === 'easypaisa'
          ? 'Easypaisa'
          : bankName || 'Bank Transfer';

    if (userSnap.exists) {
      const curHeld = Math.max(0, Number(userData.sellerHeldBalance || 0));
      tx.update(userSnap.ref, {
        sellerWalletBalance: Math.max(0, Math.round((available - amount) * 100) / 100),
        sellerHeldBalance: Math.round((curHeld + amount) * 100) / 100,
        updatedAt: now,
      });
    }

    tx.set(adminDb.doc(`payoutRequests/${payoutId}`), {
      id: payoutId,
      sellerId,
      ownerId: uid,
      sellerName: String(sellerData.storeName || 'Store'),
      amount,
      payoutMethod,
      bankName: resolvedChannel,
      accountTitle,
      ibanOrAccount,
      ...(payoutMethod === 'jazzcash' ? { jazzcashNumber: ibanOrAccount } : {}),
      ...(payoutMethod === 'easypaisa' ? { easypaisaNumber: ibanOrAccount } : {}),
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    });
    tx.set(lockRef, { payoutId, sellerId, ownerId: uid, createdAt: now });

    return {
      payoutId,
      status: 'pending' as const,
      availableAfter: Math.max(0, available - amount),
      deduplicated: false,
    };
  });
});

export const adminProcessPayout = onCall({ maxInstances: 10 }, async (request) => {
  const admin = await requireAdmin(request, ['super_admin', 'finance_manager'], 'commission-payout');
  const data = (request.data || {}) as Record<string, unknown>;
  const payoutId = String(data.payoutId || '');
  const nextStatus = String(data.status || '');
  const paidVia = cleanText(data.paidVia || '', 80);
  const adminTid = cleanText(data.adminTid || '', 128);
  const proofUrl = sanitizeImageOrDataUrl(data.proofUrl, 450000);
  const adminNote = cleanText(data.adminNote || '', 400);

  if (!isValidId(payoutId) || !['approved', 'paid', 'rejected'].includes(nextStatus)) {
    throw new HttpsError('invalid-argument', 'Valid payoutId and status are required.');
  }

  const poRef = adminDb.doc(`payoutRequests/${payoutId}`);
  const result = await adminDb.runTransaction(async (tx) => {
    const poSnap = await tx.get(poRef);
    if (!poSnap.exists) {
      throw new HttpsError('not-found', 'Payout request not found.');
    }
    const po = poSnap.data() || {};
    const currentStatus = String(po.status || '');
    if (po.ownerId === admin.uid && admin.role !== 'super_admin' && nextStatus !== 'rejected') {
      throw new HttpsError('permission-denied', 'You cannot approve or pay your own payout request.');
    }
    if (currentStatus === nextStatus || !canTransitionStatus(PAYOUT_TRANSITIONS, currentStatus, nextStatus)) {
      throw new HttpsError(
        'failed-precondition',
        `Cannot transition payout from "${currentStatus}" to "${nextStatus}".`,
      );
    }

    const ownerId = String(po.ownerId || '');
    const amt = Math.max(0, Number(po.amount || 0));
    const userRef = ownerId ? adminDb.doc(`users/${ownerId}`) : null;
    const userSnap = userRef ? await tx.get(userRef) : null;
    const now = new Date().toISOString();
    const resolvedPaidVia =
      paidVia ||
      (po.payoutMethod === 'easypaisa'
        ? 'Easypaisa'
        : po.payoutMethod === 'bank'
          ? 'Bank Transfer'
          : 'JazzCash');

    if (userSnap && userSnap.exists && amt > 0) {
      const uData = userSnap.data() || {};
      const curHeld = Math.max(0, Number(uData.sellerHeldBalance || 0));
      const curSellerBal = Math.max(0, Number(uData.sellerWalletBalance || 0));

      if (nextStatus === 'paid') {
        const nextHeld = Math.max(0, Math.round((curHeld - amt) * 100) / 100);
        tx.update(userSnap.ref, {
          sellerHeldBalance: nextHeld,
          updatedAt: now,
        });
        const wtxId = `WTX-PAYOUT-${payoutId}`;
        tx.set(
          adminDb.doc(`wallet_transactions/${wtxId}`),
          buildServerLedgerEntry({
            id: wtxId,
            userId: ownerId,
            walletType: 'seller',
            type: 'seller_payout',
            amount: amt,
            previousBalance: curHeld,
            newBalance: nextHeld,
            relatedId: payoutId,
            adminId: admin.uid,
            method: String(po.payoutMethod || 'jazzcash'),
            ...(adminTid ? { adminTid } : {}),
            note: `Seller payout paid via ${resolvedPaidVia}`,
            status: 'completed',
            createdAt: now,
          }),
        );
      } else if (nextStatus === 'rejected') {
        const releaseAmt = curHeld >= amt ? amt : curHeld;
        tx.update(userSnap.ref, {
          sellerHeldBalance: Math.max(0, Math.round((curHeld - releaseAmt) * 100) / 100),
          sellerWalletBalance: Math.round((curSellerBal + amt) * 100) / 100,
          updatedAt: now,
        });
      }
    }

    tx.update(poRef, {
      status: nextStatus,
      updatedAt: now,
      processedBy: admin.uid,
      ...(nextStatus === 'paid' ? { paidVia: resolvedPaidVia, paidAt: now } : {}),
      ...(adminTid ? { adminTid } : {}),
      ...(proofUrl ? { proofUrl } : {}),
      ...(adminNote ? { adminNote } : {}),
    });

    return {
      payoutId,
      previousStatus: currentStatus,
      status: nextStatus,
      paidVia: nextStatus === 'paid' ? resolvedPaidVia : undefined,
      ownerId,
      amount: amt,
    };
  });

  await writeActivityLog({
    adminId: admin.uid,
    adminEmail: admin.email,
    adminRole: admin.role,
    action: `payout_${nextStatus}`,
    module: 'commission-payout',
    targetType: 'payout',
    targetId: payoutId,
    details: `Transitioned payout ${result.previousStatus} -> ${nextStatus} (PKR ${result.amount})${result.paidVia ? ` via ${result.paidVia}` : ''}. ${adminNote}`,
  });

  if (result.ownerId) {
    const notifId = `NTF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    await adminDb.doc(`notifications/${notifId}`).set({
      id: notifId,
      audience: 'seller',
      recipientId: result.ownerId,
      type: 'payout',
      title: `Payout ${nextStatus.toUpperCase()}`,
      message:
        nextStatus === 'paid'
          ? `Your payout of PKR ${result.amount.toLocaleString()} has been paid via ${result.paidVia}.`
          : nextStatus === 'rejected'
            ? `Your payout request of PKR ${result.amount.toLocaleString()} was rejected and returned to your Seller Wallet.`
            : `Your payout request (${payoutId}) has been approved for transfer.`,
      read: false,
      deliveryChannel: 'in_app',
      createdAt: new Date().toISOString(),
    });
  }

  return { ok: true, ...result };
});

// =========================================================================
// 4. Seller Onboarding & Verification Review
// =========================================================================
export const adminReviewSellerRequest = onCall({ maxInstances: 10 }, async (request) => {
  const admin = await requireAdmin(request, ['super_admin', 'operations_admin'], 'seller-requests');
  const data = (request.data || {}) as Record<string, unknown>;
  const reqId = String(data.reqId || '');
  const status = String(data.status || '');
  const adminNote = cleanText(data.adminNote || '', 400);
  const commissionRateRaw = Number(data.commissionRate);

  if (!isValidId(reqId) || !['approved', 'rejected'].includes(status)) {
    throw new HttpsError('invalid-argument', 'Valid reqId and status (approved|rejected) are required.');
  }

  const reqRef = adminDb.doc(`seller_requests/${reqId}`);
  const outcome = await adminDb.runTransaction(async (tx) => {
    const reqSnap = await tx.get(reqRef);
    if (!reqSnap.exists) {
      throw new HttpsError('not-found', 'Seller request not found.');
    }
    const req = reqSnap.data() || {};
    const applicantUid = String(req.uid || '');
    if (!isValidId(applicantUid)) {
      throw new HttpsError('failed-precondition', 'Seller request has invalid applicant UID.');
    }

    const fallbackSellerId = `seller-${applicantUid.slice(0, 12)}`;
    const now = new Date().toISOString();
    const store = (req.store || {}) as Record<string, unknown>;
    const verification = (req.verification || {}) as Record<string, unknown>;
    const commRate = Number.isFinite(commissionRateRaw)
      ? Math.max(0, Math.min(50, commissionRateRaw))
      : 10;

    const userRef = adminDb.doc(`users/${applicantUid}`);
    const [userSnap, ownedStoresSnap] = await Promise.all([
      tx.get(userRef),
      tx.get(adminDb.collection('sellers').where('ownerId', '==', applicantUid).limit(5)),
    ]);

    const ownedStores = ownedStoresSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() || {}),
    })) as Array<{ id: string; sellerId?: string; status?: string }>;
    const existingApprovedStore = ownedStores.find((s) => s.status === 'approved');
    const preservedStore = existingApprovedStore || ownedStores[0];
    const userSellerId =
      userSnap.exists && typeof userSnap.data()?.sellerId === 'string'
        ? String(userSnap.data()?.sellerId)
        : '';
    const sellerId =
      preservedStore?.sellerId ||
      preservedStore?.id ||
      userSellerId ||
      fallbackSellerId;

    tx.update(reqRef, {
      status,
      adminNote: status === 'rejected' ? adminNote : '',
      reviewedBy: admin.uid,
      reviewedAt: now,
      updatedAt: now,
    });

    if (status === 'approved') {
      const existingSellerBal = userSnap.exists ? userSnap.data()?.sellerWalletBalance : undefined;
      const existingSellerHeld = userSnap.exists ? userSnap.data()?.sellerHeldBalance : undefined;
      tx.set(
        userRef,
        {
          role: 'seller',
          roles: ['buyer', 'seller'],
          isSeller: true,
          sellerStatus: 'approved',
          pendingSeller: false,
          sellerId,
          ...(typeof existingSellerBal === 'number' ? {} : { sellerWalletBalance: 0 }),
          ...(typeof existingSellerHeld === 'number' ? {} : { sellerHeldBalance: 0 }),
          updatedAt: now,
        },
        { merge: true },
      );
      tx.set(
        adminDb.doc(`sellers/${sellerId}`),
        {
          sellerId,
          ownerId: applicantUid,
          storeName: cleanText(store.storeName || 'Store', 120),
          slug: cleanText(store.slug || sellerId, 120),
          tagline: cleanText(store.tagline || 'Independent Seller on ABBASIHUB', 180),
          description: cleanText(store.description || 'Quality products delivered nationwide.', 1000),
          city: cleanText(store.city || verification.city || 'Islamabad', 80),
          ...(store.province || verification.province
            ? { province: cleanText(store.province || verification.province, 80) }
            : {}),
          country: cleanText(store.country || verification.country || 'Pakistan', 60),
          logoColor: 'bg-[#0B5ED7]',
          bannerStyle: 'from-[#0A3A82] via-[#0B5ED7] to-[#3B82F6]',
          status: 'approved',
          isBlocked: false,
          logo: typeof store.logo === 'string' ? store.logo : typeof store.logoUrl === 'string' ? store.logoUrl : '',
          banner: typeof store.banner === 'string' ? store.banner : typeof store.bannerUrl === 'string' ? store.bannerUrl : '',
          commissionRate: commRate,
          updatedAt: now,
        },
        { merge: true },
      );
    } else {
      // Rejected user keeps Buyer access & Buyer wallet, and never downgrades an already-approved store
      if (!existingApprovedStore) {
        tx.set(
          userRef,
          {
            role: 'buyer',
            roles: ['buyer'],
            isSeller: false,
            sellerStatus: 'rejected',
            pendingSeller: false,
            updatedAt: now,
          },
          { merge: true },
        );
      }
      tx.set(
        adminDb.doc(`sellers/${sellerId}`),
        { status: 'rejected', updatedAt: now },
        { merge: true },
      );
    }

    const verRef = adminDb.doc(`sellerVerifications/${sellerId}`);
    const verSnap = await tx.get(verRef);
    if (verSnap.exists) {
      tx.update(verRef, {
        status,
        adminNote: status === 'rejected' ? adminNote : '',
        updatedAt: now,
      });
    }

    return { applicantUid, sellerId, storeName: String(store.storeName || reqId), email: String(req.email || '') };
  });

  const notifId = `NTF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  await adminDb.doc(`notifications/${notifId}`).set({
    id: notifId,
    audience: 'seller',
    recipientId: outcome.applicantUid,
    recipientEmail: outcome.email,
    type: 'seller_registration',
    title: status === 'approved' ? 'Seller Application Approved' : 'Seller Application Rejected',
    message:
      status === 'approved'
        ? `Congratulations! Your store "${outcome.storeName}" is now approved on ABBASIHUB.`
        : `Your store "${outcome.storeName}" application was rejected.${adminNote ? ` Reason: ${adminNote}` : ''}`,
    read: false,
    deliveryChannel: 'in_app',
    createdAt: new Date().toISOString(),
  });

  await writeActivityLog({
    adminId: admin.uid,
    adminEmail: admin.email,
    adminRole: admin.role,
    action: status === 'approved' ? 'seller_request_approved' : 'seller_request_rejected',
    module: 'seller-requests',
    targetType: 'seller_request',
    targetId: reqId,
    details: `${status === 'approved' ? 'Approved' : 'Rejected'} ${outcome.storeName}${adminNote ? ` — ${adminNote}` : ''}`,
  });

  return { ok: true, status, ...outcome };
});

// =========================================================================
// 5. Payment Verification, Order Transitions, Fulfillment, Escrow & Refunds
// =========================================================================
export const adminVerifyOrderPayment = onCall({ maxInstances: 10 }, async (request) => {
  const admin = await requireAdmin(
    request,
    ['super_admin', 'finance_manager', 'operations_admin', 'order_manager'],
    'orders',
  );
  const data = (request.data || {}) as Record<string, unknown>;
  const orderId = String(data.orderId || '');
  const decision = String(data.decision || '');

  if (!isValidId(orderId) || !['approve', 'reject'].includes(decision)) {
    throw new HttpsError('invalid-argument', 'Valid orderId and decision (approve|reject) are required.');
  }

  const orderRef = adminDb.doc(`orders/${orderId}`);
  const outcome = await adminDb.runTransaction(async (tx) => {
    const [orderSnap, soSnap] = await Promise.all([
      tx.get(orderRef),
      tx.get(adminDb.collection('sellerOrders').where('orderId', '==', orderId)),
    ]);
    if (!orderSnap.exists) {
      throw new HttpsError('not-found', 'Order not found.');
    }
    const order = orderSnap.data() || {};
    if (order.paymentStatus === 'paid' && decision === 'approve') {
      return {
        buyerId: String(order.buyerId || ''),
        paymentStatus: 'paid',
        sellerOwnerIds: [] as string[],
        alreadyProcessed: true,
      };
    }
    if (order.paymentStatus === 'paid' || order.paymentStatus === 'refunded') {
      throw new HttpsError(
        'failed-precondition',
        `Cannot ${decision} payment for order in status "${order.paymentStatus}".`,
      );
    }

    const now = new Date().toISOString();
    const nextPaymentStatus = decision === 'approve' ? 'paid' : 'payment_rejected';
    tx.update(orderRef, {
      paymentStatus: nextPaymentStatus,
      paymentApprovedByAdmin: decision === 'approve',
      ...(decision === 'approve'
        ? { paymentApprovedBy: admin.email || admin.uid, paymentApprovedAt: now }
        : { paymentRejectedBy: admin.email || admin.uid, paymentRejectedAt: now }),
      updatedAt: now,
    });

    const sellerOwnerIds = new Set<string>();
    for (const d of soSnap.docs) {
      const soData = d.data() || {};
      if (typeof soData.sellerOwnerId === 'string' && soData.sellerOwnerId) {
        sellerOwnerIds.add(soData.sellerOwnerId);
      }
      tx.update(d.ref, {
        paymentStatus: nextPaymentStatus,
        updatedAt: now,
      });
    }

    const paymentTxId = `PTX-${orderId}`.slice(0, 128);
    tx.set(
      adminDb.doc(`paymentTransactions/${paymentTxId}`),
      {
        id: paymentTxId,
        orderId,
        buyerId: String(order.buyerId || ''),
        paymentMethod: String(order.paymentMethod || 'cod'),
        provider: String(order.paymentMethod || 'cod'),
        amountPKR: Math.round(Math.max(0, Number(order.grandTotal || 0))),
        currency: String(order.currency || 'PKR'),
        status: decision === 'approve' ? 'paid' : 'failed',
        ...(order.tid || order.paymentTid
          ? { gatewayReference: String(order.tid || order.paymentTid) }
          : {}),
        ...(decision === 'reject'
          ? { failureReason: 'Payment verification rejected by Admin.' }
          : {}),
        verifiedBy: admin.email || admin.uid,
        updatedAt: now,
      },
      { merge: true },
    );

    return {
      buyerId: String(order.buyerId || ''),
      paymentStatus: nextPaymentStatus,
      sellerOwnerIds: Array.from(sellerOwnerIds),
      alreadyProcessed: false,
      tid: String(order.tid || order.paymentTid || ''),
    };
  });

  if (!outcome.alreadyProcessed) {
    await writeActivityLog({
      adminId: admin.uid,
      adminEmail: admin.email,
      adminRole: admin.role,
      action: decision === 'approve' ? 'order_payment_approved' : 'order_payment_rejected',
      module: 'orders',
      targetType: 'order',
      targetId: orderId,
      details: `${decision === 'approve' ? 'Approved' : 'Rejected'} manual payment for order ${orderId}${outcome.tid ? ` (TID: ${outcome.tid})` : ''}`,
    });
  }

  return { ok: true, orderId, paymentStatus: outcome.paymentStatus };
});

export const adminUpdateOrderStatus = onCall({ maxInstances: 10 }, async (request) => {
  const admin = await requireAdmin(
    request,
    ['super_admin', 'operations_admin', 'order_manager'],
    'orders',
  );
  const data = (request.data || {}) as Record<string, unknown>;
  const orderId = String(data.orderId || '');
  const nextStatus = String(data.orderStatus || '');
  const note = cleanText(data.note || '', 300);

  if (!isValidId(orderId) || !(nextStatus in ORDER_STATUS_TRANSITIONS)) {
    throw new HttpsError('invalid-argument', 'Valid orderId and orderStatus are required.');
  }

  const orderRef = adminDb.doc(`orders/${orderId}`);
  const outcome = await adminDb.runTransaction(async (tx) => {
    const [snap, soSnap] = await Promise.all([
      tx.get(orderRef),
      tx.get(adminDb.collection('sellerOrders').where('orderId', '==', orderId)),
    ]);
    if (!snap.exists) {
      throw new HttpsError('not-found', 'Order not found.');
    }
    const order = snap.data() || {};
    const current = String(order.orderStatus || 'pending');
    if (current !== nextStatus && !canTransitionStatus(ORDER_STATUS_TRANSITIONS, current, nextStatus)) {
      throw new HttpsError(
        'failed-precondition',
        `Invalid order transition from "${current}" to "${nextStatus}".`,
      );
    }

    const now = new Date().toISOString();
    let refundedAmount = 0;

    // Atomic refund to Buyer Wallet if cancelling or refunding a paid order
    if (
      (nextStatus === 'cancelled' || nextStatus === 'refunded') &&
      order.paymentStatus === 'paid' &&
      order.buyerWalletRefunded !== true &&
      Number(order.grandTotal) > 0 &&
      typeof order.buyerId === 'string' &&
      order.buyerId
    ) {
      const buyerRef = adminDb.doc(`users/${order.buyerId}`);
      const buyerSnap = await tx.get(buyerRef);
      const amt = Number(order.grandTotal) || 0;
      if (buyerSnap.exists && amt > 0) {
        const curBal = Math.max(
          0,
          Number(buyerSnap.data()?.buyerWalletBalance ?? buyerSnap.data()?.walletBalance ?? 0) || 0,
        );
        const nextBuyerBal = Math.round((curBal + amt) * 100) / 100;
        tx.update(buyerRef, {
          buyerWalletBalance: nextBuyerBal,
          updatedAt: now,
        });
        const rTxId = `WTX-REFUND-${orderId}`;
        tx.set(
          adminDb.doc(`wallet_transactions/${rTxId}`),
          buildServerLedgerEntry({
            id: rTxId,
            userId: order.buyerId,
            walletType: 'buyer',
            type: 'refund',
            amount: amt,
            previousBalance: curBal,
            newBalance: nextBuyerBal,
            orderId,
            relatedId: orderId,
            adminId: admin.uid,
            method: String(order.paymentMethod || 'buyer_wallet'),
            note: `Refund for order #${orderId}`,
            status: 'completed',
            createdAt: now,
          }),
        );
        refundedAmount = amt;
      }
    }

    // Restock inventory once per non-restored sub-order when order moves to 'cancelled'
    let stockRestored = order.stockRestored === true;
    const restoredSellerOrderIds = new Set<string>();
    if (nextStatus === 'cancelled' && !stockRestored) {
      const qtyByProduct = new Map<string, number>();
      if (!soSnap.empty) {
        for (const d of soSnap.docs) {
          const soData = d.data() || {};
          if (soData.stockRestored === true) continue;
          restoredSellerOrderIds.add(d.id);
          const soItems = Array.isArray(soData.items) ? soData.items : [];
          for (const it of soItems) {
            const pid = String((it as Record<string, unknown>)?.productId || '');
            const qty = Math.max(0, Math.floor(Number((it as Record<string, unknown>)?.quantity || 0)));
            if (isValidId(pid) && qty > 0) {
              qtyByProduct.set(pid, (qtyByProduct.get(pid) || 0) + qty);
            }
          }
        }
      } else {
        const items = Array.isArray(order.items) ? order.items : [];
        for (const it of items) {
          const pid = String((it as Record<string, unknown>)?.productId || '');
          const qty = Math.max(0, Math.floor(Number((it as Record<string, unknown>)?.quantity || 0)));
          if (isValidId(pid) && qty > 0) {
            qtyByProduct.set(pid, (qtyByProduct.get(pid) || 0) + qty);
          }
        }
      }
      const pSnaps = await Promise.all(
        Array.from(qtyByProduct.keys()).map((pid) => tx.get(adminDb.doc(`products/${pid}`))),
      );
      for (const pSnap of pSnaps) {
        if (!pSnap.exists) continue;
        const restoreQty = qtyByProduct.get(pSnap.id) || 0;
        const curStock = Math.max(0, Number(pSnap.data()?.stock || 0));
        tx.update(pSnap.ref, { stock: curStock + restoreQty, updatedAt: now });
      }
      stockRestored = true;
    }

    // Release seller escrow on delivered orders (only if paid or COD)
    const isPaymentCleared = order.paymentStatus === 'paid' || order.paymentMethod === 'cod';
    const sellerOwnerSet = new Set<string>();
    for (const d of soSnap.docs) {
      const so = d.data() || {};
      if (so.sellerOwnerId) sellerOwnerSet.add(String(so.sellerOwnerId));
    }
    const shouldReverseSellers = nextStatus === 'cancelled' || nextStatus === 'refunded';
    const sellerUserSnaps =
      (nextStatus === 'delivered' && isPaymentCleared) || shouldReverseSellers
        ? await Promise.all(
            Array.from(sellerOwnerSet).map((oid) => tx.get(adminDb.doc(`users/${oid}`))),
          )
        : [];
    const sellerUserMap = new Map<string, number>();
    for (const uSnap of sellerUserSnaps) {
      if (uSnap.exists) {
        sellerUserMap.set(uSnap.id, Math.max(0, Number(uSnap.data()?.sellerWalletBalance || 0)));
      }
    }

    for (const d of soSnap.docs) {
      const so = d.data() || {};
      const soPatch: Record<string, unknown> = {
        fulfillmentStatus: nextStatus === 'pending' ? so.fulfillmentStatus : nextStatus,
        ...(nextStatus === 'delivered' && (order.paymentMethod === 'cod' || so.paymentMethod === 'cod')
          ? { paymentStatus: 'paid' }
          : {}),
        updatedAt: now,
      };
      if (shouldReverseSellers) {
        const ownerId = String(so.sellerOwnerId || '');
        const rev = computeSellerEarningReversal({
          sellerWalletBalance: sellerUserMap.get(ownerId) ?? 0,
          creditedNetAmount: Number(so.sellerNetAmount || 0),
          sellerWalletCredited: so.sellerWalletCredited === true,
          sellerWalletReversed: so.sellerWalletReversed === true,
        });
        if (rev.shouldReverse && ownerId && sellerUserMap.has(ownerId)) {
          sellerUserMap.set(ownerId, rev.newBalance);
          tx.update(adminDb.doc(`users/${ownerId}`), {
            sellerWalletBalance: rev.newBalance,
            updatedAt: now,
          });
          const revId = `WTX-REVERSAL-${d.id}`;
          tx.set(
            adminDb.doc(`wallet_transactions/${revId}`),
            buildServerLedgerEntry({
              id: revId,
              userId: ownerId,
              walletType: 'seller',
              type: 'seller_reversal',
              amount: rev.debitedAmount,
              previousBalance: rev.previousBalance,
              newBalance: rev.newBalance,
              orderId,
              sellerOrderId: d.id,
              relatedId: orderId,
              adminId: admin.uid,
              method: 'escrow',
              note:
                rev.shortfallAmount > 0
                  ? `Reversal for ${nextStatus} order #${orderId} (shortfall PKR ${rev.shortfallAmount} already withdrawn)`
                  : `Reversal for ${nextStatus} order #${orderId}`,
              status: 'completed',
              createdAt: now,
            }),
          );
          soPatch.sellerWalletReversed = true;
          soPatch.sellerWalletReversedAt = now;
          if (rev.shortfallAmount > 0) soPatch.reversalShortfall = rev.shortfallAmount;
        }
        soPatch.settlementStatus = nextStatus === 'refunded' ? 'reversed' : 'cancelled';
      } else if (
        nextStatus === 'delivered' &&
        isPaymentCleared &&
        so.sellerWalletCredited !== true &&
        so.sellerOwnerId &&
        sellerUserMap.has(String(so.sellerOwnerId))
      ) {
        const netAmt = Math.max(0, Number(so.sellerNetAmount || 0));
        if (netAmt > 0) {
          const curBal = sellerUserMap.get(String(so.sellerOwnerId)) || 0;
          const nextBal = Math.round((curBal + netAmt) * 100) / 100;
          sellerUserMap.set(String(so.sellerOwnerId), nextBal);
          tx.update(adminDb.doc(`users/${so.sellerOwnerId}`), {
            sellerWalletBalance: nextBal,
            updatedAt: now,
          });
          const earnId = `WTX-EARN-${d.id}`;
          tx.set(
            adminDb.doc(`wallet_transactions/${earnId}`),
            buildServerLedgerEntry({
              id: earnId,
              userId: String(so.sellerOwnerId),
              walletType: 'seller',
              type: 'seller_earning',
              amount: netAmt,
              previousBalance: curBal,
              newBalance: nextBal,
              orderId,
              sellerOrderId: d.id,
              relatedId: orderId,
              adminId: admin.uid,
              method: order.paymentMethod === 'cod' ? 'cod' : 'escrow',
              note: `Delivered order #${orderId}`,
              status: 'completed',
              createdAt: now,
            }),
          );
          soPatch.sellerWalletCredited = true;
          soPatch.sellerWalletCreditedAt = now;
          soPatch.settlementStatus = 'credited';
        }
      }
      if (restoredSellerOrderIds.has(d.id)) {
        soPatch.stockRestored = true;
      }
      tx.update(d.ref, soPatch);
    }

    tx.update(orderRef, {
      orderStatus: nextStatus,
      ...(nextStatus === 'delivered' && order.paymentMethod === 'cod' ? { paymentStatus: 'paid' } : {}),
      ...(refundedAmount > 0 ? { paymentStatus: 'refunded', buyerWalletRefunded: true } : {}),
      ...(stockRestored ? { stockRestored: true } : {}),
      updatedAt: now,
      statusHistory: FieldValue.arrayUnion({
        status: nextStatus,
        updatedBy: admin.email || admin.uid,
        note,
        timestamp: now,
      }),
    });

    if (refundedAmount > 0) {
      const paymentTxId = `PTX-${orderId}`.slice(0, 128);
      tx.set(
        adminDb.doc(`paymentTransactions/${paymentTxId}`),
        {
          id: paymentTxId,
          orderId,
          buyerId: String(order.buyerId || ''),
          status: 'refunded',
          verifiedBy: admin.email || admin.uid,
          updatedAt: now,
        },
        { merge: true },
      );
    }

    return { previousStatus: current, nextStatus, refundedAmount };
  });

  await writeActivityLog({
    adminId: admin.uid,
    adminEmail: admin.email,
    adminRole: admin.role,
    action: 'order_status_updated',
    module: 'orders',
    targetType: 'order',
    targetId: orderId,
    details: `Order ${outcome.previousStatus} -> ${outcome.nextStatus}${outcome.refundedAmount > 0 ? ` (Refunded PKR ${outcome.refundedAmount})` : ''}. ${note}`,
  });

  return { ok: true, orderId, ...outcome };
});

export const sellerUpdateFulfillment = onCall({ maxInstances: 10 }, async (request) => {
  const { uid } = requireAuth(request);
  const data = (request.data || {}) as Record<string, unknown>;
  const sellerOrderId = String(data.sellerOrderId || '');
  const nextStatus = String(data.fulfillmentStatus || '');
  const courierName = cleanText(data.courierName || '', 80);
  const trackingNumber = cleanText(data.trackingNumber || '', 80);

  if (!isValidId(sellerOrderId) || !(nextStatus in SELLER_FULFILLMENT_TRANSITIONS)) {
    throw new HttpsError('invalid-argument', 'Valid sellerOrderId and fulfillmentStatus are required.');
  }

  const soRef = adminDb.doc(`sellerOrders/${sellerOrderId}`);
  return adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(soRef);
    if (!snap.exists) {
      throw new HttpsError('not-found', 'Seller order not found.');
    }
    const so = snap.data() || {};
    if (so.sellerOwnerId !== uid) {
      throw new HttpsError('permission-denied', 'You can only update your own seller orders.');
    }
    const current = String(so.fulfillmentStatus || 'pending');
    if (current !== nextStatus && !canTransitionStatus(SELLER_FULFILLMENT_TRANSITIONS, current, nextStatus)) {
      throw new HttpsError(
        'failed-precondition',
        `Sellers cannot move order status from "${current}" to "${nextStatus}".`,
      );
    }

    const orderRef = adminDb.doc(`orders/${so.orderId}`);
    const [parentSnap, sellerUserSnap] = await Promise.all([
      tx.get(orderRef),
      tx.get(adminDb.doc(`users/${uid}`)),
    ]);
    const parentOrder = parentSnap.exists ? parentSnap.data() || {} : {};

    if (parentOrder.orderStatus === 'cancelled' || parentOrder.orderStatus === 'refunded') {
      throw new HttpsError('failed-precondition', 'Cannot fulfill a cancelled or refunded order.');
    }
    if (parentOrder.paymentStatus === 'payment_rejected' || parentOrder.paymentStatus === 'failed') {
      throw new HttpsError('failed-precondition', 'Order payment was rejected.');
    }

    const resolvedTracking = trackingNumber || String(so.trackingNumber || '').trim();
    if (nextStatus === 'shipped' && resolvedTracking.length < 3) {
      throw new HttpsError(
        'failed-precondition',
        'A valid Courier Tracking Number is required to mark an order as Shipped.',
      );
    }

    const now = new Date().toISOString();
    let creditedAmount = 0;
    const patch: Record<string, unknown> = {
      fulfillmentStatus: nextStatus,
      courierName: courierName || so.courierName || '',
      trackingNumber: resolvedTracking,
      updatedAt: now,
    };

    const qtyToRestore = new Map<string, number>();
    let restoreSnaps: FirebaseFirestore.DocumentSnapshot[] = [];
    if (nextStatus === 'cancelled' && so.stockRestored !== true) {
      const soItems = Array.isArray(so.items) ? so.items : [];
      for (const it of soItems) {
        const pid = String((it as Record<string, unknown>)?.productId || '');
        const qty = Math.max(0, Math.floor(Number((it as Record<string, unknown>)?.quantity || 0)));
        if (isValidId(pid) && qty > 0) {
          qtyToRestore.set(pid, (qtyToRestore.get(pid) || 0) + qty);
        }
      }
      if (qtyToRestore.size > 0) {
        restoreSnaps = await Promise.all(
          Array.from(qtyToRestore.keys()).map((pid) => tx.get(adminDb.doc(`products/${pid}`))),
        );
      }
    }

    if (nextStatus === 'delivered') {
      const paymentCleared =
        parentOrder.paymentStatus === 'paid' || parentOrder.paymentMethod === 'cod';
      if (!paymentCleared) {
        throw new HttpsError(
          'failed-precondition',
          'Order payment must be verified by Admin before marking Delivered.',
        );
      }
      if (so.sellerWalletCredited !== true && sellerUserSnap.exists) {
        const netAmt = Math.max(0, Number(so.sellerNetAmount || 0));
        if (netAmt > 0) {
          const curBal = Math.max(0, Number(sellerUserSnap.data()?.sellerWalletBalance || 0));
          const nextBal = Math.round((curBal + netAmt) * 100) / 100;
          tx.update(sellerUserSnap.ref, {
            sellerWalletBalance: nextBal,
            updatedAt: now,
          });
          const earnId = `WTX-EARN-${sellerOrderId}`;
          tx.set(
            adminDb.doc(`wallet_transactions/${earnId}`),
            buildServerLedgerEntry({
              id: earnId,
              userId: uid,
              walletType: 'seller',
              type: 'seller_earning',
              amount: netAmt,
              previousBalance: curBal,
              newBalance: nextBal,
              orderId: String(so.orderId || ''),
              sellerOrderId,
              relatedId: String(so.orderId || sellerOrderId),
              method: parentOrder.paymentMethod === 'cod' ? 'cod' : 'escrow',
              note: `Delivered order #${so.orderId}`,
              status: 'completed',
              createdAt: now,
            }),
          );
          patch.sellerWalletCredited = true;
          patch.sellerWalletCreditedAt = now;
          patch.settlementStatus = 'credited';
          creditedAmount = netAmt;
        }
      }
    }

    if (nextStatus === 'cancelled' && so.stockRestored !== true) {
      for (const pSnap of restoreSnaps) {
        if (!pSnap.exists) continue;
        const restoreQty = qtyToRestore.get(pSnap.id) || 0;
        const curStock = Math.max(0, Number(pSnap.data()?.stock || 0));
        tx.update(pSnap.ref, { stock: curStock + restoreQty, updatedAt: now });
      }
      patch.stockRestored = true;
    }

    tx.update(soRef, patch);

    return {
      ok: true,
      sellerOrderId,
      fulfillmentStatus: nextStatus,
      creditedAmount,
      updatedAt: now,
    };
  });
});

export const adminProcessRefund = onCall({ maxInstances: 10 }, async (request) => {
  const admin = await requireAdmin(
    request,
    ['super_admin', 'finance_manager', 'operations_admin', 'order_manager'],
    'returns',
  );
  const data = (request.data || {}) as Record<string, unknown>;
  const orderId = String(data.orderId || '');
  const disputeId = data.disputeId ? String(data.disputeId) : '';
  const approve = data.approve === true;
  const note = cleanText(data.note || '', 500);
  const refundReferenceId = cleanText(data.refundReferenceId || '', 128);

  if (!isValidId(orderId)) {
    throw new HttpsError('invalid-argument', 'Valid orderId is required.');
  }
  if (disputeId && !isValidId(disputeId)) {
    throw new HttpsError('invalid-argument', 'Invalid disputeId.');
  }

  const orderRef = adminDb.doc(`orders/${orderId}`);
  const outcome = await adminDb.runTransaction(async (tx) => {
    const [orderSnap, soSnap, disputeSnap] = await Promise.all([
      tx.get(orderRef),
      tx.get(adminDb.collection('sellerOrders').where('orderId', '==', orderId)),
      disputeId ? tx.get(adminDb.doc(`disputes/${disputeId}`)) : Promise.resolve(null),
    ]);
    if (!orderSnap.exists) {
      throw new HttpsError('not-found', 'Order not found.');
    }
    const order = orderSnap.data() || {};
    const now = new Date().toISOString();
    let refundedAmount = 0;

    if (approve) {
      const requestedRefundAmt =
        typeof data.refundAmount === 'number' && Number.isFinite(data.refundAmount)
          ? data.refundAmount
          : undefined;
      const refundCheck = validateRefundAmount({
        orderGrandTotal: Number(order.grandTotal || 0),
        paymentStatus: String(order.paymentStatus || ''),
        alreadyRefunded: order.buyerWalletRefunded === true,
        requestedAmount: requestedRefundAmt,
      });

      if (order.buyerWalletRefunded === true || order.paymentStatus === 'refunded') {
        throw new HttpsError('failed-precondition', 'This order has already been refunded.');
      }

      if (requestedRefundAmt !== undefined && order.paymentStatus === 'paid' && !refundCheck.allowed) {
        throw new HttpsError('invalid-argument', refundCheck.reason || 'Invalid refund amount.');
      }

      if (refundCheck.allowed && order.buyerId) {
        const buyerRef = adminDb.doc(`users/${order.buyerId}`);
        const buyerSnap = await tx.get(buyerRef);
        const amt = refundCheck.refundAmount;
        if (buyerSnap.exists && amt > 0) {
          const curBal = Math.max(
            0,
            Number(buyerSnap.data()?.buyerWalletBalance ?? buyerSnap.data()?.walletBalance ?? 0) || 0,
          );
          const nextBuyerBal = Math.round((curBal + amt) * 100) / 100;
          tx.update(buyerRef, {
            buyerWalletBalance: nextBuyerBal,
            updatedAt: now,
          });
          const txId = `WTX-REFUND-${orderId}`;
          const finalRef = refundReferenceId || `WALLET-REF-${orderId}`;
          tx.set(
            adminDb.doc(`wallet_transactions/${txId}`),
            buildServerLedgerEntry({
              id: txId,
              userId: String(order.buyerId),
              walletType: 'buyer',
              type: 'refund',
              amount: amt,
              previousBalance: curBal,
              newBalance: nextBuyerBal,
              orderId,
              relatedId: disputeId || orderId,
              adminId: admin.uid,
              method: String(order.paymentMethod || 'buyer_wallet'),
              adminTid: finalRef,
              note: note || `Refund approved for order #${orderId}`,
              status: 'completed',
              createdAt: now,
            }),
          );
          refundedAmount = amt;
        }
      }

      // Reverse any previously credited seller earnings cleanly (prevent negative balance)
      const sellerOwners = new Set<string>();
      for (const d of soSnap.docs) {
        const so = d.data() || {};
        if (so.sellerOwnerId && so.sellerWalletCredited === true && so.sellerWalletReversed !== true) {
          sellerOwners.add(String(so.sellerOwnerId));
        }
      }
      const sellerSnaps = sellerOwners.size > 0
        ? await Promise.all(Array.from(sellerOwners).map((oid) => tx.get(adminDb.doc(`users/${oid}`))))
        : [];
      const sellerBalMap = new Map<string, number>();
      for (const sSnap of sellerSnaps) {
        if (sSnap.exists) {
          sellerBalMap.set(sSnap.id, Math.max(0, Number(sSnap.data()?.sellerWalletBalance || 0)));
        }
      }

      tx.update(orderRef, {
        orderStatus: 'refunded',
        ...(refundedAmount > 0 ? { paymentStatus: 'refunded', buyerWalletRefunded: true, refundedAmount } : {}),
        updatedAt: now,
      });
      for (const d of soSnap.docs) {
        const so = d.data() || {};
        const soPatch: Record<string, unknown> = {
          fulfillmentStatus: 'refunded',
          settlementStatus: 'reversed',
          updatedAt: now,
        };
        const ownerId = String(so.sellerOwnerId || '');
        const rev = computeSellerEarningReversal({
          sellerWalletBalance: sellerBalMap.get(ownerId) ?? 0,
          creditedNetAmount: Number(so.sellerNetAmount || 0),
          sellerWalletCredited: so.sellerWalletCredited === true,
          sellerWalletReversed: so.sellerWalletReversed === true,
        });
        if (rev.shouldReverse && ownerId && sellerBalMap.has(ownerId)) {
          sellerBalMap.set(ownerId, rev.newBalance);
          tx.update(adminDb.doc(`users/${ownerId}`), {
            sellerWalletBalance: rev.newBalance,
            updatedAt: now,
          });
          const revId = `WTX-REVERSAL-${d.id}`;
          tx.set(
            adminDb.doc(`wallet_transactions/${revId}`),
            buildServerLedgerEntry({
              id: revId,
              userId: ownerId,
              walletType: 'seller',
              type: 'seller_reversal',
              amount: rev.debitedAmount,
              previousBalance: rev.previousBalance,
              newBalance: rev.newBalance,
              orderId,
              sellerOrderId: d.id,
              relatedId: disputeId || orderId,
              adminId: admin.uid,
              method: 'escrow',
              note:
                rev.shortfallAmount > 0
                  ? `Refund reversal for order #${orderId} (shortfall PKR ${rev.shortfallAmount} already withdrawn)`
                  : `Refund reversal for order #${orderId}`,
              status: 'completed',
              createdAt: now,
            }),
          );
          soPatch.sellerWalletReversed = true;
          soPatch.sellerWalletReversedAt = now;
          if (rev.shortfallAmount > 0) soPatch.reversalShortfall = rev.shortfallAmount;
        }
        tx.update(d.ref, soPatch);
      }
      if (refundedAmount > 0) {
        const paymentTxId = `PTX-${orderId}`.slice(0, 128);
        tx.set(
          adminDb.doc(`paymentTransactions/${paymentTxId}`),
          {
            id: paymentTxId,
            orderId,
            buyerId: String(order.buyerId || ''),
            status: 'refunded',
            ...(refundReferenceId ? { gatewayReference: refundReferenceId } : {}),
            verifiedBy: admin.email || admin.uid,
            updatedAt: now,
          },
          { merge: true },
        );
      }
      if (disputeSnap && disputeSnap.exists) {
        tx.update(disputeSnap.ref, {
          status: 'resolved',
          returnStatus: 'received',
          refundStatus: refundReferenceId ? 'confirmed_by_gateway' : 'approved',
          ...(refundReferenceId ? { refundReferenceId } : {}),
          ...(note ? { resolutionNote: note } : {}),
          updatedAt: now,
        });
      }
    } else {
      if (order.orderStatus === 'refund_requested') {
        tx.update(orderRef, { orderStatus: 'delivered', updatedAt: now });
      }
      if (disputeSnap && disputeSnap.exists) {
        tx.update(disputeSnap.ref, {
          status: 'rejected',
          returnStatus: 'rejected',
          refundStatus: 'rejected',
          ...(note ? { resolutionNote: note } : {}),
          updatedAt: now,
        });
      }
    }

    return {
      buyerId: String(order.buyerId || ''),
      refundedAmount,
      approved: approve,
    };
  });

  await writeActivityLog({
    adminId: admin.uid,
    adminEmail: admin.email,
    adminRole: admin.role,
    action: approve ? 'refund_approved' : 'refund_rejected',
    module: 'returns',
    targetType: disputeId ? 'dispute' : 'order',
    targetId: disputeId || orderId,
    details: `${approve ? 'Approved' : 'Rejected'} refund for order ${orderId}${outcome.refundedAmount > 0 ? ` (PKR ${outcome.refundedAmount} credited to Buyer Wallet)` : ''}. ${note}`,
  });

  if (outcome.buyerId) {
    const notifId = `NTF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    await adminDb.doc(`notifications/${notifId}`).set({
      id: notifId,
      audience: 'customer',
      recipientId: outcome.buyerId,
      type: 'refund',
      title: approve ? `Refund Approved (${orderId})` : `Refund Rejected (${orderId})`,
      message: approve
        ? outcome.refundedAmount > 0
          ? `PKR ${outcome.refundedAmount.toLocaleString()} has been credited to your Buyer Wallet.`
          : `Your return/refund for order ${orderId} was approved.`
        : `Your refund request for order ${orderId} was declined.${note ? ` Note: ${note}` : ''}`,
      read: false,
      deliveryChannel: 'in_app',
      createdAt: new Date().toISOString(),
    });
  }

  return { ok: true, orderId, ...outcome };
});

// =========================================================================
// 6. Seller Replies on Disputes & Reviews
// =========================================================================
export const sellerRespondDispute = onCall({ maxInstances: 10 }, async (request) => {
  const { uid } = requireAuth(request);
  const data = (request.data || {}) as Record<string, unknown>;
  const disputeId = String(data.disputeId || '');
  const responseText = cleanText(data.sellerResponse || '', 1000);

  if (!isValidId(disputeId) || responseText.length < 3) {
    throw new HttpsError('invalid-argument', 'Valid disputeId and sellerResponse (min 3 chars) required.');
  }

  const disputeRef = adminDb.doc(`disputes/${disputeId}`);
  const snap = await disputeRef.get();
  if (!snap.exists) {
    throw new HttpsError('not-found', 'Dispute record not found.');
  }
  const dData = snap.data() || {};
  let authorized = dData.sellerOwnerId === uid;
  if (!authorized && isValidId(dData.sellerId)) {
    const sSnap = await adminDb.doc(`sellers/${dData.sellerId}`).get();
    authorized = sSnap.exists && sSnap.data()?.ownerId === uid;
  }
  if (!authorized) {
    throw new HttpsError('permission-denied', 'You can only respond to disputes for your own store.');
  }

  const now = new Date().toISOString();
  await disputeRef.update({
    sellerResponse: responseText,
    updatedAt: now,
    history: FieldValue.arrayUnion({
      action: 'seller_responded',
      note: responseText,
      actor: 'seller',
      timestamp: now,
    }),
  });
  return { ok: true, disputeId, updatedAt: now };
});

export const sellerReplyReview = onCall({ maxInstances: 10 }, async (request) => {
  const { uid } = requireAuth(request);
  const data = (request.data || {}) as Record<string, unknown>;
  const reviewId = String(data.reviewId || '');
  const replyText = cleanText(data.sellerReply || '', 600);

  if (!isValidId(reviewId) || replyText.length < 2) {
    throw new HttpsError('invalid-argument', 'Valid reviewId and reply required.');
  }

  const revRef = adminDb.doc(`reviews/${reviewId}`);
  const revSnap = await revRef.get();
  if (!revSnap.exists) {
    throw new HttpsError('not-found', 'Review not found.');
  }
  const rev = revSnap.data() || {};
  const prodSnap = isValidId(rev.productId)
    ? await adminDb.doc(`products/${rev.productId}`).get()
    : null;
  if (!prodSnap || !prodSnap.exists || prodSnap.data()?.ownerId !== uid) {
    throw new HttpsError('permission-denied', 'You can only reply to reviews on your own products.');
  }

  const now = new Date().toISOString();
  await revRef.update({
    sellerReply: replyText,
    sellerRepliedAt: now,
    updatedAt: now,
  });
  return { ok: true, reviewId, sellerRepliedAt: now };
});

// =========================================================================
// 7. Product Moderation (Admin Only)
// =========================================================================
export const adminModerateProduct = onCall({ maxInstances: 10 }, async (request) => {
  const admin = await requireAdmin(request, ['super_admin', 'product_manager'], 'moderation');
  const data = (request.data || {}) as Record<string, unknown>;
  const productId = String(data.productId || '');
  const action = String(data.action || '');

  if (!isValidId(productId) || !['approved', 'rejected', 'suspended'].includes(action)) {
    throw new HttpsError('invalid-argument', 'Valid productId and action are required.');
  }

  const nextStatus =
    action === 'approved' ? 'active' : action === 'rejected' ? 'archived' : 'draft';
  const now = new Date().toISOString();
  const prodRef = adminDb.doc(`products/${productId}`);
  const snap = await prodRef.get();
  if (!snap.exists) {
    throw new HttpsError('not-found', 'Product not found.');
  }

  await prodRef.update({
    status: nextStatus,
    moderationStatus: action,
    updatedAt: now,
  });

  await writeActivityLog({
    adminId: admin.uid,
    adminEmail: admin.email,
    adminRole: admin.role,
    action: `product_${action}`,
    module: 'moderation',
    targetType: 'product',
    targetId: productId,
    details: `Moderated product "${snap.data()?.title || productId}" -> ${action}`,
  });

  return { ok: true, productId, status: nextStatus, moderationStatus: action };
});

// =========================================================================
// 8. Admin Role & Custom Claims Management (Super Admin Only)
// =========================================================================
export const setAdminRoleClaim = onCall({ maxInstances: 5 }, async (request) => {
  const caller = await requireSuperAdmin(request);
  const data = (request.data || {}) as Record<string, unknown>;
  const targetUid = String(data.targetUid || '');
  const role = String(data.role || '');
  const permissions = Array.isArray(data.permissions)
    ? data.permissions.filter((p): p is string => typeof p === 'string').slice(0, 40)
    : [];

  if (!isValidId(targetUid)) {
    throw new HttpsError('invalid-argument', 'Valid targetUid is required.');
  }
  if (role !== 'revoke' && !VALID_ADMIN_ROLES.includes(role as AdminRoleKey)) {
    throw new HttpsError('invalid-argument', 'Invalid admin role specified.');
  }

  // Prevent removing or downgrading the last active super_admin
  const targetAdminRef = adminDb.doc(`admins/${targetUid}`);
  const targetSnap = await targetAdminRef.get();
  if (
    targetSnap.exists &&
    targetSnap.data()?.role === 'super_admin' &&
    targetSnap.data()?.active !== false &&
    role !== 'super_admin'
  ) {
    const activeSuperAdmins = await adminDb
      .collection('admins')
      .where('role', '==', 'super_admin')
      .where('active', '==', true)
      .get();
    if (activeSuperAdmins.size <= 1) {
      throw new HttpsError(
        'failed-precondition',
        'Cannot remove or downgrade the last active Super Admin.',
      );
    }
  }

  const targetUser = await adminAuth.getUser(targetUid);
  const now = new Date().toISOString();

  if (role === 'revoke') {
    await adminAuth.setCustomUserClaims(targetUid, {
      super_admin: false,
      admin: false,
      adminRole: null,
    });
    await targetAdminRef.set(
      { active: false, updatedAt: now, updatedBy: caller.uid },
      { merge: true },
    );
  } else {
    const typedRole = role as AdminRoleKey;
    await adminAuth.setCustomUserClaims(targetUid, {
      super_admin: typedRole === 'super_admin',
      admin: true,
      adminRole: typedRole,
    });
    await targetAdminRef.set(
      {
        uid: targetUid,
        email: targetUser.email || '',
        displayName: targetUser.displayName || targetUser.email || 'Admin',
        role: typedRole,
        active: true,
        permissions,
        updatedAt: now,
        updatedBy: caller.uid,
      },
      { merge: true },
    );
  }

  await writeActivityLog({
    adminId: caller.uid,
    adminEmail: caller.email,
    adminRole: caller.role,
    action: role === 'revoke' ? 'admin_claim_revoked' : 'admin_claim_updated',
    module: 'admins',
    targetType: 'admin',
    targetId: targetUid,
    details: `Updated admin role for ${targetUser.email || targetUid} -> ${role}.`,
  });

  return { ok: true, targetUid, role };
});

// =========================================================================
// 8. Pakistan Payment Gateway Initiation & Verified Webhook Callback
// =========================================================================
export const initiateOrderPayment = onCall({ maxInstances: 10 }, async (request) => {
  const { uid } = requireAuth(request);
  const data = (request.data || {}) as Record<string, unknown>;
  const orderId = String(data.orderId || '');
  if (!isValidId(orderId)) {
    throw new HttpsError('invalid-argument', 'Valid orderId is required.');
  }

  const orderSnap = await adminDb.doc(`orders/${orderId}`).get();
  if (!orderSnap.exists) {
    throw new HttpsError('not-found', 'Order not found.');
  }
  const order = orderSnap.data() || {};
  if (order.buyerId !== uid) {
    throw new HttpsError('permission-denied', 'You can only initiate payment for your own order.');
  }
  if (order.paymentStatus === 'paid') {
    return { ok: true, mode: 'already_paid', status: 'paid', orderId };
  }

  const paymentMethod = String(order.paymentMethod || '') as PaymentMethod;
  const amountPKR = Math.round(Math.max(0, Number(order.grandTotal || 0)));
  const readiness = getPaymentGatewayReadiness(process.env);
  const nowIso = new Date().toISOString();
  const txId = `PTX-${orderId}`.slice(0, 128);

  if (paymentMethod === 'cod') {
    const rec = buildPaymentTransactionRecord({
      id: txId,
      orderId,
      buyerId: uid,
      paymentMethod: 'cod',
      amountPKR,
      currency: 'PKR',
      status: 'cod_pending',
      nowIso,
    });
    await adminDb.doc(`paymentTransactions/${txId}`).set(rec, { merge: true });
    return { ok: true, mode: 'cod', status: 'cod_pending', transactionRecord: rec };
  }

  if (paymentMethod === 'jazzcash') {
    const jc = readiness.jazzcash;
    if (!jc.gatewayReady) {
      return {
        ok: true,
        mode: 'manual_verification_required',
        status: 'pending_verification',
        missingEnvVars: jc.missingEnvVars,
        message: jc.notes,
      };
    }
    const txnRefNo = `T${Date.now()}${orderId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8)}`.slice(0, 20);
    const rawPayload: Record<string, string> = {
      pp_Version: '1.1',
      pp_TxnType: 'MWALLET',
      pp_Language: 'EN',
      pp_MerchantID: String(process.env.JAZZCASH_MERCHANT_ID || '').trim(),
      pp_Password: String(process.env.JAZZCASH_PASSWORD || '').trim(),
      pp_TxnRefNo: txnRefNo,
      pp_Amount: String(amountPKR * 100),
      pp_TxnCurrency: 'PKR',
      pp_TxnDateTime: nowIso.replace(/[-:TZ.]/g, '').slice(0, 14),
      pp_BillReference: orderId.slice(0, 20),
      pp_Description: `AbbasiHub Order ${orderId}`.slice(0, 100),
      pp_ReturnURL: String(process.env.JAZZCASH_RETURN_URL || '').trim(),
    };
    const secureHash = computeJazzCashSecureHash(
      rawPayload,
      String(process.env.JAZZCASH_INTEGRITY_SALT || ''),
    );
    const { pp_Password: _redacted, ...safePayload } = rawPayload;
    return {
      ok: true,
      mode: 'gateway_redirect',
      environment: jc.environment,
      checkoutUrl: String(process.env.JAZZCASH_CHECKOUT_URL || '').trim(),
      signedPayload: { ...safePayload, pp_SecureHash: secureHash },
    };
  }

  if (paymentMethod === 'easypaisa') {
    const ep = readiness.easypaisa;
    if (!ep.gatewayReady) {
      return {
        ok: true,
        mode: 'manual_verification_required',
        status: 'pending_verification',
        missingEnvVars: ep.missingEnvVars,
        message: ep.notes,
      };
    }
    const signedFields: Record<string, string> = {
      amount: String(amountPKR.toFixed(2)),
      orderRefNum: orderId,
      postBackURL: String(process.env.EASYPAISA_RETURN_URL || '').trim(),
      storeId: String(process.env.EASYPAISA_STORE_ID || '').trim(),
    };
    const signature = computeEasypaisaHash(
      signedFields,
      String(process.env.EASYPAISA_HASH_KEY || ''),
    );
    return {
      ok: true,
      mode: 'gateway_redirect',
      environment: ep.environment,
      checkoutUrl: String(process.env.EASYPAISA_CHECKOUT_URL || '').trim(),
      signedPayload: { ...signedFields, signature },
    };
  }

  return {
    ok: true,
    mode: 'manual_verification_required',
    status: 'pending_verification',
    missingEnvVars: readiness.bank.missingEnvVars,
    message: readiness.bank.notes,
  };
});

export const paymentGatewayWebhook = onRequest({ maxInstances: 10 }, async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'METHOD_NOT_ALLOWED' });
    return;
  }

  const provider = String(req.query.provider || '').trim().toLowerCase();
  if (provider !== 'jazzcash' && provider !== 'easypaisa' && provider !== 'bank') {
    res.status(400).json({ ok: false, error: 'UNSUPPORTED_PROVIDER' });
    return;
  }

  const payload = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  let orderId = '';
  let transactionRef = '';
  let responseCode = '';
  let paidAmountPKR = 0;
  let currency = 'PKR';

  if (provider === 'jazzcash') {
    const salt = String(process.env.JAZZCASH_INTEGRITY_SALT || '').trim();
    if (!salt) {
      res.status(503).json({ ok: false, error: 'GATEWAY_NOT_CONFIGURED' });
      return;
    }
    if (!verifyJazzCashCallbackHash(payload as Record<string, string | number | undefined | null>, salt)) {
      res.status(401).json({ ok: false, error: 'INVALID_SIGNATURE' });
      return;
    }
    orderId = String(payload.pp_BillReference || payload.orderId || '').trim();
    transactionRef = String(payload.pp_TxnRefNo || payload.pp_RetreivalReferenceNo || '').trim();
    responseCode = String(payload.pp_ResponseCode || '').trim();
    paidAmountPKR = payload.pp_Amount !== undefined ? Number(payload.pp_Amount) / 100 : Number(payload.amountPKR || 0);
    currency = String(payload.pp_TxnCurrency || 'PKR');
  } else if (provider === 'easypaisa') {
    const hashKey = String(process.env.EASYPAISA_HASH_KEY || '').trim();
    if (!hashKey) {
      res.status(503).json({ ok: false, error: 'GATEWAY_NOT_CONFIGURED' });
      return;
    }
    if (!verifyEasypaisaCallbackHash(payload as Record<string, string | number | undefined | null>, hashKey)) {
      res.status(401).json({ ok: false, error: 'INVALID_SIGNATURE' });
      return;
    }
    orderId = String(payload.orderRefNum || payload.orderId || '').trim();
    transactionRef = String(payload.transactionRefNumber || payload.txnRef || '').trim();
    responseCode = String(payload.responseCode || payload.status || '').trim();
    paidAmountPKR = Number(payload.amount || payload.paidAmountPKR || 0);
    currency = String(payload.currency || 'PKR');
  } else {
    const bankSecret = String(process.env.BANK_TRANSFER_WEBHOOK_SECRET || '').trim();
    if (!bankSecret) {
      res.status(503).json({ ok: false, error: 'GATEWAY_NOT_CONFIGURED' });
      return;
    }
    const rawBody = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(payload);
    const sigHeader = String(req.headers['x-webhook-signature'] || req.headers['x-abbasihub-signature'] || '');
    if (!verifyBankWebhookSignature(rawBody, sigHeader, bankSecret)) {
      res.status(401).json({ ok: false, error: 'INVALID_SIGNATURE' });
      return;
    }
    orderId = String(payload.orderId || '').trim();
    transactionRef = String(payload.transactionRef || payload.tid || '').trim();
    responseCode = String(payload.status || payload.responseCode || '').trim();
    paidAmountPKR = Number(payload.amountPKR || payload.amount || 0);
    currency = String(payload.currency || 'PKR');
  }

  if (!isValidId(orderId)) {
    res.status(400).json({ ok: false, error: 'MISSING_ORDER_REF' });
    return;
  }

  const orderRef = adminDb.doc(`orders/${orderId}`);
  const outcome = await adminDb.runTransaction(async (tx) => {
    const [orderSnap, soSnap] = await Promise.all([
      tx.get(orderRef),
      tx.get(adminDb.collection('sellerOrders').where('orderId', '==', orderId)),
    ]);
    if (!orderSnap.exists) {
      return { notFound: true as const };
    }
    const order = orderSnap.data() || {};
    const expectedAmount = Math.round(Math.max(0, Number(order.grandTotal || 0)));
    const candidateCode = responseCode.trim().toUpperCase();
    const callbackKey = `${provider}_${transactionRef.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '') || 'UNKNOWN'}_${candidateCode || 'NONE'}`.slice(0, 128);
    const lockRef = adminDb.doc(`paymentCallbackLocks/${callbackKey}`);
    const lockSnap = await tx.get(lockRef);

    const decision = evaluateGatewayCallbackOutcome({
      provider: provider as 'jazzcash' | 'easypaisa' | 'bank',
      transactionRef,
      responseCode,
      paidAmountPKR,
      expectedAmountPKR: expectedAmount,
      currency,
      currentStatus: String(order.paymentStatus || ''),
      alreadyProcessedCallback: lockSnap.exists,
    });

    if (decision.deduplicated) {
      return {
        notFound: false as const,
        deduplicated: true,
        status: decision.nextStatus,
        callbackKey: decision.callbackKey,
      };
    }

    const now = new Date().toISOString();
    const nextOrderPaymentStatus = decision.nextStatus === 'paid' ? 'paid' : 'failed';
    tx.set(lockRef, {
      callbackKey: decision.callbackKey,
      orderId,
      provider,
      status: decision.nextStatus,
      processedAt: now,
    });
    tx.update(orderRef, {
      paymentStatus: nextOrderPaymentStatus,
      paymentApprovedByAdmin: decision.nextStatus === 'paid',
      ...(transactionRef ? { tid: transactionRef, paymentTid: transactionRef } : {}),
      updatedAt: now,
    });
    for (const d of soSnap.docs) {
      tx.update(d.ref, {
        paymentStatus: nextOrderPaymentStatus,
        updatedAt: now,
      });
    }
    const paymentTxId = `PTX-${orderId}`.slice(0, 128);
    tx.set(
      adminDb.doc(`paymentTransactions/${paymentTxId}`),
      {
        id: paymentTxId,
        orderId,
        buyerId: String(order.buyerId || ''),
        paymentMethod: provider,
        provider,
        amountPKR: expectedAmount,
        currency: 'PKR',
        status: decision.nextStatus,
        ...(transactionRef ? { gatewayReference: transactionRef } : {}),
        ...(decision.reason ? { failureReason: decision.reason } : {}),
        verifiedBy: `webhook:${provider}`,
        updatedAt: now,
      },
      { merge: true },
    );

    return {
      notFound: false as const,
      deduplicated: false,
      status: decision.nextStatus,
      callbackKey: decision.callbackKey,
      reason: decision.reason,
    };
  });

  if (outcome.notFound) {
    res.status(404).json({ ok: false, error: 'ORDER_NOT_FOUND' });
    return;
  }

  res.status(200).json({ ok: true, ...outcome });
});

// ============================================================================
// TRIGGER: New Seller Request -> Admin Bell Notification + Email Queue
// ============================================================================
export const onSellerRequestCreatedNotifyAdmin = onDocumentCreated(
  'seller_requests/{reqId}',
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const data = snap.data() || {};
    const reqId = String(event.params.reqId || snap.id);
    const storeName = cleanText((data.store as Record<string, unknown> | undefined)?.storeName || 'New Store', 120);
    const applicantName = cleanText(
      (data.verification as Record<string, unknown> | undefined)?.fullName || data.username || 'New Seller',
      120,
    );
    const applicantEmail = cleanText(data.email || '', 180);
    const now = new Date().toISOString();
    const adminEmail = 'faiziabbas51214@gmail.com';
    const notifId = `NTF-SR-${reqId.slice(0, 64)}`;

    await Promise.allSettled([
      adminDb.doc(`notifications/${notifId}`).set(
        {
          id: notifId,
          audience: 'admin',
          recipientId: String(data.uid || reqId),
          recipientEmail: adminEmail,
          sellerEmail: applicantEmail,
          sellerName: applicantName,
          storeName,
          type: 'seller_registration',
          title: 'New Seller Request',
          message: `${applicantName} (${applicantEmail || 'No email'}) applied to open "${storeName}".`,
          read: false,
          deliveryChannel: 'email',
          createdAt: now,
        },
        { merge: true },
      ),
      adminDb.doc(`mail/SR-${reqId.slice(0, 64)}`).set(
        {
          to: [adminEmail],
          message: {
            subject: 'New Seller Request',
            text: `New Seller Request on ABBASIHUB\nSeller: ${applicantName}\nEmail: ${applicantEmail}\nStore: ${storeName}\nRequest ID: ${reqId}`,
          },
          createdAt: now,
        },
        { merge: true },
      ),
    ]);
  },
);

// =========================================================================
// Explicit Admin COD Cash Reconciliation
// =========================================================================
export const adminReconcileCodOrder = onCall({ maxInstances: 10 }, async (request) => {
  const admin = await requireAdmin(
    request,
    ['super_admin', 'finance_manager', 'operations_admin', 'order_manager'],
    'orders',
  );
  const data = (request.data || {}) as Record<string, unknown>;
  const orderId = String(data.orderId || '');
  const note = cleanText(data.note || '', 400);

  if (!isValidId(orderId)) {
    throw new HttpsError('invalid-argument', 'Valid orderId is required.');
  }

  const orderRef = adminDb.doc(`orders/${orderId}`);
  const outcome = await adminDb.runTransaction(async (tx) => {
    const [orderSnap, soSnap] = await Promise.all([
      tx.get(orderRef),
      tx.get(adminDb.collection('sellerOrders').where('orderId', '==', orderId)),
    ]);
    if (!orderSnap.exists) {
      throw new HttpsError('not-found', 'Order not found.');
    }
    const order = orderSnap.data() || {};
    if (String(order.paymentMethod || '').toLowerCase() !== 'cod') {
      throw new HttpsError('failed-precondition', 'Only Cash on Delivery orders can be COD-reconciled.');
    }
    if (order.orderStatus === 'cancelled' || order.orderStatus === 'refunded') {
      throw new HttpsError('failed-precondition', 'Cannot reconcile a cancelled or refunded order.');
    }

    const now = new Date().toISOString();
    const ownerIds = new Set<string>();
    for (const d of soSnap.docs) {
      const so = d.data() || {};
      if (so.sellerOwnerId && so.fulfillmentStatus !== 'cancelled' && so.sellerWalletCredited !== true) {
        ownerIds.add(String(so.sellerOwnerId));
      }
    }
    const ownerSnaps = ownerIds.size > 0
      ? await Promise.all(Array.from(ownerIds).map((oid) => tx.get(adminDb.doc(`users/${oid}`))))
      : [];
    const ownerBalMap = new Map<string, number>();
    for (const sSnap of ownerSnaps) {
      if (sSnap.exists) {
        ownerBalMap.set(sSnap.id, Math.max(0, Number(sSnap.data()?.sellerWalletBalance || 0)));
      }
    }

    let creditedSellers = 0;
    for (const d of soSnap.docs) {
      const so = d.data() || {};
      if (so.fulfillmentStatus === 'cancelled' || so.fulfillmentStatus === 'refunded') continue;
      const patch: Record<string, unknown> = {
        paymentStatus: 'paid',
        codReconciled: true,
        codReconciledBy: admin.email || admin.uid,
        codReconciledAt: now,
        updatedAt: now,
      };
      const ownerId = String(so.sellerOwnerId || '');
      const netAmt = Math.max(0, Number(so.sellerNetAmount || 0));
      if (so.sellerWalletCredited !== true && netAmt > 0 && ownerId && ownerBalMap.has(ownerId)) {
        const curBal = ownerBalMap.get(ownerId) || 0;
        const nextBal = Math.round((curBal + netAmt) * 100) / 100;
        ownerBalMap.set(ownerId, nextBal);
        tx.update(adminDb.doc(`users/${ownerId}`), {
          sellerWalletBalance: nextBal,
          updatedAt: now,
        });
        const earnId = `WTX-EARN-${d.id}`;
        tx.set(
          adminDb.doc(`wallet_transactions/${earnId}`),
          buildServerLedgerEntry({
            id: earnId,
            userId: ownerId,
            walletType: 'seller',
            type: 'seller_earning',
            amount: netAmt,
            previousBalance: curBal,
            newBalance: nextBal,
            orderId,
            sellerOrderId: d.id,
            relatedId: orderId,
            adminId: admin.uid,
            method: 'cod',
            note: note || `COD reconciled & released for order #${orderId}`,
            status: 'completed',
            createdAt: now,
          }),
        );
        patch.sellerWalletCredited = true;
        patch.sellerWalletCreditedAt = now;
        patch.settlementStatus = 'credited';
        creditedSellers += 1;
      }
      tx.update(d.ref, patch);
    }

    tx.update(orderRef, {
      paymentStatus: 'paid',
      codReconciled: true,
      codReconciledBy: admin.email || admin.uid,
      codReconciledAt: now,
      ...(note ? { codCollectionNote: note } : {}),
      updatedAt: now,
    });

    const ptxId = `PTX-${orderId}`.slice(0, 128);
    tx.set(
      adminDb.doc(`paymentTransactions/${ptxId}`),
      {
        id: ptxId,
        orderId,
        buyerId: String(order.buyerId || ''),
        paymentMethod: 'cod',
        provider: 'cod',
        amountPKR: Math.round(Math.max(0, Number(order.grandTotal || 0))),
        currency: String(order.currency || 'PKR'),
        status: 'paid',
        verifiedBy: admin.email || admin.uid,
        updatedAt: now,
      },
      { merge: true },
    );

    return { creditedSellers };
  });

  await writeActivityLog({
    adminId: admin.uid,
    adminEmail: admin.email,
    adminRole: admin.role,
    action: 'cod_reconciled',
    module: 'orders',
    targetType: 'order',
    targetId: orderId,
    details: `COD cash reconciled for order ${orderId} (credited ${outcome.creditedSellers} seller sub-order(s)). ${note}`,
  });

  return { ok: true, orderId, codReconciled: true, creditedSellers: outcome.creditedSellers };
});

