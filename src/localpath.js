// On-phone walkway model: MobileCLIP2-S2 image encoder (Apple ML Research licence, research use only:
// models/walkway/LICENSE-Apple-AMLR.txt) + our linear head trained on teacher-labelled walking images.
// Knows stairs / holes / blocked (walls, doors, people, chairs) / clear. Runs offline after the first load (~144 MB, cached by sw.js).
import { viewRects, headProbs, createSmoother, toCode } from './local-rules.js';

const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
const BASE = '/models/walkway/';
const PARTS = ['visual.onnx.part0', 'visual.onnx.part1', 'visual.onnx.part2']; // split: GitHub refuses files over 100 MB

let session, head, ort, canvas, ctx;
const smooth = createSmoother(3);

async function fetchModel() {
  const bufs = await Promise.all(PARTS.map((p) => fetch(BASE + p).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${p} ${r.status}`))))));
  const all = new Uint8Array(bufs.reduce((n, b) => n + b.byteLength, 0));
  let o = 0;
  for (const b of bufs) all.set(new Uint8Array(b), o), (o += b.byteLength);
  return all;
}

// Resolves when ready; rejects if the model can't load (the caller then stays on the cloud check).
export async function loadLocalPath() {
  const t0 = performance.now();
  ort = await import(ORT + 'ort.webgpu.min.mjs');
  ort.env.wasm.wasmPaths = ORT;
  const [bytes, h] = await Promise.all([fetchModel(), fetch(BASE + 'head.json').then((r) => r.json())]);
  head = h;
  const eps = navigator.gpu ? ['webgpu', 'wasm'] : ['wasm'];
  session = await ort.InferenceSession.create(bytes, { executionProviders: eps });
  canvas = document.createElement('canvas');
  canvas.width = canvas.height = head.size;
  ctx = canvas.getContext('2d', { willReadFrequently: true });
  console.info(`local walkway model ready in ${Math.round(performance.now() - t0)} ms (${eps[0]})`);
}

function pixels(video, r) {
  const s = head.size;
  ctx.fillStyle = `rgb(${head.fill.join(',')})`;
  ctx.fillRect(0, 0, s, s);
  ctx.drawImage(video, r.sx, r.sy, r.sw, r.sh, r.dx, r.dy, r.dw, r.dh);
  const d = ctx.getImageData(0, 0, s, s).data;
  const out = new Float32Array(3 * s * s);
  for (let i = 0, n = s * s; i < n; i++) {
    for (let c = 0; c < 3; c++) out[c * n + i] = (d[i * 4 + c] / 255 - head.mean[c]) / head.std[c];
  }
  return out;
}

// Raw class probabilities for one frame (video, or any image with videoWidth/videoHeight set).
export async function localProbs(video) {
  const s = head.size;
  const rects = viewRects(video.videoWidth, video.videoHeight, s, head.portraitRatio);
  const input = new Float32Array(2 * 3 * s * s);
  input.set(pixels(video, rects[0]), 0);
  input.set(pixels(video, rects[1]), 3 * s * s);
  const out = await session.run({ image: new ort.Tensor('float32', input, [2, 3, s, s]) });
  const emb = out.emb.data, dim = emb.length / 2;
  return headProbs(emb.subarray(0, dim), emb.subarray(dim), head);
}

// One check: returns a path-rules code ("STEPS" / "HOLE" / "CLEAR"), smoothed over the last 3 checks.
export const localCheck = async (video) => toCode(smooth(await localProbs(video)), head.classes);
export const localClasses = () => head.classes;
