import { doc, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase';

export const ADMIN_ALERT_EMAIL = 'faiziabbas51214@gmail.com';

export interface NewSellerNotifyParams {
  uid: string;
  sellerName: string;
  sellerEmail: string;
  storeName?: string;
  source: 'signup' | 'google_signup' | 'onboarding_signup' | 'seller_application';
}

/**
 * Triggers two notifications whenever a new seller registers or submits an application:
 * 1. Backend API call (`/api/notifications/new-seller-request`) to email `faiziabbas51214@gmail.com`
 *    with subject "New Seller Request" and persist an admin alert.
 * 2. Client-side in-app admin notification doc for immediate Bell Icon visibility in Admin Dashboard.
 */
export async function notifyAdminNewSellerRequest(params: NewSellerNotifyParams): Promise<void> {
  const cleanUid = (params.uid || '').trim();
  const cleanEmail = (params.sellerEmail || '').trim().toLowerCase();
  const cleanName = (params.sellerName || cleanEmail || 'New Seller').trim().slice(0, 120);
  const cleanStore = (params.storeName || '').trim().slice(0, 120);
  const now = new Date().toISOString();

  if (!cleanUid || !cleanEmail) return;

  const title = 'New Seller Request';
  const message = cleanStore
    ? `${cleanName} (${cleanEmail}) registered as a seller for store "${cleanStore}".`
    : `${cleanName} (${cleanEmail}) registered as a new Seller account.`;

  // 1. Call Express backend endpoint to dispatch real email to faiziabbas51214@gmail.com
  const serverPromise = (async () => {
    try {
      const idToken = await auth.currentUser?.getIdToken().catch(() => null);
      if (!idToken) return;
      await fetch('/api/notifications/new-seller-request', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          uid: cleanUid,
          sellerName: cleanName,
          sellerEmail: cleanEmail,
          storeName: cleanStore,
          source: params.source,
        }),
      });
    } catch {
      // Non-blocking: registration must proceed even if offline or email transport is unavailable
    }
  })();

  // 2. Write in-app notification for Admin Dashboard Bell Icon
  const notifId = `NTF-SELLER-${cleanUid.slice(0, 12)}-${Date.now().toString(36)}`;
  const firestorePromise = setDoc(doc(db, 'notifications', notifId), {
    id: notifId,
    audience: 'admin',
    recipientId: cleanUid,
    recipientEmail: ADMIN_ALERT_EMAIL,
    sellerEmail: cleanEmail,
    sellerName: cleanName,
    ...(cleanStore ? { storeName: cleanStore } : {}),
    source: params.source,
    type: 'seller_registration',
    title,
    message,
    read: false,
    deliveryChannel: 'email',
    createdAt: now,
  }).catch(() => {
    // Non-blocking fallback if current Firestore rules restrict client creation
  });

  await Promise.allSettled([serverPromise, firestorePromise]);
}
