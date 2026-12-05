// Pre-departure briefing: before the first step, say what the route holds, from the map.
// Data: the ORS route's extra_info (api/route.js asks for waytype, surface, steepness).
// Map data in Malaysia is incomplete, so the briefing never says the way is safe: it reports what the map shows, or that it knows nothing.
import { t } from './strings.js';

const ROAD = [1, 2, 3]; // ORS waytype: State Road, Road, Street = walking along a road, no separate footway on the map
const STEPS = 8; // waytype Steps
const UNPAVED = [2, 5, 8, 9, 10, 11, 12, 15, 16, 17]; // ORS surface: Unpaved, Cobblestone, gravels, Dirt, Ground, Sand, Woodchips, Grass
const TURNS = [0, 1, 2, 3, 9]; // ORS instruction type: left, right, sharp left, sharp right, U-turn

// Metres of the route whose extra value is in `values`, from the ORS summary [{ value, distance, amount }].
const metres = (extra, values) =>
  (extra?.summary ?? []).filter((s) => values.includes(s.value)).reduce((sum, s) => sum + s.distance, 0);

export function routeFacts(geojson) {
  const p = geojson.features[0].properties;
  const x = p.extras ?? {};
  const waytype = x.waytype ?? x.waytypes; // VERIFY: the ORS docs show both keys
  const steps = p.segments.flatMap((s) => s.steps);
  return {
    metres: Math.round(p.summary?.distance ?? 0),
    minutes: Math.max(1, Math.round((p.summary?.duration ?? 0) / 60)),
    turns: steps.filter((s) => TURNS.includes(s.type)).length,
    hasMapDetail: Boolean(waytype),
    roadM: Math.round(metres(waytype, ROAD)),
    hasSteps: metres(waytype, [STEPS]) > 0,
    unpavedM: Math.round(metres(x.surface, UNPAVED)),
    steep: metres(x.steepness, [-5, -4, -3, 3, 4, 5]) > 0, // 7% or steeper, up or down
  };
}

export function briefingText(f, lang) {
  const parts = [t(lang, 'briefWalk', { m: f.metres, min: f.minutes, turns: f.turns })];
  if (!f.hasMapDetail) return parts.concat(t(lang, 'briefNoDetail')).join(' ');
  if (f.roadM >= 20) parts.push(t(lang, 'briefRoad', { m: Math.round(f.roadM / 10) * 10 }));
  if (f.hasSteps) parts.push(t(lang, 'briefSteps'));
  if (f.unpavedM >= 20) parts.push(t(lang, 'briefUnpaved', { m: Math.round(f.unpavedM / 10) * 10 }));
  if (f.steep) parts.push(t(lang, 'briefSteep'));
  parts.push(t(lang, 'briefCaveat'));
  return parts.join(' ');
}
