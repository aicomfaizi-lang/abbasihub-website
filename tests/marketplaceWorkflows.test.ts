import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  BUYER_BOTTOM_NAV_IDS,
  BUYER_MODE_VIEWS,
  SELLER_BOTTOM_NAV_IDS,
  clearSavedActiveMode,
  getDefaultViewForRole,
  getRoleGuardRedirect,
  getSavedActiveMode,
  pathToView,
  resolveBottomNavRole,
  resolvePrimaryRole,
  resolveSellerVisibility,
  resolveUserRoles,
  saveActiveModePreference,
  viewToPath,
} from '../src/lib/roleRouting.ts';
import {
  ADMIN_ROLE_LABELS,
  ALL_ADMIN_MENUS,
  hasMenuAccess,
  ROLE_DEFAULT_PERMISSIONS,
} from '../src/lib/adminPermissions.ts';
import {
  getEffectiveOrderStatus,
  getOrderStageIndex,
  getOrderStatusLabel,
  getOrderTimelineSteps,
  isWithinSevenDays,
  ORDER_TIMELINE_STEPS,
} from '../src/lib/orderTracking.ts';
import {
  getMainProductImage,
  getProductImages,
  MAX_PRODUCT_IMAGES,
  validateProductImageList,
} from '../src/lib/productImages.ts';
import {
  getBuyerHeldBalance,
  getBuyerWalletBalance,
  getSellerHeldBalance,
  getSellerWalletBalance,
} from '../src/lib/walletBalances.ts';
import {
  getCheckoutPaymentOptions,
  getDefaultCountryPaymentMethods,
  resolveCountryPaymentMap,
} from '../src/lib/paymentConfig.ts';
import {
  getConfiguredManualMethods,
  getEffectivePaymentStatus,
  getOrderPaymentStatusBadge,
  validateManualDepositAmount,
  validateManualWithdrawalAmount,
} from '../src/lib/manualPayments.ts';
import {
  convertFromPKR,
  convertToPKR,
  formatAdminDualAmount,
  formatMoney,
} from '../src/lib/currency.ts';
import {
  buildSalesChartSeries,
  computeAccountHealth,
  computeTopSellingProducts,
  filterOrdersByRange,
  getDateRangeBounds,
} from '../src/pages/seller/sellerUtils.ts';
import {
  clampCommissionRate,
  computeInitialPaymentState,
  computeSellerSubOrderFinancials,
  computeServerShipping,
  evaluateServerCoupon,
  isValidSellerPayoutAmount,
  normalizeTxLockId,
  ORDER_STATUS_TRANSITIONS,
  PAYOUT_TRANSITIONS,
  resolveCommissionRate,
  SELLER_FULFILLMENT_TRANSITIONS,
  canTransitionStatus,
} from '../functions/src/financialMath.ts';
import {
  DEMO_ORDERS,
  DEMO_PRODUCTS,
  DEMO_REVIEWS,
  DEMO_SELLERS,
  isDemoOrderRecord,
} from '../src/data/demoCatalog.ts';
import {
  isDemoCartItem,
  mergeCatalogProducts,
  mergeCatalogReviews,
  mergeCatalogSellers,
  mergeDisplayOrders,
  mergeDisplaySellerOrders,
} from '../src/lib/demoModeHelpers.ts';
import {
  FBA_DISABLED_MESSAGE,
  getFulfillmentBadgeMeta,
  getFulfillmentWalletPolicy,
  resolveEffectiveFulfillmentMode,
} from '../src/lib/fulfillment.ts';
import {
  DEFAULT_FOOTER_SETTINGS,
  normalizeFooterSettings,
  resolveFooterLinkAction,
  sanitizeFooterHref,
} from '../src/lib/footerSettings.ts';
import {
  sanitizeFooterRichHtml,
  stripHtmlToPlainText,
} from '../src/lib/richTextHtml.ts';
import {
  buildBannerOverlayBackground,
  clampOpacityPercent,
  DEFAULT_BANNER_SETTINGS,
  hexToRgba,
  normalizeBannerSettings,
  sanitizeHexColor,
} from '../src/lib/bannerSettings.ts';
import type { MarketplaceOrder, Product, ProductReview, SellerOrder, SellerStore } from '../src/types/marketplace.ts';

