import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db, storage } from './firebase';
import { compressImageToDataUrl } from './imageCompress';
import {
  Product,
  SponsoredCampaignStatus,
  SponsoredDurationDays,
  SponsoredPaymentMethod,
  SponsoredSettingsConfig,
} from '../types/marketplace';

export const SPONSORED_DURATIONS: SponsoredDurationDays[] = [7, 15, 30];

export const SPONSORED_PAYMENT_METHOD_LABELS: Record<SponsoredPaymentMethod, string> = {
  easypaisa: 'Easypaisa',
  jazzcash: 'JazzCash',
  bank: 'Bank Transfer',
};

export const SPONSORED_STATUS_META: Record<
  SponsoredCampaignStatus,
  { label: string; badgeClass: string; description: string }
> = {
  pending_payment: {
    label: 'Pending Payment',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    description: 'Waiting for seller to transfer fee and submit proof.',
  },
  payment_submitted: {
    label: 'Payment Submitted',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    description: 'Payment screenshot & transaction ID submitted for Admin verification.',
  },
  under_review: {
    label: 'Under Review',
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
    description: 'Admin is manually verifying your payment transaction.',
  },
  approved: {
    label: 'Approved',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    description: 'Payment verified and approved; scheduled to go live.',
  },
  active: {
    label: 'Active',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    description: 'Your product is actively promoted with a Sponsored badge.',
  },
  rejected: {
    label: 'Rejected',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
    description: 'Payment verification was rejected. See reason below.',
  },
  expired: {
    label: 'Expired',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-300',
    description: 'Campaign duration has ended.',
  },
  cancelled: {
    label: 'Cancelled',
    badgeClass: 'bg-zinc-100 text-zinc-600 border-zinc-200',
    description: 'Campaign was cancelled.',
  },
};

export const DEFAULT_SPONSORED_SETTINGS: SponsoredSettingsConfig = {
  fees: {
    days7: 1000,
    days15: 1800,
    days30: 3000,
  },
  accounts: {
    easypaisa: {
      enabled: true,
      accountTitle: '',
      accountNumber: '',
      instructions: 'Transfer exact sponsorship fee to our Easypaisa account, save screenshot, and enter the Transaction ID (TID).',
    },
    jazzcash: {
      enabled: true,
      accountTitle: '',
      accountNumber: '',
      instructions: 'Transfer exact sponsorship fee to our JazzCash account, save screenshot, and enter the Transaction ID (TID).',
    },
    bank: {
      enabled: true,
      bankName: '',
      accountTitle: '',
      accountNumber: '',
      iban: '',
      instructions: 'Transfer exact sponsorship fee via bank transfer or mobile banking, attach payment receipt screenshot, and enter reference/transaction ID.',
    },
  },
};

export function sanitizeSponsoredSettings(raw: unknown): SponsoredSettingsConfig {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Partial<SponsoredSettingsConfig>;
  const safeFee = (val: unknown, fallback: number) => {
    const num = Number(val);
    return Number.isFinite(num) && num >= 0 && num <= 1000000 ? Math.round(num) : fallback;
  };
  const safeStr = (val: unknown, max = 300) => (typeof val === 'string' ? val.trim().slice(0, max) : '');

  return {
    fees: {
      days7: safeFee(data.fees?.days7, DEFAULT_SPONSORED_SETTINGS.fees.days7),
      days15: safeFee(data.fees?.days15, DEFAULT_SPONSORED_SETTINGS.fees.days15),
      days30: safeFee(data.fees?.days30, DEFAULT_SPONSORED_SETTINGS.fees.days30),
    },
    accounts: {
      easypaisa: {
        enabled: data.accounts?.easypaisa?.enabled !== false,
        accountTitle: safeStr(data.accounts?.easypaisa?.accountTitle, 120),
        accountNumber: safeStr(data.accounts?.easypaisa?.accountNumber, 40),
        instructions:
          safeStr(data.accounts?.easypaisa?.instructions, 500) ||
          DEFAULT_SPONSORED_SETTINGS.accounts.easypaisa.instructions,
      },
      jazzcash: {
        enabled: data.accounts?.jazzcash?.enabled !== false,
        accountTitle: safeStr(data.accounts?.jazzcash?.accountTitle, 120),
        accountNumber: safeStr(data.accounts?.jazzcash?.accountNumber, 40),
        instructions:
          safeStr(data.accounts?.jazzcash?.instructions, 500) ||
          DEFAULT_SPONSORED_SETTINGS.accounts.jazzcash.instructions,
      },
      bank: {
        enabled: data.accounts?.bank?.enabled !== false,
        bankName: safeStr(data.accounts?.bank?.bankName, 120),
        accountTitle: safeStr(data.accounts?.bank?.accountTitle, 120),
        accountNumber: safeStr(data.accounts?.bank?.accountNumber, 64),
        iban: safeStr(data.accounts?.bank?.iban, 64),
        instructions:
          safeStr(data.accounts?.bank?.instructions, 500) ||
          DEFAULT_SPONSORED_SETTINGS.accounts.bank.instructions,
      },
    },
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : undefined,
    updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
  };
}

