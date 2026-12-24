import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from './firebase';

export const PRIMARY_SUPER_ADMIN_EMAIL = 'faiziabbas51214@gmail.com';

export function isPrimarySuperAdminEmail(email?: string | null): boolean {
  return (email || '').trim().toLowerCase() === PRIMARY_SUPER_ADMIN_EMAIL;
}

/**
 * Collections wiped completely during a Super Admin full reset.
 * Includes both active app collections and legacy/alternate collection names.
 * Note: `categories`, `admins`, `config` (except demoMode flag), and app settings are preserved.
 */
export const MARKETPLACE_RESET_COLLECTIONS = [
  'products',
  'orders',
  'orderItems',
  'sellerOrders',
  'walletTransactions',
  'wallet_transactions',
  'walletTopups',
  'wallet_topups',
  'withdrawals',
  'wallet_withdrawals',
  'payouts',
  'payoutRequests',
  'escrowTransactions',
  'escrowHeld',
  'refunds',
  'disputes',
  'notifications',
  'reviews',
  'carts',
  'wishlists',
  'chats',
  'sellers',
  'sellerVerifications',
  'seller_requests',
] as const;

export interface MarketplaceResetReport {
  deletedByCollection: Record<string, number>;
  deletedUsers: number;
  resetUsers: number;
  totalDeletedDocs: number;
  skippedCollections: string[];
}

async function deleteAllDocsInCollection(collectionName: string): Promise<{ deleted: number; skipped: boolean }> {
  let deleted = 0;
  try {
    const snap = await getDocs(query(collection(db, collectionName)));
    if (snap.empty) {
      return { deleted: 0, skipped: false };
    }

    // Delete chat messages subcollection before deleting chat doc
    if (collectionName === 'chats') {
      for (const chatDoc of snap.docs) {
        try {
          const msgSnap = await getDocs(collection(db, 'chats', chatDoc.id, 'messages'));
          if (!msgSnap.empty) {
            for (let i = 0; i < msgSnap.docs.length; i += 400) {
              const batch = writeBatch(db);
              msgSnap.docs.slice(i, i + 400).forEach((m) => batch.delete(m.ref));
              await batch.commit();
              deleted += Math.min(400, msgSnap.docs.length - i);
            }
          }
        } catch {
          // ignore subcollection errors so parent cleanup continues
        }
      }
    }

    const docs = snap.docs;
    for (let i = 0; i < docs.length; i += 400) {
      const slice = docs.slice(i, i + 400);
      const batch = writeBatch(db);
      slice.forEach((d) => batch.delete(d.ref));
      await batch.commit();
      deleted += slice.length;
    }
    return { deleted, skipped: false };
  } catch (err) {
    console.warn(`[resetAllMarketplaceData] Skipped ${collectionName}:`, err);
    return { deleted, skipped: true };
  }
}

export async function resetAllMarketplaceData(): Promise<MarketplaceResetReport> {
  const currentUser = auth.currentUser;
  if (!currentUser || !isPrimarySuperAdminEmail(currentUser.email)) {
    throw new Error(
      `Only Super Admin (${PRIMARY_SUPER_ADMIN_EMAIL}) is authorized to reset all marketplace data.`,
    );
  }

  const deletedByCollection: Record<string, number> = {};
  const skippedCollections: string[] = [];
  let totalDeletedDocs = 0;

  for (const colName of MARKETPLACE_RESET_COLLECTIONS) {
    const result = await deleteAllDocsInCollection(colName);
    deletedByCollection[colName] = result.deleted;
    totalDeletedDocs += result.deleted;
    if (result.skipped) {
      skippedCollections.push(colName);
    }
  }

  // Clean users collection: keep ONLY faiziabbas51214@gmail.com and reset all wallet balances to 0
  let deletedUsers = 0;
  let resetUsers = 0;
  const now = new Date().toISOString();

  try {
    const usersSnap = await getDocs(query(collection(db, 'users')));
    for (const userDoc of usersSnap.docs) {
      const data = userDoc.data() as { email?: string; role?: string };
      const email = String(data.email || '').trim().toLowerCase();
      const isTargetSuperAdmin =
        email === PRIMARY_SUPER_ADMIN_EMAIL || userDoc.id === currentUser.uid;

      if (isTargetSuperAdmin) {
        await setDoc(
          doc(db, 'users', userDoc.id),
          {
            buyerWalletBalance: 0,
            sellerWalletBalance: 0,
            sellerHeldBalance: 0,
            walletBalance: 0,
            heldBalance: 0,
            totalEarnings: 0,
            updatedAt: now,
          },
          { merge: true },
        );
        resetUsers += 1;
      } else {
        // Attempt to remove user addresses subcollection first
        try {
          const addrSnap = await getDocs(collection(db, 'users', userDoc.id, 'addresses'));
          for (const a of addrSnap.docs) {
            await deleteDoc(a.ref).catch(() => {});
          }
        } catch {
          // ignore if unavailable
        }
        await deleteDoc(userDoc.ref);
        deletedUsers += 1;
        totalDeletedDocs += 1;
      }
    }
  } catch (err) {
    console.warn('[resetAllMarketplaceData] Users cleanup error:', err);
    skippedCollections.push('users');
  }

  // Force demoMode OFF globally in Firestore config/marketplace and settings/websiteSettings
  try {
    await Promise.allSettled([
      setDoc(
        doc(db, 'config', 'marketplace'),
        {
          demoMode: false,
          updatedAt: now,
        },
        { merge: true },
      ),
      setDoc(
        doc(db, 'settings', 'websiteSettings'),
        {
          demoMode: false,
          updatedAt: now,
        },
        { merge: true },
      ),
    ]);
  } catch {
    // ignore
  }

  // Clear local browser caches for cart/wishlist/demo/siteConfig products
  try {
    localStorage.setItem('abbasihub_demo_mode', 'off');
    localStorage.removeItem('abbasihub_cart');
    localStorage.removeItem('abbasihub_wishlist');
    localStorage.removeItem('abbasihub_site_config_v1');
  } catch {
    // ignore storage errors
  }

  return {
    deletedByCollection,
    deletedUsers,
    resetUsers,
    totalDeletedDocs,
    skippedCollections,
  };
}
