/**
 * Abbasii Hub Shop — Firestore Security Rules Unit Test Suite (15 Scenarios)
 *
 * NOTE: Requires Java 11+ and Firebase Emulator Suite locally.
 * Run:
 *   npm i -D @firebase/rules-unit-testing vitest
 *   firebase emulators:exec --only firestore "npx vitest run tests/firestore.rules.test.ts"
 */
import { readFileSync } from 'fs';
import { resolve } from 'path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const RULES_PATH = resolve(__dirname, '../firestore.rules');
const PROJECT_ID = 'abbaishub-security-test';

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync(RULES_PATH, 'utf8'),
    },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users', 'buyer1'), {
      uid: 'buyer1',
      displayName: 'Buyer One',
      email: 'buyer1@example.com',
      role: 'buyer',
    });
    await setDoc(doc(db, 'users', 'fakeAdmin'), {
      uid: 'fakeAdmin',
      displayName: 'Spoofed',
      email: 'spoof@example.com',
      role: 'super_admin', // Should NEVER grant admin rights!
    });
    await setDoc(doc(db, 'admins', 'realAdmin'), {
      uid: 'realAdmin',
      email: 'realadmin@example.com',
      role: 'super_admin',
      active: true,
    });
    await setDoc(doc(db, 'sellers', 'seller1'), {
      sellerId: 'seller1',
      ownerId: 'sellerOwner1',
      storeName: 'Store One',
      status: 'approved',
      commissionRate: 10,
    });
    await setDoc(doc(db, 'sellers', 'sellerPending'), {
      sellerId: 'sellerPending',
      ownerId: 'pendingOwner',
      storeName: 'Pending Store',
      status: 'pending',
    });
    await setDoc(doc(db, 'products', 'prod1'), {
      id: 'prod1',
      sellerId: 'seller1',
      ownerId: 'sellerOwner1',
      title: 'Test Phone',
      categoryId: 'electronics',
      price: 50000,
      stock: 5,
      status: 'active',
    });
    await setDoc(doc(db, 'wallets', 'buyer1'), {
      userId: 'buyer1',
      balancePKR: 1000,
      updatedAt: new Date().toISOString(),
    });
    await setDoc(doc(db, 'orders', 'ord1'), {
      id: 'ord1',
      buyerId: 'buyer1',
      buyerName: 'Buyer One',
      buyerPhone: '03001234567',
      shippingAddress: 'Street 1',
      city: 'Lahore',
      paymentMethod: 'cod',
      orderStatus: 'pending',
      grandTotal: 50000,
    });
    await setDoc(doc(db, 'sellerOrders', 'so1'), {
      id: 'so1',
      orderId: 'ord1',
      sellerId: 'seller1',
      sellerOwnerId: 'sellerOwner1',
      buyerId: 'buyer1',
      subtotal: 50000,
      commissionAmount: 5000,
      sellerNetAmount: 45000,
      fulfillmentStatus: 'pending',
    });
    await setDoc(doc(db, 'sellerOrders', 'soDelivered'), {
      id: 'soDelivered',
      orderId: 'ord1',
      sellerId: 'seller1',
      sellerOwnerId: 'sellerOwner1',
      buyerId: 'buyer1',
      subtotal: 50000,
      commissionAmount: 5000,
      sellerNetAmount: 45000,
      fulfillmentStatus: 'delivered',
    });
    await setDoc(doc(db, 'payoutRequests', 'po1'), {
      id: 'po1',
      sellerId: 'seller1',
      ownerId: 'sellerOwner1',
      amount: 5000,
      status: 'pending',
    });
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

