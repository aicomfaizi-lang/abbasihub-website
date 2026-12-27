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
  GroupDeal,
  GroupDealMember,
  GroupDealSettings,
  Product,
} from '../types/marketplace';

export const GROUP_DEALS_COLLECTION = 'groupDeals';
export const GROUP_DEAL_MEMBERS_COLLECTION = 'groupDealMembers';
export const GROUP_DEAL_SETTINGS_DOC = 'groupDealSettings';

export const DEFAULT_GROUP_DEAL_SETTINGS: GroupDealSettings = {
  enabled: true,
  defaultRequiredPeople: 5,
  defaultDurationDays: 3,
};

export function normalizeGroupDealSettings(
  raw?: Partial<GroupDealSettings> | null,
): GroupDealSettings {
  const peopleRaw = Number(raw?.defaultRequiredPeople);
  const daysRaw = Number(raw?.defaultDurationDays);
  const defaultRequiredPeople =
    Number.isFinite(peopleRaw) && peopleRaw >= 2 ? Math.min(100, Math.floor(peopleRaw)) : 5;
  const defaultDurationDays =
    Number.isFinite(daysRaw) && daysRaw >= 1 ? Math.min(60, Math.floor(daysRaw)) : 3;

  return {
    enabled: raw?.enabled !== false,
    defaultRequiredPeople,
    defaultDurationDays,
    ...(raw?.updatedAt ? { updatedAt: String(raw.updatedAt) } : {}),
    ...(raw?.updatedBy ? { updatedBy: String(raw.updatedBy) } : {}),
  };
}

export function validateGroupDealInput(params: {
  normalPrice: number;
  groupPrice: number;
  requiredPeople: number;
  durationDays: number;
}): { valid: boolean; error?: string } {
  const normal = Number(params.normalPrice);
  const group = Number(params.groupPrice);
  const people = Math.floor(Number(params.requiredPeople));
  const days = Math.floor(Number(params.durationDays));

  if (!Number.isFinite(normal) || normal <= 0) {
    return { valid: false, error: 'Normal product price must be greater than 0.' };
  }
  if (!Number.isFinite(group) || group <= 0) {
    return { valid: false, error: 'Group price must be greater than 0.' };
  }
  if (group >= normal) {
    return { valid: false, error: 'Group price must be less than the normal product price.' };
  }
  if (!Number.isFinite(people) || people < 2 || people > 100) {
    return { valid: false, error: 'Required people must be between 2 and 100.' };
  }
  if (!Number.isFinite(days) || days < 1 || days > 60) {
    return { valid: false, error: 'Deal duration must be between 1 and 60 days.' };
  }
  return { valid: true };
}

export function makeGroupDealMemberDocId(dealId: string, buyerId: string): string {
  const cleanDeal = String(dealId || '').replace(/[^a-zA-Z0-9_-]/g, '-');
  const cleanBuyer = String(buyerId || '').replace(/[^a-zA-Z0-9_-]/g, '-');
  return `${cleanDeal}_${cleanBuyer}`.slice(0, 128);
}

export function formatGroupDealTimeLeft(endsAtIso?: string, nowMs = Date.now()): string {
  const endMs = Date.parse(endsAtIso || '');
  if (Number.isNaN(endMs)) return 'Ended';
  const diffMs = endMs - nowMs;
  if (diffMs <= 0) return 'Time ended';
  const totalMin = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMin / (60 * 24));
  const hours = Math.floor((totalMin % (60 * 24)) / 60);
  const mins = totalMin % 60;
  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h ${mins}m left`;
  return `${Math.max(1, mins)}m left`;
}

export function isGroupDealExpired(
  deal: Pick<GroupDeal, 'status' | 'endsAt'>,
  nowMs = Date.now(),
): boolean {
  if (deal.status === 'succeeded' || deal.status === 'cancelled') return false;
  if (deal.status === 'failed') return true;
  const endMs = Date.parse(deal.endsAt || '');
  if (Number.isNaN(endMs)) return false;
  return endMs <= nowMs;
}

export function isOrderWindowOpenForMember(
  deal: Pick<GroupDeal, 'status' | 'orderValidUntil'>,
  isMember: boolean,
  nowMs = Date.now(),
): boolean {
  if (!isMember || deal.status !== 'succeeded' || !deal.orderValidUntil) return false;
  const validUntilMs = Date.parse(deal.orderValidUntil);
  if (Number.isNaN(validUntilMs)) return false;
  return validUntilMs > nowMs;
}

export function buildGroupDealWhatsAppShareUrl(params: {
  productTitle: string;
  groupPrice: number;
  productId: string;
  origin?: string;
}): string {
  const baseOrigin =
    params.origin || (typeof window !== 'undefined' ? window.location.origin : '');
  const link = `${baseOrigin}/product/${encodeURIComponent(params.productId)}`;
  const text = `Join my Group Deal for "${params.productTitle}" at Rs ${Math.round(params.groupPrice).toLocaleString()}! Join here: ${link}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

