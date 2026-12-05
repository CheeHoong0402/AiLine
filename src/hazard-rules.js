// Hazard rules (BUILD_SPEC §5). Pure logic so it can be unit-tested without a camera.
// Detections use MediaPipe's shape: { boundingBox: { originX, originY, width, height }, categories: [{ categoryName, score }] }.

export const VEHICLES = { car: 'car', motorcycle: 'motorbike', bus: 'vehicle', truck: 'vehicle', bicycle: 'bicycle' };

// TUNE all of these during rehearsal.
export const THRESHOLDS = {
  vehicleBand: 0.6, // box centre within the middle 60% of frame width
  vehicleArea: 0.25, // box covers >= 25% of the frame -> close
  vehicleGrowth: 1.15, // box grew >= 15% ...
  growthWindowMs: 500, // ... over the last 0.5 s -> approaching
  obstacleBand: 1 / 3, // box centre within the middle third
  obstacleHeight: 0.55, // box height >= 55% of frame height -> close
  cooldownMs: 5000, // same hazard type not repeated within 5 s
};

const inBand = (box, W, band) => Math.abs(box.originX + box.width / 2 - W / 2) <= (band * W) / 2;

// Returns check(detections, frameWidth, frameHeight, nowMs) -> null | { type: 'vehicle', label } | { type: 'obstacle' }
export function createHazardChecker(t = THRESHOLDS) {
  const history = []; // { time, area } of the biggest centred vehicle per frame
  const lastAlert = {};

  return function check(detections, W, H, now) {
    let vehicle = null;
    let maxArea = 0;
    let obstacle = false;

    for (const d of detections) {
      const box = d.boundingBox;
      const label = VEHICLES[d.categories[0]?.categoryName];
      const area = (box.width * box.height) / (W * H);
      if (label && inBand(box, W, t.vehicleBand) && area > maxArea) {
        maxArea = area;
        vehicle = label;
      }
      if (inBand(box, W, t.obstacleBand) && box.height / H >= t.obstacleHeight) obstacle = true;
    }

    history.push({ time: now, area: maxArea });
    while (now - history[0].time > t.growthWindowMs) history.shift();
    const past = history[0].area;
    const approaching = past > 0 && maxArea / past >= t.vehicleGrowth;

    let hazard = null;
    if (vehicle && (maxArea >= t.vehicleArea || approaching)) hazard = { type: 'vehicle', label: vehicle };
    else if (obstacle) hazard = { type: 'obstacle' };
    if (!hazard) return null;

    if (now - (lastAlert[hazard.type] ?? -Infinity) < t.cooldownMs) return null;
    lastAlert[hazard.type] = now;
    return hazard;
  };
}
