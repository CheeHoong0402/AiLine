// GET ?lat=&lon= -> [{ name, lat, lon }] within 150 m.
// Google Places (New) Nearby Search when GOOGLE_MAPS_API_KEY is set, otherwise OSM Overpass (free, no key).
const RADIUS_M = 150;

async function google(lat, lon, key) {
  const r = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'places.displayName,places.location' },
    body: JSON.stringify({
      maxResultCount: 5,
      rankPreference: 'DISTANCE',
      locationRestriction: { circle: { center: { latitude: lat, longitude: lon }, radius: RADIUS_M } },
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error(`Google Places ${r.status}`);
  const { places = [] } = await r.json();
  return places.map((p) => ({ name: p.displayName?.text, lat: p.location.latitude, lon: p.location.longitude }));
}

// Public servers are sometimes down: try the main server, then a mirror. A broken server that
// answers with an HTML error page fails r.json() and falls through to the next one.
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];

async function overpass(lat, lon) {
  const query = `[out:json][timeout:5];nwr(around:${RADIUS_M},${lat},${lon})["name"][~"^(shop|amenity|tourism|leisure)$"~"."];out center 10;`;
  let lastError;
  for (const url of OVERPASS) {
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'walking-guide-hackathon-demo' },
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(4500),
      });
      if (!r.ok) throw new Error(`Overpass ${r.status}`);
      const { elements = [] } = await r.json();
      return elements.map((e) => ({ name: e.tags.name, lat: e.lat ?? e.center.lat, lon: e.lon ?? e.center.lon }));
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError;
}

export default async function handler(req, res) {
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  if (!(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) return res.status(400).json({ error: 'need lat, lon' });
  try {
    const key = process.env.GOOGLE_MAPS_API_KEY;
    const places = key ? await google(lat, lon, key) : await overpass(lat, lon);
    return res.status(200).json(places.filter((p) => p.name));
  } catch (e) {
    console.error('places failed:', e.message);
    return res.status(502).json({ error: 'places request failed' });
  }
}
