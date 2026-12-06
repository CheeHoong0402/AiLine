// On-phone walkway model, pure maths (unit-tested): frame geometry, linear head, smoothing, code for path-rules.js.
// The image encoder itself runs in src/localpath.js; this file turns its numbers into "STEPS" / "HOLE" / "CLEAR".

// Where to draw a frame inside the square model input. Whole frame: letterboxed (aspect kept, grey bars).
// Floor view: for a portrait frame, only its lower square (the floor ahead), which the model was trained to read.
export function viewRects(w, h, size, portraitRatio) {
  const fit = (sx, sy, sw, sh) => {
    const k = size / Math.max(sw, sh);
    const dw = Math.round(sw * k), dh = Math.round(sh * k);
    return { sx, sy, sw, sh, dx: Math.floor((size - dw) / 2), dy: Math.floor((size - dh) / 2), dw, dh };
  };
  const whole = fit(0, 0, w, h);
  const floor = h > portraitRatio * w ? fit(0, h - w, w, w) : whole;
  return [whole, floor];
}

export function l2norm(v) {
  let s = 0;
  for (const x of v) s += x * x;
  const n = Math.sqrt(s) || 1;
  return Array.from(v, (x) => x / n);
}

// Logistic-regression head on [whole, floor] embeddings, each L2-normalised. Returns class probabilities.
export function headProbs(embWhole, embFloor, head) {
  const x = [...l2norm(embWhole), ...l2norm(embFloor)];
  const z = head.W.map((row, k) => row.reduce((s, w, i) => s + w * x[i], head.b[k]));
  const m = Math.max(...z);
  const e = z.map((v) => Math.exp(v - m));
  const sum = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / sum);
}

// What the app says = average of the last n checks (the 94–97% venue score assumes n = 3).
export function createSmoother(n = 3) {
  const last = [];
  return (probs) => {
    last.push(probs);
    if (last.length > n) last.shift();
    return probs.map((_, k) => last.reduce((s, p) => s + p[k], 0) / last.length);
  };
}

const CODE = { clear: 'CLEAR', hole: 'HOLE', stairs: 'STEPS', blocked: 'BLOCKED' };
// The local model has no side: it answers for the path ahead.
export function toCode(probs, classes) {
  let best = 0;
  for (let k = 1; k < probs.length; k++) if (probs[k] > probs[best]) best = k;
  return CODE[classes[best]] ?? 'CLEAR';
}
