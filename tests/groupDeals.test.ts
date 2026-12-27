import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_GROUP_DEAL_SETTINGS,
  buildGroupDealWhatsAppShareUrl,
  formatGroupDealTimeLeft,
  isGroupDealExpired,
  isOrderWindowOpenForMember,
  makeGroupDealMemberDocId,
  normalizeGroupDealSettings,
  validateGroupDealInput,
} from '../src/lib/groupDeals';

test('normalizeGroupDealSettings applies defaults and safe bounds', () => {
  assert.deepEqual(normalizeGroupDealSettings(undefined), DEFAULT_GROUP_DEAL_SETTINGS);
  assert.equal(normalizeGroupDealSettings({ enabled: false }).enabled, false);
  assert.equal(normalizeGroupDealSettings({ defaultRequiredPeople: 1, defaultDurationDays: 0 }).defaultRequiredPeople, 5);
  assert.equal(normalizeGroupDealSettings({ defaultRequiredPeople: 1, defaultDurationDays: 0 }).defaultDurationDays, 3);
  assert.equal(normalizeGroupDealSettings({ defaultRequiredPeople: 8, defaultDurationDays: 7 }).defaultRequiredPeople, 8);
  assert.equal(normalizeGroupDealSettings({ defaultRequiredPeople: 8, defaultDurationDays: 7 }).defaultDurationDays, 7);
});

test('validateGroupDealInput enforces group price less than normal price', () => {
  assert.equal(
    validateGroupDealInput({ normalPrice: 2000, groupPrice: 1500, requiredPeople: 5, durationDays: 3 }).valid,
    true,
  );
  assert.equal(
    validateGroupDealInput({ normalPrice: 2000, groupPrice: 2000, requiredPeople: 5, durationDays: 3 }).valid,
    false,
  );
  assert.equal(
    validateGroupDealInput({ normalPrice: 2000, groupPrice: 2500, requiredPeople: 5, durationDays: 3 }).valid,
    false,
  );
  assert.equal(
    validateGroupDealInput({ normalPrice: 2000, groupPrice: 1500, requiredPeople: 1, durationDays: 3 }).valid,
    false,
  );
});

test('makeGroupDealMemberDocId prevents duplicate membership per buyer', () => {
  assert.equal(makeGroupDealMemberDocId('GD-1', 'buyer-abc'), 'GD-1_buyer-abc');
  assert.equal(makeGroupDealMemberDocId('GD/1', 'buyer:abc'), 'GD-1_buyer-abc');
});

test('isGroupDealExpired and isOrderWindowOpenForMember respect 24h order window', () => {
  const now = Date.parse('2026-12-27T12:00:00.000Z');
  assert.equal(isGroupDealExpired({ status: 'active', endsAt: '2026-12-28T12:00:00.000Z' }, now), false);
  assert.equal(isGroupDealExpired({ status: 'active', endsAt: '2026-12-26T12:00:00.000Z' }, now), true);
  assert.equal(isGroupDealExpired({ status: 'succeeded', endsAt: '2026-12-26T12:00:00.000Z' }, now), false);

  assert.equal(
    isOrderWindowOpenForMember({ status: 'succeeded', orderValidUntil: '2026-12-28T12:00:00.000Z' }, true, now),
    true,
  );
  assert.equal(
    isOrderWindowOpenForMember({ status: 'succeeded', orderValidUntil: '2026-12-28T12:00:00.000Z' }, false, now),
    false,
  );
  assert.equal(
    isOrderWindowOpenForMember({ status: 'succeeded', orderValidUntil: '2026-12-26T12:00:00.000Z' }, true, now),
    false,
  );
});

test('formatGroupDealTimeLeft and buildGroupDealWhatsAppShareUrl produce clean strings', () => {
  const now = Date.parse('2026-12-27T12:00:00.000Z');
  assert.equal(formatGroupDealTimeLeft('2026-12-29T15:00:00.000Z', now), '2d 3h left');
  assert.equal(formatGroupDealTimeLeft('2026-12-27T14:30:00.000Z', now), '2h 30m left');
  assert.equal(formatGroupDealTimeLeft('2026-12-27T11:00:00.000Z', now), 'Time ended');

  const wa = buildGroupDealWhatsAppShareUrl({
    productTitle: 'Smart Watch Ultra',
    groupPrice: 3500,
    productId: 'prod-123',
    origin: 'https://abbasihub.com',
  });
  assert.match(wa, /^https:\/\/wa\.me\/\?text=/);
  assert.ok(decodeURIComponent(wa).includes('Smart Watch Ultra'));
  assert.ok(decodeURIComponent(wa).includes('3,500'));
  assert.ok(decodeURIComponent(wa).includes('https://abbasihub.com/product/prod-123'));
});