export function getFeeForDuration(
  settings: SponsoredSettingsConfig,
  days: SponsoredDurationDays,
): number {
  if (days === 7) return settings.fees.days7;
  if (days === 15) return settings.fees.days15;
  return settings.fees.days30;
}

export function normalizeTransactionId(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

export function isValidTransactionIdFormat(raw: string): boolean {
  const normalized = normalizeTransactionId(raw);
  return /^[A-Z0-9][A-Z0-9\-_]{3,63}$/.test(normalized);
}

export function buildTxLockId(method: SponsoredPaymentMethod, rawTxId: string): string {
  const normalized = normalizeTransactionId(rawTxId).replace(/[^A-Z0-9\-_]/g, '');
  return `${method}_${normalized}`.slice(0, 120);
}

export function isProductSponsoredActive(product?: Product | null): boolean {
  if (!product || product.isSponsored !== true) return false;
  if (!product.sponsoredUntil) return true;
  const expiryMs = Date.parse(product.sponsoredUntil);
  return Number.isFinite(expiryMs) && expiryMs > Date.now();
}

export async function loadSponsoredSettings(): Promise<SponsoredSettingsConfig> {
  try {
    const snap = await getDoc(doc(db, 'config', 'sponsoredSettings'));
    if (!snap.exists()) return DEFAULT_SPONSORED_SETTINGS;
    return sanitizeSponsoredSettings(snap.data());
  } catch {
    return DEFAULT_SPONSORED_SETTINGS;
  }
}

export async function saveSponsoredSettings(
  cfg: SponsoredSettingsConfig,
  adminEmail: string,
): Promise<SponsoredSettingsConfig> {
  const sanitized: SponsoredSettingsConfig = {
    ...sanitizeSponsoredSettings(cfg),
    updatedAt: new Date().toISOString(),
    updatedBy: adminEmail.slice(0, 180),
  };
  await setDoc(doc(db, 'config', 'sponsoredSettings'), sanitized, { merge: true });
  return sanitized;
}

const ALLOWED_PROOF_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_PROOF_RAW_BYTES = 5 * 1024 * 1024; // 5MB raw upload limit

/**
 * Uploads a payment proof screenshot securely to Firebase Storage under
 * `sponsoredProofs/{sellerUid}/{campaignId}/...`.
 * If Firebase Storage is unavailable on the current project plan/CORS, falls
 * back to returning a compressed JPEG data URL so the caller stores it in the
 * strictly private `sponsoredCampaigns/{campaignId}/proofs/main` subcollection
 * (never exposed on public product docs).
 */
export async function uploadSponsoredPaymentProof(
  file: File,
  sellerUid: string,
  campaignId: string,
): Promise<{
  proofUrl: string;
  storagePath: string;
  storageType: 'firebase_storage' | 'private_subcollection';
}> {
  if (!ALLOWED_PROOF_TYPES.has(file.type.toLowerCase())) {
    throw new Error('Only JPG, PNG, or WEBP payment screenshot images are allowed.');
  }
  if (file.size > MAX_PROOF_RAW_BYTES) {
    throw new Error('Payment screenshot must be 5MB or smaller.');
  }

  const ext = file.type.includes('png') ? 'png' : file.type.includes('webp') ? 'webp' : 'jpg';
  const storagePath = `sponsoredProofs/${sellerUid}/${campaignId}/proof-${Date.now()}.${ext}`;
  const storageRef = ref(storage, storagePath);

  try {
    const uploadTask = (async () => {
      await uploadBytes(storageRef, file, {
        contentType: file.type,
        cacheControl: 'private, max-age=3600',
      });
      return await getDownloadURL(storageRef);
    })();

    const timeout = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error('Storage upload timed out')), 9000);
    });

    const downloadUrl = await Promise.race([uploadTask, timeout]);
    return {
      proofUrl: downloadUrl,
      storagePath,
      storageType: 'firebase_storage',
    };
  } catch (err) {
    console.warn('Firebase Storage proof upload unavailable; falling back to private proof document:', err);
    const compressedDataUrl = await compressImageToDataUrl(file, 140 * 1024);
    return {
      proofUrl: compressedDataUrl,
      storagePath: '',
      storageType: 'private_subcollection',
    };
  }
}
