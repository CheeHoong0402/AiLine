// 演示模式：沿 demo-route.json 模拟步行（加载后可完全离线运行）
// 立即返回可取消句柄，即使在 12 秒出发简报等待期间点击停止也不会残留“幽灵行走”
import { distance } from './geo.js';

const SPEED = 1.2; // m/s，正常步行速度；demo-route.json 可通过 demoSpeed 加速演示

export async function startDemo(onLoad, onPosition) {
  const res = await fetch('demo-route.json');
  if (!res.ok) throw new Error(`demo-route.json ${res.status}`);
  const json = await res.json();
  const path = json.features[0].geometry.coordinates.map(([lon, lat]) => ({ lat, lon }));
  onLoad(json, json.destination);
  onPosition(path[0]);

  const speed = json.demoSpeed ?? SPEED;
  let stopped = false;
  let walkTimer = null;

  // 用可清除的延迟定时器等待出发简报播完，再开始每秒推进模拟坐标
  const delayTimer = setTimeout(() => {
    if (stopped) return;
    let seg = 0;
    let along = 0;
    walkTimer = setInterval(() => {
      if (stopped) return clearInterval(walkTimer);
      along += speed;
      while (seg < path.length - 1) {
        const len = distance(path[seg], path[seg + 1]);
        if (along <= len) break;
        along -= len;
        seg++;
      }
      if (seg >= path.length - 1) {
        clearInterval(walkTimer);
        return onPosition(path.at(-1));
      }
      const a = path[seg];
      const b = path[seg + 1];
      const f = along / distance(a, b);
      onPosition({ lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f });
    }, 1000);
  }, json.demoStartDelayMs ?? 0);

  return {
    stop: () => {
      stopped = true;
      clearTimeout(delayTimer);
      if (walkTimer) clearInterval(walkTimer);
    },
  };
}
