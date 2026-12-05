import test from 'node:test';
import assert from 'node:assert/strict';
import { distance, bearing, clockPosition, cameraHeading } from '../src/geo.js';
import { createHazardChecker } from '../src/hazard-rules.js';
import { matchCommand } from '../src/commands.js';
import { t, STRINGS } from '../src/strings.js';

test('geo: distance, bearing, clock position', () => {
  const a = { lat: 3.0, lon: 101.0 };
  assert.ok(Math.abs(distance(a, { lat: 3.001, lon: 101.0 }) - 111) < 1); // ~111 m per 0.001 deg lat
  assert.ok(Math.abs(bearing(a, { lat: 3.001, lon: 101.0 }) - 0) < 0.5); // north
  assert.ok(Math.abs(bearing(a, { lat: 3.0, lon: 101.001 }) - 90) < 0.5); // east
  assert.equal(clockPosition(0, 0), 12);
  assert.equal(clockPosition(90, 0), 3);
  assert.equal(clockPosition(0, 90), 9); // target north, facing east -> on the left
  assert.equal(clockPosition(350, 0), 12);
});

test('geo: camera heading with phone upright', () => {
  assert.ok(Math.abs(cameraHeading(0, 90, 0) - 0) < 0.5); // top was north when flat -> camera faces north
  assert.ok(Math.abs(cameraHeading(90, 90, 0) - 270) < 0.5); // alpha 90 = rotated CCW -> west
  assert.equal(cameraHeading(0, 0, 0), null); // flat: camera points at the ground
});

const det = (name, x, y, w, h) => ({ boundingBox: { originX: x, originY: y, width: w, height: h }, categories: [{ categoryName: name, score: 0.9 }] });

test('hazards: close person in the middle is an obstacle, with 5 s cooldown', () => {
  const check = createHazardChecker();
  const person = det('person', 250, 50, 140, 300); // 640x480 frame, centred, 62% tall
  assert.deepEqual(check([person], 640, 480, 0), { type: 'obstacle' });
  assert.equal(check([person], 640, 480, 1000), null); // cooldown
  assert.deepEqual(check([person], 640, 480, 6000), { type: 'obstacle' });
});

test('hazards: far or off-centre objects are ignored', () => {
  const check = createHazardChecker();
  assert.equal(check([det('person', 300, 200, 40, 100)], 640, 480, 0), null); // small
  assert.equal(check([det('chair', 0, 50, 100, 400)], 640, 480, 0), null); // at the edge
});

test('hazards: big centred vehicle wins over obstacle', () => {
  const check = createHazardChecker();
  assert.deepEqual(check([det('motorcycle', 160, 60, 320, 380)], 640, 480, 0), { type: 'vehicle', label: 'motorbike' });
});

test('hazards: growing vehicle is approaching', () => {
  const check = createHazardChecker();
  assert.equal(check([det('car', 280, 200, 80, 60)], 640, 480, 0), null); // small, not yet growing
  assert.deepEqual(check([det('car', 270, 190, 100, 75)], 640, 480, 400), { type: 'vehicle', label: 'car' });
});

test('commands', () => {
  assert.deepEqual(matchCommand('Take me to 7-Eleven.'), { cmd: 'route', arg: '7-Eleven' });
  assert.deepEqual(matchCommand('带我去7-Eleven'), { cmd: 'route', arg: '7-Eleven' });
  assert.equal(matchCommand('stop navigation').cmd, 'stopRoute');
  assert.equal(matchCommand('Stop').cmd, 'stop');
  assert.equal(matchCommand("What's around me?").cmd, 'around');
  assert.equal(matchCommand('switch to Chinese').cmd, 'langZh');
  assert.equal(matchCommand('Is this Chinese food?').cmd, 'ask'); // "chinese" inside a question is not a command
  assert.equal(matchCommand('yes please').cmd, 'yes');
  assert.deepEqual(matchCommand("What's in front of me?"), { cmd: 'ask', arg: "What's in front of me" });
  // Chinese yes only as a whole short reply
  assert.equal(matchCommand('好的').cmd, 'yes');
  assert.equal(matchCommand('好看吗？').cmd, 'ask');
  assert.equal(matchCommand('要多久').cmd, 'ask');
});

test('commands: Malay', () => {
  assert.deepEqual(matchCommand('Bawa saya ke 7-Eleven'), { cmd: 'route', arg: '7-Eleven' });
  assert.equal(matchCommand('berhenti navigasi').cmd, 'stopRoute');
  assert.equal(matchCommand('Berhenti').cmd, 'stop');
  assert.equal(matchCommand('cari pintu masuk').cmd, 'entrance');
  assert.equal(matchCommand('Apa ada di sekeliling saya?').cmd, 'around');
  assert.equal(matchCommand('Saya di mana?').cmd, 'around');
  assert.equal(matchCommand('ulang').cmd, 'repeat');
  assert.equal(matchCommand('tukar ke Bahasa Melayu').cmd, 'langMs');
  assert.equal(matchCommand('switch to Malay').cmd, 'langMs');
  assert.equal(matchCommand('cakap perlahan sikit').cmd, 'slower');
  assert.equal(matchCommand('Ya').cmd, 'yes');
  assert.equal(matchCommand('Apa di depan saya?').cmd, 'ask');
});

test('strings fill placeholders and fall back to English', () => {
  assert.equal(t('en', 'vehicle', { label: 'Car' }), 'Stop. Car ahead.');
  assert.equal(t('zh', 'vehicle', { label: '汽车' }), '停！前方有汽车。');
  assert.equal(t('ms', 'vehicle', { label: 'kereta' }), 'Berhenti! Ada kereta di depan.');
  assert.equal(t('xx', 'obstacle'), 'Obstacle ahead.');
  for (const k of Object.keys(STRINGS.en)) assert.ok(STRINGS.ms[k] && STRINGS.zh[k], `missing translation: ${k}`);
});
