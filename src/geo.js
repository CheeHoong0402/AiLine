// Distance, bearing, heading and clock-position helpers. Points are { lat, lon }.
const R = 6371000;
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

export function distance(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function bearing(a, b) {
  const dLon = rad(b.lon - a.lon);
  const y = Math.sin(dLon) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(dLon);
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

// 12 = straight ahead, 3 = right, 6 = behind, 9 = left.
export function clockPosition(targetBearing, heading) {
  const rel = (((targetBearing - heading) % 360) + 360) % 360;
  const h = Math.round(rel / 30) % 12;
  return h === 0 ? 12 : h;
}

// Compass heading of the BACK camera from deviceorientationabsolute angles (W3C Z-X'-Y'' order).
// Works with the phone upright on the chest; returns null when the phone lies flat (camera points down).
export function cameraHeading(alpha, beta, gamma) {
  const [a, b, g] = [alpha, beta, gamma].map(rad);
  const east = -Math.cos(a) * Math.sin(g) - Math.sin(a) * Math.sin(b) * Math.cos(g);
  const north = -Math.sin(a) * Math.sin(g) + Math.cos(a) * Math.sin(b) * Math.cos(g);
  if (Math.hypot(east, north) < 0.3) return null;
  return (deg(Math.atan2(east, north)) + 360) % 360;
}

// shortcut: distance to the nearest route vertex, not segment; fine for dense ORS geometry,
// upgrade to point-to-segment if routes have long straight segments.
export const distanceToPath = (p, path) => Math.min(...path.map((c) => distance(p, c)));
