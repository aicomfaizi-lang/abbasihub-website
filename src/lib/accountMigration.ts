import {
  AccountRole,
  MarketplaceOrder,
  PayoutRequest,
  Product,
  SellerOrder,
  SellerRequest,
  SellerStatus,
  SellerStore,
  UserProfile,
} from '../types/marketplace';
import { getBuyerWalletBalance, getSellerHeldBalance, getSellerWalletBalance } from './walletBalances';

export interface MigrationDatasetSnapshot {
  users: UserProfile[];
  sellers: SellerStore[];
  sellerRequests?: SellerRequest[];
  orders?: MarketplaceOrder[];
  sellerOrders?: SellerOrder[];
  products?: Product[];
  payouts?: PayoutRequest[];
}

export interface UserMigrationPatch {
  uid: string;
  email: string;
  before: Partial<UserProfile>;
  after: {
    role: UserProfile['role'];
    roles: AccountRole[];
    isSeller: boolean;
    sellerStatus: SellerStatus;
    pendingSeller: boolean;
    sellerId?: string;
  };
  preservedBuyerWallet: number;
  preservedSellerWallet: number;
  preservedSellerHeld: number;
  reason: string;
}

export interface MigrationIntegrityWarning {
  type: 'duplicate_seller_store' | 'duplicate_pending_request' | 'orphan_reference';
  entityId: string;
  detail: string;
}

export interface UnifiedMigrationPlan {
  dryRun: true;
  generatedAt: string;
  summary: {
    totalUsersInspected: number;
    alreadyCompliant: number;
    patchesRequired: number;
    approvedSellersPreserved: number;
    pendingSellersPreserved: number;
    rejectedSellersPreserved: number;
    buyersNormalized: number;
    adminsUntouched: number;
    warningsCount: number;
  };
  patches: UserMigrationPatch[];
  warnings: MigrationIntegrityWarning[];
}

export interface MigrationBackupBundle {
  version: 'abbasihub-unified-account-v1';
  createdAt: string;
  counts: {
    users: number;
    sellers: number;
    sellerRequests: number;
  };
  users: UserProfile[];
  sellers: SellerStore[];
  sellerRequests: SellerRequest[];
}

export function createMigrationBackupSnapshot(
  dataset: MigrationDatasetSnapshot,
): MigrationBackupBundle {
  return {
    version: 'abbasihub-unified-account-v1',
    createdAt: new Date().toISOString(),
    counts: {
      users: dataset.users.length,
      sellers: dataset.sellers.length,
      sellerRequests: dataset.sellerRequests?.length || 0,
    },
    users: dataset.users.map((u) => ({ ...u })),
    sellers: dataset.sellers.map((s) => ({ ...s })),
    sellerRequests: (dataset.sellerRequests || []).map((r) => ({ ...r })),
  };
}

function sameStringArray(a?: string[] | null, b?: string[] | null): boolean {
  if (!Array.isArray(a) || !Array.isArray(b)) return false;
  if (a.length !== b.length) return false;
  return a.every((v, idx) => v === b[idx]);
}

/**
 * Pure, non-destructive, idempotent migration planner for ABBASIHUB Unified Accounts.
 * - Never merges Buyer Wallet & Seller Wallet balances.
 * - Never downgrades existing approved sellers or overwrites custom sellerIds.
 * - Verifies order, product, and payout references for safe rollout & rollback.
 */
