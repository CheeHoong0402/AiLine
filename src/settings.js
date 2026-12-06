// Settings stored in localStorage (BUILD_SPEC §13).
const KEY = 'ailine-settings';
// pathCheck on by default. cloudPath picks its engine: true = ILMU (default, uploads a photo every ~1.5 s), false = phone model.
// v2: phones that saved pathCheck:false under the old default get the new one.
// v3: phones that saved cloudPath:false (phone model) under the old default get ILMU.
const DEFAULTS = { lang: 'en', rate: 1.0, demo: false, pathCheck: true, cloudPath: true, v: 3 };
// Speech recognition + TTS language per app language. VERIFY on the phone: ms-MY recognition and a Malay TTS voice.
export const SPEECH_LANG = { en: 'en-US', zh: 'zh-CN', ms: 'ms-MY' };

export function getSettings() {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY)) ?? {};
    if (!(stored.v >= 2)) delete stored.pathCheck; // saved under the old off-by-default
    if (!(stored.v >= 3)) delete stored.cloudPath; // saved under the old phone-model default
    return { ...DEFAULTS, ...stored, v: 3 };
  } catch {
    return { ...DEFAULTS };
  }
}

export function setSettings(patch) {
  const s = { ...getSettings(), ...patch };
  localStorage.setItem(KEY, JSON.stringify(s));
  return s;
}
