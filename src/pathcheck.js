// Continuous walkway check. Local first: the on-phone model (src/localpath.js: stairs, holes) runs offline and free.
// Cloud (ILMU: holes, drains, walkway ending, blocked walkway, steps) is used only when the "cloudPath" setting is on
// (off by default: it uploads a photo every ~1.5 s) and the local model can't load or is too slow on this phone.
// Both are on only while the "pathCheck" setting is on.
import { checkPath, visionBusy } from './vision.js';
import { createPathAlerter } from './path-rules.js';
import { getSettings } from './settings.js';
import { loadLocalPath, localCheck } from './localpath.js';

const INTERVAL_MS = 1500; // TUNE: gap between checks. Gap + answer time, times walking speed, must stay under the ~6 m look-ahead.
const BACKOFF_MS = 10000; // after an error, wait before trying again
const LOCAL_MAX_MS = 2500; // TUNE: a local check slower than this, 3 times in a row, means this phone is too slow: use the cloud
const SLOW_STRIKES = 3;
// Last walkway result for the on-screen HUD (demo mode or ?debug): what the check is really doing on this phone.
export const pathStatus = { text: 'not started', ms: 0 };
// Local model on by default (user call 12-06); the cloud check is opt-in via the cloudPath setting.
const USE_LOCAL_MODEL = true;

export function startPathCheck(video, onAlert) {
  const check = createPathAlerter();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let local = false, slow = 0;
  if (USE_LOCAL_MODEL)
    loadLocalPath()
      .then(() => (local = true))
      .catch((e) => console.warn('local walkway model unavailable:', e.message));

  (async function loop() {
    for (;;) {
      await sleep(INTERVAL_MS);
      if (!getSettings().pathCheck) pathStatus.text = 'OFF (Settings / say "path check on")';
      if (document.hidden || !getSettings().pathCheck || !video.videoWidth) continue;
      try {
        let code;
        if (local) {
          const t = performance.now();
          code = await localCheck(video);
          slow = performance.now() - t > LOCAL_MAX_MS ? slow + 1 : 0;
          if (slow >= SLOW_STRIKES) (local = false), console.warn('local walkway model too slow on this phone');
        } else if (!getSettings().cloudPath) {
          pathStatus.text = USE_LOCAL_MODEL ? 'local model not ready (cloud off)' : 'cloud off';
          continue;
        } else {
          // Cloud: skip when offline or while a user question / entrance search is in flight (never overlap).
          if (!navigator.onLine) (pathStatus.text = 'offline'), (pathStatus.ms = 0);
          if (!navigator.onLine || visionBusy()) continue;
          const t = performance.now();
          try {
            code = await checkPath(video);
          } finally {
            pathStatus.ms = Math.round(performance.now() - t);
          }
        }
        pathStatus.text = String(code);
        const hit = check(code, performance.now());
        if (hit && getSettings().pathCheck) onAlert(hit);
      } catch (e) {
        console.warn('path check:', e.message);
        pathStatus.text = `error: ${e.name === 'TimeoutError' ? 'too slow' : e.message}`;
        if (local) (local = false), console.warn('local walkway model failed'); // give up on it once, don't keep retrying a broken model
        else if (e.name !== 'TimeoutError') await sleep(BACKOFF_MS); // a slow answer: just try the next frame, no 10 s pause
      }
    }
  })();
}
