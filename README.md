# AiLine: AI walking guide for blind users (hackathon demo)

A web app for Chrome on Android, worn on the chest, that:
- warns about hazards before you ask,
- guides you on a walking route,
- finds the entrance when you arrive,
- answers questions about what's around.

**Live: https://ai-line-one.vercel.app** (open in Chrome on Android).

**The agreed design is [BUILD_SPEC.md](BUILD_SPEC.md).** Read it before changing behaviour.

## Run locally

```bash
cp .env.example .env      # then fill in the keys
npm run dev               # http://localhost:3000   (demo mode: http://localhost:3000/?demo=1)
npm test                  # logic tests (geo, hazard rules, commands, strings)
```

Needs Node 22+. There are no dependencies to install: MediaPipe loads from a CDN.

Desktop `localhost` counts as a secure origin, so the camera works there. **Phones need HTTPS**, so test on the phone through the Vercel deployment.

## Deploy (Vercel, free)

Live at **https://ai-line-one.vercel.app**. Every push to `main` redeploys in about a minute.

1. In Vercel: **Add New → Project → Import** the AiLine GitHub repo. Application Preset **Other**; leave the build settings empty.
2. **Environment Variables:** add `ILMU_API_KEY`, `ORS_API_KEY`, `GOOGLE_MAPS_API_KEY` (for "what's around me"; without it the free Overpass servers are used, which are often down) and `ELEVENLABS_API_KEY` (optional voice). Pasting the whole `.env` into the Key box fills them all. After changing a key, redeploy so the functions pick it up.
3. Open the `https://<name>.vercel.app` URL in Chrome on Android.

Vercel runs `api/*.js` as serverless functions directly.
(The old Netlify site, ailine-6j1k.netlify.app, is no longer updated: Netlify paused deploys when the free credits ran out. `netlify/functions/api.mjs` and `netlify.toml` are kept in case you go back.)

## Using it

- **First tap anywhere:** starts the camera, location and hazard alerts. You hear "Ready. Hazard alerts on."
- **Tap:** speak. **Tap again:** stop (it also stops by itself after 8 s of silence).
- Commands: "take me to …", "stop navigation", "find the entrance", "stop", "what's around me", "repeat", "switch to Chinese / English / Malay", "speak faster / slower", "walkway check on / off". Anything else is sent to the vision AI ("what's in front of me?"). Malay commands: "bawa saya ke …", "berhenti navigasi", "cari pintu masuk", "saya di mana", "ulang".
- **Walkway check** (on by default): every ~1.5 s a frame goes to the vision AI, which warns about holes, open drains, the walkway ending, a blocked walkway and steps (low double beep + speech). It can be turned off in Settings or with "walkway check off".
- **Before you go:** after "take me to …", the app gives the distance, time, turns and what the map shows on the way.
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
| `src/strings.js` | §13 | Every spoken phrase, EN + ZH + MS |
| `src/pathcheck.js`, `src/path-rules.js` | §5 | Walkway check loop + reply parsing and cooldown (TUNE here) |
| `src/briefing.js` | §7 | Pre-departure briefing from ORS extras |
| `scripts/make-demo-route.mjs` | §11 | Saves a real route as `demo-route.json` |
| `src/main.js` | §14 | Startup + wiring |
| `dev-server.js` | n/a | Local server that mimics the server functions |
| `netlify/functions/api.mjs`, `netlify.toml` | §3 | Old Netlify hosting (unused; Vercel runs `api/*.js` directly) |

## Before the demo

- **Hour-1 test (§15):** check that `api/vision.js` works with your ILMU key, and time it.
- **Replace `demo-route.json`:** it's a 100 m placeholder. With `ORS_API_KEY` in `.env`: `node --env-file=.env scripts/make-demo-route.mjs <fromLat,fromLon> <toLat,toLon> "<destination name>"`. (Tests use their own copy in `tests/fixtures/`.)
- **Tune the hazard thresholds** in `src/hazard-rules.js` with the phone in the chest mount, until "Obstacle ahead" fires 10/10.
- Have a native speaker check the Chinese phrases in `src/strings.js`.

## Walkway check: on-phone model first, cloud fallback
`src/pathcheck.js` first loads an on-phone model (`src/localpath.js`, files in `models/walkway/`, ~144 MB, cached by `sw.js` after the first load).
It checks for **stairs and holes** every 1.5 s, offline and with no ILMU credit. If the model can't load, errors, or a check takes
over 2.5 s three times in a row, the app switches to the cloud check (holes, drains, walkway ending, blocked, steps) automatically.
The model is a research prototype under Apple's research-only licence: see `models/walkway/README.md`.
Phone test before relying on it: open the deploy, watch the console for `local walkway model ready ... (webgpu|wasm)` and any
`too slow` / `failed, using cloud` line, and walk down stairs.
