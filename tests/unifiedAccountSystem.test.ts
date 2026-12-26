import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  getDefaultViewForRole,
  getRoleGuardRedirect,
  resolvePrimaryRole,
  resolveSellerVisibility,
  resolveUserRoles,
} from '../src/lib/roleRouting.ts';
import {
  cleanNationalPhoneInput,
  findPhoneCountryByNameOrCode,
  formatPhoneForDisplay,
  isValidPkPhone,
  normalizePkPhone,
  PHONE_COUNTRIES,
  shouldConfirmPhoneOverwrite,
  toInternationalPhone,
  validateAccountOrCheckoutPhone,
  validatePhoneByCountry,
  validatePkPhone,
} from '../src/lib/phoneValidation.ts';
import {
  buildMigrationRollbackPlan,
  createMigrationBackupSnapshot,
  planUnifiedAccountMigration,
} from '../src/lib/accountMigration.ts';
import {
  getBuyerWalletBalance,
  getSellerHeldBalance,
  getSellerWalletBalance,
} from '../src/lib/walletBalances.ts';
import type {
  MarketplaceOrder,
  PayoutRequest,
  Product,
  SellerOrder,
  SellerRequest,
  SellerStore,
  UserProfile,
} from '../src/types/marketplace.ts';

describe('UNIFIED BUYER + SELLER ACCOUNT SYSTEM (12 REGRESSION SCENARIOS)', () => {
  it('1. New buyer registration initializes buyer access with sellerStatus="none" and separate wallets', () => {
    const newBuyer: UserProfile = {
      uid: 'uid-buyer-1',
      displayName: 'Bilal Ahmed',
      email: 'bilal@example.com',
      phone: normalizePkPhone('03001234567'),
      role: 'buyer',
      roles: ['buyer'],
      isSeller: false,
      sellerStatus: 'none',
      pendingSeller: false,
      buyerWalletBalance: 0,
      sellerWalletBalance: 0,
      sellerHeldBalance: 0,
    };

    const roles = resolveUserRoles({
      profileRole: newBuyer.role,
      profileRoles: newBuyer.roles,
      isSeller: newBuyer.isSeller,
      sellerStatus: newBuyer.sellerStatus,
      pendingSeller: newBuyer.pendingSeller,
    });
    assert.deepEqual(roles, ['buyer']);
    assert.equal(newBuyer.phone, '+923001234567');
    assert.equal(getRoleGuardRedirect('home', roles, true), null);
    assert.equal(getRoleGuardRedirect('checkout', roles, true), null);
    assert.equal(getRoleGuardRedirect('seller-dashboard', roles, true, false, 'none')?.redirectTo, 'home');
  });

  it('2. New seller registration creates unified buyer account first and grants seller role only after approval', () => {
    // Step 1 + 2: newly signed-up user submitting seller application stays pending
    const pendingApplicantRoles = resolveUserRoles({
      profileRole: 'buyer',
      profileRoles: ['buyer'],
      isSeller: false,
      sellerStatus: 'pending',
      pendingSeller: true,
    });
    assert.deepEqual(pendingApplicantRoles, ['buyer']);
    assert.equal(
      getRoleGuardRedirect('seller-onboarding', pendingApplicantRoles, true, false, 'pending'),
      null,
    );
    assert.equal(
      getRoleGuardRedirect('seller-dashboard', pendingApplicantRoles, true, false, 'pending')?.redirectTo,
      'seller-onboarding',
    );
  });

  it('3. Existing buyer applies as seller using the same UID without duplicate-role error', () => {
    const existingBuyer: UserProfile = {
      uid: 'uid-existing-buyer',
      displayName: 'Ayesha Khan',
      email: 'ayesha@example.com',
      phone: '0321-7654321',
      role: 'buyer',
      roles: ['buyer'],
      isSeller: false,
      sellerStatus: 'none',
      pendingSeller: false,
      buyerWalletBalance: 1500,
    };

    const plan = planUnifiedAccountMigration({
      users: [{ ...existingBuyer, sellerStatus: 'pending', pendingSeller: true }],
      sellers: [
        {
          sellerId: 'seller-uid-existing',
          ownerId: existingBuyer.uid,
          storeName: 'Ayesha Boutique',
          tagline: 'Crafts',
          description: 'Crafts store',
          city: 'Lahore',
          logoColor: 'bg-[#0B5ED7]',
          bannerStyle: 'from-[#0A3A82]',
          status: 'pending',
          rating: 0,
          reviewCount: 0,
          totalProducts: 0,
          totalSales: 0,
        },
      ],
    });
    assert.equal(plan.summary.pendingSellersPreserved, 1);
    assert.equal(getRoleGuardRedirect('seller-onboarding', ['buyer'], true, false, 'none'), null);
  });

  it('4. Existing approved seller signs in, preserves legacy sellerId, and lands on Seller Dashboard', () => {
    const legacyStore: SellerStore = {
      sellerId: 'akbar-mart-legacy-01',
      ownerId: 'uid-legacy-seller',
      storeName: 'Akbar Mart',
      tagline: 'Legacy store',
      description: 'Legacy',
      city: 'Islamabad',
      logoColor: 'bg-[#0B5ED7]',
      bannerStyle: 'from-[#0A3A82]',
      status: 'approved',
      rating: 4.9,
      reviewCount: 40,
      totalProducts: 12,
      totalSales: 100,
    };

    const roles = resolveUserRoles({
      profileRole: 'seller',
      isSeller: true,
      sellerStatus: 'approved',
      ownsApprovedSellerStore: legacyStore.status === 'approved',
    });
    assert.deepEqual(roles, ['buyer', 'seller']);
    const primary = resolvePrimaryRole({
      profileRole: 'seller',
      isSeller: true,
      sellerStatus: 'approved',
      ownsApprovedSellerStore: true,
    });
    assert.equal(primary, 'seller');
    assert.equal(getDefaultViewForRole(primary, 'seller'), 'seller-dashboard');
    assert.equal(
      getRoleGuardRedirect('seller-onboarding', roles, true, true, 'approved')?.redirectTo,
      'seller-dashboard',
    );
  });

  it('5. Existing approved seller shops as buyer seamlessly without logging out', () => {
    const dualRoles = resolveUserRoles({
      profileRole: 'seller',
      profileRoles: ['buyer', 'seller'],
      isSeller: true,
      sellerStatus: 'approved',
      ownsApprovedSellerStore: true,
    });
    assert.equal(dualRoles.includes('buyer'), true);
    assert.equal(dualRoles.includes('seller'), true);
    assert.equal(getDefaultViewForRole('seller', 'buyer'), 'home');
    assert.equal(getRoleGuardRedirect('checkout', dualRoles, true, true, 'approved'), null);
    assert.equal(getRoleGuardRedirect('account', dualRoles, true, true, 'approved'), null);
  });

  it('6. Pending seller is blocked from Seller Dashboard and listing products while retaining buyer access', () => {
    const visibility = resolveSellerVisibility({
      isSeller: false,
      sellerStatus: 'pending',
      pendingSeller: true,
      profileRole: 'buyer',
    });
    assert.equal(visibility.isSellerApproved, false);
    assert.equal(visibility.sellerStatus, 'pending');

    const roles = resolveUserRoles({
      isSeller: false,
      sellerStatus: 'pending',
      pendingSeller: true,
      profileRole: 'buyer',
    });
    assert.deepEqual(roles, ['buyer']);
    const guard = getRoleGuardRedirect('seller-dashboard', roles, true, false, 'pending');
    assert.equal(guard?.redirectTo, 'seller-onboarding');
    assert.equal(getRoleGuardRedirect('cart', roles, true, false, 'pending'), null);
  });

  it('7. Rejected seller retains buyer access and exposes rejected status cleanly', () => {
    const visibility = resolveSellerVisibility({
      isSeller: false,
      sellerStatus: 'rejected',
      pendingSeller: false,
      profileRole: 'buyer',
    });
    assert.equal(visibility.isSellerApproved, false);
    assert.equal(visibility.sellerStatus, 'rejected');

    const roles = resolveUserRoles({
      isSeller: false,
      sellerStatus: 'rejected',
      pendingSeller: false,
      profileRole: 'buyer',
    });
    assert.deepEqual(roles, ['buyer']);
    assert.equal(getRoleGuardRedirect('home', roles, true, false, 'rejected'), null);
    assert.equal(getRoleGuardRedirect('checkout', roles, true, false, 'rejected'), null);
    assert.equal(
      getRoleGuardRedirect('seller-dashboard', roles, true, false, 'rejected')?.redirectTo,
      'seller-onboarding',
    );
    assert.equal(getRoleGuardRedirect('seller-onboarding', roles, true, false, 'rejected'), null);
  });

  it('8 & 9. Buyer wallet balance and Seller earnings/held balances remain strictly separated and untouched', () => {
    const unifiedUser: UserProfile = {
      uid: 'uid-dual-fin',
      displayName: 'Dual User',
      email: 'dual@example.com',
      role: 'seller',
      roles: ['buyer', 'seller'],
      isSeller: true,
      sellerStatus: 'approved',
      buyerWalletBalance: 3500,
      sellerWalletBalance: 18400,
      sellerHeldBalance: 2000,
      totalEarnings: 42000,
    };

    const plan = planUnifiedAccountMigration({
      users: [unifiedUser],
      sellers: [
        {
          sellerId: 'seller-dual-legacy',
          ownerId: unifiedUser.uid,
          storeName: 'Dual Shop',
          tagline: 'Dual',
          description: 'Desc',
          city: 'Karachi',
          logoColor: 'bg-[#0B5ED7]',
          bannerStyle: 'from-[#0A3A82]',
          status: 'approved',
          rating: 5,
          reviewCount: 3,
          totalProducts: 4,
          totalSales: 10,
        },
      ],
    });
    assert.equal(plan.patches.length, 1);
    assert.equal(plan.patches[0].preservedBuyerWallet, 3500);
    assert.equal(plan.patches[0].preservedSellerWallet, 18400);
    assert.equal(plan.patches[0].preservedSellerHeld, 2000);
    assert.equal(plan.patches[0].after.sellerId, 'seller-dual-legacy');
    assert.equal(getBuyerWalletBalance(unifiedUser), 3500);
    assert.equal(getSellerWalletBalance(unifiedUser), 18400);
    assert.equal(getSellerHeldBalance(unifiedUser), 2000);
  });

  it('10 & 11. Existing orders, products, payouts, and admin approval/rejection compatibility are preserved by migration plan', () => {
    const legacyUsers: UserProfile[] = [
      {
        uid: 'uid-buyer-legacy',
        displayName: 'Legacy Buyer',
        email: 'legacybuyer@example.com',
        role: 'buyer',
        buyerWalletBalance: 800,
      },
      {
        uid: 'uid-seller-legacy',
        displayName: 'Legacy Seller',
        email: 'legacyseller@example.com',
        role: 'seller',
        isSeller: true,
        sellerStatus: 'approved',
        buyerWalletBalance: 500,
        sellerWalletBalance: 9200,
        sellerHeldBalance: 1000,
      },
    ];
    const legacySellers: SellerStore[] = [
      {
        sellerId: 'akbar-mart-01',
        ownerId: 'uid-seller-legacy',
        storeName: 'Akbar Mart',
        tagline: 'Shop',
        description: 'Desc',
        city: 'Lahore',
        logoColor: 'bg-[#0B5ED7]',
        bannerStyle: 'from-[#0A3A82]',
        status: 'approved',
        rating: 4.8,
        reviewCount: 20,
        totalProducts: 5,
        totalSales: 12,
      },
    ];
    const legacyOrders = [{ id: 'ORD-1', buyerId: 'uid-buyer-legacy' } as MarketplaceOrder];
    const legacySellerOrders = [
      { id: 'SO-1', orderId: 'ORD-1', sellerId: 'akbar-mart-01', sellerOwnerId: 'uid-seller-legacy' } as SellerOrder,
    ];
    const legacyProducts = [{ id: 'PROD-1', sellerId: 'akbar-mart-01', ownerId: 'uid-seller-legacy' } as Product];
    const legacyPayouts = [{ id: 'PO-1', sellerId: 'akbar-mart-01', ownerId: 'uid-seller-legacy' } as PayoutRequest];
    const reqs = [{ id: 'REQ-1', uid: 'uid-seller-legacy', status: 'approved' } as SellerRequest];

    const backup = createMigrationBackupSnapshot({
      users: legacyUsers,
      sellers: legacySellers,
      sellerRequests: reqs,
    });
    const plan = planUnifiedAccountMigration({
      users: legacyUsers,
      sellers: legacySellers,
      sellerRequests: reqs,
      orders: legacyOrders,
      sellerOrders: legacySellerOrders,
      products: legacyProducts,
      payouts: legacyPayouts,
    });

    assert.equal(plan.warnings.length, 0);
    assert.equal(plan.summary.patchesRequired, 2);
    const sellerPatch = plan.patches.find((p) => p.uid === 'uid-seller-legacy');
    assert.equal(sellerPatch?.after.sellerId, 'akbar-mart-01');
    assert.deepEqual(sellerPatch?.after.roles, ['buyer', 'seller']);

    // Idempotency: re-running after applying patches produces 0 new patches
    const afterUsers = legacyUsers.map((u) => {
      const p = plan.patches.find((x) => x.uid === u.uid);
      return p ? { ...u, ...p.after } : u;
    });
    const secondRun = planUnifiedAccountMigration({
      users: afterUsers,
      sellers: legacySellers,
      sellerRequests: reqs,
      orders: legacyOrders,
      sellerOrders: legacySellerOrders,
      products: legacyProducts,
      payouts: legacyPayouts,
    });
    assert.equal(secondRun.summary.patchesRequired, 0);
    assert.equal(secondRun.summary.alreadyCompliant, 2);

    // Rollback restoration preserves pre-migration user documents
    const rollback = buildMigrationRollbackPlan(backup, ['uid-seller-legacy']);
    assert.equal(rollback.length, 1);
    assert.equal(rollback[0].restoreFields.role, 'seller');
    assert.equal(rollback[0].restoreFields.roles, undefined);
  });

  it('12. Unauthorized users cannot self-approve seller status via role resolution helpers', () => {
    // User attempts to spoof roles: ['buyer', 'seller'] while sellerStatus is still 'pending' or 'none'
    const spoofedPending = resolveSellerVisibility({
      isSeller: false,
      sellerStatus: 'pending',
      pendingSeller: true,
      profileRole: 'buyer',
      profileRoles: ['buyer', 'seller'],
      ownsApprovedSellerStore: false,
    });
    assert.equal(spoofedPending.isSellerApproved, false);
    assert.equal(spoofedPending.sellerStatus, 'pending');

    const spoofedNoneRoles = resolveUserRoles({
      isSeller: false,
      sellerStatus: 'none',
      profileRole: 'buyer',
      profileRoles: ['buyer', 'seller'],
      ownsApprovedSellerStore: false,
    });
    assert.deepEqual(spoofedNoneRoles, ['buyer']);
  });

  it('G. Supports top 30 searchable phone countries, auto-cleaning, +92 E.164 storage, optional Step 1, and overwrite protection', () => {
    assert.equal(PHONE_COUNTRIES.length, 30);
    assert.equal(PHONE_COUNTRIES[0].iso, 'PK');
    assert.equal(PHONE_COUNTRIES[0].dialCode, '+92');
    for (const requiredIso of ['PK', 'IN', 'BD', 'AE', 'SA', 'QA', 'KW', 'OM', 'GB', 'US', 'CA', 'TR', 'MY', 'ID', 'CN']) {
      assert.ok(PHONE_COUNTRIES.some((c) => c.iso === requiredIso), `Missing country ${requiredIso}`);
    }

    assert.equal(findPhoneCountryByNameOrCode('Pakistan')?.iso, 'PK');
    assert.equal(findPhoneCountryByNameOrCode('+971')?.iso, 'AE');
    assert.equal(findPhoneCountryByNameOrCode('Saudi Arabia')?.iso, 'SA');

    // Auto-cleaning leading 0, +92, 0092, 92, and pasted foreign country codes
    assert.deepEqual(cleanNationalPhoneInput('03161234567', 'PK'), {
      countryIso: 'PK',
      nationalDigits: '3161234567',
    });
    assert.deepEqual(cleanNationalPhoneInput('+92 316-1234567', 'PK'), {
      countryIso: 'PK',
      nationalDigits: '3161234567',
    });
    assert.deepEqual(cleanNationalPhoneInput('00923161234567', 'PK'), {
      countryIso: 'PK',
      nationalDigits: '3161234567',
    });
    assert.deepEqual(cleanNationalPhoneInput('923161234567', 'PK'), {
      countryIso: 'PK',
      nationalDigits: '3161234567',
    });
    assert.deepEqual(cleanNationalPhoneInput('+971501234567', 'PK'), {
      countryIso: 'AE',
      nationalDigits: '501234567',
    });

    // Legacy PK support & E.164 normalization/display
    assert.equal(isValidPkPhone('0300-1234567'), true);
    assert.equal(isValidPkPhone('+923161234567'), true);
    assert.equal(validatePkPhone('03001234567').normalized, '+923001234567');
    assert.equal(formatPhoneForDisplay('0300-1234567'), '+923001234567');
    assert.equal(toInternationalPhone('0316-1234567'), '+923161234567');
    assert.equal(validatePkPhone('+1 555-019-2834').valid, false);
    assert.equal(validatePkPhone('12345').valid, false);

    // Per-country digit length validation
    assert.equal(validatePhoneByCountry('3161234567', 'PK').e164, '+923161234567');
    assert.equal(validatePhoneByCountry('4161234567', 'PK').valid, false);
    assert.equal(validatePhoneByCountry('316123456', 'PK').valid, false);
    assert.equal(validatePhoneByCountry('501234567', 'AE').e164, '+971501234567');
    assert.equal(validatePhoneByCountry('5012345', 'AE').valid, false);
    assert.equal(validatePhoneByCountry('33123456', 'QA').e164, '+97433123456');
    assert.equal(validatePhoneByCountry('7911123456', 'GB').e164, '+447911123456');
    assert.equal(validatePhoneByCountry('13800138000', 'CN').e164, '+8613800138000');

    // Step 1 optional vs Step 2 / Checkout required
    assert.equal(validateAccountOrCheckoutPhone('', 'PK', { required: false }).valid, true);
    assert.equal(validateAccountOrCheckoutPhone('', 'PK', { required: true }).valid, false);
    assert.equal(validateAccountOrCheckoutPhone('+1 555-019-2834', 'US').valid, false);
    assert.equal(validateAccountOrCheckoutPhone('+1 (212) 209-2834', 'US').normalized, '+12122092834');

    // Overwrite protection preserves legacy 03XX === +92 equivalence
    assert.equal(shouldConfirmPhoneOverwrite('0300-1234567', '+923001234567'), false);
    assert.equal(shouldConfirmPhoneOverwrite('0300-1234567', '+923217654321'), true);
    assert.equal(shouldConfirmPhoneOverwrite('', '+923217654321'), false);
  });
});
