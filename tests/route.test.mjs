// Route announcements with GPS drift. route.js imports browser-only modules, so stub just enough of the browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const said = [];
globalThis.window = { speechSynthesis: { speak: (u) => setTimeout(() => u.onend?.(), 0), cancel() {} } };
globalThis.SpeechSynthesisUtterance = class { constructor(text) { said.push(text); } };
globalThis.localStorage = { getItem: () => null, setItem() {} };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: false } });

const { loadRoute, onPosition } = await import('../src/route.js');
const json = JSON.parse(await readFile(new URL('./fixtures/route-placeholder.json', import.meta.url), 'utf8'));
const path = json.features[0].geometry.coordinates.map(([lon, lat]) => ({ lat, lon }));

async function walk(offsetLat) {
  said.length = 0;
  loadRoute(json, '7-Eleven');
  for (const c of path) onPosition({ lat: c.lat + offsetLat, lon: c.lon });
  await new Promise((r) => setTimeout(r, 300)); // let the speech queue drain
  return said.join(' | ');
}

test('route: every turn is spoken with good GPS', async () => {
  assert.match(await walk(0.00008), /head north.*turn right.*arrived/i); // ~9 m off
});

test('route: turn still spoken when GPS drifts 22 m off the path', async () => {
  assert.match(await walk(0.0002), /head north.*turn right/i);
});
