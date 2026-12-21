/**
 * Zero-dependency IndexedDB wrapper for ABBASIHUB offline-first storage.
 *
 * Security rules:
 * - Never store passwords, private API keys, payment card details, or auth tokens.
 * - Private user cache entries are keyed by `uid` and cleared on logout.
 * - Financial operations (orders, payments, refunds, payouts) are NEVER queued
 *   for blind offline auto-confirmation.
 */
import type { CartItem, Category, Product, SellerStore } from '../types/marketplace';

const DB_NAME = 'abbasihub_offline_v1';
const DB_VERSION = 1;

export type OfflineStoreName =
  | 'products'
  | 'categories'
  | 'sellers'
  | 'cart'
  | 'recentlyViewed'
  | 'downloads'
  | 'syncQueue'
  | 'userCache'
  | 'meta';

export type SyncActionType = 'wishlist_sync' | 'cart_snapshot' | 'preferences_sync';

export interface SyncQueueItem {
  id: string;
  dedupeKey: string;
  type: SyncActionType;
  payload: Record<string, unknown>;
  createdAt: string;
  retries: number;
  status: 'pending' | 'syncing' | 'failed';
  lastError?: string;
}

export interface OfflineDownloadPack {
  id: string; // e.g., 'homepage', 'cat:<id>', 'prod:<id>'
  label: string;
  kind: 'homepage' | 'category' | 'product';
  productIds: string[];
  imageUrls: string[];
  downloadedAt: string;
  approxBytes: number;
}

export interface RecentlyViewedRecord {
  productId: string;
  viewedAt: string;
}

export interface MetaRecord {
  key: string;
  value: string | number | boolean | null;
  updatedAt: string;
}

export interface UserCacheRecord {
  key: string; // `${uid}:${scope}`
  uid: string;
  scope: string;
  data: unknown;
  updatedAt: string;
}

