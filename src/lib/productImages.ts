import { Product } from '../types/marketplace';
import {
  getDataUrlByteSize,
  isValidBase64ImageDataUrl,
  isValidFirestoreImageUrl,
  optimizeBannerImageToDataUrl,
} from './externalImageUpload';

export const MIN_PRODUCT_IMAGES = 1;
export const MAX_PRODUCT_IMAGES = 6;

/** Per-image max for AbbasiHub Direct Upload (< 800KB per user requirement) */
export const PRODUCT_DIRECT_IMAGE_MAX_BYTES = 800 * 1024;

/** Safe per-image target so up to 6 direct images fit well inside Firestore's 1MB document limit */
const PRODUCT_DIRECT_TARGET_BYTES = 148 * 1024;

/** Safe Firestore document size limit (< 1MB = 1,048,576 bytes, leaving overhead for metadata & encoding) */
export const PRODUCT_DOC_SAFE_MAX_BYTES = 940 * 1024;

export const PRODUCT_SIZE_WARNING_MESSAGE = 'Please use smaller images or max 5 images';

/**
 * Returns a deduplicated ordered array of product image URLs (max 6).
 * Backward compatible: legacy products with only `imageUrl` resolve as `[imageUrl]`.
 */
export function getProductImages(
  product: Pick<Product, 'images' | 'imageUrl'> | null | undefined,
): string[] {
  if (!product) return [];
  const rawList: string[] = [];
  if (Array.isArray(product.images)) {
    for (const item of product.images) {
      if (typeof item === 'string' && item.trim()) {
        rawList.push(item.trim());
      }
    }
  }
  if (typeof product.imageUrl === 'string' && product.imageUrl.trim()) {
    const main = product.imageUrl.trim();
    if (!rawList.includes(main)) {
      if (rawList.length === 0) {
        rawList.push(main);
      } else {
        rawList.unshift(main);
      }
    }
  }
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const url of rawList) {
    if (!seen.has(url)) {
      seen.add(url);
      unique.push(url);
    }
    if (unique.length >= MAX_PRODUCT_IMAGES) break;
  }
  return unique;
}

/**
 * Returns the main cover image (`images[0] || imageUrl`).
 */
export function getMainProductImage(
  product: Pick<Product, 'images' | 'imageUrl'> | null | undefined,
): string | undefined {
  const imgs = getProductImages(product);
  return imgs[0];
}

/**
 * Compresses an uploaded product image for AbbasiHub Direct Upload (`abbasihub_direct`).
 * Always guarantees output < 800KB AND targets ~145KB so 5-6 product images fit safely
 * inside a single Firestore product document (< 1MB limit).
 */
export async function compressProductImageDirect(file: File): Promise<string> {
  const passes: Array<{ maxWidth: number; quality: number }> = [
    { maxWidth: 1080, quality: 0.76 },
    { maxWidth: 960, quality: 0.68 },
    { maxWidth: 820, quality: 0.6 },
    { maxWidth: 700, quality: 0.52 },
  ];

  let dataUrl = '';
  for (const pass of passes) {
    dataUrl = await optimizeBannerImageToDataUrl(file, pass.maxWidth, pass.quality, true);
    if (getDataUrlByteSize(dataUrl) <= PRODUCT_DIRECT_TARGET_BYTES) {
      break;
    }
  }

  if (!dataUrl || getDataUrlByteSize(dataUrl) > PRODUCT_DIRECT_IMAGE_MAX_BYTES) {
    throw new Error(PRODUCT_SIZE_WARNING_MESSAGE);
  }
  return dataUrl;
}

/**
 * Estimates UTF-8 JSON payload size of a product record in bytes.
 */
export function estimateFirestoreDocBytes(data: Record<string, unknown>): number {
  try {
    return new Blob([JSON.stringify(data)]).size;
  } catch {
    return JSON.stringify(data).length;
  }
}

/**
 * Validates that a list of product image URLs (HTTPS or valid Direct Base64 < 800KB)
 * satisfies MIN 1, MAX 6, and stays under the Firestore 1MB doc limit.
 */
export function validateProductImageList(
  images: string[],
  extraDocBytes = 4096,
): { valid: boolean; cleaned: string[]; error?: string } {
  const cleaned: string[] = [];
  const seen = new Set<string>();
  for (const raw of images) {
    const trimmed = (raw || '').trim();
    if (!trimmed || seen.has(trimmed)) continue;
    const isBase64 = isValidBase64ImageDataUrl(trimmed);
    if (isBase64) {
      if (getDataUrlByteSize(trimmed) > PRODUCT_DIRECT_IMAGE_MAX_BYTES) {
        return { valid: false, cleaned, error: PRODUCT_SIZE_WARNING_MESSAGE };
      }
    } else if (!isValidFirestoreImageUrl(trimmed, true)) {
      return {
        valid: false,
        cleaned,
        error: 'Each product image must be a valid HTTPS URL or Direct Upload image.',
      };
    }
    seen.add(trimmed);
    cleaned.push(trimmed);
    if (cleaned.length >= MAX_PRODUCT_IMAGES) break;
  }

  if (cleaned.length < MIN_PRODUCT_IMAGES) {
    return { valid: false, cleaned, error: 'Please upload at least 1 product image.' };
  }

  const totalImageBytes = cleaned.reduce((sum, img) => sum + img.length, 0);
  // `imageUrl` mirrors `images[0]` for backward compatibility
  const mirroredMainBytes = cleaned[0]?.length || 0;
  if (totalImageBytes + mirroredMainBytes + extraDocBytes > PRODUCT_DOC_SAFE_MAX_BYTES) {
    return { valid: false, cleaned, error: PRODUCT_SIZE_WARNING_MESSAGE };
  }

  return { valid: true, cleaned };
}