describe('PHASE 5: BUYER ROLE WORKFLOWS', () => {
  it('routes registration/login as strictly buyer by default, allows /admin login page, and guards /seller', () => {
    const roles = resolveUserRoles({
      profileRole: 'buyer',
      isSeller: false,
      sellerStatus: 'none',
    });
    assert.deepEqual(roles, ['buyer']);
    assert.equal(resolvePrimaryRole({ profileRole: 'buyer' }), 'buyer');
    assert.equal(getDefaultViewForRole('buyer', 'buyer'), 'home');

    const adminRedirect = getRoleGuardRedirect('admin-dashboard', roles, true);
    assert.equal(adminRedirect, null);
    assert.equal(pathToView('/admin'), 'admin-dashboard');

    const sellerRedirect = getRoleGuardRedirect('seller-dashboard', roles, true);
    assert.equal(sellerRedirect?.redirectTo, 'home');

    assert.equal(pathToView('/product'), 'product');
    assert.equal(pathToView('/wallet'), 'account');
    assert.equal(viewToPath('checkout'), '/checkout');
  });

  it('resolves product multi-image galleries cleanly with max 6 unique images', () => {
    const product: Pick<Product, 'images' | 'imageUrl'> = {
      imageUrl: 'https://cdn.example.com/main.jpg',
      images: [
        'https://cdn.example.com/a.jpg',
        'https://cdn.example.com/main.jpg',
        'https://cdn.example.com/b.jpg',
        'https://cdn.example.com/c.jpg',
        'https://cdn.example.com/d.jpg',
        'https://cdn.example.com/e.jpg',
        'https://cdn.example.com/f.jpg',
      ],
    };
    const imgs = getProductImages(product);
    assert.equal(imgs.length, MAX_PRODUCT_IMAGES);
    assert.equal(imgs[0], 'https://cdn.example.com/a.jpg');
    assert.equal(getMainProductImage(product), 'https://cdn.example.com/a.jpg');

    const withUnlistedMain = getProductImages({
      imageUrl: 'https://cdn.example.com/cover.jpg',
      images: ['https://cdn.example.com/a.jpg', 'https://cdn.example.com/b.jpg'],
    });
    assert.equal(withUnlistedMain[0], 'https://cdn.example.com/cover.jpg');
  });

  it('computes multi-vendor checkout shipping, coupons, currency conversion, and country payments', () => {
    const shipping = computeServerShipping({
      city: 'Islamabad',
      country: 'Pakistan',
      freeShippingThreshold: 10000,
      defaultDeliveryCharge: 250,
      sellerGroups: [
        { sellerId: 's1', subtotal: 3000, maxItemShippingFee: 180 },
        { sellerId: 's2', subtotal: 2500, maxItemShippingFee: 200 },
      ],
      shippingZones: [],
    });
    assert.equal(shipping.totalShipping, 380);
    assert.deepEqual(shipping.perSellerShipping, { s1: 180, s2: 200 });

    const coupon = evaluateServerCoupon({
      subtotal: 5500,
      coupon: {
        code: 'SAVE10',
        active: true,
        type: 'percentage',
        value: 10,
        minOrderAmount: 2000,
        maxDiscount: 400,
      },
    });
    assert.equal(coupon.eligible, true);
    assert.equal(coupon.discountAmount, 400);

    // PKR <-> USD canonical conversion checks
    const usdDisplay = convertFromPKR(2780, 'USD');
    assert.equal(usdDisplay, 10);
    assert.equal(convertToPKR(10, 'USD'), 2780);
    assert.match(formatMoney(2780, 'PKR'), /2,780/);

    // Payment method defaults for PK vs International
    const pkMethods = getDefaultCountryPaymentMethods('PK');
    assert.equal(pkMethods.cod, true);
    assert.equal(pkMethods.jazzcash, true);
    assert.equal(pkMethods.buyer_wallet, true);

    const usMethods = resolveCountryPaymentMap('US');
    assert.equal(usMethods.cod, false);
    assert.equal(usMethods.card, true);

    const pkOptions = getCheckoutPaymentOptions('PK');
    assert.ok(pkOptions.some((o) => o.id === 'cod' && o.enabled));
  });

  it('never marks manual or card checkout orders paid before verification', () => {
    assert.equal(computeInitialPaymentState('cod').paymentStatus, 'cod_pending');
    assert.equal(computeInitialPaymentState('jazzcash').paymentStatus, 'payment_pending');
    assert.equal(computeInitialPaymentState('easypaisa').paymentApprovedByAdmin, false);
    assert.equal(computeInitialPaymentState('buyer_wallet').paymentStatus, 'paid');
  });

  it('tracks multi-seller order status and 7-day easy return eligibility accurately', () => {
    const order = {
      id: 'ORD-100',
      orderStatus: 'placed',
    } as MarketplaceOrder;
    const subOrders = [
      { id: 'SO-1', orderId: 'ORD-100', fulfillmentStatus: 'confirmed' },
      { id: 'SO-2', orderId: 'ORD-100', fulfillmentStatus: 'shipped' },
    ] as SellerOrder[];

    const effective = getEffectiveOrderStatus(order, subOrders);
    assert.equal(effective, 'shipped');
    assert.equal(getOrderStatusLabel(effective), 'Shipped');
    assert.equal(getOrderStageIndex(effective), 3);
    assert.equal(ORDER_TIMELINE_STEPS.length, 5);
    assert.deepEqual(
      ORDER_TIMELINE_STEPS.map((s) => s.label),
      ['Placed', 'Confirmed', 'Packed', 'Shipped', 'Delivered'],
    );
    assert.equal(getOrderStageIndex('delivered'), 4);
    // Out for Delivery is shown ONLY when tracking explicitly reports it
    assert.equal(getOrderTimelineSteps('shipped').length, 5);
    assert.equal(getOrderTimelineSteps('out_for_delivery').length, 6);
    assert.equal(getOrderStageIndex('delivered', getOrderTimelineSteps('out_for_delivery')), 5);

    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();
    assert.equal(isWithinSevenDays(twoDaysAgo), true);
    assert.equal(isWithinSevenDays(tenDaysAgo), false);
  });

  it('isolates Buyer Wallet balances and validates deposit amounts', () => {
    const dualUser = {
      buyerWalletBalance: 4200,
      heldBalance: 300,
      sellerWalletBalance: 19500,
      sellerHeldBalance: 1200,
    };
    assert.equal(getBuyerWalletBalance(dualUser), 4200);
    assert.equal(getBuyerHeldBalance(dualUser), 300);
    assert.equal(getSellerWalletBalance(dualUser), 19500);
    assert.equal(getSellerHeldBalance(dualUser), 1200);

    assert.equal(validateManualDepositAmount(500).valid, true);
    assert.equal(validateManualDepositAmount(0).errorCode, 'min');
    assert.equal(validateManualDepositAmount(200000).errorCode, 'max');
  });
});

