import test from 'node:test';
import assert from 'node:assert/strict';

const store = {};
globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = v) };
const { getSettings, setSettings } = await import('../src/settings.js');

test('settings: walkway check on, phone model engine by default', () => {
  delete store['ailine-settings'];
  assert.equal(getSettings().pathCheck, true);
  assert.equal(getSettings().cloudPath, false);
  // a phone that saved the ILMU default (v3) gets the phone model, other choices kept
  store['ailine-settings'] = JSON.stringify({ lang: 'zh', pathCheck: false, cloudPath: true, v: 3 });
  assert.equal(getSettings().cloudPath, false);
  assert.equal(getSettings().pathCheck, false);
  assert.equal(getSettings().lang, 'zh');
  // switching to ILMU after that sticks
  assert.equal(setSettings({ cloudPath: true }).cloudPath, true);
  assert.equal(getSettings().cloudPath, true);
});
