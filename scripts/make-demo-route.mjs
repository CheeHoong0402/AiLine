// Save a real walking route as demo-route.json (BUILD_SPEC §11), with the extras the briefing uses.
// Usage: node --env-file=.env scripts/make-demo-route.mjs <fromLat,fromLon> <toLat,toLon> "<destination name>"
// Example (pick real points on the map first): node --env-file=.env scripts/make-demo-route.mjs 3.0553,101.7008 3.0571,101.6987 "7-Eleven"
import { writeFile } from 'node:fs/promises';

const [from, to, destination] = process.argv.slice(2);
const point = (s) => s?.split(',').map(Number).reverse(); // "lat,lon" -> [lon, lat]
if (!from || !to || !destination) throw new Error('usage: make-demo-route.mjs <fromLat,fromLon> <toLat,toLon> "<name>"');
const key = process.env.ORS_API_KEY;
if (!key || key.startsWith('your-')) throw new Error('ORS_API_KEY is not set in .env');

const r = await fetch('https://api.heigit.org/openrouteservice/v2/directions/foot-walking/geojson', {
  method: 'POST',
  headers: { Authorization: key, 'Content-Type': 'application/json', Accept: 'application/geo+json' },
  body: JSON.stringify({ coordinates: [point(from), point(to)], language: 'en', units: 'm', extra_info: ['waytype', 'surface', 'steepness'] }),
});
if (!r.ok) throw new Error(`ORS ${r.status}: ${(await r.text()).slice(0, 300)}`);
const json = await r.json();
json.destination = destination;
json.demoStartDelayMs = 12000; // the briefing is spoken before the walk starts
json.demoSpeed = 8; // m/s: a 768 m route plays in ~1.5 min. Set 1.2 for real walking pace.
await writeFile(new URL('../demo-route.json', import.meta.url), JSON.stringify(json, null, 1));

const p = json.features[0].properties;
console.log(`Saved demo-route.json: ${Math.round(p.summary.distance)} m, ${p.segments.flatMap((s) => s.steps).length} steps, extras: ${Object.keys(p.extras ?? {}).join(', ') || 'none'}`);
for (const s of p.segments.flatMap((s) => s.steps)) console.log(`  ${s.type}  ${s.instruction}`);
