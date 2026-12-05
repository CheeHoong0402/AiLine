// Capture one downscaled frame and ask the cloud vision model via /api/vision (BUILD_SPEC §10).
// The photo is never stored: it lives only in this request.
import { getSettings } from './settings.js';

let busy = 0; // user questions + entrance search in flight; the walkway check waits for these
export const visionBusy = () => busy > 0;

export function captureFrame(video) {
  const w = Math.min(800, video.videoWidth);
  const h = Math.round((video.videoHeight * w) / video.videoWidth);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d').drawImage(video, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', 0.7);
}

async function post(video, extra, timeoutMs) {
  if (!video.videoWidth) throw new Error('camera not ready');
  const res = await fetch('/api/vision', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image: captureFrame(video), lang: getSettings().lang, ...extra }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`vision ${res.status}`);
  return (await res.json()).text;
}

export async function askVision(video, question) {
  busy++;
  try {
    return await post(video, { question }, 10000);
  } finally {
    busy--;
  }
}

// Walkway check (src/pathcheck.js): returns the model's fixed code, e.g. "DRAIN LEFT" or "CLEAR".
// Timeout: a late answer describes a spot the walker has already passed. The live site answers in 1.3–2.4 s (measured 12-06,
// local dev 0.3 s), plus the phone's upload: 4 s cut too many off, so 6 s.
export const checkPath = (video) => post(video, { mode: 'path' }, 6000);
