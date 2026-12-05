// Startup, permissions and wiring (BUILD_SPEC §14). The whole screen is one button.
import { getSettings, setSettings } from './settings.js';
import { t } from './strings.js';
import { speak, beep, unlockAudio, repeatLast } from './speech.js';
import { startHazards } from './hazards.js';
import { createListener } from './listen.js';
import { askVision } from './vision.js';
import { matchCommand } from './commands.js';
import { startRoute, stopRoute, loadRoute, briefRoute, onPosition as routeOnPosition } from './route.js';
import { startPathCheck } from './pathcheck.js';
import { startEntrance, stopEntrance } from './entrance.js';
import { startDemo } from './demo.js';
import { distance, bearing, clockPosition, cameraHeading } from './geo.js';

const $ = (id) => document.getElementById(id);
const video = $('cam');
const talk = $('talk');
const status = $('status');

const lang = () => getSettings().lang;
const say = (key, vars, priority = 3) => speak(t(lang(), key, vars), priority);
const show = (text) => (status.textContent = text);

let started = false;
let here = null; // { lat, lon }
let heading = null; // degrees, direction the camera faces
let compassSeen = false;
let awaitingEntrance = null; // place name after the arrival prompt
let demo = null;

const listener = createListener({
  onStart: () => (beep(1200, 80), show('Listening…')),
  onStop: () => (beep(500, 80), show('Tap to speak')),
  onText: handle,
});

show(t(lang(), 'start'));
// A blind user's tap on this link would leave the page and kill camera + route, so show it only in demo mode.
$('settings').hidden = !(new URLSearchParams(location.search).has('demo') || getSettings().demo);
talk.addEventListener('click', () => {
  if (!started) return start();
  if (!listener) return say('noSpeech');
  listener.toggle();
});

async function start() {
  started = true;
  unlockAudio();
  show('Starting…');

  // Keep the screen on: a locked phone stops the camera and hazard alerts. The lock drops when the tab is hidden, so re-take it.
  const keepAwake = () => navigator.wakeLock?.request('screen').catch((e) => console.warn('wake lock:', e.message));
  keepAwake();
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && keepAwake());

  navigator.mediaDevices
    .getUserMedia({ video: { facingMode: 'environment' }, audio: false })
    .then((stream) => {
      video.srcObject = stream;
      return video.play();
    })
    .then(() => (startPathCheck(video, onPathAlert), startHazards(video, onHazard))) // walkway check runs even if the on-phone detector fails to load
    .then(() => (say('ready', {}, 2), show('Tap to speak')))
    .catch((e) => (console.error(e), say('noCamera', {}, 2)));

  if (typeof DeviceOrientationEvent?.requestPermission === 'function') {
    await DeviceOrientationEvent.requestPermission().catch(() => {});
  }
  addEventListener('deviceorientationabsolute', (e) => {
    if (e.alpha == null) return;
    const h = cameraHeading(e.alpha, e.beta, e.gamma);
    if (h != null) (heading = h), (compassSeen = true);
  });

  navigator.geolocation?.watchPosition(
    (p) => {
      if (demo) return; // demo mode owns the position
      here = { lat: p.coords.latitude, lon: p.coords.longitude };
      // Fallback when there is no compass: walking direction from GPS.
      if (!compassSeen && Number.isFinite(p.coords.heading)) heading = p.coords.heading;
      onArrival(routeOnPosition(here));
    },
    (e) => console.warn('location:', e.message),
    { enableHighAccuracy: true },
  );

  addEventListener('offline', () => say('offline', {}, 2));
  if (new URLSearchParams(location.search).has('demo') || getSettings().demo) toggleDemo();
}

function onHazard(h) {
  beep(880, 150);
  navigator.vibrate?.(200);
  const label = t(lang(), h.label === 'vehicle' ? 'vehicle_generic' : h.label);
  const text = h.type === 'vehicle' ? t(lang(), 'vehicle', { label }) : t(lang(), 'obstacle');
  speak(text, 1);
  show(text);
}

