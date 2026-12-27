import type {
  Category,
  GeneralSettingsConfig,
  Product,
  ProductSpec,
} from '../types/marketplace';
import { resolveSupportEmail } from './supportContact';
import { DEFAULT_WEBSITE_NAME, resolveWebsiteName } from './websiteBranding';

/**
 * Safely normalizes any unknown runtime value into an array.
 * Prevents `.map()` / `.filter()` / `.some()` / `.slice()` / `.join()` crashes
 * when legacy Firestore documents or partial configs contain undefined, null, or objects.
 */
export function safeArray<T>(
  value: readonly T[] | T[] | null | undefined,
  fallback?: readonly T[],
): T[];
export function safeArray<T = unknown>(
  value: unknown,
  fallback?: readonly T[],
): T[];
export function safeArray<T>(
  value: unknown,
  fallback: readonly T[] = [],
): T[] {
  if (Array.isArray(value)) {
    return value as T[];
  }
  return Array.isArray(fallback) ? [...fallback] : [];
}

export const DEFAULT_GENERAL_SETTINGS: GeneralSettingsConfig = {
  siteName: DEFAULT_WEBSITE_NAME,
  tagline: 'Multi-Vendor Marketplace',
  logoUrl: '',
  faviconUrl: '',
  defaultCurrency: 'PKR',
  timeZone: 'Asia/Karachi',
  defaultLanguage: 'en',
  contactEmail: 'abbaskaghulam04@gmail.com',
  contactPhone: '',
  contactAddress: 'Islamabad, Pakistan',
  smtpHost: '',
  smtpFromEmail: '',
  taxRatePercent: 0,
  defaultCommissionRate: 10,
  commissionType: 'percentage',
  fixedCommissionAmount: 0,
  allowSellerRegistration: true,
  allowCustomerRegistration: true,
  maintenanceMode: false,
  requireEmailVerification: false,
  maxLoginAttempts: 5,
  featuredProductIds: [],
  featuredCategoryIds: [],
  featuredSellerIds: [],
  categoryCommissionRates: {},
  fbaEnabled: false,
  cloudinaryCloudName: '',
  cloudinaryUploadPreset: '',
  updatedAt: '',
};

function readString(val: unknown, fallback: string): string {
  return typeof val === 'string' ? val : fallback;
}

function readNumber(val: unknown, fallback: number): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function readBool(val: unknown, fallback: boolean): boolean {
  return typeof val === 'boolean' ? val : fallback;
}

function readStringArray(val: unknown, fallback: string[] = []): string[] {
  if (!Array.isArray(val)) return [...fallback];
  return val
    .map((item) => (typeof item === 'string' ? item.trim() : String(item ?? '').trim()))
    .filter(Boolean);
}

/**
 * Merges a partial or legacy Firestore `config/generalSettings` document with full defaults
 * so older documents never leave fields undefined, null, or missing arrays.
 */
export function normalizeGeneralSettingsConfig(
  raw: unknown,
  fallback?: Partial<GeneralSettingsConfig>,
): GeneralSettingsConfig {
  const base: GeneralSettingsConfig = {
    ...DEFAULT_GENERAL_SETTINGS,
    ...(fallback && typeof fallback === 'object' ? fallback : {}),
  };
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<GeneralSettingsConfig>;

  const commissionRates =
    src.categoryCommissionRates &&
    typeof src.categoryCommissionRates === 'object' &&
    !Array.isArray(src.categoryCommissionRates)
      ? src.categoryCommissionRates
      : base.categoryCommissionRates &&
          typeof base.categoryCommissionRates === 'object' &&
          !Array.isArray(base.categoryCommissionRates)
        ? base.categoryCommissionRates
        : {};

  return {
    siteName: readString(src.siteName, base.siteName),
    tagline: readString(src.tagline, base.tagline),
    logoUrl: readString(src.logoUrl, base.logoUrl),
    faviconUrl: readString(src.faviconUrl, base.faviconUrl),
    defaultCurrency: readString(src.defaultCurrency, base.defaultCurrency) || 'PKR',
    timeZone: readString(src.timeZone, base.timeZone) || 'Asia/Karachi',
    defaultLanguage: readString(src.defaultLanguage, base.defaultLanguage) || 'en',
    contactEmail: readString(src.contactEmail, base.contactEmail),
    contactPhone: readString(src.contactPhone, base.contactPhone),
    contactAddress: readString(src.contactAddress, base.contactAddress),
    smtpHost: readString(src.smtpHost, base.smtpHost || ''),
    smtpFromEmail: readString(src.smtpFromEmail, base.smtpFromEmail || ''),
    taxRatePercent: readNumber(src.taxRatePercent, base.taxRatePercent),
    defaultCommissionRate: readNumber(src.defaultCommissionRate, base.defaultCommissionRate),
    commissionType: src.commissionType === 'fixed' ? 'fixed' : base.commissionType === 'fixed' ? 'fixed' : 'percentage',
    fixedCommissionAmount: readNumber(src.fixedCommissionAmount, base.fixedCommissionAmount || 0),
    allowSellerRegistration: readBool(src.allowSellerRegistration, base.allowSellerRegistration),
    allowCustomerRegistration: readBool(src.allowCustomerRegistration, base.allowCustomerRegistration),
    maintenanceMode: readBool(src.maintenanceMode, base.maintenanceMode),
    requireEmailVerification: readBool(src.requireEmailVerification, base.requireEmailVerification),
    maxLoginAttempts: Math.max(1, readNumber(src.maxLoginAttempts, base.maxLoginAttempts)),
    featuredProductIds: readStringArray(src.featuredProductIds, base.featuredProductIds || []),
    featuredCategoryIds: readStringArray(src.featuredCategoryIds, base.featuredCategoryIds || []),
    featuredSellerIds: readStringArray(src.featuredSellerIds, base.featuredSellerIds || []),
    categoryCommissionRates: commissionRates,
    fbaEnabled: readBool(src.fbaEnabled, Boolean(base.fbaEnabled)),
    cloudinaryCloudName: readString(src.cloudinaryCloudName, base.cloudinaryCloudName || ''),
    cloudinaryUploadPreset: readString(src.cloudinaryUploadPreset, base.cloudinaryUploadPreset || ''),
    updatedAt: readString(src.updatedAt, base.updatedAt),
  };
}