describe('PHASE 5: SELLER ROLE WORKFLOWS', () => {
  it('hides seller dashboard for pending sellers and grants strict single seller role upon admin approval', () => {
    const pendingVis = resolveSellerVisibility({
      isSeller: false,
      sellerStatus: 'pending',
      pendingSeller: true,
    });
    assert.equal(pendingVis.isSellerApproved, false);
    assert.equal(pendingVis.sellerStatus, 'pending');

    const approvedRoles = resolveUserRoles({
      isSeller: true,
      sellerStatus: 'approved',
      profileRole: 'seller',
    });
    assert.deepEqual(approvedRoles, ['buyer', 'seller']);
    assert.equal(getRoleGuardRedirect('seller-dashboard', approvedRoles, true, true, 'approved'), null);
    assert.equal(
      getDefaultViewForRole(resolvePrimaryRole({ isSeller: true, sellerStatus: 'approved' })),
      'seller-dashboard',
    );
    assert.equal(getDefaultViewForRole('buyer'), 'home');
  });

  it('validates product creation/editing image payloads and counts', () => {
    assert.equal(validateProductImageList([]).valid, false);
    assert.equal(
      validateProductImageList(['ftp://bad.example.com/1.jpg']).valid,
      false,
    );
    const validRes = validateProductImageList([
      'https://cdn.example.com/p1.jpg',
      'https://cdn.example.com/p2.jpg',
    ]);
    assert.equal(validRes.valid, true);
    assert.equal(validRes.cleaned.length, 2);
  });

  it('enforces valid seller order fulfillment state transitions', () => {
    assert.equal(canTransitionStatus(SELLER_FULFILLMENT_TRANSITIONS, 'pending', 'confirmed'), true);
    assert.equal(canTransitionStatus(SELLER_FULFILLMENT_TRANSITIONS, 'pending', 'packed'), false);
    assert.equal(canTransitionStatus(SELLER_FULFILLMENT_TRANSITIONS, 'pending', 'shipped'), false);
    assert.equal(canTransitionStatus(SELLER_FULFILLMENT_TRANSITIONS, 'confirmed', 'packed'), true);
    assert.equal(canTransitionStatus(SELLER_FULFILLMENT_TRANSITIONS, 'confirmed', 'shipped'), false);
    assert.equal(canTransitionStatus(SELLER_FULFILLMENT_TRANSITIONS, 'packed', 'shipped'), true);
    assert.equal(canTransitionStatus(SELLER_FULFILLMENT_TRANSITIONS, 'packed', 'out_for_delivery'), false);
    assert.equal(canTransitionStatus(SELLER_FULFILLMENT_TRANSITIONS, 'packed', 'delivered'), false);
    assert.equal(canTransitionStatus(SELLER_FULFILLMENT_TRANSITIONS, 'shipped', 'out_for_delivery'), false);
    assert.equal(canTransitionStatus(SELLER_FULFILLMENT_TRANSITIONS, 'shipped', 'delivered'), false);
    assert.equal(canTransitionStatus(SELLER_FULFILLMENT_TRANSITIONS, 'delivered', 'pending'), false);
    assert.equal(canTransitionStatus(SELLER_FULFILLMENT_TRANSITIONS, 'cancelled', 'shipped'), false);
  });

  it('computes seller commissions, payouts, sales chart series, and account health metrics', () => {
    const fin = computeSellerSubOrderFinancials({
      items: [{ price: 5000, quantity: 2 }],
      sellerCommissionRate: 12,
    });
    assert.equal(fin.subtotal, 10000);
    assert.equal(fin.commissionAmount, 1200);
    assert.equal(fin.sellerNetAmount, 8800);

    assert.equal(isValidSellerPayoutAmount(5000, 8800), true);
    assert.equal(isValidSellerPayoutAmount(12000, 8800), false);
    assert.equal(validateManualWithdrawalAmount(12000, 9050).errorCode, 'insufficient');

    assert.equal(canTransitionStatus(PAYOUT_TRANSITIONS, 'pending', 'approved'), true);
    assert.equal(canTransitionStatus(PAYOUT_TRANSITIONS, 'approved', 'paid'), true);
    assert.equal(canTransitionStatus(PAYOUT_TRANSITIONS, 'paid', 'rejected'), false);

    const nowIso = new Date().toISOString();
    const sampleOrders: SellerOrder[] = [
      {
        id: 'SO-A',
        orderId: 'ORD-A',
        buyerId: 'b1',
        buyerName: 'Ali',
        sellerId: 's1',
        sellerOwnerId: 'u1',
        sellerName: 'Store 1',
        items: [{ productId: 'p1', title: 'Earbuds', price: 2000, quantity: 2, sellerId: 's1', sellerName: 'Store 1', sellerOwnerId: 'u1' }],
        subtotal: 4000,
        shippingFee: 200,
        commissionRate: 10,
        commissionAmount: 400,
        sellerNetAmount: 3800,
        fulfillmentStatus: 'delivered',
        paymentMethod: 'cod',
        paymentStatus: 'paid',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ];
    const bounds = getDateRangeBounds('last_7_days');
    const ranged = filterOrdersByRange(sampleOrders, bounds);
    assert.equal(ranged.length, 1);

    const series = buildSalesChartSeries(ranged, bounds);
    assert.ok(series.length >= 7);
    assert.equal(series.reduce((sum, pt) => sum + pt.sales, 0), 4000);

    const topProducts = computeTopSellingProducts(sampleOrders, []);
    assert.equal(topProducts[0]?.productId, 'p1');
    assert.equal(topProducts[0]?.unitsSold, 2);

    const health = computeAccountHealth(sampleOrders, [], null);
    assert.equal(health.score, 100);
    assert.equal(health.statusLabel, 'Healthy');
  });
});

describe('PHASE 5: ADMIN & SUPER ADMIN RBAC WORKFLOWS', () => {
  it('enforces order & refund transitions and manual payment config validation', () => {
    assert.equal(canTransitionStatus(ORDER_STATUS_TRANSITIONS, 'placed', 'confirmed'), true);
    assert.equal(canTransitionStatus(ORDER_STATUS_TRANSITIONS, 'delivered', 'refund_requested'), true);
    assert.equal(canTransitionStatus(ORDER_STATUS_TRANSITIONS, 'refund_requested', 'refunded'), true);
    assert.equal(canTransitionStatus(ORDER_STATUS_TRANSITIONS, 'refunded', 'placed'), false);

    assert.equal(normalizeTxLockId('jazzcash', 'TID 9988/AB'), 'jazzcash_TID9988AB');
    assert.equal(getOrderPaymentStatusBadge('paid').label, 'Paid');
    assert.equal(getOrderPaymentStatusBadge('payment_rejected').label, 'Rejected');

    const manualMethods = getConfiguredManualMethods({
      countryMethods: {},
      jazzcash: { accountTitle: 'AbbasiHub', accountNumber: '03001234567', instructions: '' },
      easypaisa: { accountTitle: '', accountNumber: '', instructions: '' },
      bank: { bankName: 'Meezan', accountTitle: 'AbbasiHub', accountNumber: '', iban: 'PK00MEZN0001', instructions: '' },
      raastNote: '',
      stripePublishableKey: '',
      paypalEmail: '',
      paypalClientId: '',
    });
    assert.deepEqual(
      manualMethods.map((m) => m.id),
      ['jazzcash', 'bank'],
    );
    assert.match(formatAdminDualAmount(278, 'USD', 1), /User paid \$1\.00/);
  });

  it('enforces Super Admin vs delegated Admin RBAC roles and menu access across desktop & mobile nav', () => {
    assert.equal(Object.keys(ADMIN_ROLE_LABELS).length, 6);
    assert.ok(ALL_ADMIN_MENUS.includes('admins'));
    assert.ok(ALL_ADMIN_MENUS.includes('general-settings'));

    // Super Admin always has full access
    for (const menu of ALL_ADMIN_MENUS) {
      assert.equal(hasMenuAccess('super_admin', [], menu), true);
    }

    // Delegated Product Manager cannot access payments, general-settings, or admins
    assert.equal(hasMenuAccess('product_manager', undefined, 'products'), true);
    assert.equal(hasMenuAccess('product_manager', undefined, 'moderation'), true);
    assert.equal(hasMenuAccess('product_manager', undefined, 'payments'), false);
    assert.equal(hasMenuAccess('product_manager', undefined, 'general-settings'), false);
    assert.equal(hasMenuAccess('product_manager', undefined, 'admins'), false);

    // Custom permissions override defaults cleanly
    assert.equal(hasMenuAccess('order_manager', ['dashboard', 'orders'], 'orders'), true);
    assert.equal(hasMenuAccess('order_manager', ['dashboard', 'orders'], 'shipping'), false);

    // Null role is rejected everywhere
    assert.equal(hasMenuAccess(null, ['dashboard'], 'dashboard'), false);

    // Delegated admin document routes exclusively to admin-dashboard (never buyer home/wallet)
    const delegatedAdminRoles = resolveUserRoles({ isAdminDoc: true });
    assert.deepEqual(delegatedAdminRoles, ['super_admin']);
    assert.equal(getRoleGuardRedirect('account', delegatedAdminRoles, true)?.redirectTo, 'admin-dashboard');
    assert.equal(getRoleGuardRedirect('admin-dashboard', delegatedAdminRoles, true), null);

    // Default permissions sanity: no delegated role has 'admins' or 'general-settings'
    for (const role of ['operations_admin', 'product_manager', 'order_manager', 'finance_manager', 'support_manager'] as const) {
      assert.equal(ROLE_DEFAULT_PERMISSIONS[role].includes('admins'), false);
      assert.equal(ROLE_DEFAULT_PERMISSIONS[role].includes('general-settings'), false);
    }

    // Financial controls clamping
    assert.equal(clampCommissionRate(25), 25);
    assert.equal(resolveCommissionRate({ sellerRate: 5, categoryRate: 8, defaultRate: 10 }), 5);
  });
});

describe('DEMO MODE SYSTEM WORKFLOWS', () => {
  it('provides 3 demo sellers, 20 demo products, and zero fake reviews or ratings', () => {
    assert.equal(DEMO_SELLERS.length, 3);
    assert.deepEqual(
      DEMO_SELLERS.map((s) => s.storeName),
      ['Karachi Store', 'Lahore Mart', 'Islamabad Shop'],
    );
    for (const s of DEMO_SELLERS) {
      assert.equal(s.status, 'approved');
      assert.equal(s.isSample, true);
    }

    assert.equal(DEMO_PRODUCTS.length, 20);
    const demoSellerIds = new Set(DEMO_SELLERS.map((s) => s.sellerId));
    for (const p of DEMO_PRODUCTS) {
      assert.equal(p.status, 'active');
      assert.equal(p.moderationStatus, 'approved');
      assert.equal(p.isSample, true);
      assert.ok(demoSellerIds.has(p.sellerId), `Demo product ${p.id} belongs to unknown seller ${p.sellerId}`);
      assert.ok(p.price > 0 && p.stock > 0);
    }

    assert.equal(DEMO_REVIEWS.length, 0);
    for (const s of DEMO_SELLERS) {
      assert.equal(s.rating, 0);
      assert.equal(s.reviewCount, 0);
    }
    for (const p of DEMO_PRODUCTS) {
      assert.equal(p.rating, 0);
      assert.equal(p.reviewCount, 0);
    }

    assert.ok(DEMO_ORDERS.length >= 1);
    for (const o of DEMO_ORDERS) {
      assert.equal(isDemoOrderRecord(o), true);
    }
  });

  it('strictly isolates real records when Demo Mode is OFF and merges cleanly without mutating real records when ON', () => {
    const akbarMart: SellerStore = {
      sellerId: 'seller-akbar-mart',
      ownerId: 'uid-akbar',
      storeName: 'Akbar Mart',
      ownerEmail: 'akbar@example.com',
      phone: '03001112233',
      city: 'Lahore',
      description: 'Real store',
      category: 'Electronics',
      status: 'approved',
      commissionRate: 10,
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const akbarProduct: Product = {
      id: 'prod-akbar-1',
      title: 'Akbar Original Charger',
      description: 'Genuine product',
      categoryId: 'electronics',
      categoryName: 'Electronics',
      price: 1999,
      stock: 15,
      sellerId: akbarMart.sellerId,
      sellerName: akbarMart.storeName,
      ownerId: akbarMart.ownerId,
      imageUrl: 'https://cdn.example.com/charger.jpg',
      status: 'active',
      moderationStatus: 'approved',
      rating: 5,
      reviewCount: 1,
      createdAt: '2026-01-02T00:00:00.000Z',
    };
    const realReview: ProductReview = {
      id: 'rev-akbar-1',
      productId: akbarProduct.id,
      userId: 'buyer-1',
      userName: 'Hamza',
      rating: 5,
      comment: 'Authentic product!',
      createdAt: '2026-01-03T00:00:00.000Z',
    };
    const realOrder = {
      id: 'ORD-REAL-1',
      buyerId: 'buyer-1',
      buyerName: 'Hamza',
      totalAmount: 1999,
      orderStatus: 'delivered',
      createdAt: '2026-01-04T00:00:00.000Z',
    } as MarketplaceOrder;

    // Demo Mode OFF -> strictly real records only (even if stale demo entries happened to be passed in real array)
    const sellersOff = mergeCatalogSellers([akbarMart, DEMO_SELLERS[0]], DEMO_SELLERS, false);
    assert.deepEqual(sellersOff.map((s) => s.storeName), ['Akbar Mart']);

    const productsOff = mergeCatalogProducts([akbarProduct, DEMO_PRODUCTS[0]], DEMO_PRODUCTS, false);
    assert.deepEqual(productsOff.map((p) => p.id), ['prod-akbar-1']);

    const reviewsOff = mergeCatalogReviews(
      [realReview, { ...realReview, id: 'demo-rev-01-1', isDemo: true }],
      DEMO_REVIEWS,
      false,
    );
    assert.deepEqual(reviewsOff.map((r) => r.id), ['rev-akbar-1']);

    const ordersOff = mergeDisplayOrders([realOrder, DEMO_ORDERS[0]], DEMO_ORDERS, [], false);
    assert.deepEqual(ordersOff.map((o) => o.id), ['ORD-REAL-1']);

    const sellerOrdersOff = mergeDisplaySellerOrders([], undefined, false);
    assert.equal(sellerOrdersOff.length, 0);

    // Demo Mode ON -> real + demo together, without losing or duplicating real items, and NEVER fake reviews
    const sellersOn = mergeCatalogSellers([akbarMart], DEMO_SELLERS, true);
    assert.equal(sellersOn.length, 4);
    assert.equal(sellersOn[0].storeName, 'Akbar Mart');

    const productsOn = mergeCatalogProducts([akbarProduct], DEMO_PRODUCTS, true);
    assert.equal(productsOn.length, 21);
    assert.equal(productsOn[0].id, 'prod-akbar-1');

    const fakeDemoReview: ProductReview = {
      id: 'demo-rev-01-1',
      productId: DEMO_PRODUCTS[0].id,
      userId: 'demo-buyer-1',
      userName: 'Fake Reviewer',
      rating: 5,
      comment: 'Fake!',
      isDemo: true,
      createdAt: '2026-12-01T00:00:00.000Z',
    };
    const reviewsOn = mergeCatalogReviews([realReview, fakeDemoReview], [fakeDemoReview], true, DEMO_PRODUCTS[0].id);
    assert.equal(reviewsOn.length, 0);
    const realReviewsOn = mergeCatalogReviews([realReview, fakeDemoReview], [fakeDemoReview], true, akbarProduct.id);
    assert.deepEqual(realReviewsOn.map((r) => r.id), ['rev-akbar-1']);

    const ordersOn = mergeDisplayOrders([realOrder], DEMO_ORDERS, [], true);
    assert.equal(ordersOn.length, 1 + DEMO_ORDERS.length);
    assert.ok(ordersOn.some((o) => o.id === 'ORD-REAL-1' && !o.isDemo));
    assert.ok(ordersOn.some((o) => o.id === DEMO_ORDERS[0].id && o.isDemo === true));

    // Demo cart detection prevents writing demo orders to real orders collection
    assert.equal(isDemoCartItem({ productId: DEMO_PRODUCTS[0].id, sellerId: DEMO_SELLERS[0].sellerId }), true);
    assert.equal(isDemoCartItem({ productId: akbarProduct.id, sellerId: akbarMart.sellerId }), false);
  });
});

describe('BUYER / SELLER MODE SWITCHER WORKFLOWS', () => {
  it('strictly blocks Seller Dashboard for logged-out users, buyers, and pending sellers', () => {
    // 1. Logged-out visitor -> redirected to login
    assert.equal(getRoleGuardRedirect('seller-dashboard', ['buyer'], false)?.redirectTo, 'login');

    // 2. Registered buyer without seller authorization -> blocked to home
    assert.equal(getRoleGuardRedirect('seller-dashboard', ['buyer'], true)?.redirectTo, 'home');

    // 3. Pending seller (submitted application, awaiting Admin approval) -> blocked to onboarding status
    assert.equal(
      getRoleGuardRedirect('seller-dashboard', ['seller'], true, false)?.redirectTo,
      'seller-onboarding',
    );
  });

  it('allows approved sellers to switch between Buyer Mode and Seller Mode without logging out', () => {
    const approvedSellerRoles = resolveUserRoles({
      isSeller: true,
      sellerStatus: 'approved',
      profileRole: 'seller',
    });
    assert.deepEqual(approvedSellerRoles, ['buyer', 'seller']);

    // Approved seller can open Seller Dashboard (/seller)
    assert.equal(
      getRoleGuardRedirect('seller-dashboard', approvedSellerRoles, true, true),
      null,
    );

    // Approved seller can access all Buyer Mode views without logging out
    for (const buyerView of BUYER_MODE_VIEWS) {
      assert.equal(
        getRoleGuardRedirect(buyerView, approvedSellerRoles, true, true),
        null,
        `Expected approved seller to access Buyer view "${buyerView}"`,
      );
    }

    // Default view honors selected active mode
    assert.equal(getDefaultViewForRole('seller', 'buyer'), 'home');
    assert.equal(getDefaultViewForRole('seller', 'seller'), 'seller-dashboard');
    assert.equal(getDefaultViewForRole('super_admin', 'buyer'), 'admin-dashboard');
  });

  it('persists and restores the last selected Buyer/Seller mode per user across refreshes', () => {
    const store = new Map<string, string>();
    const prevWindow = (globalThis as Record<string, unknown>).window;
    const prevStorage = (globalThis as Record<string, unknown>).localStorage;

    const mockStorage = {
      getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    };

    try {
      (globalThis as Record<string, unknown>).window = {};
      (globalThis as Record<string, unknown>).localStorage = mockStorage;

      saveActiveModePreference('buyer', 'seller-uid-1');
      assert.equal(getSavedActiveMode('seller-uid-1'), 'buyer');

      saveActiveModePreference('seller', 'seller-uid-1');
      assert.equal(getSavedActiveMode('seller-uid-1'), 'seller');

      clearSavedActiveMode();
      // Per-user preference remains intact while generic key is cleared
      assert.equal(getSavedActiveMode('seller-uid-1'), 'seller');
      assert.equal(getSavedActiveMode('other-uid'), null);
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = prevWindow;
      }
      if (prevStorage === undefined) {
        delete (globalThis as Record<string, unknown>).localStorage;
      } else {
        (globalThis as Record<string, unknown>).localStorage = prevStorage;
      }
    }
  });
});

describe('ROLE-BASED BOTTOM NAVIGATION WORKFLOWS', () => {
  it('defines exact 5 Buyer Mode and 5 Seller Mode bottom navigation items', () => {
    assert.deepEqual([...BUYER_BOTTOM_NAV_IDS], [
      'home',
      'categories',
      'wishlist',
      'cart',
      'account',
    ]);
    assert.deepEqual([...SELLER_BOTTOM_NAV_IDS], [
      'dashboard',
      'products',
      'add-product',
      'orders',
      'account',
    ]);
  });

  it('shows Buyer bottom nav in Buyer Mode, Seller bottom nav in Seller Mode, and hides bottom nav for Admin/Onboarding', () => {
    // Guest or standard buyer
    assert.equal(
      resolveBottomNavRole({
        isAdmin: false,
        view: 'home',
        activeMode: 'buyer',
        hasSellerRole: false,
      }),
      'buyer',
    );
    assert.equal(
      resolveBottomNavRole({
        isAdmin: false,
        view: 'account',
        activeMode: 'buyer',
        hasSellerRole: false,
      }),
      'buyer',
    );

    // Buyer cannot accidentally get Seller bottom nav even if activeMode were stale
    assert.equal(
      resolveBottomNavRole({
        isAdmin: false,
        view: 'cart',
        activeMode: 'seller',
        hasSellerRole: false,
      }),
      'buyer',
    );

    // Approved Seller switches Buyer <-> Seller mode seamlessly
    assert.equal(
      resolveBottomNavRole({
        isAdmin: false,
        view: 'home',
        activeMode: 'buyer',
        hasSellerRole: true,
      }),
      'buyer',
    );
    assert.equal(
      resolveBottomNavRole({
        isAdmin: false,
        view: 'seller-dashboard',
        activeMode: 'seller',
        hasSellerRole: true,
      }),
      'seller',
    );
    // Seller viewing storefront/settings while in Seller Mode keeps Seller bottom nav
    assert.equal(
      resolveBottomNavRole({
        isAdmin: false,
        view: 'seller-store',
        activeMode: 'seller',
        hasSellerRole: true,
      }),
      'seller',
    );

    // Super Admin & Admin route & Seller onboarding never render Buyer/Seller bottom nav
    assert.equal(
      resolveBottomNavRole({
        isAdmin: true,
        view: 'admin-dashboard',
        activeMode: 'buyer',
        hasSellerRole: false,
      }),
      'none',
    );
    assert.equal(
      resolveBottomNavRole({
        isAdmin: false,
        view: 'admin-dashboard',
        activeMode: 'buyer',
        hasSellerRole: true,
      }),
      'none',
    );
    assert.equal(
      resolveBottomNavRole({
        isAdmin: false,
        view: 'seller-onboarding',
        activeMode: 'buyer',
        hasSellerRole: false,
      }),
      'none',
    );
  });
});

describe('COD PAYMENT STATUS & NET EARNING RELEASE WORKFLOWS', () => {
  it('shows COD Pending from Placed through Shipped, then COD Received / Paid once Delivered or Seller marks Paid', () => {
    // 1. Placed -> Confirmed -> Packed -> Shipped stays COD Pending
    const preDeliveryStages: Array<MarketplaceOrder['orderStatus']> = [
      'pending',
      'placed',
      'confirmed',
      'packed',
      'shipped',
    ];
    for (const stage of preDeliveryStages) {
      const order = {
        paymentMethod: 'cod',
        paymentStatus: 'cod_pending',
        orderStatus: stage,
      };
      const eff = getEffectivePaymentStatus(order, [
        {
          paymentMethod: 'cod',
          paymentStatus: 'cod_pending',
          fulfillmentStatus: stage,
        },
      ]);
      assert.equal(eff, 'cod_pending', `Expected cod_pending at stage ${stage}`);
      assert.equal(getOrderPaymentStatusBadge(eff, 'cod').label, 'COD Pending');
    }

    // 2. Buyer clicks "Order Received" -> Delivered => COD Received / Paid
    const deliveredStatus = getEffectivePaymentStatus(
      {
        paymentMethod: 'cod',
        paymentStatus: 'cod_pending',
        orderStatus: 'delivered',
      },
      [
        {
          paymentMethod: 'cod',
          paymentStatus: 'paid',
          fulfillmentStatus: 'delivered',
        },
      ],
    );
    assert.equal(deliveredStatus, 'paid');
    assert.equal(getOrderPaymentStatusBadge(deliveredStatus, 'cod').label, 'COD Received / Paid');
    assert.equal(getOrderPaymentStatusBadge('paid', 'buyer_wallet').label, 'Paid');

    // 3. Parent order still says pending, but all non-cancelled sub-orders are Delivered
    const derivedFromSubs = getEffectivePaymentStatus(
      {
        paymentMethod: 'cod',
        paymentStatus: 'cod_pending',
        orderStatus: 'pending',
      },
      [
        { paymentMethod: 'cod', fulfillmentStatus: 'delivered' },
        { paymentMethod: 'cod', fulfillmentStatus: 'cancelled' },
      ],
    );
    assert.equal(derivedFromSubs, 'paid');
    assert.equal(getOrderPaymentStatusBadge(derivedFromSubs, 'cod').label, 'COD Received / Paid');

    // 4. Seller clicks "Mark Payment Received" while Shipped => Paid immediately
    const sellerMarkedPaid = getEffectivePaymentStatus(
      {
        paymentMethod: 'cod',
        paymentStatus: 'cod_pending',
        orderStatus: 'shipped',
      },
      [
        {
          paymentMethod: 'cod',
          paymentStatus: 'paid',
          fulfillmentStatus: 'shipped',
        },
      ],
    );
    assert.equal(sellerMarkedPaid, 'paid');
    assert.equal(getOrderPaymentStatusBadge(sellerMarkedPaid, 'cod').label, 'COD Received / Paid');

    // 5. Seller Net Amount after commission matches wallet release calculation
    const financials = computeSellerSubOrderFinancials({
      items: [{ price: 2500, quantity: 2 }],
      sellerCommissionRate: 10,
    });
    assert.equal(financials.subtotal, 5000);
    assert.equal(financials.commissionAmount, 500);
    assert.equal(financials.sellerNetAmount, 4500);

    // 6. Multi-seller order stays COD Pending if one sub-order is still Shipped and unpaid
    const partialMultiSeller = getEffectivePaymentStatus(
      {
        paymentMethod: 'cod',
        paymentStatus: 'cod_pending',
        orderStatus: 'shipped',
      },
      [
        { paymentMethod: 'cod', paymentStatus: 'cod_pending', fulfillmentStatus: 'delivered' },
        { paymentMethod: 'cod', paymentStatus: 'cod_pending', fulfillmentStatus: 'shipped' },
      ],
    );
    assert.equal(partialMultiSeller, 'cod_pending');
    assert.equal(getOrderPaymentStatusBadge(partialMultiSeller, 'cod').label, 'COD Pending');
  });
});

describe('FBA / FBM FULFILLMENT & ADMIN LOCK WORKFLOWS', () => {
  it('keeps FBA locked by default and forces FBM behavior, badges, and wallet logic', () => {
    assert.equal(FBA_DISABLED_MESSAGE, 'AbbasiHub Fulfilled is currently disabled by Admin');

    // Even if a product/order requests FBA, Admin lock OFF forces FBM
    assert.equal(resolveEffectiveFulfillmentMode('FBA', false), 'FBM');
    assert.equal(resolveEffectiveFulfillmentMode('FBM', false), 'FBM');
    assert.equal(resolveEffectiveFulfillmentMode(undefined, false), 'FBM');

    const badge = getFulfillmentBadgeMeta('FBA', false);
    assert.equal(badge.mode, 'FBM');
    assert.equal(badge.label, 'Seller Fulfilled');
    assert.equal(badge.isAbbasiHubFulfilled, false);

    // COD wallet policy stays seller-handled FBM while FBA is locked
    const policy = getFulfillmentWalletPolicy({
      fulfillmentMode: 'FBA',
      fbaEnabled: false,
      paymentMethod: 'cod',
      sellerNetAmount: 4500,
    });
    assert.equal(policy.effectiveMode, 'FBM');
    assert.equal(policy.collectedByAdmin, false);
    assert.equal(policy.platformHandlesPayment, false);
    assert.equal(policy.settlementSource, 'seller_cod');
    assert.equal(policy.walletTransactionMethod, 'cod');
    assert.equal(policy.releaseAmountToSeller, 4500);
    assert.equal(policy.releaseTrigger, 'delivered_or_seller_marked_paid');
  });

  it('activates FBA badges and escrow wallet policy when Admin enables FBA', () => {
    assert.equal(resolveEffectiveFulfillmentMode('FBA', true), 'FBA');
    assert.equal(resolveEffectiveFulfillmentMode('FBM', true), 'FBM');

    const fbaBadge = getFulfillmentBadgeMeta('FBA', true);
    assert.equal(fbaBadge.mode, 'FBA');
    assert.equal(fbaBadge.label, 'AbbasiHub Fulfilled');
    assert.equal(fbaBadge.isAbbasiHubFulfilled, true);

    const fbmBadge = getFulfillmentBadgeMeta('FBM', true);
    assert.equal(fbmBadge.mode, 'FBM');
    assert.equal(fbmBadge.label, 'Seller Fulfilled');
    assert.equal(fbmBadge.isAbbasiHubFulfilled, false);

    // FBA wallet policy activates only when Admin enables FBA
    const fbaPolicy = getFulfillmentWalletPolicy({
      fulfillmentMode: 'FBA',
      fbaEnabled: true,
      paymentMethod: 'cod',
      sellerNetAmount: 4500,
    });
    assert.equal(fbaPolicy.effectiveMode, 'FBA');
    assert.equal(fbaPolicy.collectedByAdmin, true);
    assert.equal(fbaPolicy.platformHandlesPayment, true);
    assert.equal(fbaPolicy.settlementSource, 'abbasihub_fba_escrow');
    assert.equal(fbaPolicy.walletTransactionMethod, 'fba_escrow');
    assert.equal(fbaPolicy.releaseAmountToSeller, 4500);
    assert.equal(fbaPolicy.releaseTrigger, 'delivered');

    // FBM products stay FBM even when FBA is enabled
    const fbmPolicy = getFulfillmentWalletPolicy({
      fulfillmentMode: 'FBM',
      fbaEnabled: true,
      paymentMethod: 'cod',
      sellerNetAmount: 4500,
    });
    assert.equal(fbmPolicy.effectiveMode, 'FBM');
    assert.equal(fbmPolicy.collectedByAdmin, false);
    assert.equal(fbmPolicy.walletTransactionMethod, 'cod');
  });
});

describe('FOOTER SETTINGS & SAFE LINK RESOLUTION', () => {
  it('provides complete defaults with all 9 payment logo toggles enabled and official support email', () => {
    const normalized = normalizeFooterSettings(null);
    assert.equal(normalized.email, 'abbaskaghulam04@gmail.com');
    assert.equal(normalized.supportHeading, 'Customer Support');
    assert.equal(normalized.showNewsletter, true);
    assert.equal(normalized.showInstallAppButton, true);
    assert.equal(normalized.showBackToTopButton, true);
    assert.deepEqual(Object.keys(normalized.paymentLogos).sort(), [
      'applePay',
      'cod',
      'easypaisa',
      'googlePay',
      'jazzcash',
      'mastercard',
      'paypal',
      'stripe',
      'visa',
    ]);
    assert.equal(Object.values(normalized.paymentLogos).every(Boolean), true);
    assert.equal(normalized.aboutLinks.length, DEFAULT_FOOTER_SETTINGS.aboutLinks.length);
  });

  it('merges partial Admin updates safely and blocks unsafe URL schemes', () => {
    const updated = normalizeFooterSettings({
      email: 'newdesk@abbasihub.pk',
      whatsappNumber: '03001234567',
      showNewsletter: false,
      paymentLogos: {
        ...DEFAULT_FOOTER_SETTINGS.paymentLogos,
        stripe: false,
        paypal: false,
      },
      aboutLinks: [
        { id: '1', label: 'About Us', href: '#about' },
        { id: '2', label: 'External', href: 'https://abbasihub.pk/info' },
      ],
    });
    assert.equal(updated.email, 'newdesk@abbasihub.pk');
    assert.equal(updated.whatsappNumber, '03001234567');
    assert.equal(updated.showNewsletter, false);
    assert.equal(updated.paymentLogos.stripe, false);
    assert.equal(updated.paymentLogos.paypal, false);
    assert.equal(updated.paymentLogos.cod, true);
    assert.equal(updated.aboutLinks.length, 2);

    assert.equal(sanitizeFooterHref('javascript:alert(1)'), '');
    assert.deepEqual(resolveFooterLinkAction('javascript:alert(1)'), { type: 'none' });
    assert.deepEqual(resolveFooterLinkAction('https://abbasihub.pk'), {
      type: 'external',
      url: 'https://abbasihub.pk',
    });
    assert.deepEqual(resolveFooterLinkAction('#privacy-policy'), {
      type: 'support',
      sectionHash: 'privacy-policy',
    });
    assert.deepEqual(resolveFooterLinkAction('/category/bestsellers'), {
      type: 'category',
      categoryId: 'bestsellers',
    });
    assert.deepEqual(resolveFooterLinkAction('/track-order'), { type: 'track-order' });
  });

  it('preserves partial-word colors, font sizes, background highlights, bold/italic/underline, and alignment while stripping unsafe HTML', () => {
    const styledBrand =
      '<div style="text-align: center"><span style="color: #ff0000; font-size: 24px"><strong>ABBAS</strong></span><span style="color: #0000ff; background-color: #fef08a"><em><u>HUB</u></em></span></div>';
    const cleaned = sanitizeFooterRichHtml(styledBrand);
    assert.match(cleaned, /text-align:\s*center/);
    assert.match(cleaned, /color:\s*#ff0000/);
    assert.match(cleaned, /font-size:\s*24px/);
    assert.match(cleaned, /<strong>ABBAS<\/strong>/);
    assert.match(cleaned, /color:\s*#0000ff/);
    assert.match(cleaned, /background-color:\s*#fef08a/);
    assert.match(cleaned, /<em><u>HUB<\/u><\/em>/);
    assert.equal(stripHtmlToPlainText(cleaned), 'ABBASHUB');

    // Normalize through footerSettings save pipeline without stripping styles
    const normalized = normalizeFooterSettings({
      brandHeading: '<span style="color: #ef4444">ABBAS</span><span style="color: #3b82f6">IHUB</span>',
      aboutText: '<span style="color: #facc15; font-size: 16px">Trusted Pakistan Marketplace</span>',
    });
    assert.match(normalized.brandHeading, /#ef4444/);
    assert.match(normalized.brandHeading, /#3b82f6/);
    assert.match(normalized.aboutText, /#facc15/);
    assert.match(normalized.aboutText, /16px/);

    // Block unsafe scripts, handlers, and CSS url() injections
    const unsafe =
      '<span style="color: #ff0000; background: url(javascript:alert(1))" onclick="alert(2)">Safe</span><script>alert(3)</script><iframe src="https://evil.example"></iframe>';
    const safeOut = sanitizeFooterRichHtml(unsafe);
    assert.equal(safeOut, '<span style="color: #ff0000">Safe</span>');
  });
});

describe('BANNER OVERLAY & APPEARANCE SETTINGS', () => {
  it('defaults Flash Deal overlay to 30% light blue gradient fading transparent at the bottom', () => {
    const cfg = normalizeBannerSettings(null);
    assert.equal(cfg.flashDeal.overlayOpacity, 30);
    assert.equal(cfg.flashDeal.gradientEnabled, true);
    assert.equal(cfg.flashDeal.overlayColor, '#0B1F3A');
    assert.equal(cfg.flashDeal.textColor, '#FFFFFF');
    assert.equal(cfg.flashDeal.buttonColor, '#0B5ED7');

    const grad = buildBannerOverlayBackground(cfg.flashDeal, 'to-bottom');
    assert.match(grad, /^linear-gradient\(to bottom,/);
    assert.match(grad, /rgba\(11, 31, 58, 0\) 100%\)$/);
  });

  it('supports solid overlays, Hero Banner gradient, opacity clamping, and safe hex validation', () => {
    assert.equal(clampOpacityPercent(-15, 30), 0);
    assert.equal(clampOpacityPercent(145, 30), 100);
    assert.equal(sanitizeHexColor('#f00', '#000000'), '#FF0000');
    assert.equal(sanitizeHexColor('javascript:alert(1)', '#0B1F3A'), '#0B1F3A');
    assert.equal(hexToRgba('#0B1F3A', 0.3), 'rgba(11, 31, 58, 0.3)');

    const solid = buildBannerOverlayBackground(
      { overlayColor: '#DC2626', overlayOpacity: 40, gradientEnabled: false },
      'to-bottom',
    );
    assert.equal(solid, 'rgba(220, 38, 38, 0.4)');

    const heroGrad = buildBannerOverlayBackground(DEFAULT_BANNER_SETTINGS.hero, 'to-right');
    assert.match(heroGrad, /^linear-gradient\(to right,/);
    assert.match(heroGrad, /rgba\(224, 238, 255, 0\) 100%\)$/);
  });
});




