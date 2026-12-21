import {
  EmailAuthProvider,
  User,
  deleteUser,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, googleProvider } from './firebase';
import { clearUserScopedCache } from './offlineDb';

export interface FirestoreUserCleanupResult {
  deletedProducts: number;
  deletedStores: number;
  deletedRequests: number;
  anonymizedOrders: number;
  anonymizedSellerOrders: number;
}

export async function permanentlyDeleteUserFirestoreData(opts: {
  targetUid: string;
  sellerId?: string;
}): Promise<FirestoreUserCleanupResult> {
  const { targetUid, sellerId } = opts;
  const now = new Date().toISOString();
  const safeUid = targetUid.trim();
  if (!safeUid) {
    throw new Error('Missing target user UID for Firestore cleanup.');
  }

  let deletedProducts = 0;
  let deletedStores = 0;
  let deletedRequests = 0;
  let anonymizedOrders = 0;
  let anonymizedSellerOrders = 0;

  // 1. Delete all products owned by this user / seller
  const productDocMap = new Map<string, ReturnType<typeof doc>>();
  const prodByOwnerSnap = await getDocs(
    query(collection(db, 'products'), where('ownerId', '==', safeUid), limit(500)),
  ).catch(() => null);
  if (prodByOwnerSnap) {
    for (const d of prodByOwnerSnap.docs) {
      productDocMap.set(d.id, d.ref);
    }
  }
  if (sellerId) {
    const prodBySellerSnap = await getDocs(
      query(collection(db, 'products'), where('sellerId', '==', sellerId), limit(500)),
    ).catch(() => null);
    if (prodBySellerSnap) {
      for (const d of prodBySellerSnap.docs) {
        productDocMap.set(d.id, d.ref);
      }
    }
  }
  for (const ref of productDocMap.values()) {
    await deleteDoc(ref);
    deletedProducts += 1;
  }

  // 2. Delete seller storefronts, KYC verifications, and onboarding requests
  const sellerIdsToDelete = new Set<string>();
  const defaultSellerId = `seller-${safeUid.slice(0, 12)}`.replace(/[^a-zA-Z0-9_-]/g, '-');
  sellerIdsToDelete.add(defaultSellerId);
  if (sellerId) sellerIdsToDelete.add(sellerId);

  const sellersSnap = await getDocs(
    query(collection(db, 'sellers'), where('ownerId', '==', safeUid), limit(20)),
  ).catch(() => null);
  if (sellersSnap) {
    for (const d of sellersSnap.docs) {
      sellerIdsToDelete.add(d.id);
    }
  }
  for (const sid of sellerIdsToDelete) {
    await deleteDoc(doc(db, 'sellers', sid)).catch(() => {});
    await deleteDoc(doc(db, 'sellerVerifications', sid)).catch(() => {});
  }
  deletedStores = sellersSnap?.size || (sellerId ? 1 : 0);

  await deleteDoc(doc(db, 'sellerVerifications', safeUid)).catch(() => {});

  const verifSnap = await getDocs(
    query(collection(db, 'sellerVerifications'), where('ownerId', '==', safeUid), limit(20)),
  ).catch(() => null);
  if (verifSnap) {
    for (const d of verifSnap.docs) {
      await deleteDoc(d.ref).catch(() => {});
    }
  }

  const reqSnap = await getDocs(
    query(collection(db, 'seller_requests'), where('uid', '==', safeUid), limit(20)),
  ).catch(() => null);
  if (reqSnap) {
    for (const d of reqSnap.docs) {
      await deleteDoc(d.ref).catch(() => {});
      deletedRequests += 1;
    }
  }

  // 3. Delete private cart & wishlist
  await deleteDoc(doc(db, 'carts', safeUid)).catch(() => {});
  await deleteDoc(doc(db, 'wishlists', safeUid)).catch(() => {});

  // 4. Anonymize old buyer orders & seller sub-orders as "Deleted User"
  const ordersSnap = await getDocs(
    query(collection(db, 'orders'), where('buyerId', '==', safeUid), limit(500)),
  ).catch(() => null);
  if (ordersSnap) {
    for (const d of ordersSnap.docs) {
      await updateDoc(d.ref, {
        buyerName: 'Deleted User',
        buyerEmail: '',
        buyerPhone: 'Deleted',
        shippingAddress: 'Deleted User',
        buyerDeleted: true,
        updatedAt: now,
      }).catch(() => {});
      anonymizedOrders += 1;
    }
  }

  const buyerSellerOrdersSnap = await getDocs(
    query(collection(db, 'sellerOrders'), where('buyerId', '==', safeUid), limit(500)),
  ).catch(() => null);
  if (buyerSellerOrdersSnap) {
    for (const d of buyerSellerOrdersSnap.docs) {
      await updateDoc(d.ref, {
        buyerName: 'Deleted User',
        updatedAt: now,
      }).catch(() => {});
      anonymizedSellerOrders += 1;
    }
  }

  const ownerSellerOrdersSnap = await getDocs(
    query(collection(db, 'sellerOrders'), where('sellerOwnerId', '==', safeUid), limit(500)),
  ).catch(() => null);
  if (ownerSellerOrdersSnap) {
    for (const d of ownerSellerOrdersSnap.docs) {
      await updateDoc(d.ref, {
        sellerName: 'Deleted User',
        updatedAt: now,
      }).catch(() => {});
      anonymizedSellerOrders += 1;
    }
  }

  // 5. Anonymize chat threads involving the deleted user
  const buyerChatsSnap = await getDocs(
    query(collection(db, 'chats'), where('buyerId', '==', safeUid), limit(100)),
  ).catch(() => null);
  if (buyerChatsSnap) {
    for (const d of buyerChatsSnap.docs) {
      await updateDoc(d.ref, {
        buyerName: 'Deleted User',
        updatedAt: now,
      }).catch(() => {});
    }
  }

  const sellerChatsSnap = await getDocs(
    query(collection(db, 'chats'), where('sellerOwnerId', '==', safeUid), limit(100)),
  ).catch(() => null);
  if (sellerChatsSnap) {
    for (const d of sellerChatsSnap.docs) {
      await updateDoc(d.ref, {
        sellerName: 'Deleted User',
        updatedAt: now,
      }).catch(() => {});
    }
  }

  // 6. Delete user profile document from Firestore users collection last
  await deleteDoc(doc(db, 'users', safeUid));

  return {
    deletedProducts,
    deletedStores,
    deletedRequests,
    anonymizedOrders,
    anonymizedSellerOrders,
  };
}

