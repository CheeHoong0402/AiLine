// POST { from: [lon, lat], to: [lon, lat], lang } -> OpenRouteService foot-walking GeoJSON (passed through).
const num = (v, min, max) => typeof v === 'number' && v >= min && v <= max;
const isPoint = (p) => Array.isArray(p) && p.length === 2 && num(p[0], -180, 180) && num(p[1], -90, 90);

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const { from, to, lang } = req.body ?? {};
  if (!isPoint(from) || !isPoint(to)) return res.status(400).json({ error: 'from/to must be [lon, lat]' });
  const key = process.env.ORS_API_KEY;
  if (!key) return res.status(500).json({ error: 'ORS_API_KEY is not set' });

  try {
    // VERIFY against ORS docs: request shape and 'zh' instruction language.
    // Malay ('ms') gets English instructions: no Malay code is verified, and a bad code fails the whole request.
    // api.openrouteservice.org is gone (410) since 2026-11-24.
    const r = await fetch('https://api.heigit.org/openrouteservice/v2/directions/foot-walking/geojson', {
      method: 'POST',
      headers: { Authorization: key, 'Content-Type': 'application/json', Accept: 'application/geo+json' },
      // extra_info feeds the pre-departure briefing (src/briefing.js): road vs footway vs steps, surface, slope.
      body: JSON.stringify({ coordinates: [from, to], language: lang === 'zh' ? 'zh' : 'en', units: 'm', extra_info: ['waytype', 'surface', 'steepness'] }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) {
      console.error('ORS directions error', r.status, (await r.text()).slice(0, 300));
      return res.status(502).json({ error: 'route request failed' });
    }
    return res.status(200).json(await r.json());
  } catch (e) {
    console.error('ORS directions failed:', e.name);
    return res.status(502).json({ error: 'route request failed' });
  }
}
