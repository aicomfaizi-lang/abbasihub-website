import {
  CountryCode,
  CountryPaymentMethodsMap,
  PaymentGatewayPublicConfig,
  PaymentMethod,
} from '../types/marketplace';

export interface PaymentMethodDescriptor {
  id: PaymentMethod;
  label: string;
  shortLabel: string;
  region: 'pakistan' | 'international';
  description: string;
}

export const ALL_PAYMENT_METHODS: PaymentMethodDescriptor[] = [
  {
    id: 'cod',
    label: 'Cash on Delivery',
    shortLabel: 'Cash on Delivery',
    region: 'pakistan',
    description: 'Pay in cash when your parcel arrives at your doorstep.',
  },
  {
    id: 'jazzcash',
    label: 'JazzCash (Manual)',
    shortLabel: 'JazzCash (Manual)',
    region: 'pakistan',
    description: 'Send payment manually to our JazzCash account and verify your order.',
  },
  {
    id: 'easypaisa',
    label: 'Easypaisa (Manual)',
    shortLabel: 'Easypaisa (Manual)',
    region: 'pakistan',
    description: 'Send payment manually to our Easypaisa account and verify your order.',
  },
  {
    id: 'bank',
    label: 'Bank Transfer (Manual)',
    shortLabel: 'Bank Transfer (Manual)',
    region: 'pakistan',
    description: 'Direct IBAN / bank transfer with manual verification.',
  },
  {
    id: 'raast',
    label: 'Raast',
    shortLabel: 'Raast',
    region: 'pakistan',
    description: 'State Bank instant bank-to-bank payment.',
  },
  {
    id: 'card',
    label: 'Debit / Credit Card (Stripe)',
    shortLabel: 'Card (Stripe)',
    region: 'international',
    description: 'Pay globally with Visa, Mastercard, or American Express via Stripe.',
  },
  {
    id: 'paypal',
    label: 'PayPal',
    shortLabel: 'PayPal',
    region: 'international',
    description: 'Fast international checkout using your PayPal account.',
  },
  {
    id: 'apple_pay',
    label: 'Apple Pay',
    shortLabel: 'Apple Pay',
    region: 'international',
    description: 'One-tap Express checkout on supported Apple devices & Safari.',
  },
  {
    id: 'google_pay',
    label: 'Google Pay',
    shortLabel: 'Google Pay',
    region: 'international',
    description: 'Fast checkout using cards saved in your Google account.',
  },
];

export const DEFAULT_PAYMENT_PUBLIC_CONFIG: PaymentGatewayPublicConfig = {
  countryMethods: {},
  jazzcash: {
    accountTitle: '',
    accountNumber: '',
    instructions: '',
  },
  easypaisa: {
    accountTitle: '',
    accountNumber: '',
    instructions: '',
  },
  bank: {
    bankName: '',
    accountTitle: '',
    accountNumber: '',
    iban: '',
    instructions: '',
  },
  raastNote: 'Raast Instant Payment integration coming soon.',
  stripePublishableKey: '',
  paypalEmail: '',
  paypalClientId: '',
};

export function getDefaultCountryPaymentMethods(country: CountryCode): Record<PaymentMethod, boolean> {
  if (country === 'PK') {
    return {
      buyer_wallet: true,
      cod: true,
      jazzcash: true,
      easypaisa: true,
      bank: true,
      raast: false,
      card: false,
      paypal: false,
      apple_pay: false,
      google_pay: false,
    };
  }
  return {
    buyer_wallet: true,
    cod: false,
    jazzcash: false,
    easypaisa: false,
    bank: false,
    raast: false,
    card: true,
    paypal: true,
    apple_pay: true,
    google_pay: true,
  };
}

