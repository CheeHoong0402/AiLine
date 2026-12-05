// Demo mode: simulated walk along demo-route.json (BUILD_SPEC §11). Works with no network once the page has loaded.
import { distance } from './geo.js';

const SPEED = 1.2; // m/s, real walking pace. demo-route.json can set "demoSpeed" to fit a long route into the pitch.

// onLoad(geojson, destinationName) runs before the first position; onPosition({lat, lon}) runs every second.
export async function startDemo(onLoad, onPosition) {
  const json = await fetch('demo-route.json').then((r) => r.json());
  const path = json.features[0].geometry.coordinates.map(([lon, lat]) => ({ lat, lon }));
  onLoad(json, json.destination);
  onPosition(path[0]);

  const speed = json.demoSpeed ?? SPEED;
  await new Promise((r) => setTimeout(r, json.demoStartDelayMs ?? 0)); // let the pre-departure briefing finish first
  let seg = 0;
  let along = 0;
  const timer = setInterval(() => {
    along += speed;
    while (seg < path.length - 1) {
      const len = distance(path[seg], path[seg + 1]);
      if (along <= len) break;
      along -= len;
      seg++;
    }
    if (seg >= path.length - 1) {
      clearInterval(timer);
      return onPosition(path.at(-1));
    }
    const a = path[seg];
    const b = path[seg + 1];
    const f = along / distance(a, b);
    onPosition({ lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f });
  }, 1000);

  return { stop: () => clearInterval(timer) };
}
