import { doc, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { sanitizeFooterRichHtml } from './richTextHtml';
import { DEFAULT_SUPPORT_PHONE, OFFICIAL_SUPPORT_EMAIL, resolveSupportEmail } from './supportContact';

export interface FooterLinkConfig {
  id: string;
  label: string;
  href: string;
}

export interface FooterPaymentLogosConfig {
  visa: boolean;
  mastercard: boolean;
  jazzcash: boolean;
  easypaisa: boolean;
  cod: boolean;
  stripe: boolean;
  paypal: boolean;
  applePay: boolean;
  googlePay: boolean;
}

export interface FooterSettingsConfig {
  // A) Brand Info
  brandHeading: string;
  aboutText: string;
  address: string;
  phone: string;
  email: string;
  copyrightText: string;

  // B) Customer Support Box
  supportHeading: string;
  supportDescription: string;
  showEmailSupportButton: boolean;
  showWhatsappButton: boolean;
  whatsappNumber: string;
  showHelpCenterButton: boolean;
  helpCenterLink: string;
  showSendMessageButton: boolean;
  supportNote: string;

  // C) Stay Updated Newsletter
  showNewsletter: boolean;
  newsletterHeading: string;
  newsletterDescription: string;

  // D) Footer Link Columns (headings + links)
  aboutHeading: string;
  customerServiceHeading: string;
  shoppingHeading: string;
  policiesHeading: string;
  aboutLinks: FooterLinkConfig[];
  customerServiceLinks: FooterLinkConfig[];
  shoppingLinks: FooterLinkConfig[];
  policyLinks: FooterLinkConfig[];

  // E) Payment Methods
  paymentLogos: FooterPaymentLogosConfig;

  // F) Other
  showInstallAppButton: boolean;
  installAppLink: string;
  showBackToTopButton: boolean;

  updatedAt?: string;
  updatedBy?: string;
}

export const FOOTER_SETTINGS_STORAGE_KEY = 'abbasihub_footer_settings_v1';

export const DEFAULT_FOOTER_SETTINGS: FooterSettingsConfig = {
  // A) Brand Info
  brandHeading: 'ABBASIHUB',
  aboutText:
    'Everything You Need, All in One Place. Shop thousands of products from verified sellers across Pakistan.',
  address: 'Islamabad, Pakistan',
  phone: DEFAULT_SUPPORT_PHONE,
  email: OFFICIAL_SUPPORT_EMAIL,
  copyrightText: `© ${new Date().getFullYear()} ABBASIHUB (abbasihub.pk). All rights reserved.`,

  // B) Customer Support Box
  supportHeading: 'Customer Support',
  supportDescription:
    'Need help with an order, return, or account? Reach our support desk by email, WhatsApp, or send us a direct message below.',
  showEmailSupportButton: true,
  showWhatsappButton: true,
  whatsappNumber: DEFAULT_SUPPORT_PHONE,
  showHelpCenterButton: true,
  helpCenterLink: '/support',
  showSendMessageButton: true,
  supportNote:
    'For product inquiries, please message the seller directly using Chat Here on the product or store page.',

  // C) Stay Updated Newsletter
  showNewsletter: true,
  newsletterHeading: 'Stay Updated',
  newsletterDescription: 'Get verified deal alerts, flash sales, and marketplace updates.',

  // D) Footer Link Columns
  aboutHeading: 'ABOUT ABBASIHUB',
  customerServiceHeading: 'CUSTOMER SERVICE',
  shoppingHeading: 'SHOPPING',
  policiesHeading: 'POLICIES',
  aboutLinks: [
    { id: 'about-us', label: 'About Us', href: '#about' },
    { id: 'our-marketplace', label: 'Our Marketplace', href: '/category/all' },
    { id: 'contact-us', label: 'Contact Us', href: '#contact-support' },
  ],
  customerServiceLinks: [
    { id: 'help-center', label: 'Help Center', href: '/support' },
    { id: 'track-order', label: 'Track Order', href: '/track-order' },
    { id: 'buyer-protection', label: 'Buyer Protection', href: '#buyer-protection' },
    { id: 'returns-refunds', label: 'Returns & Refunds', href: '#returns' },
    { id: 'faqs', label: 'FAQs', href: '#faqs' },
    { id: 'contact-support', label: 'Contact Support', href: '#contact-support' },
  ],
  shoppingLinks: [
    { id: 'all-categories', label: 'All Categories', href: '/category/all' },
    { id: 'best-sellers', label: 'Best Sellers', href: '/category/bestsellers' },
    { id: 'new-arrivals', label: 'New Arrivals', href: '/category/new' },
    { id: 'featured-products', label: 'Featured Products', href: '/category/all' },
  ],
  policyLinks: [
    { id: 'privacy-policy', label: 'Privacy Policy', href: '#privacy-policy' },
    { id: 'terms', label: 'Terms & Conditions', href: '#terms' },
    { id: 'shipping-policy', label: 'Shipping Policy', href: '#shipping-policy' },
    { id: 'refund-policy', label: 'Refund & Return Policy', href: '#refund-policy' },
  ],

  // E) Payment Methods
  paymentLogos: {
    visa: true,
    mastercard: true,
    jazzcash: true,
    easypaisa: true,
    cod: true,
    stripe: true,
    paypal: true,
    applePay: true,
    googlePay: true,
  },

  // F) Other
  showInstallAppButton: true,
  installAppLink: '',
  showBackToTopButton: true,
};

function sanitizeString(value: unknown, fallback: string, maxLen = 500): string {
  if (typeof value !== 'string') return fallback;
  return value.trim().slice(0, maxLen);
}

function sanitizeRichText(value: unknown, fallback: string, maxLen = 4000): string {
  if (typeof value !== 'string') return fallback;
  const sanitized = sanitizeFooterRichHtml(value, maxLen);
  return sanitized;
}

function sanitizeOptionalString(value: unknown, fallback: string, maxLen = 500): string {
  if (typeof value !== 'string') return fallback;
  return value.slice(0, maxLen);
}

function sanitizeBool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function sanitizeLinks(raw: unknown, fallback: FooterLinkConfig[]): FooterLinkConfig[] {
  if (!Array.isArray(raw)) return fallback.map((item) => ({ ...item }));
  const cleaned: FooterLinkConfig[] = [];
  for (let i = 0; i < Math.min(raw.length, 20); i++) {
    const entry = raw[i] as Partial<FooterLinkConfig> | null | undefined;
    if (!entry || typeof entry !== 'object') continue;
    const label = String(entry.label ?? '').trim().slice(0, 80);
    const href = String(entry.href ?? '').trim().slice(0, 300);
    if (!label) continue;
    const id = String(entry.id || `link-${i}-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`).slice(
      0,
      64,
    );
    cleaned.push({ id, label, href: href || '/' });
  }
  return cleaned;
}

/**
 * Normalizes a partial Firestore/localStorage payload into a complete, safe FooterSettingsConfig.
 */
export function normalizeFooterSettings(
  raw?: Partial<FooterSettingsConfig> | null,
  legacyFooter?: {
    aboutText?: string;
    address?: string;
    phone?: string;
    whatsapp?: string;
    email?: string;
    copyrightText?: string;
  },
): FooterSettingsConfig {
  const src: Partial<FooterSettingsConfig> = raw && typeof raw === 'object' ? raw : {};
  const legacy = legacyFooter && typeof legacyFooter === 'object' ? legacyFooter : {};
  const rawLogos: Partial<FooterPaymentLogosConfig> =
    src.paymentLogos && typeof src.paymentLogos === 'object' ? src.paymentLogos : {};

  return {
    brandHeading:
      sanitizeRichText(src.brandHeading, DEFAULT_FOOTER_SETTINGS.brandHeading, 2000) ||
      DEFAULT_FOOTER_SETTINGS.brandHeading,
    aboutText: sanitizeRichText(
      src.aboutText,
      legacy.aboutText ?? DEFAULT_FOOTER_SETTINGS.aboutText,
      4000,
    ),
    address: sanitizeOptionalString(
      src.address,
      legacy.address ?? DEFAULT_FOOTER_SETTINGS.address,
      200,
    ),
    phone: sanitizeOptionalString(src.phone, legacy.phone ?? DEFAULT_FOOTER_SETTINGS.phone, 40),
    email: resolveSupportEmail(
      typeof src.email === 'string' && src.email.trim()
        ? src.email
        : legacy.email || DEFAULT_FOOTER_SETTINGS.email,
    ),
    copyrightText: sanitizeRichText(
      src.copyrightText,
      legacy.copyrightText ?? DEFAULT_FOOTER_SETTINGS.copyrightText,
      2500,
    ),

    supportHeading:
      sanitizeRichText(src.supportHeading, DEFAULT_FOOTER_SETTINGS.supportHeading, 2000) ||
      DEFAULT_FOOTER_SETTINGS.supportHeading,
    supportDescription: sanitizeRichText(
      src.supportDescription,
      DEFAULT_FOOTER_SETTINGS.supportDescription,
      4000,
    ),
    showEmailSupportButton: sanitizeBool(
      src.showEmailSupportButton,
      DEFAULT_FOOTER_SETTINGS.showEmailSupportButton,
    ),
    showWhatsappButton: sanitizeBool(
      src.showWhatsappButton,
      DEFAULT_FOOTER_SETTINGS.showWhatsappButton,
    ),
    whatsappNumber: sanitizeOptionalString(
      src.whatsappNumber,
      legacy.whatsapp || legacy.phone || DEFAULT_FOOTER_SETTINGS.whatsappNumber,
      40,
    ),
    showHelpCenterButton: sanitizeBool(
      src.showHelpCenterButton,
      DEFAULT_FOOTER_SETTINGS.showHelpCenterButton,
    ),
    helpCenterLink: sanitizeString(
      src.helpCenterLink,
      DEFAULT_FOOTER_SETTINGS.helpCenterLink,
      300,
    ),
    showSendMessageButton: sanitizeBool(
      src.showSendMessageButton,
      DEFAULT_FOOTER_SETTINGS.showSendMessageButton,
    ),
    supportNote: sanitizeRichText(
      src.supportNote,
      DEFAULT_FOOTER_SETTINGS.supportNote,
      3000,
    ),

    showNewsletter: sanitizeBool(src.showNewsletter, DEFAULT_FOOTER_SETTINGS.showNewsletter),
    newsletterHeading:
      sanitizeRichText(src.newsletterHeading, DEFAULT_FOOTER_SETTINGS.newsletterHeading, 2000) ||
      DEFAULT_FOOTER_SETTINGS.newsletterHeading,
    newsletterDescription: sanitizeRichText(
      src.newsletterDescription,
      DEFAULT_FOOTER_SETTINGS.newsletterDescription,
      3000,
    ),

    aboutHeading:
      sanitizeRichText(src.aboutHeading, DEFAULT_FOOTER_SETTINGS.aboutHeading, 2000) ||
      DEFAULT_FOOTER_SETTINGS.aboutHeading,
    customerServiceHeading:
      sanitizeRichText(
        src.customerServiceHeading,
        DEFAULT_FOOTER_SETTINGS.customerServiceHeading,
        2000,
      ) || DEFAULT_FOOTER_SETTINGS.customerServiceHeading,
    shoppingHeading:
      sanitizeRichText(src.shoppingHeading, DEFAULT_FOOTER_SETTINGS.shoppingHeading, 2000) ||
      DEFAULT_FOOTER_SETTINGS.shoppingHeading,
    policiesHeading:
      sanitizeRichText(src.policiesHeading, DEFAULT_FOOTER_SETTINGS.policiesHeading, 2000) ||
      DEFAULT_FOOTER_SETTINGS.policiesHeading,
    aboutLinks: sanitizeLinks(src.aboutLinks, DEFAULT_FOOTER_SETTINGS.aboutLinks),
    customerServiceLinks: sanitizeLinks(
      src.customerServiceLinks,
      DEFAULT_FOOTER_SETTINGS.customerServiceLinks,
    ),
    shoppingLinks: sanitizeLinks(src.shoppingLinks, DEFAULT_FOOTER_SETTINGS.shoppingLinks),
    policyLinks: sanitizeLinks(src.policyLinks, DEFAULT_FOOTER_SETTINGS.policyLinks),

    paymentLogos: {
      visa: sanitizeBool(rawLogos.visa, DEFAULT_FOOTER_SETTINGS.paymentLogos.visa),
      mastercard: sanitizeBool(
        rawLogos.mastercard,
        DEFAULT_FOOTER_SETTINGS.paymentLogos.mastercard,
      ),
      jazzcash: sanitizeBool(rawLogos.jazzcash, DEFAULT_FOOTER_SETTINGS.paymentLogos.jazzcash),
      easypaisa: sanitizeBool(rawLogos.easypaisa, DEFAULT_FOOTER_SETTINGS.paymentLogos.easypaisa),
      cod: sanitizeBool(rawLogos.cod, DEFAULT_FOOTER_SETTINGS.paymentLogos.cod),
      stripe: sanitizeBool(rawLogos.stripe, DEFAULT_FOOTER_SETTINGS.paymentLogos.stripe),
      paypal: sanitizeBool(rawLogos.paypal, DEFAULT_FOOTER_SETTINGS.paymentLogos.paypal),
      applePay: sanitizeBool(rawLogos.applePay, DEFAULT_FOOTER_SETTINGS.paymentLogos.applePay),
      googlePay: sanitizeBool(rawLogos.googlePay, DEFAULT_FOOTER_SETTINGS.paymentLogos.googlePay),
    },

    showInstallAppButton: sanitizeBool(
      src.showInstallAppButton,
      DEFAULT_FOOTER_SETTINGS.showInstallAppButton,
    ),
    installAppLink: sanitizeString(
      src.installAppLink,
      DEFAULT_FOOTER_SETTINGS.installAppLink,
      300,
    ),
    showBackToTopButton: sanitizeBool(
      src.showBackToTopButton,
      DEFAULT_FOOTER_SETTINGS.showBackToTopButton,
    ),

    updatedAt: typeof src.updatedAt === 'string' ? src.updatedAt : undefined,
    updatedBy: typeof src.updatedBy === 'string' ? src.updatedBy : undefined,
  };
}

export type ResolvedFooterLinkAction =
  | { type: 'external'; url: string }
  | { type: 'mailto'; url: string }
  | { type: 'tel'; url: string }
  | { type: 'about' }
  | { type: 'category'; categoryId: string }
  | { type: 'support'; sectionHash?: string }
  | { type: 'track-order' }
  | { type: 'home' }
  | { type: 'none' };

/**
 * Safely sanitizes an admin-entered link URL, blocking dangerous schemes like javascript:.
 */
export function sanitizeFooterHref(raw?: string | null): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:')
  ) {
    return '';
  }
  return trimmed;
}