export function resolveCountryPaymentMap(
  country: CountryCode,
  config?: PaymentGatewayPublicConfig | null,
): Record<PaymentMethod, boolean> {
  const defaults = getDefaultCountryPaymentMethods(country);
  const overrides: CountryPaymentMethodsMap = config?.countryMethods?.[country] || {};
  return {
    buyer_wallet: typeof overrides.buyer_wallet === 'boolean' ? overrides.buyer_wallet : defaults.buyer_wallet,
    cod: typeof overrides.cod === 'boolean' ? overrides.cod : defaults.cod,
    jazzcash: typeof overrides.jazzcash === 'boolean' ? overrides.jazzcash : defaults.jazzcash,
    easypaisa: typeof overrides.easypaisa === 'boolean' ? overrides.easypaisa : defaults.easypaisa,
    bank: typeof overrides.bank === 'boolean' ? overrides.bank : defaults.bank,
    raast: typeof overrides.raast === 'boolean' ? overrides.raast : defaults.raast,
    card: typeof overrides.card === 'boolean' ? overrides.card : defaults.card,
    paypal: typeof overrides.paypal === 'boolean' ? overrides.paypal : defaults.paypal,
    apple_pay: typeof overrides.apple_pay === 'boolean' ? overrides.apple_pay : defaults.apple_pay,
    google_pay: typeof overrides.google_pay === 'boolean' ? overrides.google_pay : defaults.google_pay,
  };
}

export interface ResolvedCheckoutPaymentOption {
  id: PaymentMethod;
  label: string;
  description: string;
  enabled: boolean;
  badgeText: string;
  badgeTone: 'active' | 'coming_soon' | 'off';
}

export function getCheckoutPaymentOptions(
  country: CountryCode,
  config?: PaymentGatewayPublicConfig | null,
): ResolvedCheckoutPaymentOption[] {
  const resolved = resolveCountryPaymentMap(country, config);
  const isPakistan = country === 'PK';

  const baseOrder: PaymentMethod[] = isPakistan
    ? ['cod', 'jazzcash', 'easypaisa', 'bank', 'raast']
    : ['card', 'paypal', 'apple_pay', 'google_pay', 'cod'];

  // Also include any cross-region methods explicitly turned ON by Super Admin for this country
  const extraEnabled = ALL_PAYMENT_METHODS.map((m) => m.id).filter(
    (id) => !baseOrder.includes(id) && resolved[id],
  );

  const visibleIds = [...baseOrder, ...extraEnabled];

  return visibleIds.map((id) => {
    const meta = ALL_PAYMENT_METHODS.find((m) => m.id === id)!;
    const enabled = resolved[id];

    if (id === 'raast' && !enabled) {
      return {
        id,
        label: 'Raast (Coming Soon)',
        description: meta.description,
        enabled: false,
        badgeText: 'Coming Soon',
        badgeTone: 'coming_soon',
      };
    }

    if (id === 'cod' && !enabled && !isPakistan) {
      return {
        id,
        label: 'Cash on Delivery',
        description: 'Cash on Delivery is turned OFF for international orders.',
        enabled: false,
        badgeText: 'OFF',
        badgeTone: 'off',
      };
    }

    return {
      id,
      label: meta.label,
      description: meta.description,
      enabled,
      badgeText: enabled ? 'Active' : 'OFF',
      badgeTone: enabled ? 'active' : 'off',
    };
  });
}

export function sanitizePaymentPublicConfig(raw: unknown): PaymentGatewayPublicConfig {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Partial<PaymentGatewayPublicConfig>;
  return {
    countryMethods:
      data.countryMethods && typeof data.countryMethods === 'object'
        ? data.countryMethods
        : {},
    jazzcash: {
      accountTitle: String(data.jazzcash?.accountTitle || ''),
      accountNumber: String(data.jazzcash?.accountNumber || ''),
      instructions: String(data.jazzcash?.instructions || ''),
    },
    easypaisa: {
      accountTitle: String(data.easypaisa?.accountTitle || ''),
      accountNumber: String(data.easypaisa?.accountNumber || ''),
      instructions: String(data.easypaisa?.instructions || ''),
    },
    bank: {
      bankName: String(data.bank?.bankName || ''),
      accountTitle: String(data.bank?.accountTitle || ''),
      accountNumber: String(data.bank?.accountNumber || ''),
      iban: String(data.bank?.iban || ''),
      instructions: String(data.bank?.instructions || ''),
    },
    raastNote:
      typeof data.raastNote === 'string' && data.raastNote.trim()
        ? data.raastNote
        : DEFAULT_PAYMENT_PUBLIC_CONFIG.raastNote,
    stripePublishableKey: String(data.stripePublishableKey || ''),
    paypalEmail: String(data.paypalEmail || ''),
    paypalClientId: String(data.paypalClientId || ''),
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : undefined,
  };
}
