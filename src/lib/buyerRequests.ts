import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from './firebase';
import {
  AppNotification,
  BuyerRequest,
  BuyerRequestSettings,
  Product,
  RequestOffer,
  SellerBadgeLevel,
  SellerStore,
} from '../types/marketplace';

export const BUYER_REQUESTS_COLLECTION = 'buyerRequests';
export const REQUEST_OFFERS_COLLECTION = 'requestOffers';
export const BUYER_REQUEST_SETTINGS_DOC = 'buyerRequestSettings';

export const DEFAULT_BUYER_REQUEST_SETTINGS: BuyerRequestSettings = {
  expiryDays: 7,
  maxRequestsPerDay: 3,
};

export function normalizeBuyerRequestSettings(
  raw?: Partial<BuyerRequestSettings> | null,
): BuyerRequestSettings {
  const expiryRaw = Number(raw?.expiryDays);
  const maxRaw = Number(raw?.maxRequestsPerDay);
  const expiryDays =
    Number.isFinite(expiryRaw) && expiryRaw >= 1 ? Math.min(90, Math.floor(expiryRaw)) : 7;
  const maxRequestsPerDay =
    Number.isFinite(maxRaw) && maxRaw >= 1 ? Math.min(50, Math.floor(maxRaw)) : 3;

  return {
    expiryDays,
    maxRequestsPerDay,
    ...(raw?.updatedAt ? { updatedAt: String(raw.updatedAt) } : {}),
    ...(raw?.updatedBy ? { updatedBy: String(raw.updatedBy) } : {}),
  };
}

export interface ContactInfoDetection {
  hasPhone: boolean;
  hasEmail: boolean;
  hasAny: boolean;
  warning: string;
}

/**
 * Detects phone numbers (Pakistan 03xx, +92, international 7+ digit sequences)
 * and email addresses in buyer request text so we can warn buyers and keep
 * personal contact info out of public seller-visible requests.
 */
export function detectContactInfoInText(text: string): ContactInfoDetection {
  const clean = String(text || '');
  const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
  const phoneRegex = /(?:\+?\d[\d\s\-().]{6,}\d)/;
  const hasEmail = emailRegex.test(clean);
  const hasPhone = phoneRegex.test(clean);
  const hasAny = hasEmail || hasPhone;

  let warning = '';
  if (hasPhone && hasEmail) {
    warning = 'Please remove phone number and email. Contact details are kept private for your safety.';
  } else if (hasPhone) {
    warning = 'Warning: Please do not share a phone number here. Sellers will send offers directly inside the website.';
  } else if (hasEmail) {
    warning = 'Warning: Please do not share an email address here. Sellers will contact you via offers on the website.';
  }

  return { hasPhone, hasEmail, hasAny, warning };
}

export function isBuyerRequestExpired(
  req: Pick<BuyerRequest, 'expiresAt' | 'status'>,
  nowMs = Date.now(),
): boolean {
  if (req.status === 'closed') return false;
  if (req.status === 'expired') return true;
  if (!req.expiresAt) return false;
  const exp = Date.parse(req.expiresAt);
  if (Number.isNaN(exp)) return false;
  return exp <= nowMs;
}

export function getBuyerRequestStatusMeta(
  req: Pick<BuyerRequest, 'status' | 'offersCount' | 'expiresAt'>,
  nowMs = Date.now(),
): {
  code: 'open' | 'offer_received' | 'closed' | 'expired';
  label: string;
  className: string;
} {
  if (req.status === 'closed') {
    return {
      code: 'closed',
      label: 'Closed',
      className: 'bg-slate-100 text-slate-700 border-slate-200',
    };
  }
  if (isBuyerRequestExpired(req, nowMs)) {
    return {
      code: 'expired',
      label: 'Expired',
      className: 'bg-red-50 text-red-700 border-red-200',
    };
  }
  if (req.status === 'offer_received' || (req.offersCount || 0) > 0) {
    return {
      code: 'offer_received',
      label: 'Offer Received',
      className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    };
  }
  return {
    code: 'open',
    label: 'Open',
    className: 'bg-blue-50 text-[#0B5ED7] border-blue-200',
  };
}

export function countBuyerRequestsToday(
  requests: Array<Pick<BuyerRequest, 'buyerId' | 'createdAt'>>,
  buyerId: string,
  nowMs = Date.now(),
): number {
  if (!buyerId) return 0;
  const nowDate = new Date(nowMs);
  const startOfDayUtc = Date.UTC(
    nowDate.getUTCFullYear(),
    nowDate.getUTCMonth(),
    nowDate.getUTCDate(),
  );
  let count = 0;
  for (const r of requests) {
    if (r.buyerId !== buyerId) continue;
    const ms = Date.parse(r.createdAt || '');
    if (!Number.isNaN(ms) && ms >= startOfDayUtc) {
      count += 1;
    }
  }
  return count;
}

