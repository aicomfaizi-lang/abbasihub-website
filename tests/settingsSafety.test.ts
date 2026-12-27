import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  safeArray,
  normalizeGeneralSettingsConfig,
  normalizeCategoryRecord,
  normalizeProductRecord,
  normalizeSiteConfigData,
  DEFAULT_GENERAL_SETTINGS,
} from '../src/lib/safeArrays';
import { normalizeFooterSettings, DEFAULT_FOOTER_SETTINGS } from '../src/lib/footerSettings';
import { normalizeBannerSettings, DEFAULT_BANNER_SETTINGS } from '../src/lib/bannerSettings';
import { normalizeSellerBadgeConfig, DEFAULT_SELLER_BADGE_CONFIG } from '../src/lib/sellerBadges';
import {
  sanitizeHeroSliderConfig,
  sanitizeDealsSliderConfig,
  DEFAULT_HERO_SLIDER_CONFIG,
  DEFAULT_DEALS_SLIDER_CONFIG,
} from '../src/lib/externalImageUpload';
import { sanitizePaymentPublicConfig, DEFAULT_PAYMENT_CONFIG } from '../src/lib/paymentConfig';
import { sanitizeSponsoredSettings, DEFAULT_SPONSORED_SETTINGS } from '../src/lib/sponsored';
import { CitySettingsCard } from '../src/pages/admin/CitySettingsCard';

describe('safeArray utility', () => {
  it('returns empty array when input is undefined or null', () => {
    assert.deepEqual(safeArray(undefined), []);
    assert.deepEqual(safeArray(null), []);
  });

  it('returns empty array when input is not an array', () => {
    assert.deepEqual(safeArray('not-array' as unknown as string[]), []);
    assert.deepEqual(safeArray(123 as unknown as number[]), []);
    assert.deepEqual(safeArray({} as unknown as unknown[]), []);
    assert.deepEqual(safeArray(true as unknown as boolean[]), []);
  });

  it('returns custom fallback when specified and input is non-array', () => {
    assert.deepEqual(safeArray(undefined, ['fallback']), ['fallback']);
    assert.deepEqual(safeArray(null, [1, 2]), [1, 2]);
  });

  it('returns original array when valid', () => {
    const list = ['item1', 'item2'];
    assert.deepEqual(safeArray(list), list);
  });
});

describe('normalizeGeneralSettingsConfig', () => {
  it('returns defaults when input is undefined or null', () => {
    const result = normalizeGeneralSettingsConfig(undefined);
    assert.equal(result.siteName, DEFAULT_GENERAL_SETTINGS.siteName);
    assert.ok(Array.isArray(result.featuredProductIds));
    assert.ok(Array.isArray(result.featuredCategoryIds));
    assert.ok(Array.isArray(result.featuredSellerIds));
  });

  it('merges legacy document missing array fields with default safe arrays', () => {
    const legacyDoc = {
      siteName: 'My Legacy Store',
      defaultCurrency: 'PKR',
      // featuredProductIds, featuredCategoryIds, featuredSellerIds missing entirely
    };
    const result = normalizeGeneralSettingsConfig(legacyDoc);
    assert.equal(result.siteName, 'My Legacy Store');
    assert.equal(result.defaultCurrency, 'PKR');
    assert.deepEqual(result.featuredProductIds, []);
    assert.deepEqual(result.featuredCategoryIds, []);
    assert.deepEqual(result.featuredSellerIds, []);
    // Old documents must keep working without deleting them
    assert.equal(result.maintenanceMode, false);
  });

  it('safely handles non-array values in array fields', () => {
    const malformedDoc = {
      siteName: 'Malformed Store',
      featuredProductIds: 'not an array',
      featuredCategoryIds: null,
      featuredSellerIds: 42,
    };
    const result = normalizeGeneralSettingsConfig(malformedDoc);
    assert.deepEqual(result.featuredProductIds, []);
    assert.deepEqual(result.featuredCategoryIds, []);
    assert.deepEqual(result.featuredSellerIds, []);
  });
});

