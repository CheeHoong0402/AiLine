// Settings stored in localStorage (BUILD_SPEC §13).
const KEY = 'ailine-settings';
// pathCheck off by default: it uploads a photo every ~1.5 s, and the pitch promises photos leave the phone only when asked.
const DEFAULTS = { lang: 'en', rate: 1.0, demo: false, pathCheck: false };
// Speech recognition + TTS language per app language. VERIFY on the phone: ms-MY recognition and a Malay TTS voice.
export const SPEECH_LANG = { en: 'en-US', zh: 'zh-CN', ms: 'ms-MY' };

export function getSettings() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY)) };
  } catch {
    return { ...DEFAULTS };
  }
}

export function setSettings(patch) {
  const s = { ...getSettings(), ...patch };
  localStorage.setItem(KEY, JSON.stringify(s));
  return s;
}
