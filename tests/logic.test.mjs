// 单元测试：保留全部原有测试并新增 3D 立体声雷达、头部危险与方位声道测试
import test from 'node:test';
import assert from 'node:assert/strict';
import { distance, bearing, clockPosition, cameraHeading } from '../src/geo.js';
import { createHazardChecker, createSpatialRadar, sideToPan } from '../src/hazard-rules.js';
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

test('hazards: person walking at you in the venue aisle (real boxes, portrait 800x1422)', () => {
  const W = 800, H = 1422, box = (cx, w, h) => det('person', cx * W - (w * W) / 2, 100, w * W, h * H);
  assert.equal(createHazardChecker()([box(0.52, 0.2, 0.37)], W, H, 0), null); // ~3 m away: not yet
  assert.deepEqual(createHazardChecker()([box(0.39, 0.25, 0.43)], W, H, 0), { type: 'obstacle' }); // ~2.5 m (f_027): warn now
  assert.deepEqual(createHazardChecker()([box(0.31, 0.6, 0.98)], W, H, 0), { type: 'obstacle' }); // right in front, centre a bit left (f_030)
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

test('radar: harmless far background objects stay silent and count toward silence ratio', () => {
  const radar = createSpatialRadar();
  const res = radar(
    [det('chair', 30, 260, 60, 80), det('person', 540, 220, 50, 90)],
    640,
    480,
    0,
  );
  assert.equal(res.pulse, null);
  assert.equal(res.headHazard, null);
  assert.equal(res.silencedCount, 2);
  assert.equal(res.totalCount, 2);
});

test('radar: stereo pan maps left, center and right accurately', () => {
  const radar = createSpatialRadar();
  // 左侧头部悬空障碍 -> pan = -0.95
  const left = radar([det('potted plant', 20, 30, 200, 160)], 640, 480, 0);
  assert.equal(left.pulse.kind, 'head');
  assert.equal(left.pulse.pan, -0.95);
  // 中间地面障碍 -> pan = 0
  const center = radar([det('person', 240, 180, 160, 260)], 640, 480, 100);
  assert.equal(center.pulse.kind, 'ground');
  assert.equal(center.pulse.pan, 0);
  // 右侧头部悬空障碍 -> pan = +0.95
  const right = radar([det('traffic light', 420, 20, 200, 160)], 640, 480, 200);
  assert.equal(right.pulse.kind, 'head');
  assert.equal(right.pulse.pan, 0.95);
});

test('radar: head-height close hazard triggers voice alert with 5 s cooldown', () => {
  const radar = createSpatialRadar();
  const awning = det('umbrella', 20, 20, 260, 200); // 左上方大面积悬空物（面积 ~16.9%）
  const first = radar([awning], 640, 480, 0);
  assert.deepEqual(first.headHazard, { pan: -0.95, side: 'headLeft' });
  assert.equal(radar([awning], 640, 480, 1000).headHazard, null); // 5 秒冷却内不重复
  assert.deepEqual(radar([awning], 640, 480, 6000).headHazard, { pan: -0.95, side: 'headLeft' });

  // 站立行人即使处于画面中上部也绝不能误判为“头部悬空障碍（请低头）”
  const standingPerson = det('person', 220, 60, 180, 260);
  const resPerson = radar([standingPerson], 640, 480, 12000);
  assert.equal(resPerson.pulse.kind, 'ground');
  assert.equal(resPerson.headHazard, null);
});

test('radar: closer obstacle speeds up pulse interval and vehicle wins priority', () => {
  const radar = createSpatialRadar();
  const mid = radar([det('person', 250, 220, 130, 200)], 640, 480, 0);
  const close = radar([det('person', 200, 130, 240, 340)], 640, 480, 100);
  assert.ok(close.pulse.intervalMs < mid.pulse.intervalMs);

  const mixed = radar(
    [det('umbrella', 20, 20, 220, 170), det('motorcycle', 220, 180, 200, 200)],
    640,
    480,
    200,
  );
  assert.equal(mixed.pulse.kind, 'vehicle');
  assert.equal(sideToPan('sideLeft'), -0.95);
  assert.equal(sideToPan('sideRight'), 0.95);
  assert.equal(sideToPan('sideAhead'), 0);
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
