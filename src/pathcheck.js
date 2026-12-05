// Continuous walkway check. Local first: the on-phone model (src/localpath.js: stairs, holes) runs offline and free.
// Cloud fallback: if the local model can't load or is too slow on this phone, the cloud check (holes, drains,
// walkway ending, blocked walkway, steps) takes over. Both are on only while the "pathCheck" setting is on.
import { checkPath, visionBusy } from './vision.js';
import { createPathAlerter } from './path-rules.js';
import { getSettings } from './settings.js';
import { loadLocalPath, localCheck } from './localpath.js';

const INTERVAL_MS = 1500; // TUNE: gap between checks. Gap + answer time, times walking speed, must stay under the ~6 m look-ahead.
const BACKOFF_MS = 10000; // after an error, wait before trying again
const LOCAL_MAX_MS = 2500; // TUNE: a local check slower than this, 3 times in a row, means this phone is too slow: use the cloud
const SLOW_STRIKES = 3;
// Team call 12-06: the on-phone model false-alarmed on real phones, so the cloud (ILMU) check is used. true = try local first again.
const USE_LOCAL_MODEL = false;

export function startPathCheck(video, onAlert) {
  const check = createPathAlerter();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let local = false, slow = 0;
  if (USE_LOCAL_MODEL)
    loadLocalPath()
      .then(() => (local = true))
      .catch((e) => console.warn('local walkway model unavailable, using cloud:', e.message));

  (async function loop() {
    for (;;) {
      await sleep(INTERVAL_MS);
      if (document.hidden || !getSettings().pathCheck || !video.videoWidth) continue;
      try {
        let code;
        if (local) {
          const t = performance.now();
          code = await localCheck(video);
          slow = performance.now() - t > LOCAL_MAX_MS ? slow + 1 : 0;
          if (slow >= SLOW_STRIKES) (local = false), console.warn('local walkway model too slow on this phone, using cloud');
        } else {
          // Cloud: skip when offline or while a user question / entrance search is in flight (never overlap).
          if (!navigator.onLine || visionBusy()) continue;
          code = await checkPath(video);
        }
        const hit = check(code, performance.now());
        if (hit && getSettings().pathCheck) onAlert(hit);
      } catch (e) {
        console.warn('path check:', e.message);
        if (local) (local = false), console.warn('local walkway model failed, using cloud'); // fall back once, don't keep retrying a broken model
        else await sleep(BACKOFF_MS);
      }
    }
  })();
}