const IMAGE_CACHE_NAME = 'abbasihub-images-v1';

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('products')) {
          db.createObjectStore('products', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('categories')) {
          db.createObjectStore('categories', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('sellers')) {
          db.createObjectStore('sellers', { keyPath: 'sellerId' });
        }
        if (!db.objectStoreNames.contains('cart')) {
          db.createObjectStore('cart', { keyPath: 'cartKey' });
        }
        if (!db.objectStoreNames.contains('recentlyViewed')) {
          db.createObjectStore('recentlyViewed', { keyPath: 'productId' });
        }
        if (!db.objectStoreNames.contains('downloads')) {
          db.createObjectStore('downloads', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('syncQueue')) {
          const sq = db.createObjectStore('syncQueue', { keyPath: 'id' });
          sq.createIndex('dedupeKey', 'dedupeKey', { unique: false });
        }
        if (!db.objectStoreNames.contains('userCache')) {
          const uc = db.createObjectStore('userCache', { keyPath: 'key' });
          uc.createIndex('uid', 'uid', { unique: false });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

async function getAllFromStore<T>(storeName: OfflineStoreName): Promise<T[]> {
  const db = await openOfflineDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as T[]) || []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

async function putManyInStore<T>(storeName: OfflineStoreName, items: T[], clearFirst = false): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      if (clearFirst) store.clear();
      for (const item of items) {
        store.put(item);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function deleteFromStore(storeName: OfflineStoreName, key: IDBValidKey): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function clearStore(storeName: OfflineStoreName): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

// ---------------------------------------------------------------------------
// Catalog Caching (Products, Categories, Public Seller Profiles)
// ---------------------------------------------------------------------------
export async function saveCachedCatalog(data: {
  products?: Product[];
  categories?: Category[];
  sellers?: SellerStore[];
}): Promise<void> {
  const now = new Date().toISOString();
  const tasks: Promise<void>[] = [];
  if (data.products && data.products.length > 0) {
    tasks.push(putManyInStore('products', data.products.slice(0, 300)));
  }
  if (data.categories && data.categories.length > 0) {
    tasks.push(putManyInStore('categories', data.categories, true));
  }
  if (data.sellers && data.sellers.length > 0) {
    // Only cache public seller storefront attributes (no internal notes)
    tasks.push(putManyInStore('sellers', data.sellers.slice(0, 100), true));
  }
  tasks.push(
    putManyInStore('meta', [{ key: 'catalogUpdatedAt', value: now, updatedAt: now }]),
  );
  await Promise.all(tasks);
}

export async function loadCachedCatalog(): Promise<{
  products: Product[];
  categories: Category[];
  sellers: SellerStore[];
  updatedAt: string | null;
}> {
  const [products, categories, sellers, meta] = await Promise.all([
    getAllFromStore<Product>('products'),
    getAllFromStore<Category>('categories'),
    getAllFromStore<SellerStore>('sellers'),
    getAllFromStore<MetaRecord>('meta'),
  ]);
  const updated = meta.find((m) => m.key === 'catalogUpdatedAt')?.value;
  return {
    products,
    categories: categories.sort((a, b) => a.sortOrder - b.sortOrder),
    sellers,
    updatedAt: typeof updated === 'string' ? updated : null,
  };
}

// ---------------------------------------------------------------------------
// Persistent Shopping Cart
// ---------------------------------------------------------------------------
interface StoredCartRow extends CartItem {
  cartKey: string;
}

export async function saveCartToIdb(items: CartItem[]): Promise<void> {
  const rows: StoredCartRow[] = items.map((i) => ({
    ...i,
    cartKey: `${i.productId}::${i.variant || ''}`,
  }));
  await putManyInStore('cart', rows, true);
}

export async function loadCartFromIdb(): Promise<CartItem[]> {
  const rows = await getAllFromStore<StoredCartRow>('cart');
  return rows.map(({ cartKey: _ignored, ...rest }) => rest);
}

// ---------------------------------------------------------------------------
// Recently Viewed Products (capped at 40)
// ---------------------------------------------------------------------------
export async function recordRecentlyViewed(productId: string): Promise<void> {
  const now = new Date().toISOString();
  await putManyInStore('recentlyViewed', [{ productId, viewedAt: now }]);
  const all = await getAllFromStore<RecentlyViewedRecord>('recentlyViewed');
  if (all.length > 40) {
    const sorted = all.sort((a, b) => b.viewedAt.localeCompare(a.viewedAt));
    for (const old of sorted.slice(40)) {
      await deleteFromStore('recentlyViewed', old.productId);
    }
  }
}

export async function getRecentlyViewedIds(): Promise<string[]> {
  const all = await getAllFromStore<RecentlyViewedRecord>('recentlyViewed');
  return all.sort((a, b) => b.viewedAt.localeCompare(a.viewedAt)).map((r) => r.productId);
}

// ---------------------------------------------------------------------------
// Isolated User Cache (cleared on logout)
// ---------------------------------------------------------------------------
export async function saveUserScopedCache(uid: string, scope: string, data: unknown): Promise<void> {
  if (!uid) return;
  const record: UserCacheRecord = {
    key: `${uid}:${scope}`,
    uid,
    scope,
    data,
    updatedAt: new Date().toISOString(),
  };
  await putManyInStore('userCache', [record]);
}

export async function clearUserScopedCache(uid?: string): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;
  if (!uid) {
    await clearStore('userCache');
    return;
  }
  const all = await getAllFromStore<UserCacheRecord>('userCache');
  for (const row of all) {
    if (row.uid === uid) {
      await deleteFromStore('userCache', row.key);
    }
  }
}

// ---------------------------------------------------------------------------
// Permitted Offline Sync Queue (non-financial operations only)
// ---------------------------------------------------------------------------
export async function enqueueSyncAction(
  type: SyncActionType,
  dedupeKey: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const existing = await getAllFromStore<SyncQueueItem>('syncQueue');
  const dup = existing.find((item) => item.dedupeKey === dedupeKey && item.status !== 'failed');
  const item: SyncQueueItem = {
    id: dup ? dup.id : `sync_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    dedupeKey,
    type,
    payload,
    createdAt: new Date().toISOString(),
    retries: dup ? dup.retries : 0,
    status: 'pending',
  };
  await putManyInStore('syncQueue', [item]);
}

export async function getSyncQueue(): Promise<SyncQueueItem[]> {
  const items = await getAllFromStore<SyncQueueItem>('syncQueue');
  return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function removeSyncQueueItem(id: string): Promise<void> {
  await deleteFromStore('syncQueue', id);
}

export async function updateSyncQueueItem(item: SyncQueueItem): Promise<void> {
  await putManyInStore('syncQueue', [item]);
}

export async function setLastSyncTime(iso: string): Promise<void> {
  await putManyInStore('meta', [{ key: 'lastSyncAt', value: iso, updatedAt: iso }]);
}

export async function getLastSyncTime(): Promise<string | null> {
  const meta = await getAllFromStore<MetaRecord>('meta');
  const val = meta.find((m) => m.key === 'lastSyncAt')?.value;
  return typeof val === 'string' ? val : null;
}

// ---------------------------------------------------------------------------
// Offline Download Center (Products, Categories & Image Cache Storage)
// ---------------------------------------------------------------------------
export async function getDownloadPacks(): Promise<OfflineDownloadPack[]> {
  const packs = await getAllFromStore<OfflineDownloadPack>('downloads');
  return packs.sort((a, b) => b.downloadedAt.localeCompare(a.downloadedAt));
}

export async function saveDownloadPackWithImages(
  pack: Omit<OfflineDownloadPack, 'downloadedAt' | 'approxBytes'>,
  productsToSave: Product[],
  onProgress?: (pct: number) => void,
): Promise<OfflineDownloadPack> {
  await putManyInStore('products', productsToSave);

  const uniqueUrls = Array.from(new Set(pack.imageUrls.filter(Boolean)));
  let approxBytes = JSON.stringify(productsToSave).length;

  if (typeof caches !== 'undefined' && uniqueUrls.length > 0) {
    try {
      const cache = await caches.open(IMAGE_CACHE_NAME);
      for (let i = 0; i < uniqueUrls.length; i++) {
        const url = uniqueUrls[i];
        try {
          const existing = await cache.match(url);
          if (!existing) {
            const resp = await fetch(url, { credentials: 'omit' });
            if (resp.ok || resp.type === 'opaque') {
              const clone = resp.clone();
              await cache.put(url, clone);
              const len = Number(resp.headers.get('content-length')) || 45000;
              approxBytes += len;
            }
          } else {
            approxBytes += 45000;
          }
        } catch {
          // Skip unreachable image gracefully; local SVG placeholder will handle offline view
        }
        onProgress?.(Math.round(((i + 1) / uniqueUrls.length) * 100));
      }
    } catch {
      onProgress?.(100);
    }
  } else {
    onProgress?.(100);
  }

  const saved: OfflineDownloadPack = {
    ...pack,
    imageUrls: uniqueUrls,
    downloadedAt: new Date().toISOString(),
    approxBytes,
  };
  await putManyInStore('downloads', [saved]);
  return saved;
}

export async function removeDownloadPack(packId: string): Promise<void> {
  const packs = await getDownloadPacks();
  const target = packs.find((p) => p.id === packId);
  await deleteFromStore('downloads', packId);
  if (target && typeof caches !== 'undefined') {
    const remainingUrls = new Set(
      packs.filter((p) => p.id !== packId).flatMap((p) => p.imageUrls),
    );
    try {
      const cache = await caches.open(IMAGE_CACHE_NAME);
      for (const url of target.imageUrls) {
        if (!remainingUrls.has(url)) {
          await cache.delete(url);
        }
      }
    } catch {
      // ignore cache errors
    }
  }
}

export async function clearAllOfflineDownloads(): Promise<void> {
  await clearStore('downloads');
  if (typeof caches !== 'undefined') {
    try {
      await caches.delete(IMAGE_CACHE_NAME);
    } catch {
      // ignore
    }
  }
}

export async function estimateOfflineStorage(): Promise<{
  usageBytes: number;
  quotaBytes: number;
}> {
  if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
    try {
      const est = await navigator.storage.estimate();
      return {
        usageBytes: est.usage || 0,
        quotaBytes: est.quota || 0,
      };
    } catch {
      return { usageBytes: 0, quotaBytes: 0 };
    }
  }
  return { usageBytes: 0, quotaBytes: 0 };
}
