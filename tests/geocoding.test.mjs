import test from 'node:test';
import assert from 'node:assert/strict';
import { locationFromUrl } from '../site/src/geocoding.js';

function withSearch(search, run) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'location');
  Object.defineProperty(globalThis, 'location', { value: { search, href: `https://weather.wenxuanxu.uk/${search}` }, configurable: true });
  try {
    return run();
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'location', descriptor);
    else delete globalThis.location;
  }
}

test('locationFromUrl returns null when lat/lon params are absent instead of defaulting to (0,0)', () => {
  assert.equal(withSearch('', () => locationFromUrl()), null);
  assert.equal(withSearch('?foo=1', () => locationFromUrl()), null);
  assert.equal(withSearch('?lat=&lon=', () => locationFromUrl()), null);
  assert.equal(withSearch('?lat=25.03', () => locationFromUrl()), null);
});

test('locationFromUrl honours explicit valid coordinates and rejects out-of-range values', () => {
  const place = withSearch('?lat=25.0418&lon=121.5354&name=Taipei', () => locationFromUrl());
  assert.equal(place.latitude, 25.0418);
  assert.equal(place.longitude, 121.5354);
  assert.equal(place.name, 'Taipei');
  assert.equal(withSearch('?lat=95&lon=10', () => locationFromUrl()), null);
  assert.equal(withSearch('?lat=abc&lon=10', () => locationFromUrl()), null);
});
