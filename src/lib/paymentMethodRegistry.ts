export type PaymentControlKey =
  | 'jazzcash'
  | 'easypaisa'
  | 'bank'
  | 'cod'
  | 'wallet'
  | 'visa'
  | 'mastercard'
  | 'stripe'
  | 'paypal'
  | 'apple_pay'
  | 'google_pay'
  | 'raast'
  | 'upaisa'
  | 'payoneer';

export interface PaymentMethodRegistryEntry {
  key: PaymentControlKey;
  name: string;
  shortName: string;
  defaultLogoUrl: string;
  defaultLocked: boolean;
  group: 'core' | 'international' | 'other';
  description: string;
}

export const PAYMENT_LOCKED_TOAST = 'This payment method is in process / coming soon';
export const PAYMENT_LOCKS_STORAGE_KEY = 'abbasihub_payment_locks_v1';
export const PAYMENT_LOGOS_STORAGE_KEY = 'abbasihub_payment_logos_v1';

export const PAYMENT_METHOD_REGISTRY: PaymentMethodRegistryEntry[] = [
  {
    key: 'jazzcash',
    name: 'JazzCash',
    shortName: 'JazzCash',
    defaultLogoUrl: '/assets/payments/jazzcash.svg',
    defaultLocked: false,
    group: 'core',
    description: 'Manual transfer & mobile wallet verification.',
  },
  {
    key: 'easypaisa',
    name: 'Easypaisa',
    shortName: 'Easypaisa',
    defaultLogoUrl: '/assets/payments/easypaisa.svg',
    defaultLocked: false,
    group: 'core',
    description: 'Manual transfer & mobile wallet verification.',
  },
  {
    key: 'bank',
    name: 'Bank Transfer',
    shortName: 'Bank Transfer',
    defaultLogoUrl: '/assets/payments/bank.svg',
    defaultLocked: false,
    group: 'core',
    description: 'Direct IBAN / bank account transfer.',
  },
  {
    key: 'cod',
    name: 'Cash on Delivery (COD)',
    shortName: 'COD',
    defaultLogoUrl: '/assets/payments/cod.svg',
    defaultLocked: false,
    group: 'core',
    description: 'Pay cash on parcel delivery.',
  },
  {
    key: 'wallet',
    name: 'Buyer Wallet',
    shortName: 'Wallet',
    defaultLogoUrl: '/assets/payments/wallet.svg',
    defaultLocked: false,
    group: 'core',
    description: 'Instant checkout from your verified Buyer Wallet.',
  },
  {
    key: 'paypal',
    name: 'PayPal',
    shortName: 'PayPal',
    defaultLogoUrl: '/assets/payments/paypal.svg',
    defaultLocked: true,
    group: 'international',
    description: 'International PayPal gateway checkout.',
  },
  {
    key: 'apple_pay',
    name: 'Apple Pay',
    shortName: 'Apple Pay',
    defaultLogoUrl: '/assets/payments/apple_pay.svg',
    defaultLocked: true,
    group: 'international',
    description: 'Express payment on supported Apple devices.',
  },
  {
    key: 'google_pay',
    name: 'Google Pay',
    shortName: 'Google Pay',
    defaultLogoUrl: '/assets/payments/google_pay.svg',
    defaultLocked: true,
    group: 'international',
    description: 'Express payment with Google Wallet.',
  },
  {
    key: 'visa',
    name: 'Visa',
    shortName: 'Visa',
    defaultLogoUrl: '/assets/payments/visa.svg',
    defaultLocked: true,
    group: 'international',
    description: 'Global Visa debit & credit card gateway.',
  },
  {
    key: 'mastercard',
    name: 'Mastercard',
    shortName: 'Mastercard',
    defaultLogoUrl: '/assets/payments/mastercard.svg',
    defaultLocked: true,
    group: 'international',
    description: 'Global Mastercard debit & credit card gateway.',
  },
  {
    key: 'stripe',
    name: 'Stripe',
    shortName: 'Stripe',
    defaultLogoUrl: '/assets/payments/stripe.svg',
    defaultLocked: true,
    group: 'international',
    description: 'Online card checkout powered by Stripe.',
  },
  {
    key: 'raast',
    name: 'Raast',
    shortName: 'Raast',
    defaultLogoUrl: '/assets/payments/raast.svg',
    defaultLocked: true,
    group: 'other',
    description: 'Instant bank-to-bank payment gateway.',
  },
  {
    key: 'upaisa',
    name: 'UPaisa',
    shortName: 'UPaisa',
    defaultLogoUrl: '/assets/payments/upaisa.svg',
    defaultLocked: true,
    group: 'other',
    description: 'UPaisa mobile wallet gateway.',
  },
  {
    key: 'payoneer',
    name: 'Payoneer',
    shortName: 'Payoneer',
    defaultLogoUrl: '/assets/payments/payoneer.svg',
    defaultLocked: true,
    group: 'other',
    description: 'International Payoneer settlement gateway.',
  },
];

