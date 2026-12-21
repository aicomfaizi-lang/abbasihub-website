import { onCall, HttpsError } from 'firebase-functions/v2/https';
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

type PaymentMethod =
  | 'cod'
  | 'jazzcash'
  | 'easypaisa'
  | 'card'
  | 'bank'
  | 'raast'
  | 'paypal'
  | 'apple_pay'
  | 'google_pay';

const ALLOWED_PAYMENT_METHODS: PaymentMethod[] = [
  'cod',
  'jazzcash',
  'easypaisa',
  'card',
  'bank',
  'raast',
  'paypal',
  'apple_pay',
  'google_pay',
];

const ORDER_STATUS_TRANSITIONS: Record<string, string[]> = {
  pending: ['placed', 'confirmed', 'packed', 'shipped', 'cancelled'],
  placed: ['confirmed', 'packed', 'shipped', 'cancelled'],
  confirmed: ['packed', 'shipped', 'out_for_delivery', 'cancelled'],
  packed: ['shipped', 'out_for_delivery', 'cancelled'],
  shipped: ['out_for_delivery', 'delivered', 'refund_requested'],
  out_for_delivery: ['delivered', 'refund_requested'],
  delivered: ['refund_requested', 'refunded'],
  refund_requested: ['refunded', 'delivered'],
  cancelled: [],
  refunded: [],
};

const SELLER_FULFILLMENT_TRANSITIONS: Record<string, string[]> = {
  pending: ['confirmed', 'packed', 'shipped', 'cancelled'],
  placed: ['confirmed', 'packed', 'shipped', 'cancelled'],
  confirmed: ['packed', 'shipped', 'cancelled'],
  packed: ['shipped', 'out_for_delivery', 'cancelled'],
  shipped: ['out_for_delivery', 'delivered'],
  out_for_delivery: ['delivered'],
  delivered: [],
  cancelled: [],
  return_requested: [],
  refunded: [],
};

const PAYOUT_TRANSITIONS: Record<string, string[]> = {
  pending: ['approved', 'rejected'],
  approved: ['paid', 'rejected'],
  paid: [],
  rejected: [],
};

