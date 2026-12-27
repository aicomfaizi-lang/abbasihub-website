import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_BUYER_REQUEST_SETTINGS,
  countBuyerRequestsToday,
  detectContactInfoInText,
  formatRequestTimeAgo,
  getBuyerRequestStatusMeta,
  isBuyerRequestExpired,
  makeRequestOfferDocId,
  normalizeBuyerRequestSettings,
} from '../src/lib/buyerRequests';

test('normalizeBuyerRequestSettings enforces defaults and safe bounds', () => {
  assert.deepEqual(normalizeBuyerRequestSettings(undefined), DEFAULT_BUYER_REQUEST_SETTINGS);
  assert.equal(normalizeBuyerRequestSettings({ expiryDays: 0, maxRequestsPerDay: -2 }).expiryDays, 7);
  assert.equal(normalizeBuyerRequestSettings({ expiryDays: 0, maxRequestsPerDay: -2 }).maxRequestsPerDay, 3);
  assert.equal(normalizeBuyerRequestSettings({ expiryDays: 14, maxRequestsPerDay: 5 }).expiryDays, 14);
  assert.equal(normalizeBuyerRequestSettings({ expiryDays: 14, maxRequestsPerDay: 5 }).maxRequestsPerDay, 5);
  assert.equal(normalizeBuyerRequestSettings({ expiryDays: 500, maxRequestsPerDay: 999 }).expiryDays, 90);
  assert.equal(normalizeBuyerRequestSettings({ expiryDays: 500, maxRequestsPerDay: 999 }).maxRequestsPerDay, 50);
});

test('detectContactInfoInText catches Pakistan phones, international numbers, and emails', () => {
  assert.equal(detectContactInfoInText('Black leather jacket size L').hasAny, false);
  assert.equal(detectContactInfoInText('Need iPhone 13 charger original 20W').hasAny, false);

  const phone = detectContactInfoInText('Call me on 0300-1234567 please');
  assert.equal(phone.hasPhone, true);
  assert.equal(phone.hasEmail, false);
  assert.equal(phone.hasAny, true);

  const email = detectContactInfoInText('Send photo to test.buyer@example.com');
  assert.equal(email.hasEmail, true);
  assert.equal(email.hasPhone, false);
  assert.equal(email.hasAny, true);

  const both = detectContactInfoInText('Email a@b.co or +92 321 9876543');
  assert.equal(both.hasPhone, true);
  assert.equal(both.hasEmail, true);
});

test('isBuyerRequestExpired and getBuyerRequestStatusMeta return expected labels', () => {
  const now = Date.parse('2026-12-27T12:00:00.000Z');
  const future = '2027-01-03T12:00:00.000Z';
  const past = '2026-12-20T12:00:00.000Z';

  assert.equal(isBuyerRequestExpired({ status: 'open', expiresAt: future }, now), false);
  assert.equal(isBuyerRequestExpired({ status: 'open', expiresAt: past }, now), true);
  assert.equal(isBuyerRequestExpired({ status: 'closed', expiresAt: past }, now), false);

  assert.equal(getBuyerRequestStatusMeta({ status: 'open', offersCount: 0, expiresAt: future }, now).label, 'Open');
  assert.equal(getBuyerRequestStatusMeta({ status: 'open', offersCount: 2, expiresAt: future }, now).label, 'Offer Received');
  assert.equal(getBuyerRequestStatusMeta({ status: 'offer_received', offersCount: 1, expiresAt: future }, now).label, 'Offer Received');
  assert.equal(getBuyerRequestStatusMeta({ status: 'closed', offersCount: 3, expiresAt: past }, now).label, 'Closed');
  assert.equal(getBuyerRequestStatusMeta({ status: 'open', offersCount: 0, expiresAt: past }, now).label, 'Expired');
});

test('countBuyerRequestsToday counts only matching buyer requests from current UTC day', () => {
  const now = Date.parse('2026-12-27T15:00:00.000Z');
  const list = [
    { buyerId: 'u1', createdAt: '2026-12-27T01:00:00.000Z' },
    { buyerId: 'u1', createdAt: '2026-12-27T14:30:00.000Z' },
    { buyerId: 'u1', createdAt: '2026-12-26T23:59:59.000Z' },
    { buyerId: 'u2', createdAt: '2026-12-27T10:00:00.000Z' },
  ];
  assert.equal(countBuyerRequestsToday(list, 'u1', now), 2);
  assert.equal(countBuyerRequestsToday(list, 'u2', now), 1);
  assert.equal(countBuyerRequestsToday(list, 'u3', now), 0);
});

test('makeRequestOfferDocId creates deterministic sanitized key', () => {
  assert.equal(makeRequestOfferDocId('REQ-100', 'seller-abc'), 'REQ-100_seller-abc');
  assert.equal(makeRequestOfferDocId('REQ/100', 'seller:abc'), 'REQ-100_seller-abc');
});

test('formatRequestTimeAgo formats human readable relative times', () => {
  const now = Date.parse('2026-12-27T12:00:00.000Z');
  assert.equal(formatRequestTimeAgo('2026-12-27T11:59:40.000Z', now), 'Just now');
  assert.equal(formatRequestTimeAgo('2026-12-27T11:45:00.000Z', now), '15m ago');
  assert.equal(formatRequestTimeAgo('2026-12-27T09:00:00.000Z', now), '3h ago');
  assert.equal(formatRequestTimeAgo('2026-12-25T12:00:00.000Z', now), '2d ago');
});
