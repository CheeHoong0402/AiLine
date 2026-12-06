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

const det = (name, x, y, w, h, score = 0.9) => ({ boundingBox: { originX: x, originY: y, width: w, height: h }, categories: [{ categoryName: name, score }] });

test('hazards: close person in the middle is an obstacle, with 5 s cooldown', () => {
  const check = createHazardChecker();
  const person = det('person', 250, 50, 140, 300); // 640x480 frame, centred, 62% tall
  assert.deepEqual(check([person], 640, 480, 0), { type: 'obstacle', label: 'person' });
  assert.equal(check([person], 640, 480, 1000), null); // cooldown
  assert.deepEqual(check([person], 640, 480, 6000), { type: 'obstacle', label: 'person' });
});

test('hazards: far or off-centre objects are ignored', () => {
  const check = createHazardChecker();
  assert.equal(check([det('person', 300, 200, 40, 100)], 640, 480, 0), null); // small
  assert.equal(check([det('chair', 0, 50, 100, 400)], 640, 480, 0), null); // at the edge
});

test('hazards: person walking at you in the venue aisle (real boxes, portrait 800x1422)', () => {
  const W = 800, H = 1422, box = (cx, w, h) => det('person', cx * W - (w * W) / 2, 100, w * W, h * H);
  assert.deepEqual(createHazardChecker()([box(0.52, 0.2, 0.37)], W, H, 0), { type: 'obstacle', label: 'person' }); // ~3 m away: people warn from 30% now
  assert.deepEqual(createHazardChecker()([box(0.39, 0.25, 0.43)], W, H, 0), { type: 'obstacle', label: 'person' }); // ~2.5 m (f_027)
  assert.deepEqual(createHazardChecker()([box(0.31, 0.6, 0.98)], W, H, 0), { type: 'obstacle', label: 'person' }); // right in front, centre a bit left (f_030)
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
  // 通道偏左的头部悬空障碍 -> pan = -0.95（cx = 200/640 = 0.3125，在 headBand 0.56 内且 < leftCut 0.34）
  const left = radar([det('potted plant', 100, 15, 200, 200)], 640, 480, 0);
  assert.equal(left.pulse.kind, 'head');
  assert.equal(left.pulse.pan, -0.95);
  // 中间地面障碍 -> pan = 0
  const center = radar([det('person', 240, 180, 160, 260)], 640, 480, 100);
  assert.equal(center.pulse.kind, 'ground');
  assert.equal(center.pulse.pan, 0);
  // 通道偏右的头部悬空障碍 -> pan = +0.95（cx = 440/640 = 0.6875，在 headBand 0.56 内且 > rightCut 0.66）
  const right = radar([det('traffic light', 340, 15, 200, 200)], 640, 480, 200);
  assert.equal(right.pulse.kind, 'head');
  assert.equal(right.pulse.pan, 0.95);
});

test('radar: head-height alert only fires for close, confirmed overhead hazards in path', () => {
  const radar = createSpatialRadar();
  // 正前方贴近低垂遮阳棚（面积 360*220 / 307200 = 25.8%，顶部 y=10）
  const awning = det('umbrella', 140, 10, 360, 220);
  // 第 1 帧不播报（防止单帧闪烁误报）
  assert.equal(radar([awning], 640, 480, 0).headHazard, null);
  // 连续第 2 帧确认后才播报
  assert.deepEqual(radar([awning], 640, 480, 200).headHazard, { pan: 0, side: 'headAhead' });
  // 8 秒冷却内不重复
  assert.equal(radar([awning], 640, 480, 5000).headHazard, null);
  assert.deepEqual(radar([awning], 640, 480, 8300).headHazard, { pan: 0, side: 'headAhead' });

  // 室内非悬空危险物（如电视/瓶子/行人）、侧墙远处物体、低置信度检测均不触发头部警报
  const tv = det('tv', 140, 10, 360, 220);
  const sideWallSign = det('stop sign', 0, 10, 160, 220); // 偏离行走通道
  const lowConfAwning = det('umbrella', 140, 10, 360, 220, 0.45);
  const standingPerson = det('person', 220, 60, 180, 260);
  for (const harmless of [tv, sideWallSign, lowConfAwning, standingPerson]) {
    radar([harmless], 640, 480, 20000);
    assert.equal(radar([harmless], 640, 480, 20200).headHazard, null);
  }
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

test('commands: natural ways to ask for directions', () => {
  for (const q of [
    'I want to go to Starbucks', 'Can you take me to Starbucks', 'Please take me to Starbucks', 'Bring me to Starbucks',
    'Navigate me to Starbucks', 'Guide me to Starbucks', 'How do I get to Starbucks', 'Directions to Starbucks',
    "I'd like to go to Starbucks please", '我想去Starbucks', '怎么去Starbucks', 'Saya nak pergi ke Starbucks', 'Tolong bawa saya ke Starbucks',
  ]) assert.deepEqual(matchCommand(q), { cmd: 'route', arg: 'Starbucks' }, q);
  // "the" misleads the map search ("the LRT station" found "The Soru Station" restaurant)
  assert.deepEqual(matchCommand('How do I get to the LRT station?'), { cmd: 'route', arg: 'LRT station' });
  // still questions, not routes
  assert.equal(matchCommand('Is this the way to go to the station?').cmd, 'ask');
  assert.equal(matchCommand('Where does this road go to').cmd, 'ask');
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

test('a person ahead is reported as a person, from about 3-4 m (height >= 30%)', async () => {
  const { createHazardChecker } = await import('../src/hazard-rules.js');
  const box = (h, cx, name) => ({ boundingBox: { originX: cx * 800 - 60, originY: 300, width: 120, height: h * 1422 }, categories: [{ categoryName: name, score: 0.8 }] });
  assert.equal(createHazardChecker()([box(0.25, 0.5, 'person')], 800, 1422, 0), null); // far: quiet
  assert.deepEqual(createHazardChecker()([box(0.32, 0.5, 'person')], 800, 1422, 0), { type: 'obstacle', label: 'person' });
  assert.equal(createHazardChecker()([box(0.32, 0.5, 'chair')], 800, 1422, 0), null); // other things still need 40%
  assert.deepEqual(createHazardChecker()([box(0.45, 0.5, 'chair')], 800, 1422, 0), { type: 'obstacle' });
});