function sanitizeKey(raw: unknown, fallbackPrefix: string): string {
  if (typeof raw === 'string' && /^[a-zA-Z0-9_-]{8,96}$/.test(raw.trim())) {
    return raw.trim();
  }
  return `${fallbackPrefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

// =========================================================================
// 1. Trusted Order Creation (Server-Side Pricing, Stock, Commission & Atomic Ledger)
// =========================================================================
export const createOrder = onCall({ maxInstances: 20 }, async (request) => {
  const { uid, email } = requireAuth(request);
  const data = (request.data || {}) as Record<string, unknown>;

  const buyerName = cleanText(data.buyerName, 120);
  const buyerPhone = cleanText(data.buyerPhone, 32);
  const shippingAddress = cleanText(data.shippingAddress, 300);
  const city = cleanText(data.city, 80);
  const country = cleanText(data.country || 'Pakistan', 60) || 'Pakistan';
  const postalCode = cleanText(data.postalCode || '', 20);
  const currency = cleanText(data.currency || 'PKR', 8) || 'PKR';
  const easyReturn = typeof data.easyReturn === 'boolean' ? data.easyReturn : true;
  const paymentMethod = String(data.paymentMethod || '') as PaymentMethod;
  const couponCode = cleanText(data.couponCode || '', 40).toUpperCase();
  const idempotencyKey = sanitizeKey(data.idempotencyKey, 'ord');

  if (!buyerName || !buyerPhone || !shippingAddress || !city) {
    throw new HttpsError('invalid-argument', 'Required shipping fields are missing.');
  }
  if (!ALLOWED_PAYMENT_METHODS.includes(paymentMethod)) {
    throw new HttpsError('invalid-argument', 'Invalid payment method.');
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

  const lockRef = adminDb.doc(`orderIdempotency/${uid}_${idempotencyKey}`);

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

    const configSnap = await tx.get(adminDb.doc('config/marketplace'));
    const configData = configSnap.exists ? configSnap.data() || {} : {};
    const defaultCommRate = Math.max(
      0,
      Math.min(50, Number(configData.defaultCommissionRate ?? 10)),
    );
    const freeShippingThreshold = Math.max(
      0,
      Number(configData.freeShippingThreshold ?? 10000),
    );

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
      if (p.status !== 'active') {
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

      verifiedItems.push({
        productId: pid,
        title: String(p.title || ''),
        price: unitPrice,
        quantity: reqItem.quantity,
        shippingFee: Math.max(0, Number(p.shippingFee ?? 0)),
        sellerId,
        sellerOwnerId: String(p.ownerId || ''),
        sellerName: String(p.sellerName || 'Store'),
        imageUrl: typeof p.imageUrl === 'string' ? p.imageUrl : '',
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
      if (sData.status === 'suspended' || sData.status === 'rejected' || sData.isBlocked === true) {
        throw new HttpsError('failed-precondition', `Seller "${sData.storeName || sid}" is currently unavailable.`);
      }
      sellerMap.set(sid, sData);
    }

    // Group verified items by seller and compute all financials on server
    const groups = new Map<string, Array<Record<string, unknown>>>();
    let serverSubtotal = 0;
    let serverShipping = 0;

    for (const item of verifiedItems) {
      const sid = String(item.sellerId);
      const seller = sellerMap.get(sid)!;
      const realOwnerId = String(seller.ownerId || item.sellerOwnerId || '');
      const realCommRate = Math.max(
        0,
        Math.min(50, Number(seller.commissionRate ?? defaultCommRate)),
      );
      item.sellerOwnerId = realOwnerId;
      item.sellerName = String(seller.storeName || item.sellerName || 'Store');
      item.commissionRate = realCommRate;

      serverSubtotal += Number(item.price) * Number(item.quantity);
      const list = groups.get(sid) || [];
      list.push(item);
      groups.set(sid, list);
    }

    for (const [, sellerItems] of groups.entries()) {
      const sellerShip = Math.max(0, ...sellerItems.map((i) => Number(i.shippingFee || 0)));
      serverShipping += sellerShip;
    }

    if (freeShippingThreshold > 0 && serverSubtotal >= freeShippingThreshold) {
      serverShipping = 0;
    }

    // Optional server-side coupon validation (never trust client discount values)
    let discountAmount = 0;
    let appliedCouponId: string | null = null;
    if (couponCode) {
      const couponQuery = await tx.get(
        adminDb.collection('coupons').where('code', '==', couponCode).limit(1),
      );
      if (!couponQuery.empty) {
        const cDoc = couponQuery.docs[0];
        const cData = cDoc.data() || {};
        const isActive = cData.active === true;
        const notExpired = !cData.expiresAt || new Date(String(cData.expiresAt)).getTime() > Date.now();
        const meetsMin = serverSubtotal >= Number(cData.minOrder || 0);
        const withinLimit =
          !cData.usageLimit || Number(cData.usedCount || 0) < Number(cData.usageLimit);
        if (isActive && notExpired && meetsMin && withinLimit) {
          if (cData.type === 'percent') {
            discountAmount = Math.round((serverSubtotal * Math.min(100, Number(cData.value || 0))) / 100);
          } else {
            discountAmount = Math.round(Number(cData.value || 0));
          }
          if (cData.maxDiscount) {
            discountAmount = Math.min(discountAmount, Number(cData.maxDiscount));
          }
          discountAmount = Math.max(0, Math.min(serverSubtotal, discountAmount));
          appliedCouponId = cDoc.id;
        }
      }
    }

    const grandTotal = Math.max(0, serverSubtotal + serverShipping - discountAmount);
    const now = new Date().toISOString();
    const orderId = `ORD-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const collectedByAdmin = paymentMethod !== 'cod';

    // NEVER mark non-COD orders as 'paid' here; real provider verification webhook is required.
    const paymentStatus = paymentMethod === 'cod' ? 'cod_pending' : 'pending_verification';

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
      paymentStatus,
      orderStatus: 'pending',
      easyReturn,
      collectedByAdmin,
      subtotal: serverSubtotal,
      shippingTotal: serverShipping,
      discountTotal: discountAmount,
      ...(appliedCouponId ? { couponCode, couponId: appliedCouponId } : {}),
      grandTotal,
      currency,
      items: verifiedItems,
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
      const sellerSubtotal = sItems.reduce(
        (s, i) => s + Number(i.price) * Number(i.quantity),
        0,
      );
      const sellerShipFee =
        serverShipping === 0
          ? 0
          : Math.max(0, ...sItems.map((i) => Number(i.shippingFee || 0)));
      const commRate = Math.max(
        0,
        Math.min(50, Number(seller.commissionRate ?? defaultCommRate)),
      );
      const commAmount = Math.round((sellerSubtotal * commRate) / 100);
      const netAmount = Math.max(0, sellerSubtotal - commAmount);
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
        subtotal: sellerSubtotal,
        shippingFee: sellerShipFee,
        commissionRate: commRate,
        commissionAmount: commAmount,
        sellerNetAmount: netAmount,
        paymentMethod,
        paymentStatus,
        collectedByAdmin,
        fulfillmentStatus: 'pending',
        createdAt: now,
        updatedAt: now,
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
// 2. Wallet Security (Pending Top-Up Request + Admin-Verified Approval)
// =========================================================================
export const requestWalletTopUp = onCall({ maxInstances: 10 }, async (request) => {
  const { uid } = requireAuth(request);
  const data = (request.data || {}) as Record<string, unknown>;
  const amountPKR = Math.round(Number(data.amountPKR));
  const paymentMethod = cleanText(data.paymentMethod || 'jazzcash', 40);
  const referenceId = cleanText(data.referenceId || '', 128);
  const idempotencyKey = sanitizeKey(data.idempotencyKey, 'wtx');

  if (!Number.isFinite(amountPKR) || amountPKR < 100 || amountPKR > 500000) {
    throw new HttpsError('invalid-argument', 'Amount must be between PKR 100 and PKR 500,000.');
  }
  const allowedMethods = ['jazzcash', 'easypaisa', 'bank_transfer', 'card'];
  if (!allowedMethods.includes(paymentMethod)) {
    throw new HttpsError('invalid-argument', 'Unsupported wallet top-up method.');
  }

  const lockRef = adminDb.doc(`walletTxIdempotency/${uid}_${idempotencyKey}`);
  return adminDb.runTransaction(async (tx) => {
    const existingLock = await tx.get(lockRef);
    if (existingLock.exists) {
      return {
        txId: existingLock.data()?.txId,
        status: 'pending',
        deduplicated: true,
      };
    }

    const txId = `WTX-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const now = new Date().toISOString();
    const methodLabel =
      paymentMethod === 'jazzcash'
        ? 'JazzCash'
        : paymentMethod === 'easypaisa'
          ? 'Easypaisa'
          : paymentMethod === 'bank_transfer'
            ? 'Bank Transfer'
            : 'Debit / Credit Card';

    tx.set(adminDb.doc(`walletTransactions/${txId}`), {
      id: txId,
      userId: uid,
      type: 'topup',
      amountPKR,
      title: `Wallet Top-up via ${methodLabel}`.slice(0, 160),
      paymentMethod,
      ...(referenceId ? { referenceId } : {}),
      status: 'pending',
      createdAt: now,
    });
    tx.set(lockRef, { txId, userId: uid, createdAt: now });

    return { txId, status: 'pending', deduplicated: false };
  });
});

export const adminApproveWalletTopUp = onCall({ maxInstances: 10 }, async (request) => {
  const admin = await requireAdmin(request, ['super_admin', 'finance_manager']);
  const data = (request.data || {}) as Record<string, unknown>;
  const txId = String(data.txId || '');
  const decision = String(data.decision || '');
  const adminNote = cleanText(data.adminNote || '', 400);

  if (!isValidId(txId) || !['completed', 'failed'].includes(decision)) {
    throw new HttpsError('invalid-argument', 'Valid txId and decision (completed|failed) are required.');
  }

  const txRef = adminDb.doc(`walletTransactions/${txId}`);
  const outcome = await adminDb.runTransaction(async (tx) => {
    const txSnap = await tx.get(txRef);
    if (!txSnap.exists) {
      throw new HttpsError('not-found', 'Wallet transaction not found.');
    }
    const txData = txSnap.data() || {};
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

    const now = new Date().toISOString();
    let newBalance = 0;

    if (decision === 'completed') {
      const walletRef = adminDb.doc(`wallets/${userId}`);
      const walletSnap = await tx.get(walletRef);
      const currentBal = walletSnap.exists
        ? Math.max(0, Number(walletSnap.data()?.balancePKR || 0))
        : 0;
      newBalance = Math.min(10000000, currentBal + amountPKR);
      tx.set(
        walletRef,
        {
          userId,
          balancePKR: newBalance,
          updatedAt: now,
        },
        { merge: true },
      );
    }

    tx.update(txRef, {
      status: decision,
      verifiedBy: admin.uid,
      verifiedAt: now,
      ...(adminNote ? { adminNote } : {}),
    });

    return { userId, amountPKR, newBalance, decision };
  });

  await writeActivityLog({
    adminId: admin.uid,
    adminEmail: admin.email,
    adminRole: admin.role,
    action: decision === 'completed' ? 'wallet_topup_approved' : 'wallet_topup_rejected',
    module: 'payments',
    targetType: 'walletTransaction',
    targetId: txId,
    details: `${decision === 'completed' ? 'Credited' : 'Rejected'} PKR ${outcome.amountPKR} for user ${outcome.userId}. ${adminNote}`,
  });

  return { ok: true, ...outcome };
});

// =========================================================================
// 3. Payout Request Security (Server Balance Verification + Strict Transitions)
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
    const existingLock = await tx.get(lockRef);
    if (existingLock.exists) {
      return {
        payoutId: existingLock.data()?.payoutId,
        status: 'pending',
        deduplicated: true,
      };
    }

    const sellerRef = adminDb.doc(`sellers/${sellerId}`);
    const sellerSnap = await tx.get(sellerRef);
    if (!sellerSnap.exists) {
      throw new HttpsError('not-found', 'Seller store not found.');
    }
    const sellerData = sellerSnap.data() || {};
    if (sellerData.ownerId !== uid) {
      throw new HttpsError('permission-denied', 'You can only request payouts for your own store.');
    }
    if (sellerData.status !== 'approved') {
      throw new HttpsError('failed-precondition', 'Only approved sellers may request payouts.');
    }

    // Recompute available balance purely from trusted Firestore ledger records
    const deliveredOrdersSnap = await tx.get(
      adminDb
        .collection('sellerOrders')
        .where('sellerId', '==', sellerId)
        .where('fulfillmentStatus', '==', 'delivered'),
    );
    const deliveredNet = deliveredOrdersSnap.docs.reduce(
      (sum, d) => sum + Math.max(0, Number(d.data().sellerNetAmount || 0)),
      0,
    );

    const existingPayoutsSnap = await tx.get(
      adminDb
        .collection('payoutRequests')
        .where('sellerId', '==', sellerId),
    );
    const reservedOrPaid = existingPayoutsSnap.docs
      .filter((d) => ['pending', 'approved', 'paid'].includes(String(d.data().status || '')))
      .reduce((sum, d) => sum + Math.max(0, Number(d.data().amount || 0)), 0);

    const available = Math.max(0, deliveredNet - reservedOrPaid);
    if (amount > available) {
      throw new HttpsError(
        'failed-precondition',
        `Requested amount exceeds available delivered earnings (PKR ${Math.floor(available)}).`,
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

    return { payoutId, status: 'pending', availableAfter: available - amount, deduplicated: false };
  });
});

export const adminProcessPayout = onCall({ maxInstances: 10 }, async (request) => {
  const admin = await requireAdmin(request, ['super_admin', 'finance_manager']);
  const data = (request.data || {}) as Record<string, unknown>;
  const payoutId = String(data.payoutId || '');
  const nextStatus = String(data.status || '');
  const paidVia = cleanText(data.paidVia || '', 80);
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
    const allowedNext = PAYOUT_TRANSITIONS[currentStatus] || [];
    if (!allowedNext.includes(nextStatus)) {
      throw new HttpsError(
        'failed-precondition',
        `Cannot transition payout from "${currentStatus}" to "${nextStatus}".`,
      );
    }

    const now = new Date().toISOString();
    const resolvedPaidVia =
      paidVia ||
      (po.payoutMethod === 'easypaisa'
        ? 'Easypaisa'
        : po.payoutMethod === 'bank'
          ? 'Bank Transfer'
          : 'JazzCash');

    tx.update(poRef, {
      status: nextStatus,
      updatedAt: now,
      processedBy: admin.uid,
      ...(nextStatus === 'paid' ? { paidVia: resolvedPaidVia, paidAt: now } : {}),
      ...(adminNote ? { adminNote } : {}),
    });

    return {
      payoutId,
      previousStatus: currentStatus,
      status: nextStatus,
      paidVia: nextStatus === 'paid' ? resolvedPaidVia : undefined,
      ownerId: String(po.ownerId || ''),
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
    details: `Transitioned payout ${result.previousStatus} -> ${nextStatus}${result.paidVia ? ` via ${result.paidVia}` : ''}. ${adminNote}`,
  });

  return { ok: true, ...result };
});

// =========================================================================
// 4. Seller Verification Review (Atomic Approval / Rejection)
// =========================================================================
export const adminReviewSellerRequest = onCall({ maxInstances: 10 }, async (request) => {
  const admin = await requireAdmin(request, ['super_admin', 'operations_admin']);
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

    const sellerId = `seller-${applicantUid.slice(0, 12)}`;
    const now = new Date().toISOString();
    const store = (req.store || {}) as Record<string, unknown>;
    const commRate = Number.isFinite(commissionRateRaw)
      ? Math.max(0, Math.min(50, commissionRateRaw))
      : 10;

    tx.update(reqRef, {
      status,
      adminNote: status === 'rejected' ? adminNote : '',
      reviewedBy: admin.uid,
      reviewedAt: now,
      updatedAt: now,
    });

    if (status === 'approved') {
      tx.set(
        adminDb.doc(`users/${applicantUid}`),
        { role: 'approved_seller', updatedAt: now },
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
          city: cleanText(store.city || 'Islamabad', 80),
          country: 'Pakistan',
          logoColor: 'bg-[#0B5ED7]',
          bannerStyle: 'from-[#0A3A82] via-[#0B5ED7] to-[#3B82F6]',
          status: 'approved',
          isBlocked: false,
          logo: typeof store.logo === 'string' ? store.logo : typeof store.logoUrl === 'string' ? store.logoUrl : '',
          banner: typeof store.banner === 'string' ? store.banner : typeof store.bannerUrl === 'string' ? store.bannerUrl : '',
          whatsappNumber: cleanText(store.whatsappNumber || '', 32),
          commissionRate: commRate,
          updatedAt: now,
        },
        { merge: true },
      );
    } else {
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
// 5. Order & Fulfillment Transitions
// =========================================================================
export const adminUpdateOrderStatus = onCall({ maxInstances: 10 }, async (request) => {
  const admin = await requireAdmin(request, ['super_admin', 'operations_admin', 'order_manager']);
  const data = (request.data || {}) as Record<string, unknown>;
  const orderId = String(data.orderId || '');
  const nextStatus = String(data.orderStatus || '');
  const note = cleanText(data.note || '', 300);

  if (!isValidId(orderId) || !(nextStatus in ORDER_STATUS_TRANSITIONS)) {
    throw new HttpsError('invalid-argument', 'Valid orderId and orderStatus are required.');
  }

  const orderRef = adminDb.doc(`orders/${orderId}`);
  const outcome = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(orderRef);
    if (!snap.exists) {
      throw new HttpsError('not-found', 'Order not found.');
    }
    const current = String(snap.data()?.orderStatus || 'pending');
    const allowed = ORDER_STATUS_TRANSITIONS[current] || [];
    if (current !== nextStatus && !allowed.includes(nextStatus)) {
      throw new HttpsError(
        'failed-precondition',
        `Invalid order transition from "${current}" to "${nextStatus}".`,
      );
    }
    const now = new Date().toISOString();
    tx.update(orderRef, {
      orderStatus: nextStatus,
      updatedAt: now,
      statusHistory: FieldValue.arrayUnion({
        status: nextStatus,
        by: admin.uid,
        note,
        at: now,
      }),
    });
    return { previousStatus: current, nextStatus };
  });

  await writeActivityLog({
    adminId: admin.uid,
    adminEmail: admin.email,
    adminRole: admin.role,
    action: 'order_status_updated',
    module: 'orders',
    targetType: 'order',
    targetId: orderId,
    details: `Order ${outcome.previousStatus} -> ${outcome.nextStatus}. ${note}`,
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
    const allowed = SELLER_FULFILLMENT_TRANSITIONS[current] || [];
    if (current !== nextStatus && !allowed.includes(nextStatus)) {
      throw new HttpsError(
        'failed-precondition',
        `Sellers cannot move order status from "${current}" to "${nextStatus}".`,
      );
    }

    const now = new Date().toISOString();
    tx.update(soRef, {
      fulfillmentStatus: nextStatus,
      courierName: courierName || so.courierName || '',
      trackingNumber: trackingNumber || so.trackingNumber || '',
      updatedAt: now,
    });

    return { ok: true, sellerOrderId, fulfillmentStatus: nextStatus, updatedAt: now };
  });
});

// =========================================================================
// 6. Product Moderation (Admin Only)
// =========================================================================
export const adminModerateProduct = onCall({ maxInstances: 10 }, async (request) => {
  const admin = await requireAdmin(request, ['super_admin', 'product_manager']);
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
// 7. Admin Role & Custom Claims Management (Super Admin Only)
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
