// Walkway-check rules: parse the vision model's fixed code + cooldown. Pure logic so it can be unit-tested.
// The model replies e.g. "DRAIN LEFT" or "CLEAR" (prompt in api/vision.js, PATH_SYSTEM).

export const PATH_TYPES = { HOLE: 'pathHole', DRAIN: 'pathDrain', END: 'pathEnd', BLOCKED: 'pathBlocked', STEPS: 'pathSteps' };
export const SIDES = { LEFT: 'sideLeft', AHEAD: 'sideAhead', RIGHT: 'sideRight' };

// TUNE during rehearsal.
export const PATH_TIMING = {
  sameTypeMs: 8000, // the same hazard type is not repeated within 8 s
  anyMs: 3000, // at most one walkway alert every 3 s
};

// Returns null (nothing to say) or { key, side } with string keys for strings.js.
// Anything that is not exactly a known code is ignored, so a chatty reply is never spoken as an alert.
export function parsePathReply(text) {
  const m = String(text ?? '').trim().toUpperCase().match(/^([A-Z]+)(?:\s+([A-Z]+))?\.?$/);
  if (!m || !PATH_TYPES[m[1]]) return null;
  return { key: PATH_TYPES[m[1]], side: SIDES[m[2]] ?? SIDES.AHEAD };
}

export function createPathAlerter(timing = PATH_TIMING) {
  const last = {};
  let lastAny = -Infinity;
  return function check(text, now) {
    const hit = parsePathReply(text);
    if (!hit) return null;
    if (now - lastAny < timing.anyMs || now - (last[hit.key] ?? -Infinity) < timing.sameTypeMs) return null;
    last[hit.key] = lastAny = now;
    return hit;
  };
}
