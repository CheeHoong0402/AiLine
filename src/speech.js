// Priority speech queue + beep (BUILD_SPEC §6).
// 1 = hazard (cuts off everything), 2 = route (interrupts answers), 3 = answers / general.
import { getSettings, SPEECH_LANG } from './settings.js';

const synth = window.speechSynthesis;
const queue = [];
let current = null;
let lastMessage = '';
let audio = null;

// Must run inside a user gesture: browsers block audio until the first tap.
export function unlockAudio() {
  audio ??= new AudioContext();
  audio.resume();
  synth.speak(new SpeechSynthesisUtterance(''));
}

export function beep(freq = 880, ms = 150) {
  if (!audio) return;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.frequency.value = freq;
  gain.gain.value = 0.3;
  osc.connect(gain).connect(audio.destination);
  osc.start();
  osc.stop(audio.currentTime + ms / 1000);
}

export function speak(text, priority = 3) {
  if (!text) return;
  if (current && priority < current.priority) {
    queue.push(current); // resume the interrupted message afterwards
    current = null;
    synth.cancel();
  }
  queue.push({ text, priority });
  queue.sort((a, b) => a.priority - b.priority); // stable sort keeps order within a priority
  setTimeout(pump, 50); // Chrome can drop a speak() issued in the same tick as cancel()
}

export function repeatLast(fallback) {
  speak(lastMessage || fallback, 3);
}

function pump() {
  if (current || !queue.length) return;
  const item = (current = queue.shift());
  if (item.priority > 1) lastMessage = item.text;
  const { lang, rate } = getSettings();
  const u = new SpeechSynthesisUtterance(item.text);
  u.lang = SPEECH_LANG[lang] ?? 'en-US';
  u.rate = rate;
  u.onend = u.onerror = () => {
    if (current !== item) return; // a stale event from a cancelled utterance
    current = null;
    pump();
  };
  synth.speak(u);
}
