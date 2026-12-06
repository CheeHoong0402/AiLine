// Settings stored in localStorage (BUILD_SPEC §13).
const KEY = 'ailine-settings';
// pathCheck on by default. cloudPath picks its engine: false = phone model (default since v4: venue-trained, sees walls/people), true = ILMU (uploads a photo every ~1.5 s).
// v2: phones that saved pathCheck:false under the old default get the new one.
// v4 (12-06 10:15, team call: ILMU missed people): every phone moves to the phone model once; a later choice in Settings sticks.
const DEFAULTS = { lang: 'en', rate: 1.0, demo: false, pathCheck: true, cloudPath: false, v: 4 };
// Speech recognition + TTS language per app language. VERIFY on the phone: ms-MY recognition and a Malay TTS voice.
export const SPEECH_LANG = { en: 'en-US', zh: 'zh-CN', ms: 'ms-MY' };

export function getSettings() {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY)) ?? {};
    if (!(stored.v >= 2)) delete stored.pathCheck; // saved under the old off-by-default
    if (!(stored.v >= 4)) delete stored.cloudPath; // saved under an older engine default
    return { ...DEFAULTS, ...stored, v: 4 };
  } catch {
    return { ...DEFAULTS };
  }
}

export function setSettings(patch) {
  const s = { ...getSettings(), ...patch };
  localStorage.setItem(KEY, JSON.stringify(s));
  return s;
}
