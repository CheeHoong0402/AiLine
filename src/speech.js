// 优先级语音队列 + 3D 立体声倒车雷达提示音（BUILD_SPEC §6）
// P1 = 危险警报（永远本地离线零延迟，立即打断一切）
// P2 = 导航播报（打断普通问答），P3 = 场景问答（P2/P3 可选 ElevenLabs Bella 语音，失败自动秒退本地语音）
import { getSettings, SPEECH_LANG } from './settings.js';

const synth = window.speechSynthesis;
const queue = [];
let current = null;
let lastMessage = '';
let audio = null;

// 云端 Bella 语音状态（若服务器未配置 ELEVENLABS_API_KEY 返回 503，本会话不再请求，避免浪费延迟）
let cloudTtsAvailable = true;
let activeAudioEl = null;
let activeTtsAbort = null;

// 必须在用户首次点击时触发，解锁浏览器音频权限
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

// 停止正在拉取或播放的云端音频（用于 P1 危险即时打断）
function stopCloudAudio() {
  activeTtsAbort?.abort();
  activeTtsAbort = null;
  if (activeAudioEl) {
    activeAudioEl.pause();
    activeAudioEl.src = '';
    activeAudioEl = null;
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

function speakLocal(item) {
  const { lang, rate } = getSettings();
  const u = new SpeechSynthesisUtterance(item.text);
  u.lang = SPEECH_LANG[lang] ?? 'en-US';
  u.rate = rate;
  u.onend = u.onerror = () => {
    if (current !== item) return;
    current = null;
    pump();
  };
  synth.speak(u);
}

// 非紧急播报（P2/P3）尝试使用 ElevenLabs Bella，超时或离线自动回退本地语音
async function speakBellaOrLocal(item) {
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
    const { audio: b64, mime = 'audio/mpeg' } = await res.json();
    if (current !== item || !b64) return;

    const el = new Audio(`data:${mime};base64,${b64}`);
    el.playbackRate = Math.max(0.75, Math.min(1.75, getSettings().rate || 1));
    activeAudioEl = el;
    el.onended = el.onerror = () => {
      if (activeAudioEl === el) activeAudioEl = null;
      if (current !== item) return;
      current = null;
      pump();
    };
    await el.play();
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
