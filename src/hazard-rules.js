// 危险判定规则与立体声倒车雷达纯逻辑（无摄像头依赖，可直接跑单元测试）
// MediaPipe 检测对象格式：{ boundingBox: { originX, originY, width, height }, categories: [{ categoryName, score }] }

export const VEHICLES = { car: 'car', motorcycle: 'motorbike', bus: 'vehicle', truck: 'vehicle', bicycle: 'bicycle' };

// 站在地面上的人、动物与家具绝不应误判为“头部悬空障碍（请低头）”
const NOT_OVERHEAD = new Set(['person', 'dog', 'cat', 'chair', 'couch', 'bench', 'suitcase', 'backpack', 'bed', 'dining table']);

// 原有危险警报阈值（保持完全兼容，不破坏现有测试）
export const THRESHOLDS = {
  vehicleBand: 0.6, // 车辆中心位于画面中间 60%
  vehicleArea: 0.25, // 车辆面积 >= 25% 视为贴近
  vehicleGrowth: 1.15, // 面积增长 >= 15% ...
  growthWindowMs: 500, // ... 在 0.5 秒内视为快速逼近
  obstacleBand: 0.6, // 障碍物中心位于中间 60%（原 1/3：人挡在正前方但中心略偏时漏报，会场实测 12-06）
  obstacleHeight: 0.4, // 高度 >= 40% ≈ 竖屏约 2–3 米（原 55% 要到约 1 米才提醒，太迟）
  cooldownMs: 5000, // 同类语音警报冷却 5 秒
};

// 立体声倒车雷达与头部危险阈值
export const RADAR_THRESHOLDS = {
  leftCut: 0.34, // 中心 X < 34% 归左耳（pan = -0.95）
  rightCut: 0.66, // 中心 X > 66% 归右耳（pan = +0.95）
  vehicleBand: 0.72,
  vehicleMinArea: 0.06,
  headTopMax: 0.36, // 物体顶部在画面上方 36% 内
  headCenterMax: 0.56, // 物体中心在画面上半区（盲杖探不到的头肩高度）
  headBottomMax: 0.65, // 物体底边未触地，确保是真正的悬空障碍（招牌/遮阳棚/树枝）
  headMinArea: 0.085, // 头部雷达开始提示的最小面积
  headAlertArea: 0.16, // 头部语音紧急提示的最小面积
  groundBand: 0.66,
  groundMinArea: 0.08,
  groundMinHeight: 0.35,
  headCooldownMs: 5000,
};

const inBand = (box, W, band) => Math.abs(box.originX + box.width / 2 - W / 2) <= (band * W) / 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// 将云端路面检测的方位 key 映射为立体声声道值（左 -0.95 / 中 0 / 右 +0.95）
export function sideToPan(side) {
  if (side === 'sideLeft') return -0.95;
  if (side === 'sideRight') return 0.95;
  return 0;
}

// 保持原有导出接口不变：check(detections, W, H, now) -> null | { type: 'vehicle', label } | { type: 'obstacle' }
export function createHazardChecker(t = THRESHOLDS) {
  const history = []; // 记录近期居中最大车辆面积，用于判断逼近速度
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

// 立体声倒车雷达分析器：过滤远处无害背景（静默率统计），输出最紧急目标的方向/类型/逼近节奏
// 优先级：vehicle > head（盲杖死角） > ground
const KIND_RANK = { ground: 1, head: 2, vehicle: 3 };

export function createSpatialRadar(t = RADAR_THRESHOLDS) {
  let lastHeadAlert = -Infinity;

  return function analyze(detections, W, H, now) {
    if (!W || !H || !detections?.length) {
      return { pulse: null, headHazard: null, silencedCount: 0, totalCount: 0 };
    }

    let best = null;
    let headCandidate = null;
    let silencedCount = 0;

    for (const d of detections) {
      const box = d.boundingBox;
      if (!box) continue;
      const name = d.categories?.[0]?.categoryName ?? '';
      const cx = (box.originX + box.width / 2) / W;
      const cy = (box.originY + box.height / 2) / H;
      const top = box.originY / H;
      const bottom = (box.originY + box.height) / H;
      const hRatio = box.height / H;
      const area = (box.width * box.height) / (W * H);
      const pan = cx < t.leftCut ? -0.95 : cx > t.rightCut ? 0.95 : 0;
      const isVehicle = Boolean(VEHICLES[name]);

      let candidate = null;
      if (isVehicle && inBand(box, W, t.vehicleBand) && area >= t.vehicleMinArea) {
        const urgency = clamp((area - t.vehicleMinArea) / 0.2, 0.25, 1);
        candidate = { pan, kind: 'vehicle', urgency };
      } else if (
        !NOT_OVERHEAD.has(name) &&
        top < t.headTopMax &&
        cy < t.headCenterMax &&
        bottom < t.headBottomMax &&
        area >= t.headMinArea
      ) {
        // 真正悬空在上半区的物体（招牌/遮阳棚/树枝），盲杖无法触及且不会误报站立行人
        const urgency = clamp((area - t.headMinArea) / 0.18, 0.25, 1);
        candidate = { pan, kind: 'head', urgency };
        if (area >= t.headAlertArea && (!headCandidate || urgency > headCandidate.urgency)) {
          headCandidate = { pan, urgency, side: pan < 0 ? 'headLeft' : pan > 0 ? 'headRight' : 'headAhead' };
        }
      } else if (inBand(box, W, t.groundBand) && (area >= t.groundMinArea || hRatio >= t.groundMinHeight)) {
        const urgency = clamp(Math.max((area - t.groundMinArea) / 0.24, (hRatio - t.groundMinHeight) / 0.35), 0.15, 1);
        candidate = { pan, kind: 'ground', urgency };
      }

      if (!candidate) {
        silencedCount++; // 远处或侧面无害背景物体，保持静默以保护盲人听觉
        continue;
      }

      if (
        !best ||
        KIND_RANK[candidate.kind] > KIND_RANK[best.kind] ||
        (KIND_RANK[candidate.kind] === KIND_RANK[best.kind] && candidate.urgency > best.urgency)
      ) {
        best = candidate;
      }
    }

    // 紧迫度越高，倒车雷达脉冲越快（820ms 慢滴 -> 170ms 急促）
    const pulse = best ? { ...best, intervalMs: Math.round(820 - best.urgency * 650) } : null;

    let headHazard = null;
    if (headCandidate && now - lastHeadAlert >= t.headCooldownMs) {
      lastHeadAlert = now;
      headHazard = { pan: headCandidate.pan, side: headCandidate.side };
    }

    return { pulse, headHazard, silencedCount, totalCount: detections.length };
  };
}