// Walkway alert from the cloud check: a lower beep than the on-phone hazard beep, so the two are told apart.
function onPathAlert({ key, side }) {
  beep(520, 250);
  navigator.vibrate?.([100, 80, 100]);
  const text = t(lang(), key, { side: t(lang(), side) });
  speak(text, 1);
  show(text);
}

function onArrival(place) {
  if (place) awaitingEntrance = place;
}

async function handle(text) {
  show(`“${text}”`);
  const { cmd, arg } = matchCommand(text);
  try {
    switch (cmd) {
      case 'route':
        if (!here) return say('noLocation');
        return await startRoute(arg, here);
      case 'stopRoute':
        stopRoute();
        demo?.stop();
        demo = null;
        return say('routeStopped', {}, 2);
      case 'entrance':
        return findEntrance(awaitingEntrance);
      case 'yes':
        if (awaitingEntrance) return findEntrance(awaitingEntrance);
        return await ask(text);
      case 'stop':
        if (stopEntrance()) say('entranceStopped');
        return;
      case 'pathOn':
      case 'pathOff':
        setSettings({ pathCheck: cmd === 'pathOn' });
        return say(cmd, {}, 2);
      case 'around':
        return await around();
      case 'repeat':
        return repeatLast(t(lang(), 'noRepeat'));
      case 'langZh':
      case 'langEn':
      case 'langMs':
        setSettings({ lang: { langZh: 'zh', langEn: 'en', langMs: 'ms' }[cmd] });
        return say('langChanged');
      case 'faster':
      case 'slower': {
        const step = cmd === 'faster' ? 0.2 : -0.2;
        const r = Math.min(2, Math.max(0.6, Math.round((getSettings().rate + step) * 10) / 10));
        setSettings({ rate: r });
        return say('rate', { r });
      }
      default:
        return await ask(text);
    }
  } catch (e) {
    console.error(e);
    say(!navigator.onLine ? 'offline' : cmd === 'route' ? 'routeError' : 'error');
  }
}

async function ask(question) {
  speak(await askVision(video, question), 3);
}

function findEntrance(place) {
  awaitingEntrance = null;
  startEntrance(video, place);
}

// Far layer: map + GPS + compass (BUILD_SPEC §10).
async function around() {
  if (!here) return say('noLocation');
  const res = await fetch(`/api/places?lat=${here.lat}&lon=${here.lon}`, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`places ${res.status}`);
  const places = (await res.json())
    .map((p) => ({ ...p, m: distance(here, p) }))
    .sort((a, b) => a.m - b.m)
    .slice(0, 3);
  if (!places.length) return say('nothingAround');
  const parts = places.map((p) => {
    const m = Math.round(p.m);
    return heading == null
      ? t(lang(), 'placeNoDir', { name: p.name, m })
      : t(lang(), 'place', { name: p.name, m, clock: clockPosition(bearing(here, p), heading) });
  });
  speak(t(lang(), 'mapPrefix') + parts.join(' '), 3);
}

// Hidden switch: ?demo=1, the setting, or triple-tap the top-left corner.
async function toggleDemo() {
  if (demo) {
    demo.stop();
    demo = null;
    stopRoute();
    return say('routeStopped', {}, 2);
  }
  say('demo', {}, 2);
  demo = await startDemo(
    (json, name) => (loadRoute(json, name, true), briefRoute(json)),
    (p) => {
      here = p;
      onArrival(routeOnPosition(p));
    },
  );
}

let cornerTaps = [];
$('corner').addEventListener('click', (e) => {
  e.stopPropagation();
  const now = Date.now();
  cornerTaps = [...cornerTaps.filter((t0) => now - t0 < 800), now];
  if (cornerTaps.length < 3) return;
  cornerTaps = [];
  if (started) return toggleDemo();
  const auto = new URLSearchParams(location.search).has('demo') || getSettings().demo; // start() already turns demo on
  start().then(() => auto || toggleDemo());
});