describe('Abbasii Hub Shop Firestore Security Rules', () => {
  it('1. Blocks unauthenticated read of private user PII', async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(anonDb, 'users', 'buyer1')));
  });

  it('2. Blocks buyer from self-assigning admin role via users/{uid}', async () => {
    const buyerDb = testEnv.authenticatedContext('buyer1').firestore();
    await assertFails(updateDoc(doc(buyerDb, 'users', 'buyer1'), { role: 'super_admin' }));
  });

  it('3. Blocks user with spoofed users/{uid}.role="super_admin" from admin reads/writes', async () => {
    const spoofDb = testEnv.authenticatedContext('fakeAdmin').firestore();
    await assertFails(getDoc(doc(spoofDb, 'adminSecrets', 'gateways')));
    await assertFails(deleteDoc(doc(spoofDb, 'orders', 'ord1')));
  });

  it('4. Blocks unverified admin email from privileged actions', async () => {
    const unverifiedDb = testEnv
      .authenticatedContext('unverifiedOwner', {
        email: 'aicomfaizi@gmail.com',
        email_verified: false,
      })
      .firestore();
    await assertFails(getDoc(doc(unverifiedDb, 'adminSecrets', 'gateways')));
  });

  it('5. Allows verified Firebase custom claim super_admin access', async () => {
    const superDb = testEnv
      .authenticatedContext('claimAdmin', { super_admin: true })
      .firestore();
    await assertSucceeds(getDoc(doc(superDb, 'adminSecrets', 'gateways')));
  });

  it('6. Allows active /admins/{uid} doc access', async () => {
    const adminDb = testEnv.authenticatedContext('realAdmin').firestore();
    await assertSucceeds(getDoc(doc(adminDb, 'orders', 'ord1')));
  });

  it('7. Blocks buyer from directly modifying wallet balance', async () => {
    const buyerDb = testEnv.authenticatedContext('buyer1').firestore();
    await assertFails(
      updateDoc(doc(buyerDb, 'wallets', 'buyer1'), {
        balancePKR: 999999,
        updatedAt: new Date().toISOString(),
      }),
    );
  });

  it('8. Blocks buyer from creating a completed wallet transaction', async () => {
    const buyerDb = testEnv.authenticatedContext('buyer1').firestore();
    await assertFails(
      setDoc(doc(buyerDb, 'walletTransactions', 'wtx_fake'), {
        id: 'wtx_fake',
        userId: 'buyer1',
        type: 'topup',
        amountPKR: 50000,
        title: 'Fake credit',
        status: 'completed',
        createdAt: new Date().toISOString(),
      }),
    );
  });

  it('9. Allows buyer to submit strictly pending wallet top-up request', async () => {
    const buyerDb = testEnv.authenticatedContext('buyer1').firestore();
    await assertSucceeds(
      setDoc(doc(buyerDb, 'walletTransactions', 'wtx_pending'), {
        id: 'wtx_pending',
        userId: 'buyer1',
        type: 'topup',
        amountPKR: 1500,
        title: 'Wallet Top-up Request via JazzCash',
        paymentMethod: 'jazzcash',
        referenceId: 'TID-123456',
        status: 'pending',
        createdAt: new Date().toISOString(),
      }),
    );
  });

  it('10. Blocks seller from self-approving sellerVerifications record on create', async () => {
    const sellerDb = testEnv.authenticatedContext('sellerOwner1').firestore();
    await assertFails(
      setDoc(doc(sellerDb, 'sellerVerifications', 'seller1'), {
        sellerId: 'seller1',
        ownerId: 'sellerOwner1',
        fullName: 'Owner',
        businessName: 'Store One',
        status: 'approved',
      }),
    );
  });

  it('11. Blocks seller from creating product under another seller store', async () => {
    const otherDb = testEnv.authenticatedContext('otherUser').firestore();
    await assertFails(
      setDoc(doc(otherDb, 'products', 'prod_hijack'), {
        id: 'prod_hijack',
        sellerId: 'seller1',
        ownerId: 'otherUser',
        title: 'Hijacked Product',
        categoryId: 'electronics',
        price: 100,
        stock: 1,
        status: 'active',
      }),
    );
  });

  it('12. Blocks seller from changing commissionAmount on sellerOrders', async () => {
    const sellerDb = testEnv.authenticatedContext('sellerOwner1').firestore();
    await assertFails(
      updateDoc(doc(sellerDb, 'sellerOrders', 'so1'), {
        commissionAmount: 0,
        sellerNetAmount: 50000,
      }),
    );
  });

  it('13. Blocks seller from reverting delivered sellerOrder or marking refunded', async () => {
    const sellerDb = testEnv.authenticatedContext('sellerOwner1').firestore();
    await assertFails(
      updateDoc(doc(sellerDb, 'sellerOrders', 'soDelivered'), {
        fulfillmentStatus: 'pending',
        updatedAt: new Date().toISOString(),
      }),
    );
    await assertFails(
      updateDoc(doc(sellerDb, 'sellerOrders', 'so1'), {
        fulfillmentStatus: 'refunded',
        updatedAt: new Date().toISOString(),
      }),
    );
  });

  it('14. Blocks pending (unapproved) seller from creating payoutRequest', async () => {
    const pendingDb = testEnv.authenticatedContext('pendingOwner').firestore();
    await assertFails(
      setDoc(doc(pendingDb, 'payoutRequests', 'po_blocked'), {
        id: 'po_blocked',
        sellerId: 'sellerPending',
        ownerId: 'pendingOwner',
        amount: 500,
        status: 'pending',
      }),
    );
  });

  it('15. Blocks direct client reads/writes to server-only idempotency collections', async () => {
    const superDb = testEnv
      .authenticatedContext('claimAdmin', { super_admin: true })
      .firestore();
    await assertFails(getDoc(doc(superDb, 'orderIdempotency', 'lock1')));
    await assertFails(setDoc(doc(superDb, 'payoutIdempotency', 'lock1'), { ok: true }));
  });
});
