import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { viewRects, headProbs, createSmoother, toCode, l2norm } from '../src/local-rules.js';
import { parsePathReply } from '../src/path-rules.js';

test('portrait frame: whole frame letterboxed + lower square as floor view', () => {
  const [whole, floor] = viewRects(800, 1422, 256, 1.2);
  assert.deepEqual([whole.dw, whole.dh, whole.dy], [144, 256, 0]);
  assert.equal(whole.dx, 56);
  assert.deepEqual([floor.sy, floor.sw, floor.sh, floor.dw, floor.dh], [622, 800, 800, 256, 256]);
});

test('landscape frame: no floor view, both views are the whole frame', () => {
  const [whole, floor] = viewRects(1280, 720, 256, 1.2);
  assert.deepEqual(floor, whole);
  assert.deepEqual([whole.dw, whole.dh, whole.dy], [256, 144, 56]);
});

test('head: normalises each view, picks the class the weights point to', () => {
  const head = { W: [[1, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 5]], b: [0, -9, 0] };
  const p = headProbs([3, 0], [0, 2], head); // -> x = [1,0,0,1]
  assert.ok(Math.abs(p.reduce((a, b) => a + b) - 1) < 1e-9);
  assert.equal(toCode(p, ['clear', 'hole', 'stairs']), 'STEPS');
  assert.equal(toCode([0.1, 0, 0.2, 0.7], ['clear', 'hole', 'stairs', 'blocked']), 'BLOCKED');
  assert.deepEqual(l2norm([0, 0]), [0, 0]);
});

test('smoothing: one stray stairs frame among clear frames stays clear', () => {
  const s = createSmoother(3), C = ['clear', 'hole', 'stairs'];
  toCode(s([0.9, 0, 0.1]), C);
  toCode(s([0.9, 0, 0.1]), C);
  assert.equal(toCode(s([0.3, 0, 0.7]), C), 'CLEAR');
});

test('local codes are understood by the existing alert rules', () => {
  assert.equal(parsePathReply('STEPS').key, 'pathSteps');
  assert.equal(parsePathReply('HOLE').key, 'pathHole');
  assert.equal(parsePathReply('CLEAR'), null);
});

test('shipped head matches the model: 4 classes x 2 views x 512', () => {
  const h = JSON.parse(readFileSync(new URL('../models/walkway/head.json', import.meta.url)));
  assert.deepEqual(h.classes, ['clear', 'hole', 'stairs', 'blocked']);
  assert.equal(h.W.length, 4);
  assert.equal(h.W[0].length, 1024);
});
