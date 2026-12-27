import { doc, increment, updateDoc } from 'firebase/firestore';
import { db } from './firebase';
import { Product } from '../types/marketplace';

export const NO_LINKED_PRODUCT_VALUE = '__NONE__';
export const VIDEO_PREFILL_STORAGE_KEY = 'mujhe_ye_chahiye_prefill';

export interface BuyerRequestPrefill {
  title: string;
  details: string;
  sellerName: string;
  sourceVideoId?: string;
}

export type VideoYehiChahiyeAction =
  | { mode: 'product'; targetProductId: string }
  | { mode: 'buyer-request'; prefill: BuyerRequestPrefill };

export function resolveVideoYehiChahiyeAction(
  videoProduct: Pick<Product, 'id' | 'title' | 'sellerName' | 'videoLinkedProductId'>,
  availableProductIds?: Set<string>,
): VideoYehiChahiyeAction {
  const linked = String(videoProduct.videoLinkedProductId || '').trim();

  if (linked === NO_LINKED_PRODUCT_VALUE) {
    const sellerLabel = (videoProduct.sellerName || 'Seller').trim();
    return {
      mode: 'buyer-request',
      prefill: {
        title: (videoProduct.title || 'Product from video').trim().slice(0, 140),
        details: `Requested from video by ${sellerLabel}.`,
        sellerName: sellerLabel,
        sourceVideoId: videoProduct.id,
      },
    };
  }

  if (linked && (!availableProductIds || availableProductIds.has(linked))) {
    return { mode: 'product', targetProductId: linked };
  }

  return { mode: 'product', targetProductId: videoProduct.id };
}

export function saveBuyerRequestPrefill(prefill: BuyerRequestPrefill): void {
  try {
    if (typeof window === 'undefined') return;
    window.sessionStorage.setItem(VIDEO_PREFILL_STORAGE_KEY, JSON.stringify(prefill));
  } catch {
    // ignore storage errors
  }
}

export function consumeBuyerRequestPrefill(): BuyerRequestPrefill | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.sessionStorage.getItem(VIDEO_PREFILL_STORAGE_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(VIDEO_PREFILL_STORAGE_KEY);
    const parsed = JSON.parse(raw) as Partial<BuyerRequestPrefill>;
    if (!parsed || typeof parsed.title !== 'string') return null;
    return {
      title: parsed.title.slice(0, 140),
      details: typeof parsed.details === 'string' ? parsed.details.slice(0, 1200) : '',
      sellerName: typeof parsed.sellerName === 'string' ? parsed.sellerName.slice(0, 120) : '',
      sourceVideoId: typeof parsed.sourceVideoId === 'string' ? parsed.sourceVideoId : undefined,
    };
  } catch {
    return null;
  }
}

export async function incrementVideoYehiChahiyeTap(productId: string): Promise<void> {
  if (!productId) return;
  try {
    await updateDoc(doc(db, 'products', productId), {
      yehiChahiyeTaps: increment(1),
    });
  } catch {
    // Best-effort counter update; never block buyer navigation
  }
}
