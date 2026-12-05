// Walkway check parsing + cooldown, and the pre-departure briefing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parsePathReply, createPathAlerter } from '../src/path-rules.js';
import { routeFacts, briefingText } from '../src/briefing.js';

test('walkway: fixed codes parse, anything else is ignored', () => {
  assert.deepEqual(parsePathReply('DRAIN LEFT'), { key: 'pathDrain', side: 'sideLeft' });
  assert.deepEqual(parsePathReply(' hole ahead. '), { key: 'pathHole', side: 'sideAhead' });
  assert.deepEqual(parsePathReply('END'), { key: 'pathEnd', side: 'sideAhead' });
  assert.equal(parsePathReply('CLEAR'), null);
  assert.equal(parsePathReply('The path looks clear and there is a drain far away.'), null);
  assert.equal(parsePathReply(''), null);
  assert.equal(parsePathReply(undefined), null);
});

test('walkway: cooldown per type and overall', () => {
  const check = createPathAlerter({ sameTypeMs: 8000, anyMs: 3000 });
  assert.ok(check('DRAIN LEFT', 0));
  assert.equal(check('DRAIN LEFT', 5000), null); // same type within 8 s
  assert.equal(check('HOLE AHEAD', 1000), null); // any alert within 3 s
  assert.ok(check('HOLE AHEAD', 4000));
  assert.ok(check('DRAIN RIGHT', 9000));
  assert.equal(check('CLEAR', 20000), null);
});

const placeholder = JSON.parse(await readFile(new URL('./fixtures/route-placeholder.json', import.meta.url), 'utf8'));

test('briefing: no map detail says so, never "safe"', () => {
  const f = routeFacts(placeholder);
  assert.deepEqual([f.metres, f.minutes, f.turns, f.hasMapDetail], [100, 1, 1, false]);
  assert.equal(briefingText(f, 'en'), 'About 100 metres, roughly a 1-minute walk. Turns: 1. The map has no footpath details for this route.');
});

test('briefing: road, steps, unpaved, steep from ORS extras', () => {
  // Hand-made extras in the shape the ORS docs describe ({ values, summary: [{ value, distance, amount }] }), NOT a real response.
  const json = structuredClone(placeholder);
  json.features[0].properties.extras = {
    waytypes: { summary: [{ value: 3, distance: 64, amount: 64 }, { value: 7, distance: 30, amount: 30 }, { value: 8, distance: 6, amount: 6 }] },
    surface: { summary: [{ value: 3, distance: 75, amount: 75 }, { value: 11, distance: 25, amount: 25 }] },
    steepness: { summary: [{ value: 0, distance: 90, amount: 90 }, { value: -3, distance: 10, amount: 10 }] },
  };
  const f = routeFacts(json);
  assert.deepEqual([f.roadM, f.hasSteps, f.unpavedM, f.steep], [64, true, 25, true]);
  const en = briefingText(f, 'en');
  assert.match(en, /About 60 metres are along a road with no footpath/);
  assert.match(en, /steps on the way.*unpaved.*steep slope.*walkway check on/);
  assert.match(briefingText(f, 'ms'), /tanpa laluan pejalan kaki/);
  // Nothing found on the map: still no reassurance, only the caveat.
  json.features[0].properties.extras = { waytype: { summary: [{ value: 7, distance: 100, amount: 100 }] } };
  assert.equal(briefingText(routeFacts(json), 'en'), 'About 100 metres, roughly a 1-minute walk. Turns: 1. The map may miss holes and drains. Say "walkway check on" to have me watch for them.');
});
