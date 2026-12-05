// Android Chrome sometimes swallows an utterance (often right after cancel()) and never fires onend/onerror.
// The queue must not wait for it forever: later hazard alerts must still be spoken.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const spoken = [];
let swallowNext = true;
globalThis.window = {
  speechSynthesis: {
    speaking: false,
    pending: false,
    cancel() {},
    speak(u) {
      if (!u.text) return;
      spoken.push(u.text);
      if (swallowNext) return (swallowNext = false); // swallowed: no sound, no onend, ever
      setTimeout(() => u.onend?.(), 50);
    },
  },
};
globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
globalThis.localStorage = { getItem: () => null, setItem() {} };
const { speak } = await import('../src/speech.js');

test('a swallowed alert does not block the next alerts', async () => {
  speak('Steps ahead.', 1);
  await new Promise((r) => setTimeout(r, 200));
  speak('Path blocked ahead.', 1);
  await new Promise((r) => setTimeout(r, 4000));
  assert.ok(spoken.filter((t) => t === 'Steps ahead.').length >= 2, `swallowed alert retried: ${spoken}`);
  assert.ok(spoken.includes('Path blocked ahead.'), `next alert spoken: ${spoken}`);
});
