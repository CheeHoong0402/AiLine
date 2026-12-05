// 优先级语音队列 + 3D 立体声倒车雷达提示音（BUILD_SPEC §6）
// P1 = 危险警报（永远本地离线零延迟，立即打断一切）
// P2 = 导航播报（打断普通问答），P3 = 场景问答（P2/P3 通过已解锁的 AudioContext 播放 Bella，兼容 iOS/Android 零拦截）
import { getSettings, SPEECH_LANG } from './settings.js';

const synth = window.speechSynthesis;
const queue = [];
let current = null;
let lastMessage = '';
let audio = null;

// 云端 Bella 语音状态（若服务器未配置 ELEVENLABS_API_KEY 返回 503，本会话不再请求，避免浪费延迟）
let cloudTtsAvailable = true;
let activeSource = null;
let activeTtsAbort = null;

// 必须在用户首次点击时触发，解锁浏览器音频权限（AudioContext 同时用于雷达音与 Bella 语音）
export function unlockAudio() {
  audio ??= new (window.AudioContext || window.webkitAudioContext)();
  if (audio.state === 'suspended') audio.resume();
  synth.speak(new SpeechSynthesisUtterance(''));
}

// 连接立体声声像节点（兼容不支持 StereoPannerNode 的旧浏览器）
function connectPan(node, pan = 0) {
  if (!audio) return;
  if (typeof audio.createStereoPanner === 'function') {
    const panner = audio.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), audio.currentTime);
    node.connect(panner).connect(audio.destination);
  } else {
    node.connect(audio.destination);
  }
}

// 兼容原有 beep(freq, ms)，新增可选第三参数 pan（-1 左耳 / 0 中间 / +1 右耳）
export function beep(freq = 880, ms = 150, pan = 0) {
  if (!audio) return;
  if (audio.state === 'suspended') audio.resume();
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.frequency.value = freq;
  gain.gain.value = 0.28;
  osc.connect(gain);
  connectPan(gain, pan);
  osc.start();
  osc.stop(audio.currentTime + ms / 1000);
}

// 3D 倒车雷达脉冲音：地面障碍（低频圆润单音）/ 头部障碍（高频双短音）/ 车辆逼近（急促双音）
export function playRadarPulse(pan = 0, kind = 'ground', urgency = 0.5) {
  if (!audio) return;
  if (audio.state === 'suspended') audio.resume();
  const now = audio.currentTime;
  const vol = 0.16 + Math.max(0, Math.min(1, urgency)) * 0.22;

  if (kind === 'head') {
    // 头部高度危险：清脆高频双短音 "ti-tit!"
    [920 + urgency * 220, 1280 + urgency * 240].forEach((freq, i) => {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'triangle';
      const start = now + i * 0.085;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(vol, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.075);
      osc.connect(gain);
      connectPan(gain, pan);
      osc.start(start);
      osc.stop(start + 0.08);
    });
  } else if (kind === 'vehicle') {
    // 逼近车辆：高辨识度急促双音
    [780, 1040].forEach((freq, i) => {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'sawtooth';
      const start = now + i * 0.095;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(vol * 0.85, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.085);
      osc.connect(gain);
      connectPan(gain, pan);
      osc.start(start);
      osc.stop(start + 0.09);
    });
  } else {
    // 地面障碍：汽车倒车雷达低频圆润单音
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420 + urgency * 140, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    connectPan(gain, pan);
    osc.start(now);
    osc.stop(now + 0.12);
  }
}

// 停止正在拉取或播放的云端 AudioBuffer（用于 P1 危险即时打断或用户点击说话）
function stopCloudAudio() {
  activeTtsAbort?.abort();
  activeTtsAbort = null;
  if (activeSource) {
    activeSource.onended = null;
    try {
      activeSource.stop();
    } catch {
      // 忽略已停止的缓冲源
    }
    activeSource = null;
  }
}

// 用户点击开口提问时静音当前非紧急播报（P2/P3），避免手机麦克风录到自己的声音；P1 危险警报不受影响
export function muteForListening() {
  if (current && current.priority > 1) {
    current = null;
    stopCloudAudio();
    synth.cancel();
  }
}

