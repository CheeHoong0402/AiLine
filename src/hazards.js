// 手机端离线 MediaPipe 目标检测循环（加载后完全离线运行，约 10 FPS）
// 复用同一帧检测结果驱动语音危险警报 + 3D 倒车雷达 + 演示 HUD 指标，不增加额外推理延迟
import { FilesetResolver, ObjectDetector } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs';
import { createHazardChecker, createSpatialRadar } from './hazard-rules.js';

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite';

export async function startHazards(video, onHazard, opts = {}) {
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
  const radar = createSpatialRadar();

  setInterval(() => {
    if (video.readyState < 2) return;
    const now = performance.now();
    const { detections } = detector.detectForVideo(video, now);
    const detectMs = Math.round(performance.now() - now);

    const hazard = check(detections, video.videoWidth, video.videoHeight, now);
    const radarState = radar(detections, video.videoWidth, video.videoHeight, now);

    // 紧急语音提醒（车辆/近距障碍优先，其次头部高度障碍）
    if (hazard) {
      onHazard({ ...hazard, pan: radarState.pulse?.pan ?? 0 });
    } else if (radarState.headHazard) {
      onHazard({ type: 'head', side: radarState.headHazard.side, pan: radarState.headHazard.pan });
    }

    opts.onRadar?.(radarState.pulse);
    opts.onMetrics?.({
      detectMs,
      silencedCount: radarState.silencedCount,
      totalCount: radarState.totalCount,
      pulse: radarState.pulse,
    });
  }, 100); // ~10 fps
}
