import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { HERO_BANNER_IMAGE, INITIAL_CATEGORIES } from '../data/catalog';
import { db } from '../lib/firebase';
import { OFFICIAL_SUPPORT_EMAIL, resolveSupportEmail } from '../lib/supportContact';
import {
  DEFAULT_WEBSITE_NAME,
  DEFAULT_WEBSITE_TAGLINE,
  WEBSITE_BRAND_STORAGE_KEY,
  WEBSITE_TAGLINE_STORAGE_KEY,
  buildInitialFaviconDataUrl,
  getWebsiteInitial,
  replaceBrandDisplayName,
  resolveWebsiteName,
  resolveWebsiteTagline,
} from '../lib/websiteBranding';
import {
  DEFAULT_FOOTER_SETTINGS,
  FOOTER_SETTINGS_STORAGE_KEY,
  FooterSettingsConfig,
  normalizeFooterSettings,
} from '../lib/footerSettings';
import {
  BANNER_SETTINGS_STORAGE_KEY,
  BannerSettingsConfig,
  DEFAULT_BANNER_SETTINGS,
  normalizeBannerSettings,
} from '../lib/bannerSettings';
import { Category, Product } from '../types/marketplace';

export interface HeaderMenuLink {
  id: string;
  label: string;
  href: string;
}

export interface EditableCategory extends Category {
  imageUrl?: string;
  customLink?: string;
}

export interface TestimonialItem {
  id: string;
  name: string;
  text: string;
  photo: string;
}

export interface SiteConfig {
  header: {
    logoText: string;
    logoImage: string;
    menuLinks: HeaderMenuLink[];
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
  testimonials: TestimonialItem[];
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
  categories: EditableCategory[];
  products: Product[];
}

const STORAGE_KEY = 'abbasihub_site_config_v1';

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  header: {
    logoText: DEFAULT_WEBSITE_NAME,
    logoImage: '',
    menuLinks: [
      { id: 'home', label: 'Home', href: '#home' },
      { id: 'shop', label: 'Shop', href: '#shop' },
      { id: 'about', label: 'About', href: '#about' },
      { id: 'contact', label: 'Contact', href: '#contact' },
    ],
    ctaText: 'Become a Seller',
    ctaLink: '#seller',
  },
  hero: {
    title: 'Discover Everything You Need at ABBASIHUB',
    subtitle: 'Shop millions of products from trusted sellers, all in one marketplace.',
    buttonText: 'Start Shopping',
    buttonLink: '#shop',
    bannerImage: HERO_BANNER_IMAGE,
  },
  offerBanner: {
    badge: "Today's Deal",
    title: 'Limited Time Mega Offer',
    discount: 'Up to 70% OFF',
    timerText: '02d : 12h : 45m : 30s',
    backgroundImage: '',
    buttonText: 'Shop Deals',
  },
  about: {
    title: 'About ABBASIHUB',
    text: 'ABBASIHUB is a trusted global multi-vendor e-commerce marketplace connecting verified independent sellers with shoppers worldwide. Enjoy buyer protection, fast delivery, and secure payments.',
    image: '',
  },
  testimonials: [],
  footer: {
    aboutText: 'Everything You Need, All in One Place. Shop thousands of products from verified sellers worldwide.',
    address: 'Islamabad, Pakistan',
    phone: '03168703692',
    whatsapp: '03168703692',
    email: OFFICIAL_SUPPORT_EMAIL,
    facebook: '',
    instagram: '',
    tiktok: '',
    copyrightText: `© ${new Date().getFullYear()} ABBASIHUB (abbasihub.pk). All rights reserved.`,
    secretAdminText: '',
  },
  theme: {
    mainColor: '#0B5ED7',
    buttonColor: '#0B5ED7',
    backgroundColor: '#F4F6F9',
  },
  categories: INITIAL_CATEGORIES.map((c) => ({ ...c, imageUrl: '', customLink: '' })),
  products: [],
};

