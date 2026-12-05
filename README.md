# AiLine: AI walking guide for blind users (hackathon demo)

A web app for Chrome on Android, worn on the chest, that:
- warns about hazards before you ask,
- guides you on a walking route,
- finds the entrance when you arrive,
- answers questions about what's around.

**The agreed design is [BUILD_SPEC.md](BUILD_SPEC.md).** Read it before changing behaviour.

## Run locally

```bash
cp .env.example .env      # then fill in the keys
npm run dev               # http://localhost:3000   (demo mode: http://localhost:3000/?demo=1)
npm test                  # logic tests (geo, hazard rules, commands, strings)
```

Needs Node 22+. There are no dependencies to install: MediaPipe loads from a CDN.

Desktop `localhost` counts as a secure origin, so the camera works there. **Phones need HTTPS**, so test on the phone through the Netlify deployment.

## Deploy (Netlify, free)

1. In Netlify: **Add new site → Import an existing project → GitHub → AiLine**. Leave the build command empty. `netlify.toml` already sets publish = `.` and the functions folder.
2. **Site configuration → Environment variables:** add `ILMU_API_KEY` (and `ORS_API_KEY`, and optionally `GOOGLE_MAPS_API_KEY`). Then **Deploys → Trigger deploy** so the function picks them up.
3. Open the `https://<name>.netlify.app` URL in Chrome on Android.

`netlify/functions/api.mjs` serves `/api/*` by running the handlers in `api/*.js`. Every push to `main` redeploys.
(The `api/*.js` handlers are Vercel-style, so Vercel also works with no changes.)

## Using it

- **First tap anywhere:** starts the camera, location and hazard alerts. You hear "Ready. Hazard alerts on."
- **Tap:** speak. **Tap again:** stop (it also stops by itself after 8 s of silence).
- Commands: "take me to …", "stop navigation", "find the entrance", "stop", "what's around me", "repeat", "switch to Chinese / English", "speak faster / slower". Anything else is sent to the vision AI ("what's in front of me?").
- **Demo mode** (simulated walk): `?demo=1`, triple-tap the top-left corner, or turn it on in Settings.

## Files

| File | Spec section | Job |
|---|---|---|
| `src/hazard-rules.js` | §5 | Hazard thresholds (TUNE here) + cooldown, pure logic |
| `src/hazards.js` | §5 | Camera loop + MediaPipe detector |
| `src/speech.js` | §6 | Priority speech queue + beep |
| `src/listen.js`, `src/commands.js` | §8 | Tap-to-talk + voice command matching |
| `src/vision.js`, `api/vision.js` | §10 | Frame capture + ILMU proxy (system prompt lives here) |
| `src/route.js`, `api/route.js`, `api/geocode.js` | §7 | Walking directions (OpenRouteService) |
| `src/entrance.js` | §9 | Find-the-entrance loop |
| `api/places.js` | §10 | Nearby places (Google, or Overpass with no key) |
| `src/demo.js`, `demo-route.json` | §11 | Simulated walk |
| `src/strings.js` | §13 | Every spoken phrase, EN + ZH |
| `src/main.js` | §14 | Startup + wiring |
| `dev-server.js` | n/a | Local server that mimics the server functions |
| `netlify/functions/api.mjs`, `netlify.toml` | §3 | Netlify hosting: serves `/api/*` |

## Before the demo

- **Hour-1 test (§15):** check that `api/vision.js` works with your ILMU key, and time it.
- **Replace `demo-route.json`:** it's a 100 m placeholder. Save a real OpenRouteService response for your demo walk: POST `{ "coordinates": [[lon,lat],[lon,lat]] }` to `https://api.openrouteservice.org/v2/directions/foot-walking/geojson`, then add a `"destination"` field with the place name.
- **Tune the hazard thresholds** in `src/hazard-rules.js` with the phone in the chest mount, until "Obstacle ahead" fires 10/10.
- Have a native speaker check the Chinese phrases in `src/strings.js`.
