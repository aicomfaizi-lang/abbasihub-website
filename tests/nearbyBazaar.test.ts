import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALL_COUNTRIES,
  DEFAULT_CITIES,
  getSellerCityLabel,
  getSellerLocationLabel,
  isSameCity,
  normalizeCityList,
  partitionByBuyerCity,
  partitionByBuyerLocation,
  resolveSellerCountry,
} from '../src/lib/nearbyBazaar';

test('normalizeCityList preserves defaults, trims, deduplicates, and rejects empty', () => {
  assert.deepEqual(normalizeCityList(undefined), DEFAULT_CITIES);
  assert.deepEqual(normalizeCityList([]), DEFAULT_CITIES);
  assert.deepEqual(normalizeCityList([' Karachi ', 'karachi', 'Lahore', '', 123]), [
    'Karachi',
    'Lahore',
  ]);
  assert.ok(DEFAULT_CITIES.includes('Karachi'));
  assert.ok(DEFAULT_CITIES.includes('Lahore'));
  assert.ok(DEFAULT_CITIES.includes('Islamabad'));
  assert.ok(DEFAULT_CITIES.includes('Other'));
  assert.ok(ALL_COUNTRIES.includes('Pakistan'));
  assert.ok(ALL_COUNTRIES.includes('United States'));
  assert.ok(ALL_COUNTRIES.includes('United Kingdom'));
  assert.ok(ALL_COUNTRIES.length >= 190);
});

test('isSameCity matches case-insensitively and accepts all when buyer chooses All Locations', () => {
  assert.equal(isSameCity('Karachi', ''), true);
  assert.equal(isSameCity('karachi', 'Karachi'), true);
  assert.equal(isSameCity('Lahore', 'Karachi'), false);
  assert.equal(isSameCity('', 'Karachi'), false);
});

test('partitionByBuyerCity puts buyer city first, others below, and hides others with My City Only', () => {
  const items = [
    { id: 1, city: 'Lahore' },
    { id: 2, city: 'Karachi' },
    { id: 3, city: 'Islamabad' },
    { id: 4, city: 'karachi' },
  ];

  const all = partitionByBuyerCity(items, (x) => x.city, '', false);
  assert.equal(all.hasActiveCityFilter, false);
  assert.equal(all.sameCity.length, 4);
  assert.equal(all.otherCities.length, 0);

  const prioritized = partitionByBuyerCity(items, (x) => x.city, 'Karachi', false);
  assert.equal(prioritized.hasActiveCityFilter, true);
  assert.deepEqual(prioritized.sameCity.map((x) => x.id), [2, 4]);
  assert.deepEqual(prioritized.otherCities.map((x) => x.id), [1, 3]);

  const onlyMine = partitionByBuyerCity(items, (x) => x.city, 'Karachi', true);
  assert.equal(onlyMine.hasActiveCityFilter, true);
  assert.deepEqual(onlyMine.sameCity.map((x) => x.id), [2, 4]);
  assert.deepEqual(onlyMine.otherCities, []);
});

test('partitionByBuyerLocation ranks same city -> same country -> rest of world and defaults legacy sellers to Pakistan', () => {
  const items = [
    { id: 1, city: 'London', country: 'United Kingdom' },
    { id: 2, city: 'Islamabad', country: '' }, // legacy Pakistani seller without country saved
    { id: 3, city: 'Lahore', country: 'Pakistan' },
    { id: 4, city: 'Dubai', country: 'United Arab Emirates' },
    { id: 5, city: 'lahore', country: '' }, // legacy Pakistani seller in Lahore
  ];

  assert.equal(resolveSellerCountry({ city: 'Karachi' }), 'Pakistan');
  assert.equal(resolveSellerCountry({ city: 'Dubai', country: 'United Arab Emirates' }), 'United Arab Emirates');

  const res = partitionByBuyerLocation(items, (x) => x, 'Pakistan', 'Lahore', false);
  assert.equal(res.hasActiveLocationFilter, true);
  assert.deepEqual(res.sameCity.map((x) => x.id), [3, 5]);
  assert.deepEqual(res.sameCountry.map((x) => x.id), [2]);
  assert.deepEqual(res.otherLocations.map((x) => x.id), [1, 4]);
  assert.deepEqual(res.otherCities.map((x) => x.id), [2, 1, 4]);

  const countryOnly = partitionByBuyerLocation(items, (x) => x, 'Pakistan', '', false);
  assert.deepEqual(countryOnly.sameCity.map((x) => x.id), [2, 3, 5]);
  assert.deepEqual(countryOnly.otherCities.map((x) => x.id), [1, 4]);

  const myCityOnly = partitionByBuyerLocation(items, (x) => x, 'Pakistan', 'Lahore', true);
  assert.deepEqual(myCityOnly.sameCity.map((x) => x.id), [3, 5]);
  assert.deepEqual(myCityOnly.otherCities, []);
});

test('getSellerCityLabel and getSellerLocationLabel return clean international labels', () => {
  assert.equal(getSellerCityLabel({ city: ' Multan ' }), 'Multan');
  assert.equal(getSellerCityLabel({ city: '' }, 'Quetta'), 'Quetta');
  assert.equal(getSellerCityLabel(null), '');
  assert.equal(getSellerLocationLabel({ city: 'Lahore', country: 'Pakistan' }), 'Lahore');
  assert.equal(getSellerLocationLabel({ city: 'London', country: 'United Kingdom' }), 'London, United Kingdom');
});
