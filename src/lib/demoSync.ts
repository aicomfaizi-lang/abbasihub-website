import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from './firebase';
import {
  DEMO_ORDERS,
  DEMO_PRODUCTS,
  DEMO_REVIEWS,
  DEMO_SELLERS,
} from '../data/demoCatalog';

export const WEBSITE_SETTINGS_COLLECTION = 'settings';
export const WEBSITE_SETTINGS_DOC_ID = 'websiteSettings';

async function commitDocsInChunks<T extends { id?: string; sellerId?: string }>(
  collectionName: string,
  items: T[],
  getId: (item: T) => string,
): Promise<number> {
  let written = 0;
  for (let i = 0; i < items.length; i += 400) {
    const chunk = items.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const item of chunk) {
      batch.set(doc(db, collectionName, getId(item)), item, { merge: true });
    }
    await batch.commit();
    written += chunk.length;
  }
  return written;
}

/**
 * Ensures dedicated Firestore demo collections (`demoSellers`, `demoProducts`,
 * `demoReviews`, `demoOrders`) are populated without ever touching real
 * `sellers`, `products`, `reviews`, or `orders` collections.
 */
export async function ensureDemoCollectionsSeeded(force = false): Promise<{
  sellers: number;
  products: number;
  reviews: number;
  orders: number;
  alreadySeeded: boolean;
}> {
  if (!force) {
    try {
      const [settingsSnap, prodCountSnap, sellerCountSnap] = await Promise.all([
        getDoc(doc(db, WEBSITE_SETTINGS_COLLECTION, WEBSITE_SETTINGS_DOC_ID)).catch(() => null),
        getCountFromServer(collection(db, 'demoProducts')).catch(() => null),
        getCountFromServer(collection(db, 'demoSellers')).catch(() => null),
      ]);
      const alreadyFlagged = Boolean(
        settingsSnap?.exists() &&
          (settingsSnap.data() as { demoCatalogSeeded?: boolean }).demoCatalogSeeded,
      );
      const hasEnoughProducts = (prodCountSnap?.data().count || 0) >= DEMO_PRODUCTS.length;
      const hasEnoughSellers = (sellerCountSnap?.data().count || 0) >= DEMO_SELLERS.length;
      if (alreadyFlagged && hasEnoughProducts && hasEnoughSellers) {
        return {
          sellers: DEMO_SELLERS.length,
          products: DEMO_PRODUCTS.length,
          reviews: DEMO_REVIEWS.length,
          orders: DEMO_ORDERS.length,
          alreadySeeded: true,
        };
      }
    } catch {
      // Proceed to seed cleanly if count check was unavailable
    }
  }

  const [sellers, products, reviews, orders] = await Promise.all([
    commitDocsInChunks('demoSellers', DEMO_SELLERS, (s) => s.sellerId),
    commitDocsInChunks('demoProducts', DEMO_PRODUCTS, (p) => p.id),
    commitDocsInChunks('demoReviews', DEMO_REVIEWS, (r) => r.id),
    commitDocsInChunks('demoOrders', DEMO_ORDERS, (o) => o.id),
  ]);

  await setDoc(
    doc(db, WEBSITE_SETTINGS_COLLECTION, WEBSITE_SETTINGS_DOC_ID),
    {
      demoCatalogSeeded: true,
      demoSeededAt: new Date().toISOString(),
    },
    { merge: true },
  );

  return {
    sellers,
    products,
    reviews,
    orders,
    alreadySeeded: false,
  };
}