describe('normalizeCategoryRecord', () => {
  it('provides safe defaults when input is undefined or null', () => {
    const result = normalizeCategoryRecord(undefined);
    assert.ok(result.id);
    assert.ok(Array.isArray(result.subcategories));
    assert.deepEqual(result.subcategories, []);
  });

  it('ensures legacy categories without subcategories receive safe array', () => {
    const legacyCategory = {
      id: 'cat-1',
      name: 'Electronics',
      slug: 'electronics',
      icon: 'Cpu',
      description: 'Tech gadgets',
      // subcategories missing
    };
    const result = normalizeCategoryRecord(legacyCategory);
    assert.equal(result.id, 'cat-1');
    assert.equal(result.name, 'Electronics');
    assert.ok(Array.isArray(result.subcategories));
    assert.deepEqual(result.subcategories, []);
    // Confirm .map() on subcategories does not throw
    assert.doesNotThrow(() => {
      result.subcategories.map((s) => s.name);
    });
  });
});

describe('normalizeProductRecord', () => {
  it('provides safe defaults when input is undefined or null', () => {
    const result = normalizeProductRecord(undefined);
    assert.ok(result.id !== undefined);
  });

  it('normalizes legacy products and confirms safeArray(product.variants) works', () => {
    const legacyProduct = {
      id: 'prod-1',
      title: 'Classic T-Shirt',
      price: 1500,
      sellerId: 'seller-1',
      // variants and specifications missing
    };
    const result = normalizeProductRecord(legacyProduct);
    assert.equal(result.id, 'prod-1');
    assert.equal(result.title, 'Classic T-Shirt');
    // Confirm consuming safeArray on product fields does not throw
    assert.doesNotThrow(() => {
      safeArray(result.variants).map((v) => v);
      safeArray(result.specifications).map((s) => s.label);
    });
  });

  it('normalizes populated variants and specifications', () => {
    const productWithVariants = {
      id: 'prod-2',
      title: 'Shoes',
      variants: ['40', '41', '42'],
      specifications: [{ label: 'Color', value: 'Black' }],
    };
    const result = normalizeProductRecord(productWithVariants);
    assert.deepEqual(result.variants, ['40', '41', '42']);
    assert.equal(result.specifications?.[0]?.label, 'Color');
  });
});

describe('normalizeSiteConfigData', () => {
  const mockDefaultSiteConfig = {
    header: {
      logoText: 'AbbasiHub',
      logoImage: '',
      menuLinks: [
        { id: 'home', label: 'Home', href: '#home' },
        { id: 'shop', label: 'Shop', href: '#shop' },
      ],
      ctaText: 'Become a Seller',
      ctaLink: '#seller',
    },
    hero: {
      title: 'Hero Title',
      subtitle: 'Hero Subtitle',
      buttonText: 'Shop',
      buttonLink: '#shop',
      bannerImage: '',
    },
    offerBanner: {
      badge: 'Deal',
      title: 'Offer',
      discount: '50%',
      timerText: '',
      backgroundImage: '',
      buttonText: 'Shop',
    },
    about: {
      title: 'About',
      description: 'About text',
      stats: [],
    },
    testimonials: [],
    footer: {
      tagline: 'Tagline',
      email: 'support@abbasihub.com',
      phone: '',
      whatsapp: '',
      address: '',
      copyrightText: '',
      socialLinks: [],
    },
    theme: {
      mainColor: '#0B5ED7',
      buttonColor: '#0B5ED7',
      backgroundColor: '#FFFFFF',
    },
    categories: [],
    products: [],
  };

  it('handles null/undefined safely', () => {
    const result = normalizeSiteConfigData(undefined, mockDefaultSiteConfig);
    assert.ok(result);
    assert.ok(result.header);
    assert.ok(Array.isArray(result.header.menuLinks));
    assert.ok(Array.isArray(result.categories));
  });

  it('merges legacy partial site config with defaults', () => {
    const legacy = {
      header: {
        logoText: 'Custom Hub',
        // menuLinks omitted
      },
    };
    const result = normalizeSiteConfigData(legacy, mockDefaultSiteConfig);
    assert.equal(result.header.logoText, 'Custom Hub');
    assert.ok(Array.isArray(result.header.menuLinks));
    assert.ok(result.header.menuLinks.length > 0);
  });
});

