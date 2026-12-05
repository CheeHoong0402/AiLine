// Geocode pick rule: the first result's name decides WHAT, the nearest with that name decides WHERE.
import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/geocode.js';

const feature = (name, lat, lon) => ({ properties: { name }, geometry: { coordinates: [lon, lat] } });
async function pick(features) {
  process.env.ORS_API_KEY = 'test';
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ features }) });
  let out;
  const res = { status: () => res, json: (o) => (out = o) };
  await handler({ query: { text: 'x', lat: '3.0556', lon: '101.6999' } }, res);
  return out;
}

test('geocode: chain store gives the nearest branch', async () => {
  // Real order seen near APU: the first 7-Eleven is 2.4 km away, another is 1.2 km.
  const out = await pick([feature('7-Eleven', 3.071996, 101.714759), feature('7-Eleven', 3.063878, 101.707937), feature('KFC', 3.056, 101.7)]);
  assert.deepEqual(out, { name: '7-Eleven', lat: 3.063878, lon: 101.707937 });
});

test('geocode: a different, nearer name does not win', async () => {
  const out = await pick([feature('Stesen LRT Bukit Jalil', 3.058931, 101.692183), feature('SP17 Bukit Jalil', 3.0566, 101.7)]);
  assert.equal(out.name, 'Stesen LRT Bukit Jalil');
});

test('geocode: no results is null', async () => {
  assert.equal(await pick([]), null);
});