interface SiteConfigContextValue {
  config: SiteConfig;
  websiteName: string;
  websiteTagline: string;
  websiteInitial: string;
  hasCustomTagline: boolean;
  saveWebsiteBranding: (
    nextName: string,
    nextTagline: string,
    adminEmail?: string,
  ) => Promise<{ siteName: string; tagline: string }>;
  footerSettings: FooterSettingsConfig;
  setFooterSettingsLocal: (next: FooterSettingsConfig) => void;
  bannerSettings: BannerSettingsConfig;
  setBannerSettingsLocal: (next: BannerSettingsConfig) => void;
  updateConfig: (updater: (prev: SiteConfig) => SiteConfig) => void;
  resetConfig: () => void;
  hasCustomEdits: boolean;
}

const SiteConfigContext = createContext<SiteConfigContextValue | null>(null);

function loadInitialWebsiteName(): string {
  try {
    return resolveWebsiteName(localStorage.getItem(WEBSITE_BRAND_STORAGE_KEY));
  } catch {
    return DEFAULT_WEBSITE_NAME;
  }
}

function loadInitialWebsiteTagline(): { value: string; isCustom: boolean } {
  try {
    const raw = localStorage.getItem(WEBSITE_TAGLINE_STORAGE_KEY);
    if (raw === null) return { value: DEFAULT_WEBSITE_TAGLINE, isCustom: false };
    const clean = resolveWebsiteTagline(raw);
    return {
      value: clean || DEFAULT_WEBSITE_TAGLINE,
      isCustom: Boolean(clean && clean !== DEFAULT_WEBSITE_TAGLINE),
    };
  } catch {
    return { value: DEFAULT_WEBSITE_TAGLINE, isCustom: false };
  }
}

function loadInitialConfig(): SiteConfig {
  const cachedWebsiteName = loadInitialWebsiteName();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_SITE_CONFIG,
        header: { ...DEFAULT_SITE_CONFIG.header, logoText: cachedWebsiteName },
      };
    }
    const parsed = JSON.parse(raw) as Partial<SiteConfig>;
    return {
      header: {
        ...DEFAULT_SITE_CONFIG.header,
        ...(parsed.header || {}),
        logoText: cachedWebsiteName || resolveWebsiteName(parsed.header?.logoText),
        menuLinks: parsed.header?.menuLinks?.length
          ? parsed.header.menuLinks
          : DEFAULT_SITE_CONFIG.header.menuLinks,
      },
      hero: { ...DEFAULT_SITE_CONFIG.hero, ...(parsed.hero || {}) },
      offerBanner: { ...DEFAULT_SITE_CONFIG.offerBanner, ...(parsed.offerBanner || {}) },
      about: { ...DEFAULT_SITE_CONFIG.about, ...(parsed.about || {}) },
      testimonials: Array.isArray(parsed.testimonials)
        ? parsed.testimonials.filter((item) => {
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
        : [],
      footer: {
        ...DEFAULT_SITE_CONFIG.footer,
        ...(parsed.footer || {}),
        email: resolveSupportEmail(parsed.footer?.email),
        whatsapp: (parsed.footer?.whatsapp || '').trim() || DEFAULT_SITE_CONFIG.footer.whatsapp,
        secretAdminText: '',
      },
      theme: { ...DEFAULT_SITE_CONFIG.theme, ...(parsed.theme || {}) },
      categories: Array.isArray(parsed.categories) && parsed.categories.length > 0
        ? parsed.categories
        : DEFAULT_SITE_CONFIG.categories,
      products: Array.isArray(parsed.products)
        ? parsed.products.filter((p) => !p?.isSample && !String(p?.ownerId || '').startsWith('system-seller-'))
        : [],
    };
  } catch {
    return {
      ...DEFAULT_SITE_CONFIG,
      header: { ...DEFAULT_SITE_CONFIG.header, logoText: cachedWebsiteName },
    };
  }
}

function loadInitialFooterSettings(fallbackConfig: SiteConfig): FooterSettingsConfig {
  try {
    const raw = localStorage.getItem(FOOTER_SETTINGS_STORAGE_KEY);
    if (!raw) return normalizeFooterSettings(null, fallbackConfig.footer);
    const parsed = JSON.parse(raw) as Partial<FooterSettingsConfig>;
    return normalizeFooterSettings(parsed, fallbackConfig.footer);
  } catch {
    return normalizeFooterSettings(null, fallbackConfig.footer);
  }
}