export async function reauthenticateCurrentUser(
  user: User,
  password?: string,
): Promise<void> {
  const providers = user.providerData.map((p) => p.providerId);
  if (providers.includes('google.com')) {
    await reauthenticateWithPopup(user, googleProvider);
    return;
  }
  if (providers.includes('password') && user.email) {
    if (!password) {
      throw new Error('Please enter your password to confirm account deletion.');
    }
    const cred = EmailAuthProvider.credential(user.email, password);
    await reauthenticateWithCredential(user, cred);
    return;
  }
}

export async function deleteCurrentAccountPermanently(
  password?: string,
): Promise<FirestoreUserCleanupResult> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('You must be signed in to delete your account.');
  }

  // Re-authenticate first so deleteUser() cannot fail with requires-recent-login after Firestore deletion
  await reauthenticateCurrentUser(currentUser, password);

  const uid = currentUser.uid;
  const cleanup = await permanentlyDeleteUserFirestoreData({ targetUid: uid });

  await deleteUser(currentUser);
  await clearUserScopedCache(uid);

  return cleanup;
}

export interface AdminAuthDeleteResponse {
  ok: boolean;
  authDeleted?: boolean;
  alreadyMissing?: boolean;
  error?: string;
  message?: string;
}

export async function adminDeleteFirebaseAuthUser(
  targetUid: string,
): Promise<AdminAuthDeleteResponse> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    return {
      ok: false,
      error: 'UNAUTHENTICATED',
      message: 'Super Admin session is not active.',
    };
  }

  const idToken = await currentUser.getIdToken(true);
  const res = await fetch('/api/admin/delete-user', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ targetUid }),
  });

  const data = (await res.json().catch(() => ({}))) as AdminAuthDeleteResponse;
  if (!res.ok) {
    return {
      ok: false,
      error: data.error || `HTTP_${res.status}`,
      message: data.message || 'Failed to delete user from Firebase Auth.',
    };
  }
  return data;
}
