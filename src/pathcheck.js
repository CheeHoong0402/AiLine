// Continuous walkway check: holes, open drains, walkway ending, blocked walkway, steps.
// Unlike the on-phone hazard detector, this sends a frame to the cloud model every cycle,
// so it is on only while the "pathCheck" setting is on (voice: "path check off").
import { checkPath, visionBusy } from './vision.js';
import { createPathAlerter } from './path-rules.js';
import { getSettings } from './settings.js';

const INTERVAL_MS = 1500; // TUNE: gap between checks. Gap + answer time, times walking speed, must stay under the ~6 m look-ahead.
const BACKOFF_MS = 10000; // after an error, wait before trying again

export function startPathCheck(video, onAlert) {
  const check = createPathAlerter();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  (async function loop() {
    for (;;) {
      await sleep(INTERVAL_MS);
      // Skip (never overlap): tab hidden, offline, turned off, camera not ready, or a user question / entrance search in flight.
      if (document.hidden || !navigator.onLine || !getSettings().pathCheck || !video.videoWidth || visionBusy()) continue;
      try {
        const hit = check(await checkPath(video), performance.now());
        if (hit && getSettings().pathCheck) onAlert(hit);
      } catch (e) {
        console.warn('path check:', e.message);
        await sleep(BACKOFF_MS);
      }
    }
  })();
}