/**
 * Ensures legacy Firestore `categories` documents always carry a safe `subcategories` string[].
 */
export function normalizeCategoryRecord<T extends Category>(raw: unknown): T {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<T> & {
    id?: unknown;
    name?: unknown;
    slug?: unknown;
    iconName?: unknown;
    sortOrder?: unknown;
    active?: unknown;
    subcategories?: unknown;
  };
  const name = typeof src.name === 'string' ? src.name : 'Category';
  const id = typeof src.id === 'string' && src.id ? src.id : name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'category';
  const slug = typeof src.slug === 'string' && src.slug ? src.slug : id;
  return {
    ...(src as T),
    id,
    name,
    slug,
    iconName: typeof src.iconName === 'string' && src.iconName ? src.iconName : 'Tag',
    sortOrder: Number.isFinite(Number(src.sortOrder)) ? Number(src.sortOrder) : 0,
    active: src.active !== false,
    subcategories: Array.isArray(src.subcategories)
      ? src.subcategories.map((s) => String(s ?? '').trim()).filter(Boolean)
      : [],
  };
}

/**
 * Ensures legacy Firestore `products` documents have safe array fields (`images`, `variants`,
 * `specifications`, `moderationHistory`) so renderers never crash on `.map()`.
 */
export function normalizeProductRecord(raw: unknown): Product {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<Product>;
  const safeImages = Array.isArray(src.images)
    ? src.images.map((u) => String(u ?? '').trim()).filter(Boolean)
    : undefined;
  const safeVariants = Array.isArray(src.variants)
    ? src.variants.map((v) => String(v ?? '').trim()).filter(Boolean)
    : undefined;
  const safeSpecs: ProductSpec[] | undefined = Array.isArray(src.specifications)
    ? src.specifications
        .filter((item): item is ProductSpec => Boolean(item && typeof item === 'object'))
        .map((item) => ({
          label: String(item.label ?? ''),
          value: String(item.value ?? ''),
        }))
    : undefined;
  const safeModerationHistory = Array.isArray(src.moderationHistory)
    ? src.moderationHistory
    : undefined;

  return {
    ...(src as Product),
    id: String(src.id || ''),
    sellerId: String(src.sellerId || ''),
    sellerName: String(src.sellerName || ''),
    ownerId: String(src.ownerId || ''),
    title: String(src.title || ''),
    sku: String(src.sku || ''),
    categoryId: String(src.categoryId || ''),
    categoryName: String(src.categoryName || ''),
    brand: String(src.brand || ''),
    price: Number.isFinite(Number(src.price)) ? Number(src.price) : 0,
    stock: Number.isFinite(Number(src.stock)) ? Number(src.stock) : 0,
    status: src.status === 'draft' || src.status === 'archived' ? src.status : 'active',
    description: String(src.description || ''),
    rating: Number.isFinite(Number(src.rating)) ? Number(src.rating) : 0,
    reviewCount: Number.isFinite(Number(src.reviewCount)) ? Number(src.reviewCount) : 0,
    shippingFee: Number.isFinite(Number(src.shippingFee)) ? Number(src.shippingFee) : 0,
    deliveryEstimate: String(src.deliveryEstimate || ''),
    ...(safeImages !== undefined ? { images: safeImages } : {}),
    ...(safeVariants !== undefined ? { variants: safeVariants } : {}),
    ...(safeSpecs !== undefined ? { specifications: safeSpecs } : {}),
    ...(safeModerationHistory !== undefined ? { moderationHistory: safeModerationHistory } : {}),
  };
}