function loadInitialBannerSettings(): BannerSettingsConfig {
  try {
    const raw = localStorage.getItem(BANNER_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_BANNER_SETTINGS;
    return normalizeBannerSettings(JSON.parse(raw) as Partial<BannerSettingsConfig>);
  } catch {
    return DEFAULT_BANNER_SETTINGS;
  }
}

export const SiteConfigProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [websiteName, setWebsiteName] = useState<string>(loadInitialWebsiteName);
  const [taglineState, setTaglineState] = useState<{ value: string; isCustom: boolean }>(
    loadInitialWebsiteTagline,
  );
  const [config, setConfig] = useState<SiteConfig>(loadInitialConfig);
  const [footerSettings, setFooterSettings] = useState<FooterSettingsConfig>(() =>
    loadInitialFooterSettings(loadInitialConfig()),
  );
  const [bannerSettings, setBannerSettings] = useState<BannerSettingsConfig>(
    loadInitialBannerSettings,
  );
  const [hasCustomEdits, setHasCustomEdits] = useState<boolean>(() => {
    try {
      return !!localStorage.getItem(STORAGE_KEY);
    } catch {
      return false;
    }
  });

  const applyResolvedBrandLocally = useCallback((rawName?: unknown, rawTagline?: unknown) => {
    const resolvedName = resolveWebsiteName(typeof rawName === 'string' ? rawName : undefined);
    const cleanTagline = typeof rawTagline === 'string' ? resolveWebsiteTagline(rawTagline) : '';
    const hasTag = typeof rawTagline === 'string' && Boolean(cleanTagline) && cleanTagline !== DEFAULT_WEBSITE_TAGLINE;
    const resolvedTagline = cleanTagline || DEFAULT_WEBSITE_TAGLINE;

    setWebsiteName(resolvedName);
    setTaglineState({ value: resolvedTagline, isCustom: hasTag });
    try {
      localStorage.setItem(WEBSITE_BRAND_STORAGE_KEY, resolvedName);
      localStorage.setItem(WEBSITE_TAGLINE_STORAGE_KEY, cleanTagline);
    } catch {
      // ignore storage errors
    }
    setConfig((prev) => {
      if (prev.header.logoText === resolvedName) return prev;
      const next: SiteConfig = {
        ...prev,
        header: { ...prev.header, logoText: resolvedName },
      };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  // Apply dynamic theme CSS variables globally so Admin Theme edits update the live site immediately
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--site-main', config.theme.mainColor || '#0B5ED7');
    root.style.setProperty('--site-btn', config.theme.buttonColor || '#0B5ED7');
    root.style.setProperty('--site-bg', config.theme.backgroundColor || '#F4F6F9');
  }, [config.theme]);

  // Listen to Firestore settings/websiteSettings (with config/generalSettings fallback) for live Website Name & Tagline updates
  useEffect(() => {
    let primaryLoaded = false;
    let unsubFallback: (() => void) | null = null;

    const attachFallback = () => {
      if (unsubFallback) return;
      unsubFallback = onSnapshot(
        doc(db, 'config', 'generalSettings'),
        (snap) => {
          if (primaryLoaded || !snap.exists()) return;
          const data = snap.data() as { siteName?: unknown; tagline?: unknown };
          if (typeof data.siteName === 'string' || typeof data.tagline === 'string') {
            applyResolvedBrandLocally(
              typeof data.siteName === 'string' ? data.siteName : undefined,
              typeof data.tagline === 'string' ? data.tagline : undefined,
            );
          }
        },
        () => {
          // ignore offline/network errors silently
        },
      );
    };

    const unsub = onSnapshot(
      doc(db, 'settings', 'websiteSettings'),
      (snap) => {
        if (!snap.exists()) {
          attachFallback();
          return;
        }
        const data = snap.data() as { siteName?: unknown; tagline?: unknown };
        if (typeof data.siteName === 'string' || typeof data.tagline === 'string') {
          primaryLoaded = true;
          applyResolvedBrandLocally(
            typeof data.siteName === 'string' ? data.siteName : undefined,
            typeof data.tagline === 'string' ? data.tagline : undefined,
          );
        } else {
          attachFallback();
        }
      },
      () => {
        // Fallback cleanly to config/generalSettings if settings/websiteSettings rules are not yet published
        attachFallback();
      },
    );
    return () => {
      unsub();
      unsubFallback?.();
    };
  }, [applyResolvedBrandLocally]);

  // Listen to Firestore config/marketplace for global brand logo updates across all visitors
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'config', 'marketplace'),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as { siteLogo?: unknown };
        if (typeof data.siteLogo === 'string') {
          const remoteLogo = data.siteLogo.trim();
          setConfig((prev) => {
            if (prev.header.logoImage === remoteLogo) return prev;
            const next: SiteConfig = {
              ...prev,
              header: { ...prev.header, logoImage: remoteLogo },
            };
            try {
              localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
            } catch {
              // ignore storage errors
            }
            return next;
          });
        }
      },
      () => {
        // ignore offline/network errors silently
      },
    );
    return () => unsub();
  }, []);

  // Listen to Firestore config/footerSettings so Admin Footer edits apply live across all visitors
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'config', 'footerSettings'),
      (snap) => {
        if (!snap.exists()) return;
        const normalized = normalizeFooterSettings(snap.data() as Partial<FooterSettingsConfig>);
        setFooterSettings(normalized);
        try {
          localStorage.setItem(FOOTER_SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
        } catch {
          // ignore storage errors
        }
        setConfig((prev) => {
          const nextFooter = {
            ...prev.footer,
            aboutText: normalized.aboutText,
            address: normalized.address,
            phone: normalized.phone,
            whatsapp: normalized.whatsappNumber,
            email: normalized.email,
            copyrightText: normalized.copyrightText,
          };
          if (
            prev.footer.aboutText === nextFooter.aboutText &&
            prev.footer.address === nextFooter.address &&
            prev.footer.phone === nextFooter.phone &&
            prev.footer.whatsapp === nextFooter.whatsapp &&
            prev.footer.email === nextFooter.email &&
            prev.footer.copyrightText === nextFooter.copyrightText
          ) {
            return prev;
          }
          const next: SiteConfig = { ...prev, footer: nextFooter };
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
          } catch {
            // ignore storage errors
          }
          return next;
        });
      },
      () => {
        // ignore offline/network errors silently
      },
    );
    return () => unsub();
  }, []);

  // Listen to Firestore config/bannerSettings so Flash Deal & Hero overlay edits apply live
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'config', 'bannerSettings'),
      (snap) => {
        if (!snap.exists()) return;
        const normalized = normalizeBannerSettings(snap.data() as Partial<BannerSettingsConfig>);
        setBannerSettings(normalized);
        try {
          localStorage.setItem(BANNER_SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
        } catch {
          // ignore storage errors
        }
      },
      () => {
        // ignore offline/network errors silently
      },
    );
    return () => unsub();
  }, []);

  // Sync browser tab title, meta tags, JSON-LD, dynamic initial favicon, and PWA manifest globally
  useEffect(() => {
    const activeName = resolveWebsiteName(websiteName);
    const activeTagline = taglineState.value || DEFAULT_WEBSITE_TAGLINE;
    const fullTitle = `${activeName} — Multi-Vendor Marketplace`;
    const metaDesc = `${activeTagline}. Shop verified independent sellers worldwide on ${activeName} with multi-vendor cart, Cash on Delivery, and secure payments.`;

    document.title = fullTitle;

    const setMetaContent = (selector: string, content: string) => {
      const el = document.querySelector<HTMLMetaElement>(selector);
      if (el) el.content = content;
    };

    setMetaContent('meta[name="description"]', metaDesc);
    setMetaContent('meta[property="og:site_name"]', activeName);
    setMetaContent('meta[property="og:title"]', fullTitle);
    setMetaContent('meta[property="og:description"]', metaDesc);
    setMetaContent('meta[name="twitter:title"]', fullTitle);
    setMetaContent('meta[name="twitter:description"]', metaDesc);
    setMetaContent('meta[name="apple-mobile-web-app-title"]', activeName);

    const ldScript = document.querySelector<HTMLScriptElement>('script[type="application/ld+json"]');
    if (ldScript) {
      ldScript.textContent = JSON.stringify({
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'WebSite',
            name: activeName,
            alternateName: `${activeName} Multi-Vendor Marketplace`,
            description: `${activeTagline}. Multi-vendor e-commerce marketplace.`,
          },
          {
            '@type': 'OnlineStore',
            name: activeName,
            description: `Multi-vendor online marketplace on ${activeName} with independent seller storefronts and global shipping.`,
            areaServed: 'Worldwide',
            currenciesAccepted: 'PKR, USD, AED, SAR',
          },
        ],
      });
    }

    const logoUrl = (config.header.logoImage || '').trim();
    const iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    const appleIconLink = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    if (iconLink) {
      if (logoUrl) {
        iconLink.type = 'image/png';
        iconLink.href = logoUrl;
      } else {
        iconLink.type = 'image/svg+xml';
        iconLink.href = buildInitialFaviconDataUrl(activeName, config.theme.mainColor);
      }
    }
    if (appleIconLink) {
      appleIconLink.href = logoUrl || '/apple-touch-icon.png';
    }

    let manifestLink = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    let createdManifestLink = false;

    if (logoUrl || activeName !== DEFAULT_WEBSITE_NAME || taglineState.isCustom) {
      if (!manifestLink) {
        manifestLink = document.createElement('link');
        manifestLink.rel = 'manifest';
        document.head.appendChild(manifestLink);
        createdManifestLink = true;
      }
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const resolvedIcon = logoUrl
        ? logoUrl.startsWith('http://') ||
          logoUrl.startsWith('https://') ||
          logoUrl.startsWith('data:')
          ? logoUrl
          : `${origin}${logoUrl.startsWith('/') ? '' : '/'}${logoUrl}`
        : buildInitialFaviconDataUrl(activeName, config.theme.mainColor);
      const iconType = logoUrl ? 'image/png' : 'image/svg+xml';
      const dynamicManifest = {
        id: `${origin}/`,
        name: fullTitle,
        short_name: activeName,
        description: `${activeTagline}. Offline-ready multi-vendor marketplace.`,
        theme_color: config.theme.mainColor || '#0B5ED7',
        background_color: config.theme.backgroundColor || '#F4F6F9',
        display: 'standalone',
        orientation: 'portrait-primary',
        start_url: `${origin}/`,
        scope: `${origin}/`,
        icons: [
          { src: resolvedIcon, sizes: '192x192', type: iconType, purpose: 'any' },
          { src: resolvedIcon, sizes: '512x512', type: iconType, purpose: 'any' },
          { src: resolvedIcon, sizes: '512x512', type: iconType, purpose: 'maskable' },
        ],
      };
      manifestLink.href = `data:application/manifest+json;charset=utf-8,${encodeURIComponent(
        JSON.stringify(dynamicManifest),
      )}`;
    } else if (manifestLink) {
      if (manifestLink.href.startsWith('blob:') || manifestLink.href.startsWith('data:')) {
        manifestLink.href = '/manifest.webmanifest';
      }
    }

    return () => {
      if (createdManifestLink && manifestLink?.parentNode && !logoUrl && activeName === DEFAULT_WEBSITE_NAME) {
        manifestLink.parentNode.removeChild(manifestLink);
      }
    };
  }, [
    websiteName,
    taglineState,
    config.header.logoImage,
    config.theme.backgroundColor,
    config.theme.mainColor,
  ]);

  const saveWebsiteBranding = useCallback(
    async (
      nextName: string,
      nextTagline: string,
      adminEmail = '',
    ): Promise<{ siteName: string; tagline: string }> => {
      const resolvedName = resolveWebsiteName(nextName);
      const cleanTagline = resolveWebsiteTagline(nextTagline);
      const now = new Date().toISOString();

      let savedAny = false;
      try {
        await setDoc(
          doc(db, 'config', 'generalSettings'),
          {
            siteName: resolvedName,
            tagline: cleanTagline || DEFAULT_WEBSITE_TAGLINE,
            updatedAt: now,
          },
          { merge: true },
        );
        savedAny = true;
      } catch (err) {
        // Continue to attempt settings/websiteSettings below
        console.warn('Could not save config/generalSettings:', err);
      }

      try {
        await setDoc(
          doc(db, 'settings', 'websiteSettings'),
          {
            siteName: resolvedName,
            tagline: cleanTagline,
            updatedAt: now,
            updatedBy: adminEmail || 'admin',
          },
          { merge: true },
        );
        savedAny = true;
      } catch (err) {
        if (!savedAny) throw err;
        console.warn('Saved branding to config/generalSettings; settings/websiteSettings requires updated Firestore rules:', err);
      }

      applyResolvedBrandLocally(resolvedName, cleanTagline);
      return { siteName: resolvedName, tagline: cleanTagline };
    },
    [applyResolvedBrandLocally],
  );

  const updateConfig = useCallback((updater: (prev: SiteConfig) => SiteConfig) => {
    setConfig((prev) => {
      const next = updater(prev);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
    setHasCustomEdits(true);
  }, []);

  const setFooterSettingsLocal = useCallback((nextRaw: FooterSettingsConfig) => {
    const normalized = normalizeFooterSettings(nextRaw);
    setFooterSettings(normalized);
    try {
      localStorage.setItem(FOOTER_SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // ignore storage errors
    }
    setConfig((prev) => {
      const next: SiteConfig = {
        ...prev,
        footer: {
          ...prev.footer,
          aboutText: normalized.aboutText,
          address: normalized.address,
          phone: normalized.phone,
          whatsapp: normalized.whatsappNumber,
          email: normalized.email,
          copyrightText: normalized.copyrightText,
        },
      };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const setBannerSettingsLocal = useCallback((nextRaw: BannerSettingsConfig) => {
    const normalized = normalizeBannerSettings(nextRaw);
    setBannerSettings(normalized);
    try {
      localStorage.setItem(BANNER_SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // ignore storage errors
    }
  }, []);

  const resetConfig = useCallback(() => {
    setConfig({
      ...DEFAULT_SITE_CONFIG,
      header: { ...DEFAULT_SITE_CONFIG.header, logoText: websiteName },
    });
    setFooterSettings(DEFAULT_FOOTER_SETTINGS);
    setBannerSettings(DEFAULT_BANNER_SETTINGS);
    setHasCustomEdits(false);
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(FOOTER_SETTINGS_STORAGE_KEY);
      localStorage.removeItem(BANNER_SETTINGS_STORAGE_KEY);
    } catch {
      // ignore
    }
  }, [websiteName]);

  const resolvedWebsiteName = resolveWebsiteName(websiteName);
  const websiteInitial = getWebsiteInitial(resolvedWebsiteName);

  return (
    <SiteConfigContext.Provider
      value={{
        config: {
          ...config,
          header: {
            ...config.header,
            logoText: resolvedWebsiteName,
          },
          hero: {
            ...config.hero,
            title: replaceBrandDisplayName(config.hero.title, resolvedWebsiteName),
          },
          about: {
            ...config.about,
            title: replaceBrandDisplayName(config.about.title, resolvedWebsiteName),
            text: replaceBrandDisplayName(config.about.text, resolvedWebsiteName),
          },
        },
        websiteName: resolvedWebsiteName,
        websiteTagline: taglineState.value,
        websiteInitial,
        hasCustomTagline: taglineState.isCustom,
        saveWebsiteBranding,
        footerSettings,
        setFooterSettingsLocal,
        bannerSettings,
        setBannerSettingsLocal,
        updateConfig,
        resetConfig,
        hasCustomEdits,
      }}
    >
      {children}
    </SiteConfigContext.Provider>
  );
};

export function useSiteConfig(): SiteConfigContextValue {
  const ctx = useContext(SiteConfigContext);
  if (!ctx) {
    throw new Error('useSiteConfig must be used inside SiteConfigProvider');
  }
  return ctx;
}
