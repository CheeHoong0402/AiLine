// Tap-to-talk speech recognition (BUILD_SPEC §8). Needs internet (Chrome's recognition service).
import { getSettings, SPEECH_LANG } from './settings.js';

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;

// Returns null when the browser has no speech recognition.
export function createListener({ onText, onStart, onStop }) {
  if (!Recognition) return null;
  let rec = null;
  let text = '';
  let timer;
  const stop = () => rec?.stop();
  const armTimer = () => {
    clearTimeout(timer);
    timer = setTimeout(stop, 8000); // auto-stop after 8 s of silence
  };

  return {
    toggle() {
      if (rec) return stop(); // second tap stops listening
      text = '';
      rec = new Recognition();
      rec.lang = SPEECH_LANG[getSettings().lang] ?? 'en-US';
      // Non-continuous mode: Chrome Android's continuous mode duplicates results. It also ends on its own after the user pauses.
      rec.continuous = false;
      rec.interimResults = false;
      rec.onspeechstart = armTimer;
      rec.onresult = (e) => (text = e.results[0][0].transcript);
      rec.onerror = (e) => console.warn('speech recognition:', e.error); // onend still fires
      rec.onend = () => {
        clearTimeout(timer);
        rec = null;
        onStop();
        if (text.trim()) onText(text);
      };
      rec.start();
      onStart();
      armTimer();
    },
  };
}
