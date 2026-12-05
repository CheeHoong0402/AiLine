import test from 'node:test';
import assert from 'node:assert/strict';

const store = {};
globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = v) };
const { getSettings, setSettings } = await import('../src/settings.js');

test('settings: walkway check on (phone model), cloud walkway check off by default', () => {
  delete store['ailine-settings'];
  assert.equal(getSettings().pathCheck, true);
  assert.equal(getSettings().cloudPath, false);
  // a phone that saved settings before cloudPath existed also gets it off
  store['ailine-settings'] = JSON.stringify({ lang: 'zh', pathCheck: true, v: 2 });
  assert.equal(getSettings().cloudPath, false);
  assert.equal(setSettings({ cloudPath: true }).cloudPath, true);
  assert.equal(getSettings().cloudPath, true);
});
