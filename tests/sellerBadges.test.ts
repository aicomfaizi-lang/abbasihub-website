import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SELLER_BADGE_CONFIG,
  buildSellerWhatsAppUrl,
  computeSellerMetricsFromRecords,
  evaluateSellerBadgeLevel,
  getSellerBadgeProgress,
  normalizeSellerBadgeConfig,
  resolveEffectiveSellerBadge,
  sortProductsWithPremiumFirst,
} from '../src/lib/sellerBadges.ts';
import type { Product, SellerBadgeConfig } from '../src/types/marketplace.ts';

describe('SELLER BADGE SYSTEM (4 LEVELS)', () => {
  it('defaults existing sellers with no stats to Level 1 New Seller with no chat or WhatsApp', () => {
    const info = resolveEffectiveSellerBadge(
      { sellerId: 'S-1', storeName: 'Starter Store', totalSales: 0, rating: 0, reviewCount: 0 },
      DEFAULT_SELLER_BADGE_CONFIG,
    );
    assert.equal(info.level, 1);
    assert.equal(info.levelConfig.name, 'New Seller');
    assert.equal(info.canChat, false);
    assert.equal(info.canShowWhatsApp, false);
    assert.equal(info.whatsappAllowedByBadge, false);
  });

  it('promotes sellers automatically across Levels 1, 2, 3, and 4 based on orders, rating, and cancel rate', () => {
    // Level 2: 3 completed orders, rating 4.0+
    assert.equal(
      evaluateSellerBadgeLevel({ completedOrders: 3, avgRating: 4.0, reviewCount: 3, cancelRate: 25 }),
      2,
    );
    // Level 3: 5 completed orders, rating 4.5+, cancel rate under 10%
    assert.equal(
      evaluateSellerBadgeLevel({ completedOrders: 5, avgRating: 4.5, reviewCount: 5, cancelRate: 9.9 }),
      3,
    );
    // Cancel rate at exactly 10% must NOT qualify for Level 3
    assert.equal(
      evaluateSellerBadgeLevel({ completedOrders: 5, avgRating: 4.6, reviewCount: 5, cancelRate: 10 }),
      2,
    );
    // Level 4: 25 completed orders, rating 4.7+, cancel rate under 10%
    assert.equal(
      evaluateSellerBadgeLevel({ completedOrders: 25, avgRating: 4.7, reviewCount: 25, cancelRate: 4 }),
      4,
    );
  });

  it('downgrades automatically when rating drops below requirement unless admin assigned manually', () => {
    const autoDropped = resolveEffectiveSellerBadge(
      { sellerId: 'S-2', badgeLevel: 3, badgeStats: { completedOrders: 10, cancelledOrders: 0, totalOrders: 10, avgRating: 4.2, reviewCount: 5, cancelRate: 0, updatedAt: '' } },
      DEFAULT_SELLER_BADGE_CONFIG,
      [{ rating: 4.0 }, { rating: 4.1 }],
    );
    assert.equal(autoDropped.level, 2);
    assert.equal(autoDropped.isManualOverride, false);

    const manualProtected = resolveEffectiveSellerBadge(
      {
        sellerId: 'S-2',
        badgeLevel: 3,
        badgeOverrideLevel: 3,
        whatsappNumber: '+923001234567',
        showWhatsappToBuyers: true,
      },
      DEFAULT_SELLER_BADGE_CONFIG,
      [{ rating: 2.0 }],
    );
    assert.equal(manualProtected.level, 3);
    assert.equal(manualProtected.isManualOverride, true);
    assert.equal(manualProtected.canShowWhatsApp, true);
  });

  it('gates WhatsApp on both badge level AND seller toggle AND valid phone number', () => {
    const baseSeller = {
      sellerId: 'S-3',
      whatsappNumber: '03001234567',
      badgeStats: { completedOrders: 6, cancelledOrders: 0, totalOrders: 6, avgRating: 4.8, reviewCount: 6, cancelRate: 0, updatedAt: '' },
    };

    assert.equal(
      resolveEffectiveSellerBadge({ ...baseSeller, showWhatsappToBuyers: false }, DEFAULT_SELLER_BADGE_CONFIG).canShowWhatsApp,
      false,
    );
    assert.equal(
      resolveEffectiveSellerBadge({ ...baseSeller, showWhatsappToBuyers: true }, DEFAULT_SELLER_BADGE_CONFIG).canShowWhatsApp,
      true,
    );
    assert.equal(
      resolveEffectiveSellerBadge({ ...baseSeller, whatsappNumber: '', showWhatsappToBuyers: true }, DEFAULT_SELLER_BADGE_CONFIG).canShowWhatsApp,
      false,
    );

    const customCfg: SellerBadgeConfig = normalizeSellerBadgeConfig({
      ...DEFAULT_SELLER_BADGE_CONFIG,
      whatsappStartLevel: 4,
    });
    assert.equal(
      resolveEffectiveSellerBadge({ ...baseSeller, showWhatsappToBuyers: true }, customCfg).canShowWhatsApp,
      false,
    );
  });

  it('computes accurate metrics, progress summary text, and wa.me URL with product name & price', () => {
    const metrics = computeSellerMetricsFromRecords(
      [
        { fulfillmentStatus: 'delivered' },
        { fulfillmentStatus: 'delivered' },
        { fulfillmentStatus: 'delivered' },
        { fulfillmentStatus: 'cancelled' },
      ],
      [{ rating: 4 }, { rating: 5 }, { rating: 4 }],
    );
    assert.equal(metrics.completedOrders, 3);
    assert.equal(metrics.cancelledOrders, 1);
    assert.equal(metrics.cancelRate, 25);

    const progress = getSellerBadgeProgress(
      { ...metrics, avgRating: 4.3, cancelRate: 0 },
      2,
      DEFAULT_SELLER_BADGE_CONFIG,
    );
    assert.equal(progress.summaryText.includes('3/5 orders completed'), true);
    assert.equal(progress.summaryText.includes('Rating 4.3/4.5'), true);
    assert.equal(progress.nextBenefitText.includes('WhatsApp'), true);

    const url = buildSellerWhatsAppUrl({
      phone: '03001234567',
      productTitle: 'Wireless Earbuds',
      formattedPrice: 'Rs 3,500',
      websiteName: 'ABBASIHUB',
    });
    assert.equal(url.startsWith('https://wa.me/923001234567?text='), true);
    assert.equal(decodeURIComponent(url).includes('Hello, I want this product'), true);
    assert.equal(decodeURIComponent(url).includes('Wireless Earbuds'), true);
    assert.equal(decodeURIComponent(url).includes('Rs 3,500'), true);
  });

  it('places Level 4 Premium Seller products first while keeping relative order', () => {
    const items = [
      { id: 'P1', sellerId: 'S1' },
      { id: 'P2', sellerId: 'S4' },
      { id: 'P3', sellerId: 'S2' },
      { id: 'P4', sellerId: 'S4B' },
    ] as Product[];
    const sorted = sortProductsWithPremiumFirst(items, (sid) =>
      sid.startsWith('S4') ? 4 : 1,
    );
    assert.deepEqual(sorted.map((p) => p.id), ['P2', 'P4', 'P1', 'P3']);
  });
});
