import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { HERO_BANNER_IMAGE, INITIAL_CATEGORIES } from '../data/catalog';
import { db } from '../lib/firebase';
import { OFFICIAL_SUPPORT_EMAIL, resolveSupportEmail } from '../lib/supportContact';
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
    logoText: 'ABBASIHUB',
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
    text: 'ABBASIHUB is Pakistan’s trusted multi-vendor e-commerce marketplace connecting verified independent sellers with shoppers nationwide. Enjoy buyer protection, fast delivery, and Cash on Delivery across Pakistan.',
    image: '',
  },
  testimonials: [
    {
      id: 't1',
      name: 'Ali Raza',
      text: 'Fast delivery in Islamabad and 100% original electronics. Best marketplace experience!',
      photo: '',
    },
    {
      id: 't2',
      name: 'Fatima Khan',
      text: 'Cash on Delivery worked smoothly and the product quality exceeded my expectations.',
      photo: '',
    },
    {
      id: 't3',
      name: 'Usman Tariq',
      text: 'Great prices and responsive customer support. I order regularly for my family.',
      photo: '',
    },
  ],
  footer: {
    aboutText: 'Everything You Need, All in One Place. Shop thousands of products from verified sellers across Pakistan.',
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
  footerSettings: FooterSettingsConfig;
  setFooterSettingsLocal: (next: FooterSettingsConfig) => void;
  bannerSettings: BannerSettingsConfig;
  setBannerSettingsLocal: (next: BannerSettingsConfig) => void;
  updateConfig: (updater: (prev: SiteConfig) => SiteConfig) => void;
  resetConfig: () => void;
  hasCustomEdits: boolean;
}

const SiteConfigContext = createContext<SiteConfigContextValue | null>(null);

function loadInitialConfig(): SiteConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SITE_CONFIG;
    const parsed = JSON.parse(raw) as Partial<SiteConfig>;
    return {
      header: {
        ...DEFAULT_SITE_CONFIG.header,
        ...(parsed.header || {}),
        menuLinks: parsed.header?.menuLinks?.length
          ? parsed.header.menuLinks
          : DEFAULT_SITE_CONFIG.header.menuLinks,
      },
      hero: { ...DEFAULT_SITE_CONFIG.hero, ...(parsed.hero || {}) },
      offerBanner: { ...DEFAULT_SITE_CONFIG.offerBanner, ...(parsed.offerBanner || {}) },
      about: { ...DEFAULT_SITE_CONFIG.about, ...(parsed.about || {}) },
      testimonials: Array.isArray(parsed.testimonials)
        ? parsed.testimonials
        : DEFAULT_SITE_CONFIG.testimonials,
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
    return DEFAULT_SITE_CONFIG;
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

  // Apply dynamic theme CSS variables globally so Admin Theme edits update the live site immediately
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--site-main', config.theme.mainColor || '#0B5ED7');
    root.style.setProperty('--site-btn', config.theme.buttonColor || '#0B5ED7');
    root.style.setProperty('--site-bg', config.theme.backgroundColor || '#F4F6F9');
  }, [config.theme]);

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

  // Automatically update browser favicon, Apple touch icon, and PWA manifest icons when site logo changes
  useEffect(() => {
    const logoUrl = (config.header.logoImage || '').trim();
    const iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    const appleIconLink = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    if (iconLink) {
      if (logoUrl) {
        iconLink.type = 'image/png';
        iconLink.href = logoUrl;
      } else {
        iconLink.type = 'image/svg+xml';
        iconLink.href = '/icon.svg';
      }
    }
    if (appleIconLink) {
      appleIconLink.href = logoUrl || '/apple-touch-icon.png';
    }

    let manifestLink = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    let createdManifestLink = false;

    if (logoUrl) {
      if (!manifestLink) {
        manifestLink = document.createElement('link');
        manifestLink.rel = 'manifest';
        document.head.appendChild(manifestLink);
        createdManifestLink = true;
      }
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const resolvedIcon =
        logoUrl.startsWith('http://') ||
        logoUrl.startsWith('https://') ||
        logoUrl.startsWith('data:')
          ? logoUrl
          : `${origin}${logoUrl.startsWith('/') ? '' : '/'}${logoUrl}`;
      const dynamicManifest = {
        id: `${origin}/`,
        name: `${config.header.logoText || 'ABBASIHUB'} — Multi-Vendor Marketplace`,
        short_name: config.header.logoText || 'ABBASIHUB',
        description:
          'Everything You Need, All in One Place. Offline-ready multi-vendor marketplace.',
        theme_color: config.theme.mainColor || '#0B5ED7',
        background_color: config.theme.backgroundColor || '#F4F6F9',
        display: 'standalone',
        orientation: 'portrait-primary',
        start_url: `${origin}/`,
        scope: `${origin}/`,
        icons: [
          { src: resolvedIcon, sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: resolvedIcon, sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: resolvedIcon, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      };
      manifestLink.href = `data:application/manifest+json;charset=utf-8,${encodeURIComponent(
        JSON.stringify(dynamicManifest),
      )}`;
    } else if (manifestLink) {
      if (import.meta.env.PROD) {
        if (
          manifestLink.href.startsWith('blob:') ||
          manifestLink.href.startsWith('data:')
        ) {
          manifestLink.href = '/manifest.webmanifest';
        }
      } else if (manifestLink.parentNode) {
        manifestLink.parentNode.removeChild(manifestLink);
      }
    }

    return () => {
      if (createdManifestLink && manifestLink?.parentNode && !import.meta.env.PROD) {
        manifestLink.parentNode.removeChild(manifestLink);
      }
    };
  }, [config.header.logoImage, config.header.logoText, config.theme.backgroundColor, config.theme.mainColor]);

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
    setConfig(DEFAULT_SITE_CONFIG);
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
  }, []);

  return (
    <SiteConfigContext.Provider
      value={{
        config,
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
