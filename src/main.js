// 应用入口、权限申请与模块串联（整屏即为单一大按钮，BUILD_SPEC §14）
import { getSettings, setSettings } from './settings.js';
import { t } from './strings.js';
import { speak, beep, playRadarPulse, getSpeechState, muteForListening, unlockAudio, repeatLast } from './speech.js';
import { startHazards } from './hazards.js';
import { sideToPan } from './hazard-rules.js';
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
const hud = $('hud');

const lang = () => getSettings().lang;
const say = (key, vars, priority = 3) => speak(t(lang(), key, vars), priority);
const show = (text) => (status.textContent = text);
const isDemoQuery = () => new URLSearchParams(location.search).has('demo') || getSettings().demo;

// 注册离线缓存 Service Worker：在开演前打开一次即可缓存 MediaPipe WASM 与模型，现场断网照常探测
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('sw:', e.message));
}

let started = false;
let listening = false; // 语音收音期间暂停雷达滴声，避免麦克风误拾提示音
let here = null; // { lat, lon }
let heading = null; // 摄像头朝向角度
let compassSeen = false;
let awaitingEntrance = null;
let demo = null;

// 3D 倒车雷达状态与 Demo 评委指标（普通盲人模式下 HUD 完全隐藏且零 DOM 开销）
let activePulse = null;
let radarTimer = null;
let silencedTotal = 0;
let detectedTotal = 0;
let lastHudDraw = 0;

function updateHudVisibility() {
  const showDemoUi = Boolean(demo) || isDemoQuery();
  $('settings').hidden = !showDemoUi;
  if (hud) hud.hidden = !showDemoUi;
}

function onRadarUpdate(pulse) {
  activePulse = pulse;
  if (!pulse) {
    if (radarTimer) {
      clearTimeout(radarTimer);
      radarTimer = null;
    }
    return;
  }
  if (!radarTimer) scheduleRadarTick();
}

function scheduleRadarTick() {
  if (!activePulse) {
    radarTimer = null;
    return;
  }
  if (!listening) {
    playRadarPulse(activePulse.pan, activePulse.kind, activePulse.urgency);
  }
  radarTimer = setTimeout(scheduleRadarTick, activePulse.intervalMs);
}

// 仅在 Demo 模式下刷新评委 HUD（200ms 节流，不影响实时检测速度）
function onMetrics({ detectMs, silencedCount, totalCount, pulse }) {
  silencedTotal += silencedCount;
  detectedTotal += totalCount;
  if (!hud || hud.hidden) return;

  const now = performance.now();
  if (now - lastHudDraw < 200) return;
  lastHudDraw = now;

  const ratio = detectedTotal > 0 ? Math.round((silencedTotal / detectedTotal) * 100) : 100;
  const sideLabel = !pulse ? '' : pulse.pan < 0 ? 'LEFT' : pulse.pan > 0 ? 'RIGHT' : 'CENTER';
  const radarLabel = pulse
    ? `${pulse.kind.toUpperCase()} ${sideLabel} · ${pulse.intervalMs}ms`
    : 'SILENT · Path Clear';
  const sp = getSpeechState();
  hud.textContent =
    `Reflex: ${detectMs} ms (Offline)\n` +
    `Silenced Noise: ${silencedTotal}/${detectedTotal} (${ratio}%)\n` +
    `Radar: ${radarLabel}\n` +
    `Queue: ${sp.mode} · ${sp.voice}`;
}

const listener = createListener({
  // 开始收音前立刻静音正在播报的导航/问答语音，防止麦克风录到 App 自己的声音
  onStart: () => ((listening = true), muteForListening(), beep(1200, 80), show('Listening…')),
  onStop: () => ((listening = false), beep(500, 80), show('Tap to speak')),
  onText: handle,
});

show(t(lang(), 'start'));
// 非演示模式隐藏设置入口与 HUD，防止盲人误触跳出页面中断摄像头与导航
updateHudVisibility();
talk.addEventListener('click', () => {
  if (!started) return start();
  if (!listener) return say('noSpeech');
  listener.toggle();
});

async function start() {
  started = true;
  unlockAudio();
  show('Starting…');

  // 防止锁屏中断摄像头与危险检测；页面重新可见时自动续锁
  const keepAwake = () => navigator.wakeLock?.request('screen').catch((e) => console.warn('wake lock:', e.message));
  keepAwake();
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && keepAwake());

  navigator.mediaDevices
    .getUserMedia({ video: { facingMode: 'environment' }, audio: false })
    .then((stream) => {
      video.srcObject = stream;
      return video.play();
    })
    .then(() => {
      // 摄像头一就绪立即进入可交互状态，不让慢网速下载 MediaPipe 模型卡住 "Ready"
      startPathCheck(video, onPathAlert);
      say('ready', {}, 2);
      show('Tap to speak');
      startHazards(video, onHazard, { onRadar: onRadarUpdate, onMetrics }).catch((e) => {
        console.error('hazard detector failed:', e);
        say('noCamera', {}, 2);
      });
    })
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
      if (demo) return; // 演示模式下位置由模拟路线接管
      here = { lat: p.coords.latitude, lon: p.coords.longitude };
      if (!compassSeen && Number.isFinite(p.coords.heading)) heading = p.coords.heading;
      onArrival(routeOnPosition(here));
    },
    (e) => console.warn('location:', e.message),
    { enableHighAccuracy: true },
  );

  addEventListener('offline', () => say('offline', {}, 2));
  if (isDemoQuery()) toggleDemo();
}

function onHazard(h) {
  const pan = h.pan ?? 0;
  if (h.type === 'head') {
    playRadarPulse(pan, 'head', 1);
    navigator.vibrate?.([120, 60, 120]);
    const text = t(lang(), h.side);
    speak(text, 1);
    show(text);
    return;
  }
  playRadarPulse(pan, h.type === 'vehicle' ? 'vehicle' : 'ground', 1);
  navigator.vibrate?.(200);
  const label = t(lang(), h.label === 'vehicle' ? 'vehicle_generic' : h.label);
  const text = h.type === 'vehicle' ? t(lang(), 'vehicle', { label }) : t(lang(), 'obstacle');
  speak(text, 1);
  show(text);
}

// 云端路面危险提醒（坑洞/水沟/断头路）：带左右耳立体声声像 + 低频提示音
function onPathAlert({ key, side }) {
  beep(520, 250, sideToPan(side));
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
        updateHudVisibility();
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

// 周边探索：地图 + GPS + 指南针（BUILD_SPEC §10）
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

// 隐藏演示开关：?demo=1、设置项，或三连击左上角
async function toggleDemo() {
  if (demo) {
    demo.stop();
    demo = null;
    stopRoute();
    updateHudVisibility();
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
  updateHudVisibility();
}

let cornerTaps = [];
$('corner').addEventListener('click', (e) => {
  e.stopPropagation();
  const now = Date.now();
  cornerTaps = [...cornerTaps.filter((t0) => now - t0 < 800), now];
  if (cornerTaps.length < 3) return;
  cornerTaps = [];
  if (started) return toggleDemo();
  const auto = isDemoQuery(); // start() 已会自动开启 demo
  start().then(() => auto || toggleDemo());
});
