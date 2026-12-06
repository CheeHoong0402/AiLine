// GET ?text=&lat=&lon= -> { name, lat, lon } of the best match within 3 km, or null.
// The first result decides WHAT (its name); the nearest result with that same name decides WHERE.
// So "7-Eleven" gives the closest branch, and "Bukit Jalil LRT" stays the station, not the nearer school.
// Chinese names ("星巴克") go to Google Places text search when GOOGLE_MAPS_API_KEY is set: ORS only knows the
// English/Malay names. Google answers in Chinese, so the app says "前往星巴克咖啡".
import { distance } from '../src/geo.js';

const RADIUS_M = 3000;
const CHINESE = /\p{Script=Han}/u;

async function google(text, here, key) {
  const r = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'places.displayName,places.location' },
    body: JSON.stringify({
      textQuery: text,
      languageCode: 'zh',
      maxResultCount: 5,
      locationBias: { circle: { center: { latitude: here.lat, longitude: here.lon }, radius: RADIUS_M } },
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error(`Google Places ${r.status}`);
  const { places = [] } = await r.json();
  const p = places
    .map((p) => ({ name: p.displayName?.text, lat: p.location.latitude, lon: p.location.longitude }))
    .find((p) => p.name && distance(here, p) <= RADIUS_M); // a bias, not a limit: keep the 3 km rule ORS has
  return p ?? null;
}

export default async function handler(req, res) {
  const { text } = req.query;
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  if (typeof text !== 'string' || !text.trim() || text.length > 100 || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) {
    return res.status(400).json({ error: 'need text, lat, lon' });
  }
  const gkey = process.env.GOOGLE_MAPS_API_KEY;
  if (gkey && CHINESE.test(text)) {
    try {
      return res.status(200).json(await google(text, { lat, lon }, gkey));
    } catch (e) {
      console.error('Google geocode failed:', e.message);
      return res.status(502).json({ error: 'geocode request failed' });
    }
  }
  const key = process.env.ORS_API_KEY;
  if (!key) return res.status(500).json({ error: 'ORS_API_KEY is not set' });

  const q = new URLSearchParams({
    api_key: key,
    text,
    'focus.point.lat': lat,
    'focus.point.lon': lon,
    'boundary.circle.lat': lat,
    'boundary.circle.lon': lon,
    'boundary.circle.radius': RADIUS_M / 1000, // km
    size: 5,
  });
  try {
    const r = await fetch(`https://api.heigit.org/pelias/v1/search?${q}` /* api.openrouteservice.org is gone (410) since 2026-11-24 */, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) {
      console.error('ORS geocode error', r.status);
      return res.status(502).json({ error: 'geocode request failed' });
    }
    const all = ((await r.json()).features ?? []).map((f) => ({ name: f.properties.name, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }));
    const same = all.filter((p) => p.name?.toLowerCase() === all[0]?.name?.toLowerCase());
    const here = { lat, lon };
    return res.status(200).json(same.sort((a, b) => distance(here, a) - distance(here, b))[0] ?? null);
  } catch (e) {
    console.error('ORS geocode failed:', e.name);
    return res.status(502).json({ error: 'geocode request failed' });
  }
}