export function speak(text, priority = 3) {
  if (!text) return;
  if (current && priority < current.priority) {
    queue.push(current); // 被高优先级打断的播报稍后恢复
    current = null;
    stopCloudAudio();
    synth.cancel();
  }
  queue.push({ text, priority });
  queue.sort((a, b) => a.priority - b.priority); // 稳定排序保证同级先后顺序
  setTimeout(pump, 50); // 避开 Chrome 在 cancel() 同 tick 丢弃 speak() 的已知问题
}

export function repeatLast(fallback) {
  speak(lastMessage || fallback, 3);
}

// 供 Demo HUD 展示当前语音优先级队列与声源状态
export function getSpeechState() {
  const mode = !current
    ? 'Idle'
    : current.priority === 1
      ? 'P1 Hazard'
      : current.priority === 2
        ? 'P2 Route'
        : 'P3 Answer';
  return {
    priority: current?.priority ?? 0,
    mode,
    queued: queue.length,
    voice: cloudTtsAvailable && navigator.onLine ? 'Bella (P2/P3) + Local (P1)' : 'Local Offline',
  };
}

// Android Chrome sometimes swallows an utterance (often right after cancel()) and never fires onend/onerror.
// Without these two guards the queue waited forever: alerts still showed on screen but were never spoken.
function speakLocal(item, retried = false) {
  const { lang, rate } = getSettings();
  const u = new SpeechSynthesisUtterance(item.text);
  u.lang = SPEECH_LANG[lang] ?? 'en-US';
  u.rate = rate;
  let finished = false;
  const done = () => {
    if (finished) return;
    finished = true;
    clearTimeout(started);
    clearTimeout(longest);
    if (current !== item) return;
    current = null;
    pump();
  };
  u.onend = u.onerror = done;
  // Not speaking 0.6 s later = swallowed: say it once more.
  const started = setTimeout(() => {
    if (finished || retried || current !== item || synth.speaking || synth.pending) return;
    finished = true;
    clearTimeout(longest);
    speakLocal(item, true);
  }, 600);
  // Never wait longer than the sentence could take (TUNE: ~100 ms per character covers rate 0.75).
  const longest = setTimeout(done, 1500 + item.text.length * 100 / Math.min(1, rate || 1));
  synth.speak(u);
}

// 非紧急播报（P2/P3）通过已解锁的 AudioContext 解码播放 ElevenLabs Bella，避免手机端自动播放拦截
async function speakBellaOrLocal(item) {
  if (!audio) return speakLocal(item);
  const ctrl = new AbortController();
  activeTtsAbort = ctrl;
  const timer = setTimeout(() => ctrl.abort(), 1500);
  try {
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: item.text }),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (res.status === 503) {
      cloudTtsAvailable = false; // 未配置密钥时静默永久回退本地语音
      if (current === item) speakLocal(item);
      return;
    }
    if (!res.ok) throw new Error(`tts ${res.status}`);
    const { audio: b64 } = await res.json();
    if (current !== item || !b64) return;

    if (audio.state === 'suspended') await audio.resume();
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const decoded = await audio.decodeAudioData(bytes.buffer.slice(0));
    if (current !== item) return;

    const src = audio.createBufferSource();
    src.buffer = decoded;
    src.playbackRate.value = Math.max(0.75, Math.min(1.75, getSettings().rate || 1));
    src.connect(audio.destination);
    activeSource = src;
    src.onended = () => {
      if (activeSource === src) activeSource = null;
      if (current !== item) return;
      current = null;
      pump();
    };
    src.start(0);
  } catch {
    clearTimeout(timer);
    if (activeTtsAbort === ctrl) activeTtsAbort = null;
    if (current === item) speakLocal(item); // 网络慢或离线时无缝回退本地语音
  }
}

function pump() {
  if (current || !queue.length) return;
  const item = (current = queue.shift());
  if (item.priority > 1) lastMessage = item.text;

  // P1 危险警报永远走本地离线语音（0ms 网络延迟，断网也响）
  if (item.priority === 1 || !cloudTtsAvailable || !navigator.onLine) {
    speakLocal(item);
    return;
  }
  speakBellaOrLocal(item);
}