describe('Admin settings normalizers safety', () => {
  it('normalizeFooterSettings safely handles undefined and empty objects', () => {
    const def = normalizeFooterSettings(undefined);
    assert.ok(Array.isArray(def.aboutLinks));
    assert.ok(Array.isArray(def.customerServiceLinks));
    assert.ok(Array.isArray(def.shoppingLinks));
    assert.ok(Array.isArray(def.policyLinks));

    const legacyEmpty = normalizeFooterSettings({});
    assert.ok(Array.isArray(legacyEmpty.aboutLinks));
    assert.ok(Array.isArray(legacyEmpty.customerServiceLinks));
    assert.ok(Array.isArray(legacyEmpty.shoppingLinks));
    assert.ok(Array.isArray(legacyEmpty.policyLinks));
    assert.doesNotThrow(() => {
      legacyEmpty.aboutLinks.map((l) => l.label);
      legacyEmpty.customerServiceLinks.map((l) => l.label);
      legacyEmpty.shoppingLinks.map((l) => l.label);
      legacyEmpty.policyLinks.map((l) => l.label);
    });
  });

  it('normalizeBannerSettings safely handles undefined', () => {
    const b = normalizeBannerSettings(undefined);
    assert.ok(b);
    assert.equal(typeof b.flashDeal?.overlayColor, 'string');
    assert.equal(typeof b.hero?.overlayColor, 'string');
  });

  it('normalizeSellerBadgeConfig safely handles undefined and empty objects', () => {
    const badgeCfg = normalizeSellerBadgeConfig(undefined);
    assert.ok(Array.isArray(badgeCfg.levels));
    assert.equal(badgeCfg.levels.length, 4);

    const legacyBadge = normalizeSellerBadgeConfig({});
    assert.ok(Array.isArray(legacyBadge.levels));
    assert.equal(legacyBadge.levels.length, 4);
    assert.doesNotThrow(() => {
      legacyBadge.levels.map((l) => l.name);
    });
  });

  it('sanitizeHeroSliderConfig and sanitizeDealsSliderConfig safely handle undefined and malformed items', () => {
    const hero = sanitizeHeroSliderConfig(undefined);
    assert.ok(Array.isArray(hero.slides));
    assert.doesNotThrow(() => {
      hero.slides.map((s) => s.id);
    });

    const deals = sanitizeDealsSliderConfig({ deals: 'not-array' } as unknown as unknown);
    assert.ok(Array.isArray(deals.deals));
    assert.doesNotThrow(() => {
      deals.deals.map((d) => d.id);
    });
  });

  it('sanitizePaymentPublicConfig and sanitizeSponsoredSettings safely handle undefined', () => {
    const payment = sanitizePaymentPublicConfig(undefined);
    assert.ok(payment);
    const sponsored = sanitizeSponsoredSettings(undefined);
    assert.ok(sponsored);
    assert.equal(typeof sponsored.fees.days7, 'number');
    assert.equal(typeof sponsored.accounts.easypaisa.enabled, 'boolean');
  });
});

describe('Admin Component SSR Rendering Safety', () => {
  it('renders CitySettingsCard without crashing when cities prop is undefined', () => {
    const html = renderToStaticMarkup(
      React.createElement(CitySettingsCard, {
        cities: undefined,
        onSaveCities: async () => {},
        showToast: () => {},
      })
    );
    assert.ok(html.includes('Nearby Sellers — Suggested Cities'));
    assert.ok(html.includes('No items yet'));
  });

  it('renders CitySettingsCard with "No items yet" when cities list is empty', () => {
    const html = renderToStaticMarkup(
      React.createElement(CitySettingsCard, {
        cities: [],
        onSaveCities: async () => {},
        showToast: () => {},
      })
    );
    assert.ok(html.includes('No items yet'));
  });

  it('renders CitySettingsCard with city tags when cities are provided', () => {
    const html = renderToStaticMarkup(
      React.createElement(CitySettingsCard, {
        cities: ['Karachi', 'Lahore', 'Islamabad'],
        onSaveCities: async () => {},
        showToast: () => {},
      })
    );
    assert.ok(html.includes('Karachi'));
    assert.ok(html.includes('Lahore'));
    assert.ok(html.includes('Islamabad'));
    assert.ok(!html.includes('No items yet'));
  });
});
