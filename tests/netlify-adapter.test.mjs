import test from 'node:test';
import assert from 'node:assert/strict';
import api from '../netlify/functions/api.mjs';

const call = (path, init) => api(new Request(`https://example.netlify.app${path}`, init));

test('netlify adapter: unknown api is 404', async () => {
  assert.equal((await call('/api/nope')).status, 404);
});

test('netlify adapter: passes status and JSON from the handler', async () => {
  const res = await call('/api/vision', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /JPEG data URL/);
});

test('netlify adapter: query string reaches the handler', async () => {
  const res = await call('/api/places?lat=999&lon=0');
  assert.equal(res.status, 400);
});

test('netlify adapter: invalid JSON body is 400', async () => {
  const res = await call('/api/route', { method: 'POST', body: '{not json' });
  assert.equal(res.status, 400);
});
