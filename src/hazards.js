// Camera loop + on-phone MediaPipe object detector (BUILD_SPEC §5). Works offline once loaded.
import { FilesetResolver, ObjectDetector } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs';
import { createHazardChecker } from './hazard-rules.js';

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite';

export async function startHazards(video, onHazard) {
  const fileset = await FilesetResolver.forVisionTasks(WASM);
  const make = (delegate) =>
    ObjectDetector.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL, delegate },
      runningMode: 'VIDEO',
      scoreThreshold: 0.5, // TUNE
      maxResults: 5,
    });
  const detector = await make('GPU').catch(() => make('CPU'));
  const check = createHazardChecker();

  setInterval(() => {
    if (video.readyState < 2) return;
    const now = performance.now();
    const { detections } = detector.detectForVideo(video, now);
    const hazard = check(detections, video.videoWidth, video.videoHeight, now);
    if (hazard) onHazard(hazard);
  }, 100); // ~10 fps
}
