// GET ?text=&lat=&lon= -> { name, lat, lon } of the nearest match within 3 km, or null.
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
    const r = await fetch(`https://api.openrouteservice.org/geocode/search?${q}`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) {
      console.error('ORS geocode error', r.status);
      return res.status(502).json({ error: 'geocode request failed' });
    }
    const here = { lat, lon };
    const best = (await r.json()).features
      .map((f) => ({ name: f.properties.name, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }))
      .sort((a, b) => distance(here, a) - distance(here, b))[0];
    return res.status(200).json(best ?? null);
  } catch (e) {
    console.error('ORS geocode failed:', e.name);
    return res.status(502).json({ error: 'geocode request failed' });
  }
}
