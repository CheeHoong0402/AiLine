// Walking directions inside the app (BUILD_SPEC §7). Route data: OpenRouteService GeoJSON.
import { distance, distanceToPath } from './geo.js';
import { speak } from './speech.js';
import { t } from './strings.js';
import { getSettings } from './settings.js';
import { routeFacts, briefingText } from './briefing.js';

const ANNOUNCE_M = 15; // TUNE: speak a step this close to its start
const ARRIVE_M = 20; // TUNE
const OFF_ROUTE_M = 30; // TUNE
const OFF_ROUTE_MS = 10000;

let route = null; // { name, dest, path, steps, next, demo, offSince }
const say = (key, vars) => speak(t(getSettings().lang, key, vars), 2);
const nearestIndex = (p, path) => path.reduce((best, c, i) => (distance(p, c) < distance(p, path[best]) ? i : best), 0);

async function getJSON(url, options) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  return res.json();
}

function fetchRoute(from, to) {
  return getJSON('/api/route', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: [from.lon, from.lat], to: [to.lon, to.lat], lang: getSettings().lang }),
  });
}

export function loadRoute(geojson, name, demo = false) {
  const f = geojson.features[0];
  const path = f.geometry.coordinates.map(([lon, lat]) => ({ lat, lon }));
  const steps = f.properties.segments
    .flatMap((s) => s.steps)
    .filter((s) => s.type !== 10) // 10 = "arrive"; the arrival prompt replaces it
    .map((s) => ({ at: path[s.way_points[0]], idx: s.way_points[0], instruction: s.instruction }));
  route = { name, dest: path.at(-1), path, steps, next: 0, demo, offSince: null };
}

export async function startRoute(place, here) {
  const { lang } = getSettings();
  const q = new URLSearchParams({ text: place, lat: here.lat, lon: here.lon });
  const found = await getJSON(`/api/geocode?${q}`);
  if (!found) return speak(t(lang, 'notFound', { place }), 2);
  const json = await fetchRoute(here, found);
  loadRoute(json, found.name);
  say('going', { place: found.name, m: Math.round(distance(here, found)) });
  briefRoute(json);
  onPosition(here);
}

// Pre-departure briefing, spoken before the first step (priority 2, in order).
export function briefRoute(geojson) {
  try {
    speak(briefingText(routeFacts(geojson), getSettings().lang), 2);
  } catch (e) {
    console.warn('briefing:', e.message); // never block the route over a briefing
  }
}

export function stopRoute() {
  route = null;
}

// Feed every position (real GPS or demo). Returns the place name when the user arrives.
export function onPosition(p) {
  if (!route) return;
  const { lang } = getSettings();

  if (distance(p, route.dest) <= ARRIVE_M) {
    const name = route.name;
    route = null;
    say('arrived', { place: name });
    return name;
  }

  // A step is due when we are within ANNOUNCE_M of it, or when our nearest route point has reached it
  // (GPS drift can keep us > ANNOUNCE_M away forever). If several are due, speak only the latest.
  // shortcut: nearest vertex over the whole path; a route that doubles back on itself could jump ahead.
  const near = nearestIndex(p, route.path);
  let due = -1;
  for (let i = route.next; i < route.steps.length; i++) {
    if (route.steps[i].idx <= near || distance(p, route.steps[i].at) <= ANNOUNCE_M) due = i;
  }
  if (due >= 0) {
    const step = route.steps[due];
    const d = distance(p, step.at);
    const instr = lang !== 'zh' ? step.instruction[0].toLowerCase() + step.instruction.slice(1) : step.instruction;
    speak(d > 5 && d <= ANNOUNCE_M ? t(lang, 'inMetres', { m: Math.round(d), instruction: instr }) : step.instruction, 2);
    route.next = due + 1;
  }

  if (route.demo || !navigator.onLine) return;
  if (distanceToPath(p, route.path) <= OFF_ROUTE_M) {
    route.offSince = null;
  } else if (!route.offSince) {
    route.offSince = Date.now();
  } else if (Date.now() - route.offSince > OFF_ROUTE_MS) {
    const { name, dest } = route;
    route.offSince = null;
    say('offRoute');
    fetchRoute(p, dest)
      .then((json) => loadRoute(json, name))
      .catch(() => say('routeError')); // keep the old route in memory
  }
}
