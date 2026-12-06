import test from 'node:test';
import assert from 'node:assert/strict';

const store = {};
globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = v) };
const { getSettings, setSettings } = await import('../src/settings.js');

test('settings: walkway check on, ILMU engine by default', () => {
  delete store['ailine-settings'];
  assert.equal(getSettings().pathCheck, true);
  assert.equal(getSettings().cloudPath, true);
  // a phone that saved the old phone-model default (v2) gets ILMU, other choices kept
  store['ailine-settings'] = JSON.stringify({ lang: 'zh', pathCheck: false, cloudPath: false, v: 2 });
  assert.equal(getSettings().cloudPath, true);
  assert.equal(getSettings().pathCheck, false);
  assert.equal(getSettings().lang, 'zh');
  // switching to the phone model after that sticks
  assert.equal(setSettings({ cloudPath: false }).cloudPath, false);
  assert.equal(getSettings().cloudPath, false);
});