export interface SiteConfigShape {
  header: {
    logoText: string;
    logoImage: string;
    menuLinks: Array<{ id: string; label: string; href: string }>;
    ctaText: string;
    ctaLink: string;
  };
  hero: {
    title: string;
    subtitle: string;
    buttonText: string;
    buttonLink: string;
    bannerImage: string;
  };
  offerBanner: {
    badge: string;
    title: string;
    discount: string;
    timerText: string;
    backgroundImage: string;
    buttonText: string;
  };
  about: {
    title: string;
    text: string;
    image: string;
  };
  testimonials: Array<{ id: string; name: string; text: string; photo: string }>;
  footer: {
    aboutText: string;
    address: string;
    phone: string;
    whatsapp?: string;
    email: string;
    facebook: string;
    instagram: string;
    tiktok: string;
    copyrightText: string;
    secretAdminText?: string;
  };
  theme: {
    mainColor: string;
    buttonColor: string;
    backgroundColor: string;
  };
  categories: Array<Category & { imageUrl?: string; customLink?: string }>;
  products: Product[];
}

export function normalizeSiteConfigData<T extends SiteConfigShape>(
  raw: unknown,
  defaultConfig?: T,
  cachedWebsiteName?: string,
): T {
  const safeDefault = (defaultConfig && typeof defaultConfig === 'object' ? defaultConfig : {}) as Partial<T>;
  const parsed = (raw && typeof raw === 'object' ? raw : {}) as Partial<T>;
  const rawHeader = (parsed.header && typeof parsed.header === 'object' ? parsed.header : {}) as Partial<
    T['header']
  >;
  const rawHero = (parsed.hero && typeof parsed.hero === 'object' ? parsed.hero : {}) as Partial<
    T['hero']
  >;
  const rawOffer = (parsed.offerBanner && typeof parsed.offerBanner === 'object'
    ? parsed.offerBanner
    : {}) as Partial<T['offerBanner']>;
  const rawAbout = (parsed.about && typeof parsed.about === 'object' ? parsed.about : {}) as Partial<
    T['about']
  >;
  const rawFooter = (parsed.footer && typeof parsed.footer === 'object'
    ? parsed.footer
    : {}) as Partial<T['footer']>;
  const rawTheme = (parsed.theme && typeof parsed.theme === 'object' ? parsed.theme : {}) as Partial<
    T['theme']
  >;

  const defaultMenuLinks = safeArray(safeDefault.header?.menuLinks);
  const menuLinks =
    Array.isArray(rawHeader.menuLinks) && rawHeader.menuLinks.length > 0
      ? rawHeader.menuLinks.filter((l) => l && typeof l === 'object')
      : defaultMenuLinks.map((l) => ({ ...l }));

  const testimonials = Array.isArray(parsed.testimonials)
    ? parsed.testimonials.filter((item) => {
        if (!item || typeof item !== 'object') return false;
        const id = String(item?.id || '').trim();
        const name = String(item?.name || '').trim().toLowerCase();
        const text = String(item?.text || '').trim().toLowerCase();
        const isLegacySeed =
          (id === 't1' && name === 'ali raza') ||
          (id === 't2' && name === 'fatima khan') ||
          (id === 't3' && name === 'usman tariq') ||
          text.includes('fast delivery in islamabad and 100% original electronics') ||
          text.includes('cash on delivery worked smoothly and the product quality exceeded my expectations') ||
          text.includes('great prices and responsive customer support. i order regularly for my family');
        return !isLegacySeed;
      })
    : [];

  const defaultCategories = safeArray(safeDefault.categories);
  const categories =
    Array.isArray(parsed.categories) && parsed.categories.length > 0
      ? parsed.categories
          .filter((c) => Boolean(c && typeof c === 'object'))
          .map((c) => normalizeCategoryRecord(c))
      : defaultCategories.map((c) => normalizeCategoryRecord(c));

  const products = Array.isArray(parsed.products)
    ? parsed.products
        .filter((p) => Boolean(p && typeof p === 'object' && !p?.isSample && !String(p?.ownerId || '').startsWith('system-seller-')))
        .map((p) => normalizeProductRecord(p))
    : [];

  return {
    ...safeDefault,
    header: {
      ...safeDefault.header,
      ...rawHeader,
      logoText: cachedWebsiteName || resolveWebsiteName(rawHeader.logoText),
      menuLinks,
    },
    hero: { ...safeDefault.hero, ...rawHero },
    offerBanner: { ...safeDefault.offerBanner, ...rawOffer },
    about: { ...safeDefault.about, ...rawAbout },
    testimonials,
    footer: {
      ...safeDefault.footer,
      ...rawFooter,
      email: resolveSupportEmail(rawFooter.email),
      whatsapp: (rawFooter.whatsapp || '').trim() || safeDefault.footer?.whatsapp || '',
      secretAdminText: '',
    },
    theme: { ...safeDefault.theme, ...rawTheme },
    categories,
    products,
  } as T;
}
