// Settings stored in localStorage (BUILD_SPEC §13).
const KEY = 'ailine-settings';
// pathCheck on by default (team call 12-06): stairs, walls and blocked paths come only from the cloud check.
// It uploads a photo every ~1.5 s while on, so the pitch must say so. v2: phones that saved pathCheck:false under the old default get the new one.
const DEFAULTS = { lang: 'en', rate: 1.0, demo: false, pathCheck: true, v: 2 };
// Speech recognition + TTS language per app language. VERIFY on the phone: ms-MY recognition and a Malay TTS voice.
export const SPEECH_LANG = { en: 'en-US', zh: 'zh-CN', ms: 'ms-MY' };

export function getSettings() {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY)) ?? {};
    if (stored.v !== 2) delete stored.pathCheck; // saved under the old off-by-default
    return { ...DEFAULTS, ...stored, v: 2 };
  } catch {
    return { ...DEFAULTS };
  }
}

export function setSettings(patch) {
  const s = { ...getSettings(), ...patch };
  localStorage.setItem(KEY, JSON.stringify(s));
  return s;
}