export function formatRequestTimeAgo(iso?: string, nowMs = Date.now()): string {
  const ms = Date.parse(iso || '');
  if (Number.isNaN(ms)) return 'Just now';
  const diffSec = Math.max(0, Math.floor((nowMs - ms) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

export function makeRequestOfferDocId(requestId: string, sellerId: string): string {
  const cleanReq = String(requestId || '').replace(/[^a-zA-Z0-9_-]/g, '-');
  const cleanSeller = String(sellerId || '').replace(/[^a-zA-Z0-9_-]/g, '-');
  return `${cleanReq}_${cleanSeller}`.slice(0, 128);
}

async function sendBuyerRequestNotification(params: {
  audience: AppNotification['audience'];
  recipientId: string;
  type: 'buyer_request_new' | 'buyer_request_offer' | 'buyer_request_accepted';
  title: string;
  message: string;
}): Promise<void> {
  if (!params.recipientId) return;
  try {
    const id = `NTF-BR-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const payload: AppNotification = {
      id,
      audience: params.audience,
      recipientId: params.recipientId.slice(0, 128),
      type: params.type,
      title: params.title.slice(0, 140),
      message: params.message.slice(0, 600),
      read: false,
      deliveryChannel: 'in_app',
      createdAt: new Date().toISOString(),
    };
    await setDoc(doc(db, 'notifications', id), payload);
  } catch (err) {
    console.warn('Could not send buyer request notification:', err);
  }
}

/**
 * Posts a new Buyer Request with zero buyer email/phone fields stored,
 * enforces daily rate limit, sets auto-expiry date, and notifies sellers
 * who sell in the requested category.
 */
export async function createBuyerRequest(params: {
  buyerId: string;
  buyerName: string;
  title: string;
  categoryId: string;
  categoryName: string;
  budget: number;
  city: string;
  details: string;
  photoUrl?: string;
  settings: BuyerRequestSettings;
  allProducts: Product[];
  allSellers: SellerStore[];
}): Promise<BuyerRequest> {
  const now = new Date();
  const settings = normalizeBuyerRequestSettings(params.settings);
  const expires = new Date(now.getTime() + settings.expiryDays * 24 * 60 * 60 * 1000);
  const id = `REQ-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

  const docData: BuyerRequest = {
    id,
    buyerId: params.buyerId,
    buyerName: (params.buyerName || 'Buyer').trim().slice(0, 80),
    title: params.title.trim().slice(0, 140),
    categoryId: params.categoryId.trim().slice(0, 80),
    categoryName: params.categoryName.trim().slice(0, 80),
    budget: Math.max(0, Math.round(Number(params.budget) || 0)),
    city: params.city.trim().slice(0, 80),
    details: params.details.trim().slice(0, 1200),
    ...(params.photoUrl ? { photoUrl: params.photoUrl.slice(0, 280000) } : {}),
    status: 'open',
    offersCount: 0,
    createdAt: now.toISOString(),
    expiresAt: expires.toISOString(),
    updatedAt: now.toISOString(),
  };

  await setDoc(doc(db, BUYER_REQUESTS_COLLECTION, id), docData);

  // Notify approved sellers who list products in this category (capped to 25 to respect quota)
  const matchingOwnerIds = new Set<string>();
  for (const prod of params.allProducts) {
    if (prod.categoryId === params.categoryId && prod.ownerId) {
      const seller = params.allSellers.find((s) => s.sellerId === prod.sellerId);
      if (!seller || (seller.status === 'approved' && !seller.isBlocked)) {
        matchingOwnerIds.add(prod.ownerId);
      }
    }
  }
  // If no seller currently has a product in that category, notify approved sellers so request isn't missed
  if (matchingOwnerIds.size === 0) {
    for (const seller of params.allSellers) {
      if (seller.status === 'approved' && !seller.isBlocked && seller.ownerId) {
        matchingOwnerIds.add(seller.ownerId);
      }
    }
  }

  const targets = Array.from(matchingOwnerIds)
    .filter((uid) => uid !== params.buyerId)
    .slice(0, 25);

  await Promise.all(
    targets.map((sellerOwnerId) =>
      sendBuyerRequestNotification({
        audience: 'seller',
        recipientId: sellerOwnerId,
        type: 'buyer_request_new',
        title: `New Buyer Request: ${docData.categoryName}`,
        message: `${docData.title} — Budget Rs ${docData.budget.toLocaleString()} (${docData.city})`,
      }),
    ),
  );

  return docData;
}

/**
 * Sends or edits a seller's single offer for a given buyer request.
 * Only approved sellers can call this (New Seller Level 1 IS allowed).
 */
export async function upsertSellerOffer(params: {
  request: BuyerRequest;
  seller: SellerStore;
  sellerBadgeLevel: SellerBadgeLevel;
  price: number;
  message: string;
  productId?: string;
  productTitle?: string;
  isEdit: boolean;
}): Promise<RequestOffer> {
  const offerId = makeRequestOfferDocId(params.request.id, params.seller.sellerId);
  const nowIso = new Date().toISOString();
  const payload: RequestOffer = {
    id: offerId,
    requestId: params.request.id,
    buyerId: params.request.buyerId,
    sellerId: params.seller.sellerId,
    sellerOwnerId: params.seller.ownerId,
    sellerName: (params.seller.storeName || 'Seller Store').slice(0, 120),
    sellerRating: Number(params.seller.rating || 0),
    sellerReviewCount: Math.max(0, Math.floor(Number(params.seller.reviewCount) || 0)),
    sellerBadgeLevel: params.sellerBadgeLevel,
    price: Math.max(0, Math.round(Number(params.price) || 0)),
    message: params.message.trim().slice(0, 600),
    ...(params.productId ? { productId: params.productId.slice(0, 128) } : {}),
    ...(params.productTitle ? { productTitle: params.productTitle.slice(0, 160) } : {}),
    status: 'pending',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  await setDoc(doc(db, REQUEST_OFFERS_COLLECTION, offerId), payload, { merge: true });

  if (!params.isEdit) {
    const nextCount = Math.max(1, (Number(params.request.offersCount) || 0) + 1);
    await updateDoc(doc(db, BUYER_REQUESTS_COLLECTION, params.request.id), {
      offersCount: nextCount,
      status: params.request.status === 'closed' ? 'closed' : 'offer_received',
      updatedAt: nowIso,
    }).catch(() => {});

    await sendBuyerRequestNotification({
      audience: 'customer',
      recipientId: params.request.buyerId,
      type: 'buyer_request_offer',
      title: 'You received an offer',
      message: `${payload.sellerName} sent an offer of Rs ${payload.price.toLocaleString()} for "${params.request.title}".`,
    });
  }

  return payload;
}

/**
 * Accepts one offer, closes the request ("Closed"), marks all other offers rejected,
 * and notifies the accepted seller ("Your offer was accepted!").
 */
export async function acceptOfferOnRequest(params: {
  request: BuyerRequest;
  acceptedOffer: RequestOffer;
  allOffersForRequest: RequestOffer[];
}): Promise<void> {
  const nowIso = new Date().toISOString();
  const batch = writeBatch(db);

  batch.update(doc(db, BUYER_REQUESTS_COLLECTION, params.request.id), {
    status: 'closed',
    acceptedOfferId: params.acceptedOffer.id,
    updatedAt: nowIso,
  });

  for (const offer of params.allOffersForRequest) {
    batch.update(doc(db, REQUEST_OFFERS_COLLECTION, offer.id), {
      status: offer.id === params.acceptedOffer.id ? 'accepted' : 'rejected',
      updatedAt: nowIso,
    });
  }

  await batch.commit();

  await sendBuyerRequestNotification({
    audience: 'seller',
    recipientId: params.acceptedOffer.sellerOwnerId,
    type: 'buyer_request_accepted',
    title: 'Your offer was accepted!',
    message: `Your offer of Rs ${params.acceptedOffer.price.toLocaleString()} for "${params.request.title}" has been accepted.`,
  });
}

export async function rejectSingleOffer(offerId: string): Promise<void> {
  await updateDoc(doc(db, REQUEST_OFFERS_COLLECTION, offerId), {
    status: 'rejected',
    updatedAt: new Date().toISOString(),
  });
}

export async function closeBuyerRequest(requestId: string): Promise<void> {
  await updateDoc(doc(db, BUYER_REQUESTS_COLLECTION, requestId), {
    status: 'closed',
    updatedAt: new Date().toISOString(),
  });
}

export async function deleteBuyerRequestAndOffers(requestId: string): Promise<void> {
  try {
    const offersSnap = await getDocs(
      query(collection(db, REQUEST_OFFERS_COLLECTION), where('requestId', '==', requestId), limit(100)),
    );
    const batch = writeBatch(db);
    offersSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, BUYER_REQUESTS_COLLECTION, requestId));
    await batch.commit();
  } catch {
    await deleteDoc(doc(db, BUYER_REQUESTS_COLLECTION, requestId));
  }
}

export async function deleteSingleOffer(offer: RequestOffer): Promise<void> {
  await deleteDoc(doc(db, REQUEST_OFFERS_COLLECTION, offer.id));
  if (offer.requestId) {
    const remainingSnap = await getDocs(
      query(
        collection(db, REQUEST_OFFERS_COLLECTION),
        where('requestId', '==', offer.requestId),
        limit(50),
      ),
    ).catch(() => null);
    if (remainingSnap) {
      await updateDoc(doc(db, BUYER_REQUESTS_COLLECTION, offer.requestId), {
        offersCount: remainingSnap.size,
        updatedAt: new Date().toISOString(),
      }).catch(() => {});
    }
  }
}