export function planUnifiedAccountMigration(
  dataset: MigrationDatasetSnapshot,
): UnifiedMigrationPlan {
  const warnings: MigrationIntegrityWarning[] = [];
  const patches: UserMigrationPatch[] = [];

  const usersByUid = new Map<string, UserProfile>();
  for (const u of dataset.users) {
    if (u?.uid) usersByUid.set(u.uid, u);
  }

  const storesByOwner = new Map<string, SellerStore[]>();
  const storesById = new Map<string, SellerStore>();
  for (const s of dataset.sellers) {
    if (s?.sellerId) storesById.set(s.sellerId, s);
    if (s?.ownerId) {
      const list = storesByOwner.get(s.ownerId) || [];
      list.push(s);
      storesByOwner.set(s.ownerId, list);
    }
  }

  for (const [ownerId, owned] of storesByOwner.entries()) {
    if (owned.length > 1) {
      warnings.push({
        type: 'duplicate_seller_store',
        entityId: ownerId,
        detail: `Owner ${ownerId} has ${owned.length} seller docs (${owned.map((s) => s.sellerId).join(', ')}). Preserving approved/primary store without deleting records.`,
      });
    }
  }

  const requestsByUid = new Map<string, SellerRequest[]>();
  for (const r of dataset.sellerRequests || []) {
    if (!r?.uid) continue;
    const list = requestsByUid.get(r.uid) || [];
    list.push(r);
    requestsByUid.set(r.uid, list);
  }

  for (const [uid, reqs] of requestsByUid.entries()) {
    const pendingReqs = reqs.filter((r) => r.status === 'pending');
    if (pendingReqs.length > 1) {
      warnings.push({
        type: 'duplicate_pending_request',
        entityId: uid,
        detail: `User ${uid} has ${pendingReqs.length} pending seller_requests docs.`,
      });
    }
  }

  // Referential integrity verification (read-only)
  for (const ord of dataset.orders || []) {
    if (ord.buyerId && !usersByUid.has(ord.buyerId)) {
      warnings.push({
        type: 'orphan_reference',
        entityId: ord.id,
        detail: `Order ${ord.id} references missing buyerId "${ord.buyerId}".`,
      });
    }
  }
  for (const so of dataset.sellerOrders || []) {
    if (so.sellerId && !storesById.has(so.sellerId)) {
      warnings.push({
        type: 'orphan_reference',
        entityId: so.id,
        detail: `SellerOrder ${so.id} references missing sellerId "${so.sellerId}".`,
      });
    }
  }
  for (const p of dataset.products || []) {
    if (p.sellerId && !storesById.has(p.sellerId)) {
      warnings.push({
        type: 'orphan_reference',
        entityId: p.id,
        detail: `Product ${p.id} references missing sellerId "${p.sellerId}".`,
      });
    }
  }
  for (const po of dataset.payouts || []) {
    if (po.ownerId && !usersByUid.has(po.ownerId)) {
      warnings.push({
        type: 'orphan_reference',
        entityId: po.id,
        detail: `Payout ${po.id} references missing ownerId "${po.ownerId}".`,
      });
    }
  }

  let alreadyCompliant = 0;
  let approvedSellersPreserved = 0;
  let pendingSellersPreserved = 0;
  let rejectedSellersPreserved = 0;
  let buyersNormalized = 0;
  let adminsUntouched = 0;

  for (const u of dataset.users) {
    if (!u?.uid) continue;

    if (
      u.role === 'super_admin' ||
      u.role === 'admin' ||
      (Array.isArray(u.roles) && u.roles.includes('super_admin'))
    ) {
      adminsUntouched += 1;
      continue;
    }

    const ownedStores = storesByOwner.get(u.uid) || [];
    const approvedStore = ownedStores.find((s) => s.status === 'approved');
    const primaryStore = approvedStore || ownedStores[0];
    const reqs = [...(requestsByUid.get(u.uid) || [])].sort((a, b) =>
      String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')),
    );
    const latestReq = reqs[0];

    const isApprovedSeller =
      Boolean(approvedStore) ||
      (u.isSeller === true && u.sellerStatus === 'approved') ||
      u.role === 'approved_seller' ||
      (Array.isArray(u.roles) && u.roles.includes('seller') && u.sellerStatus === 'approved');

    const isPending =
      !isApprovedSeller &&
      (u.sellerStatus === 'pending' ||
        u.pendingSeller === true ||
        u.role === 'pending_seller' ||
        primaryStore?.status === 'pending' ||
        latestReq?.status === 'pending');

    const isRejected =
      !isApprovedSeller &&
      !isPending &&
      (u.sellerStatus === 'rejected' ||
        primaryStore?.status === 'rejected' ||
        latestReq?.status === 'rejected');

    const preservedSellerId =
      approvedStore?.sellerId || u.sellerId || primaryStore?.sellerId || undefined;

    let target: UserMigrationPatch['after'];
    let reason = '';

    if (isApprovedSeller) {
      approvedSellersPreserved += 1;
      target = {
        role: 'seller',
        roles: ['buyer', 'seller'],
        isSeller: true,
        sellerStatus: 'approved',
        pendingSeller: false,
        ...(preservedSellerId ? { sellerId: preservedSellerId } : {}),
      };
      reason = 'Approved seller upgraded to dual Buyer + Seller roles while preserving sellerId and separate balances.';
    } else if (isPending) {
      pendingSellersPreserved += 1;
      target = {
        role: 'buyer',
        roles: ['buyer'],
        isSeller: false,
        sellerStatus: 'pending',
        pendingSeller: true,
        ...(preservedSellerId ? { sellerId: preservedSellerId } : {}),
      };
      reason = 'Pending seller keeps Buyer access and pending status without unlocking seller permissions.';
    } else if (isRejected) {
      rejectedSellersPreserved += 1;
      target = {
        role: 'buyer',
        roles: ['buyer'],
        isSeller: false,
        sellerStatus: 'rejected',
        pendingSeller: false,
        ...(preservedSellerId ? { sellerId: preservedSellerId } : {}),
      };
      reason = 'Rejected seller retains normal Buyer access and explicit rejected status.';
    } else {
      buyersNormalized += 1;
      target = {
        role: 'buyer',
        roles: ['buyer'],
        isSeller: false,
        sellerStatus: 'none',
        pendingSeller: false,
      };
      reason = 'Existing buyer normalized to unified schema with sellerStatus=none.';
    }

    const matchesExisting =
      u.role === target.role &&
      sameStringArray(u.roles || null, target.roles) &&
      u.isSeller === target.isSeller &&
      u.sellerStatus === target.sellerStatus &&
      u.pendingSeller === target.pendingSeller &&
      (target.sellerId === undefined || u.sellerId === target.sellerId);

    if (matchesExisting) {
      alreadyCompliant += 1;
      continue;
    }

    patches.push({
      uid: u.uid,
      email: u.email,
      before: {
        role: u.role,
        roles: u.roles,
        isSeller: u.isSeller,
        sellerStatus: u.sellerStatus,
        pendingSeller: u.pendingSeller,
        sellerId: u.sellerId,
      },
      after: target,
      preservedBuyerWallet: getBuyerWalletBalance(u),
      preservedSellerWallet: getSellerWalletBalance(u),
      preservedSellerHeld: getSellerHeldBalance(u),
      reason,
    });
  }

  return {
    dryRun: true,
    generatedAt: new Date().toISOString(),
    summary: {
      totalUsersInspected: dataset.users.length,
      alreadyCompliant,
      patchesRequired: patches.length,
      approvedSellersPreserved,
      pendingSellersPreserved,
      rejectedSellersPreserved,
      buyersNormalized,
      adminsUntouched,
      warningsCount: warnings.length,
    },
    patches,
    warnings,
  };
}

/**
 * Generates exact rollback payloads from a pre-migration backup snapshot
 * so every user update can be reversed cleanly without touching wallets or orders.
 */
export function buildMigrationRollbackPlan(
  backup: MigrationBackupBundle,
  appliedUids: string[],
): Array<{ uid: string; restoreFields: Partial<UserProfile> }> {
  const uidSet = new Set(appliedUids);
  return backup.users
    .filter((u) => uidSet.has(u.uid))
    .map((u) => ({
      uid: u.uid,
      restoreFields: {
        role: u.role,
        roles: u.roles,
        isSeller: u.isSeller,
        sellerStatus: u.sellerStatus,
        pendingSeller: u.pendingSeller,
        sellerId: u.sellerId,
      },
    }));
}