/**
 * Resolves any admin-edited footer link string into a safe navigation action.
 */
export function resolveFooterLinkAction(rawHref?: string | null): ResolvedFooterLinkAction {
  const href = sanitizeFooterHref(rawHref);
  if (!href) return { type: 'none' };
  const lower = href.toLowerCase();

  if (lower.startsWith('https://') || lower.startsWith('http://')) {
    return { type: 'external', url: href };
  }
  if (lower.startsWith('mailto:')) {
    return { type: 'mailto', url: href };
  }
  if (lower.startsWith('tel:')) {
    return { type: 'tel', url: href };
  }
  if (lower === '#about' || lower === '/#about' || lower === '/about') {
    return { type: 'about' };
  }
  if (lower === '/' || lower === '/home' || lower === '#home') {
    return { type: 'home' };
  }
  if (lower === '/track-order' || lower === '#track-order' || lower === '/track') {
    return { type: 'track-order' };
  }
  if (lower === '/support' || lower === '/help' || lower === '/help-center' || lower === '#support') {
    return { type: 'support' };
  }
  if (lower.startsWith('/category/')) {
    const categoryId = href.slice('/category/'.length).split(/[?#]/)[0].trim() || 'all';
    return { type: 'category', categoryId };
  }
  if (lower.startsWith('#')) {
    return { type: 'support', sectionHash: href.slice(1) };
  }
  if (lower.startsWith('/support#')) {
    return { type: 'support', sectionHash: href.slice('/support#'.length) };
  }
  return { type: 'support' };
}

export async function saveFooterSettingsToFirestore(
  settings: FooterSettingsConfig,
  adminEmail: string,
): Promise<FooterSettingsConfig> {
  const payload: FooterSettingsConfig = {
    ...normalizeFooterSettings(settings),
    updatedAt: new Date().toISOString(),
    updatedBy: adminEmail || 'admin',
  };
  await setDoc(doc(db, 'config', 'footerSettings'), payload, { merge: true });
  try {
    localStorage.setItem(FOOTER_SETTINGS_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage errors
  }
  return payload;
}
