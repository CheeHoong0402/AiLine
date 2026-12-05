// Capture one downscaled frame and ask the cloud vision model via /api/vision (BUILD_SPEC §10).
// The photo is never stored: it lives only in this request.
import { getSettings } from './settings.js';

export function captureFrame(video) {
  const w = Math.min(800, video.videoWidth);
  const h = Math.round((video.videoHeight * w) / video.videoWidth);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d').drawImage(video, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', 0.7);
}

export async function askVision(video, question) {
  if (!video.videoWidth) throw new Error('camera not ready');
  const res = await fetch('/api/vision', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image: captureFrame(video), question, lang: getSettings().lang }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`vision ${res.status}`);
  return (await res.json()).text;
}
