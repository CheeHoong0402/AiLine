// Find-the-entrance loop (BUILD_SPEC §9). Hazard alerts still interrupt (they are priority 1).
import { askVision } from './vision.js';
import { speak } from './speech.js';
import { t } from './strings.js';
import { getSettings } from './settings.js';

let run = 0;
let active = false;

const question = (place) =>
  `Find the entrance door of ${place || 'this building'}. Reply with its clock position and approximate steps, ` +
  `e.g. 'Entrance at 1 o'clock, about 6 steps.' If no entrance is visible, reply exactly 'Not visible. Turn slowly.'`;

export async function startEntrance(video, place) {
  const id = ++run;
  active = true;
  const until = Date.now() + 60000;
  while (id === run && Date.now() < until) {
    let answer;
    try {
      answer = await askVision(video, question(place));
    } catch {
      answer = t(getSettings().lang, navigator.onLine ? 'error' : 'offline');
    }
    if (id !== run) break; // stopped while waiting for the answer
    speak(answer, 3);
    await new Promise((r) => setTimeout(r, 2000));
  }
  if (id === run) active = false;
}

// Returns true if a search was running.
export function stopEntrance() {
  const was = active;
  active = false;
  run++;
  return was;
}