async function sendGroupDealNotification(params: {
  recipientId: string;
  type: 'group_deal_succeeded' | 'group_deal_failed' | 'group_deal_cancelled';
  title: string;
  message: string;
}): Promise<void> {
  if (!params.recipientId) return;
  try {
    const id = `NTF-GD-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const payload: AppNotification = {
      id,
      audience: 'customer',
      recipientId: params.recipientId.slice(0, 128),
      type: params.type,
      title: params.title.slice(0, 140),
      message: params.message.slice(0, 600),
      read: false,
      deliveryChannel: 'in_app',
      createdAt: new Date().toISOString(),
    };
    await setDoc(doc(db, 'notifications', id), payload);
  } catch {
    // non-fatal
  }
}

export async function createOrUpdateProductGroupDeal(params: {
  product: Product;
  enabled: boolean;
  requiredPeople: number;
  groupPrice: number;
  durationDays: number;
  existingDeal?: GroupDeal | null;
}): Promise<GroupDeal | null> {
  if (!params.enabled) {
    if (params.existingDeal && params.existingDeal.status === 'active') {
      await updateDoc(doc(db, GROUP_DEALS_COLLECTION, params.existingDeal.id), {
        status: 'cancelled',
        updatedAt: new Date().toISOString(),
      }).catch(() => {});
    }
    return null;
  }

  const now = new Date();
  const ends = new Date(now.getTime() + Math.floor(params.durationDays) * 24 * 60 * 60 * 1000);
  const dealId = params.existingDeal?.status === 'active'
    ? params.existingDeal.id
    : `GD-${params.product.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32)}-${Date.now()}`;

  const docData: GroupDeal = {
    id: dealId,
    productId: params.product.id,
    productTitle: params.product.title.slice(0, 160),
    productImage: (params.product.imageUrl || params.product.images?.[0] || '').slice(0, 2000),
    sellerId: params.product.sellerId,
    sellerOwnerId: params.product.ownerId || '',
    sellerName: (params.product.sellerName || 'Seller Store').slice(0, 120),
    normalPrice: Math.max(0, Math.round(Number(params.product.price) || 0)),
    groupPrice: Math.max(0, Math.round(Number(params.groupPrice) || 0)),
    requiredPeople: Math.max(2, Math.floor(Number(params.requiredPeople) || 5)),
    durationDays: Math.max(1, Math.floor(Number(params.durationDays) || 3)),
    joinedCount: params.existingDeal?.status === 'active' ? params.existingDeal.joinedCount : 0,
    status: 'active',
    createdAt: params.existingDeal?.status === 'active' ? params.existingDeal.createdAt : now.toISOString(),
    endsAt: params.existingDeal?.status === 'active' ? params.existingDeal.endsAt : ends.toISOString(),
    updatedAt: now.toISOString(),
  };

  await setDoc(doc(db, GROUP_DEALS_COLLECTION, dealId), docData, { merge: true });
  return docData;
}

export async function joinGroupDeal(params: {
  deal: GroupDeal;
  buyerId: string;
  buyerName: string;
  currentMembers: GroupDealMember[];
}): Promise<{ joinedCount: number; succeeded: boolean }> {
  const memberId = makeGroupDealMemberDocId(params.deal.id, params.buyerId);
  const now = new Date();
  const memberDoc: GroupDealMember = {
    id: memberId,
    dealId: params.deal.id,
    productId: params.deal.productId,
    buyerId: params.buyerId,
    buyerName: (params.buyerName || 'Buyer').trim().slice(0, 80),
    joinedAt: now.toISOString(),
  };

  await setDoc(doc(db, GROUP_DEAL_MEMBERS_COLLECTION, memberId), memberDoc);

  const alreadyCounted = params.currentMembers.some((m) => m.buyerId === params.buyerId);
  const nextCount = alreadyCounted
    ? Math.max(params.deal.joinedCount, params.currentMembers.length)
    : Math.max(params.deal.joinedCount, params.currentMembers.length) + 1;

  const succeeded = nextCount >= params.deal.requiredPeople;
  if (succeeded) {
    const validUntil = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
    await updateDoc(doc(db, GROUP_DEALS_COLLECTION, params.deal.id), {
      joinedCount: nextCount,
      status: 'succeeded',
      succeededAt: now.toISOString(),
      orderValidUntil: validUntil,
      updatedAt: now.toISOString(),
    });

    const recipientIds = new Set<string>([
      params.buyerId,
      ...params.currentMembers.map((m) => m.buyerId),
    ]);
    await Promise.all(
      Array.from(recipientIds).map((uid) =>
        sendGroupDealNotification({
          recipientId: uid,
          type: 'group_deal_succeeded',
          title: 'Group Deal Succeeded!',
          message: `You have 24 hours to order "${params.deal.productTitle}" at Rs ${params.deal.groupPrice.toLocaleString()}.`,
        }),
      ),
    );
  } else {
    await updateDoc(doc(db, GROUP_DEALS_COLLECTION, params.deal.id), {
      joinedCount: nextCount,
      updatedAt: now.toISOString(),
    });
  }

  return { joinedCount: nextCount, succeeded };
}

export async function leaveGroupDeal(params: {
  deal: GroupDeal;
  buyerId: string;
}): Promise<void> {
  const memberId = makeGroupDealMemberDocId(params.deal.id, params.buyerId);
  await deleteDoc(doc(db, GROUP_DEAL_MEMBERS_COLLECTION, memberId));
  const nextCount = Math.max(0, (Number(params.deal.joinedCount) || 1) - 1);
  await updateDoc(doc(db, GROUP_DEALS_COLLECTION, params.deal.id), {
    joinedCount: nextCount,
    updatedAt: new Date().toISOString(),
  }).catch(() => {});
}

export async function failExpiredGroupDeal(params: {
  deal: GroupDeal;
  members: GroupDealMember[];
}): Promise<void> {
  const nowIso = new Date().toISOString();
  await updateDoc(doc(db, GROUP_DEALS_COLLECTION, params.deal.id), {
    status: 'failed',
    updatedAt: nowIso,
  });

  await Promise.all(
    params.members.map((m) =>
      sendGroupDealNotification({
        recipientId: m.buyerId,
        type: 'group_deal_failed',
        title: 'Group not filled',
        message: `The group deal for "${params.deal.productTitle}" ended before reaching enough buyers. No payment was charged.`,
      }),
    ),
  );
}

export async function cancelGroupDealBySeller(deal: GroupDeal): Promise<void> {
  await updateDoc(doc(db, GROUP_DEALS_COLLECTION, deal.id), {
    status: 'cancelled',
    updatedAt: new Date().toISOString(),
  });
  try {
    const membersSnap = await getDocs(
      query(collection(db, GROUP_DEAL_MEMBERS_COLLECTION), where('dealId', '==', deal.id), limit(100)),
    );
    await Promise.all(
      membersSnap.docs.map((d) => {
        const buyerId = (d.data() as Partial<GroupDealMember>).buyerId || '';
        return sendGroupDealNotification({
          recipientId: buyerId,
          type: 'group_deal_cancelled',
          title: 'Group deal cancelled',
          message: `The group deal for "${deal.productTitle}" was cancelled by the seller. No payment was charged.`,
        });
      }),
    );
  } catch {
    // non-fatal
  }
}

export async function deleteGroupDealAndMembers(dealId: string): Promise<void> {
  try {
    const membersSnap = await getDocs(
      query(collection(db, GROUP_DEAL_MEMBERS_COLLECTION), where('dealId', '==', dealId), limit(150)),
    );
    const batch = writeBatch(db);
    membersSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, GROUP_DEALS_COLLECTION, dealId));
    await batch.commit();
  } catch {
    await deleteDoc(doc(db, GROUP_DEALS_COLLECTION, dealId));
  }
}
