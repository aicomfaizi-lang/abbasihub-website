import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NO_LINKED_PRODUCT_VALUE,
  resolveVideoYehiChahiyeAction,
} from '../src/lib/videoYehiChahiye';

test('resolveVideoYehiChahiyeAction opens own product by default', () => {
  const action = resolveVideoYehiChahiyeAction({
    id: 'p1',
    title: 'Black Leather Jacket',
    sellerName: 'Ali Fashion',
    videoLinkedProductId: '',
  });
  assert.deepEqual(action, { mode: 'product', targetProductId: 'p1' });
});

test('resolveVideoYehiChahiyeAction opens linked product when valid', () => {
  const action = resolveVideoYehiChahiyeAction(
    {
      id: 'p1',
      title: 'Promo Video',
      sellerName: 'Ali Fashion',
      videoLinkedProductId: 'p2',
    },
    new Set(['p1', 'p2']),
  );
  assert.deepEqual(action, { mode: 'product', targetProductId: 'p2' });
});

test('resolveVideoYehiChahiyeAction falls back to self if linked product was deleted', () => {
  const action = resolveVideoYehiChahiyeAction(
    {
      id: 'p1',
      title: 'Promo Video',
      sellerName: 'Ali Fashion',
      videoLinkedProductId: 'missing-id',
    },
    new Set(['p1']),
  );
  assert.deepEqual(action, { mode: 'product', targetProductId: 'p1' });
});

test('resolveVideoYehiChahiyeAction opens pre-filled Mujhe Ye Chahiye when no product linked', () => {
  const action = resolveVideoYehiChahiyeAction({
    id: 'p1',
    title: 'Handmade Peshawari Chappal',
    sellerName: 'Khan Crafts',
    videoLinkedProductId: NO_LINKED_PRODUCT_VALUE,
  });
  assert.equal(action.mode, 'buyer-request');
  if (action.mode === 'buyer-request') {
    assert.equal(action.prefill.title, 'Handmade Peshawari Chappal');
    assert.equal(action.prefill.sellerName, 'Khan Crafts');
    assert.match(action.prefill.details, /Khan Crafts/);
  }
});
