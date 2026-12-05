// GET ?text=&lat=&lon= -> { name, lat, lon } of the best match within 3 km, or null.
// The first result decides WHAT (its name); the nearest result with that same name decides WHERE.
// So "7-Eleven" gives the closest branch, and "Bukit Jalil LRT" stays the station, not the nearer school.
import { distance } from '../src/geo.js';

export default async function handler(req, res) {
  const { text } = req.query;
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  if (typeof text !== 'string' || !text.trim() || text.length > 100 || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) {
    return res.status(400).json({ error: 'need text, lat, lon' });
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
    'boundary.circle.radius': 3, // km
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
