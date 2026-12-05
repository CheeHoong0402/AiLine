// Settings stored in localStorage (BUILD_SPEC §13).
const KEY = 'ailine-settings';
const DEFAULTS = { lang: 'en', rate: 1.0, demo: false };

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