export const DEFAULT_PAYMENT_METHOD_LOCKS: Record<PaymentControlKey, boolean> =
  PAYMENT_METHOD_REGISTRY.reduce(
    (acc, item) => {
      acc[item.key] = item.defaultLocked;
      return acc;
    },
    {} as Record<PaymentControlKey, boolean>,
  );

const KEY_ALIASES: Record<string, PaymentControlKey> = {
  jazzcash: 'jazzcash',
  easypaisa: 'easypaisa',
  bank: 'bank',
  bank_transfer: 'bank',
  'bank-transfer': 'bank',
  cod: 'cod',
  cash_on_delivery: 'cod',
  wallet: 'wallet',
  buyer_wallet: 'wallet',
  'buyer-wallet': 'wallet',
  visa: 'visa',
  mastercard: 'mastercard',
  stripe: 'stripe',
  card: 'stripe',
  paypal: 'paypal',
  apple_pay: 'apple_pay',
  'apple-pay': 'apple_pay',
  applepay: 'apple_pay',
  google_pay: 'google_pay',
  'google-pay': 'google_pay',
  googlepay: 'google_pay',
  raast: 'raast',
  upaisa: 'upaisa',
  payoneer: 'payoneer',
};

export function normalizePaymentControlKey(raw?: string | null): PaymentControlKey | null {
  if (!raw) return null;
  const normalized = String(raw).trim().toLowerCase();
  return KEY_ALIASES[normalized] || null;
}

export function getPaymentMethodRegistryEntry(
  raw?: string | null,
): PaymentMethodRegistryEntry | null {
  const key = normalizePaymentControlKey(raw);
  if (!key) return null;
  return PAYMENT_METHOD_REGISTRY.find((entry) => entry.key === key) || null;
}

export function resolvePaymentMethodLocks(raw?: unknown): Record<PaymentControlKey, boolean> {
  const result: Record<PaymentControlKey, boolean> = { ...DEFAULT_PAYMENT_METHOD_LOCKS };
  if (!raw || typeof raw !== 'object') return result;
  const source = raw as Record<string, unknown>;
  for (const [k, v] of Object.entries(source)) {
    const canonical = normalizePaymentControlKey(k);
    if (canonical && typeof v === 'boolean') {
      result[canonical] = v;
    }
  }
  return result;
}

export function isSafePaymentLogoUrl(url?: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.length > 260_000) return false;
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/assets/payments/')
  ) {
    return true;
  }
  if (
    trimmed.startsWith('data:image/png;base64,') ||
    trimmed.startsWith('data:image/jpeg;base64,') ||
    trimmed.startsWith('data:image/jpg;base64,') ||
    trimmed.startsWith('data:image/webp;base64,')
  ) {
    return true;
  }
  return false;
}

export function resolvePaymentMethodLogos(
  raw?: unknown,
): Partial<Record<PaymentControlKey, string>> {
  const result: Partial<Record<PaymentControlKey, string>> = {};
  if (!raw || typeof raw !== 'object') return result;
  const source = raw as Record<string, unknown>;
  for (const [k, v] of Object.entries(source)) {
    const canonical = normalizePaymentControlKey(k);
    if (canonical && isSafePaymentLogoUrl(v)) {
      result[canonical] = v.trim();
    }
  }
  return result;
}

export function isPaymentMethodLocked(
  idOrKey: string,
  locks?: Partial<Record<PaymentControlKey, boolean>> | null,
): boolean {
  const key = normalizePaymentControlKey(idOrKey);
  if (!key) return false;
  if (locks && typeof locks[key] === 'boolean') {
    return locks[key] as boolean;
  }
  return DEFAULT_PAYMENT_METHOD_LOCKS[key];
}

export function getPaymentMethodLogoUrl(
  idOrKey: string,
  customLogos?: Partial<Record<PaymentControlKey, string>> | null,
): string {
  const entry = getPaymentMethodRegistryEntry(idOrKey);
  if (!entry) return '';
  const custom = customLogos?.[entry.key];
  if (custom && isSafePaymentLogoUrl(custom)) return custom;
  return entry.defaultLogoUrl;
}

export function loadCachedPaymentLocks(): Record<PaymentControlKey, boolean> {
  try {
    const raw = localStorage.getItem(PAYMENT_LOCKS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PAYMENT_METHOD_LOCKS };
    return resolvePaymentMethodLocks(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_PAYMENT_METHOD_LOCKS };
  }
}

export function loadCachedPaymentLogos(): Partial<Record<PaymentControlKey, string>> {
  try {
    const raw = localStorage.getItem(PAYMENT_LOGOS_STORAGE_KEY);
    if (!raw) return {};
    return resolvePaymentMethodLogos(JSON.parse(raw));
  } catch {
    return {};
  }
}
