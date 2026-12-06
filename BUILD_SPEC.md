# BUILD SPEC: AI Walking Guide for Blind Users (hackathon demo)

> **For the coding agent:** This file is the agreed design. Build exactly this. Do **not** add features, change the stack, or change the agreed behaviour without the team's say-so. Anything marked **VERIFY** is an unconfirmed fact: check it before relying on it. Anything marked **TUNE** is a starting value to adjust during rehearsal.
>
> Working name: "the app" (no product name chosen yet).

> **Changed 2026-12-05 (PR "walkway check + briefing", pending team OK):**
> - Malay (BM) added next to English and Chinese (§2, §13).
> - **Walkway check**: a frame goes to the cloud model every ~1.5 s to warn about holes, open drains, the walkway ending, a blocked walkway and steps (§2, §5). It's a setting (on by default) and a voice command ("walkway check off"). This **changes privacy rule 2** in §14.
> - **Pre-departure briefing**: after "take me to …", the app says the distance, time, turns and what the map shows (road with no footpath, steps, unpaved, steep), from ORS `extra_info` (§7).
> - Geocode takes ORS's most relevant result instead of the nearest (§7).

---

## 1. What we are building

A **web app** that runs in **Chrome on an Android phone**, hung on the user's **chest** (camera facing forward) to stand in for smart glasses. It:

1. **Warns about hazards before the user asks** (top priority, interrupts everything).
2. **Gives walking directions** to a destination (step by step, inside the app).
3. **Finds the entrance** when the route ends ("the door is at 1 o'clock, about 6 steps").
4. **Answers questions when asked** ("What's in front of me?", "What's around me?").

**Selling point / pitch line:**
> "Meta waits for you to ask. We warn you before you ask. It runs on the phone you already own and guides you all the way to the door. It backs up your cane; it doesn't replace it."

**Main user (design for this person):** a totally blind adult who uses a white cane and already uses an Android smartphone with TalkBack. Low-vision users benefit too, but are not the design target.

**Context:** a 24-hour hackathon, 4 people. Judged on a live indoor demo.

---

## 2. Non-goals (do NOT build these)

- On-phone detection stays at the **2 agreed hazards** (§5). Holes, drains, walkway ending, blocked walkway and steps come from the cloud **walkway check** (see the change note), not a trained model. Walls and poles are roadmap only.
- No face recognition, ever.
- No native app, no hardware, no real glasses.
- No Google Directions / Google turn-by-turn (terms risk). Routing uses OpenStreetMap (§7).
- No Tamil. English (default), Chinese and Malay (setting).
- No wake word, no always-listening.
- No saving or uploading camera frames except the single photo sent when the user asks a question.
- Never claim the app is a safety device. It is a **backup to the cane**.

---

## 3. Tech stack (fixed)

| Part | Choice |
|---|---|
| Front end | Plain HTML + vanilla JavaScript (ES modules). No framework. |
| Hosting | Free HTTPS hosting with server functions (Netlify: static files + `netlify/functions/api.mjs`, which runs the `api/*.js` handlers). **HTTPS from day one**: phone browsers only allow camera access over HTTPS. |
| On-phone hazard detection | MediaPipe Tasks Vision `ObjectDetector` (EfficientDet-Lite0, COCO classes), `runningMode: "VIDEO"`, in the browser. |
| Cloud vision (questions) | ILMU API, model **`ilmu-vision-v1.3`**, OpenAI-compatible, base URL `https://api.ilmu.ai/v1`, `sk-…` key. Called **only from the server function**. Backup if the hour-1 test fails: Claude Haiku 5.5 (`claude-haiku-5-5`), via a separate Anthropic key and the official Anthropic SDK (not an OpenAI shim). |
| Routing + geocoding | OpenRouteService (OSM-based), `foot-walking` profile. Free API key, called from a server function. |
| Nearby places ("what's around me") | Google Places API (New) Nearby Search, via a server function. **Fallback if no Google key:** OSM Overpass API (free, no key). |
| Speech output | Browser `speechSynthesis` (the phone's built-in voice). **Not** ILMU TTS: hazards must be instant and work offline. |
| Speech input | Browser Web Speech API `SpeechRecognition` (Chrome Android). Note: it needs internet. |
| Alert sound | Web Audio API (short oscillator beep) + `navigator.vibrate`. |
| Location / heading | `navigator.geolocation.watchPosition` (high accuracy) + `deviceorientationabsolute` event. |
| Settings storage | `localStorage`. |

**Environment variables (server only, never in front-end code):**
- `ILMU_API_KEY` (required)
- `VISION_MODEL` (default `ilmu-vision-v1.3`, so the model can be swapped without a code change)
- `ORS_API_KEY` (required for routing)
- `GOOGLE_MAPS_API_KEY` (optional; if missing, `/api/places` uses Overpass)

---

## 4. Suggested file layout

```
index.html          # one full-screen button UI + status text
settings.html       # TalkBack-friendly settings page
src/main.js         # startup, permissions, wiring
src/speech.js       # priority speech queue + beep + vibrate (§6)
src/hazards.js      # camera loop + MediaPipe + hazard rules (§5)
src/listen.js       # tap-to-talk, speech recognition, voice commands (§8)
src/vision.js       # capture + downscale frame, call /api/vision
src/route.js        # get route, follow position, announce steps, arrival (§7)
src/entrance.js     # find-the-entrance loop (§9)
src/geo.js          # distance, bearing, heading, clock-position helpers
src/demo.js         # demo mode: simulated walk along saved route (§11)
src/strings.js      # all spoken phrases, English + Chinese (§13)
demo-route.json     # pre-saved route for demo mode
api/vision.js       # proxy -> ILMU chat completions
api/route.js        # proxy -> OpenRouteService directions
api/geocode.js      # proxy -> OpenRouteService geocode search
api/places.js       # proxy -> Google Places Nearby (or Overpass)
```

---

## 5. Hazard alerts: priority 1 (the selling point)

Runs **continuously in the background** from app start. Works **offline** once the app has loaded (the model is in memory).

**Loop:** read the camera `<video>` at ~10 fps → `detector.detectForVideo(video, now)` → apply rules → alert.

**Detector settings:** `scoreThreshold: 0.5` (TUNE), `maxResults: 5`.

### Hazard A: vehicle close or approaching
- Classes: `car`, `motorcycle`, `bus`, `truck`, `bicycle`.
- Trigger if the box centre is in the **middle 60% of the frame width** (TUNE) **and** either:
  - the box area is ≥ 25% of the frame (TUNE), **or**
  - the box area has grown ≥ 15% over the last ~0.5 s (TUNE) (approaching).
- Say: **"Stop. Motorbike ahead."** / **"Stop. Car ahead."** (use the detected class; bus/truck → "Vehicle", bicycle → "Bicycle").

### Hazard B: obstacle directly ahead
- Any detected class (including `person`, `chair`).
- Trigger if the box centre is in the **middle third of the frame width** **and** the box height is ≥ 55% of the frame height (TUNE). That means it's close.
- Say: **"Obstacle ahead."**

### Alert behaviour
1. Instantly **cancel any speech** in progress (`speechSynthesis.cancel()`).
2. Play a **sharp beep** (~150 ms, ~880 Hz) + `navigator.vibrate(200)`.
3. Speak the alert phrase (**3 words or fewer** of content).
4. **Cooldown:** the same hazard type is not repeated for **5 seconds**.
5. Then resume the route instruction, if one was interrupted.

### Known limit (must be honest in the pitch)
The detector only sees COCO objects. **It does not see walls, doors, pillars or boxes.** Rehearse and demo only with **a person stepping in front** and **a chair**. Never demo with a wall.

### Acceptance
- A teammate stepping ~1 m in front of the chest-mounted phone triggers "Obstacle ahead" within **0.5 s**, **10 times out of 10** in rehearsal.
- A chair placed ~1 m ahead triggers it too.
- No repeat of the same alert within 5 s.

---

## 6. Speaking order (priority queue)

One function owns all speech: `speak(text, priority)`.

| Priority | Source | Rule |
|---|---|---|
| **1** | Hazard alert | Cuts off anything being spoken, immediately. |
| **2** | Route instruction | Waits for a hazard alert to finish. **Interrupts** a question answer. |
| **3** | Question answer / entrance guidance / general | Speaks only when nothing of priority 1–2 is speaking or queued. |

- Speech rate comes from settings (default 1.0).
- Language/voice comes from settings (`en-US` default, `zh-CN` for Chinese).
- "Repeat" (voice command) re-speaks the last priority-2 or priority-3 message.

---

## 7. Route directions: priority 2

**Start a route:** the user says *"Take me to <place>"* / *"Navigate to <place>"*.
1. `/api/geocode?text=<place>&lat=..&lon=..` → OpenRouteService geocode search, focused on the user's location → take the nearest result. Say: *"Going to <name>, about <N> metres."*
2. `/api/route` → OpenRouteService `POST /v2/directions/foot-walking/geojson` with `[[lon,lat],[lon,lat]]`. **VERIFY** the request/response shape against the ORS docs.
3. **Keep the whole route in memory** (steps + geometry), so directions continue if the signal drops. Rerouting needs signal.

**Following the route:**
- Watch GPS position. When the user is within **15 m** (TUNE) of the next step's start point, speak that step's instruction at priority 2, rewritten into the app's style:
  - clock position for direction + **metres** for distance, e.g. *"In 20 metres, turn right."*, *"Continue straight for 80 metres."*
- If the user is more than **30 m** (TUNE) off the route line for 10 s, say *"You may be off route. Recalculating."* and re-request the route (if online).
- **Arrival:** within **20 m** (TUNE) of the destination, say: *"You've arrived near <name>. Want me to find the entrance?"* A "yes" starts §9.

**Acceptance:** in demo mode (§11), the full saved route is spoken step by step and ends with the arrival prompt.

---

## 8. Tap-to-talk and voice commands

**The whole screen is one button** (`<button>` filling the viewport, with `aria-label="Tap to speak"`). It stands in for the glasses button.

- **Tap** → start-listening earcon (short high blip) → `SpeechRecognition` starts (`lang` from settings).
- **Tap again** → stop listening (low blip).
- **Auto-stop** after **8 s of silence**.
- The final transcript goes to the command matcher **first**; anything else is a vision question.

### Voice commands (match loosely, case-insensitive; Chinese equivalents in `strings.js`)
| Say | Action |
|---|---|
| "take me to …" / "navigate to …" | Start a route (§7) |
| "stop navigation" | End the route |
| "find the entrance" / "yes" (after the arrival prompt) | Start the entrance finder (§9) |
| "stop" / "found it" | Stop the entrance finder |
| "what's around me" / "where am I" | Nearby places, far layer (§10) |
| "repeat" | Repeat the last message |
| "switch to Chinese" / "switch to English" | Change language |
| "speak faster" / "speak slower" | Speech rate ±0.2 (range 0.6–2.0) |
| anything else | Vision question (§10, near layer) |

---

## 9. Find the entrance: priority 3

Starts after the arrival prompt (or the "find the entrance" command).

Loop until "stop" / "found it" / 60 s timeout:
1. Capture the current frame (§10 capture rules).
2. `/api/vision` with the question: *"Find the entrance door of <place name>. Reply with its clock position and approximate steps, e.g. 'Entrance at 1 o'clock, about 6 steps.' If no entrance is visible, reply exactly 'Not visible. Turn slowly.'"*
3. Speak the answer at priority 3. Wait ~2 s, then repeat.

Hazard alerts still interrupt at any time.

**Acceptance:** indoors, pointing roughly toward the hall door, the app names the door's clock position and steps within ~3 s per update.

---

## 10. Answering questions: priority 3 (two layers)

Map answers start *"According to the map…"* so the user knows they are not from the camera. Camera answers get straight to the point, with no "I can see…" opener (user call 12-06: it was repetitive).

### Far layer: map + GPS + compass ("what's around me", "where am I")
- `/api/places?lat=..&lon=..` → up to 5 places within **150 m**.
- For each: distance (metres) + clock position = bearing to the place minus the user's heading.
- Say up to 3, nearest first: *"According to the map: 7-Eleven at 12 o'clock, about 100 metres. Pharmacy at 3 o'clock, about 40 metres."*

### Near layer: camera ("what's in front of me", any other question)
**Capture rules:** draw the current video frame to a canvas, **downscale to 800 px wide**, JPEG quality ~0.7, base64. One photo per question. **Never stored**, client or server.

**`/api/vision` request (server → ILMU):** OpenAI-compatible chat completions, `POST https://api.ilmu.ai/v1/chat/completions`, `Authorization: Bearer $ILMU_API_KEY`, model `$VISION_MODEL`, user content = text question + `image_url` (data URL). **VERIFY** the exact image message format in ILMU docs (`https://docs.ilmu.ai`). Server timeout **8 s**. On error or timeout, return a fixed message: *"Sorry, I couldn't check that."*

**System prompt (use as-is; translate the answer-language line for Chinese):**
```
You are the eyes of a blind person wearing a chest camera pointing forward.
Answer in at most 2 short sentences, in English.
Give directions as clock positions (12 o'clock = straight ahead) and distances in steps (1 step ≈ 0.7 m).
Answer the question directly. Do not start with a phrase like "I can see" or "In front of you".
Only describe what is clearly visible. Never invent text, signs or objects.
If you are not sure, say "I'm not sure" instead of guessing.
Do not describe people's faces or identify anyone.
```

**Acceptance:** "What's in front of me?" pointed at a chair → a spoken answer that mentions the chair within ~3 s (measure; see §15).

---

## 11. Demo mode (simulated walk)

GPS doesn't work indoors, so the route is demoed with a **simulated walk**.

- Turn on with the URL `?demo=1` **or** a triple-tap on the top-left corner. Hidden from normal use.
- On start, announce: **"Demo mode. Location is simulated."**
- Load `demo-route.json`: a route saved in advance (ORS response for a real short route, e.g. a faculty gate → a nearby 7-Eleven). Works **with no network**.
- Move a fake position along the route geometry at **1.2 m/s**, feeding the same code path as real GPS, so §7 announcements fire naturally.
- On arrival → the normal arrival prompt → the entrance finder runs on the **real camera** (point at the hall door).

---

## 12. Offline behaviour

- **Hazard alerts always run** (on-device).
- The route is kept in memory, so directions continue; rerouting needs signal.
- When a network call fails or `navigator.onLine` is false, say **once**: *"Offline. Hazard alerts still on. Questions unavailable."*
- Voice commands also need internet (browser speech recognition). That's acceptable for the demo.
- If the page is *reloaded* while offline, nothing loads. Caching with a service worker is optional and **first to cut** (§16).

---

## 13. Language and settings

- **Default English.** Chinese is changed in settings or by voice ("switch to Chinese").
- Language sets: `SpeechRecognition.lang` (`en-US` / `zh-CN`), the TTS voice, fixed phrases from `strings.js`, and the "answer in …" line of the vision prompt. (Chinese answers from ILMU are **unverified**: test them.)
- `settings.html`: language, speech rate, demo mode toggle. Every control is a native `<button>`/`<select>` with a clear label, so TalkBack reads it.
- Store in `localStorage`.

**Fixed phrases (put all in `strings.js`):**
| Key | English | Chinese |
|---|---|---|
| ready | Ready. Hazard alerts on. | 准备好了。危险提醒已开启。 |
| obstacle | Obstacle ahead. | 前方有障碍物。 |
| vehicle | Stop. {Vehicle} ahead. | 停！前方有{车辆}。 |
| arrived | You've arrived near {place}. Want me to find the entrance? | 您已到达{place}附近。需要我帮您找入口吗？ |
| offline | Offline. Hazard alerts still on. Questions unavailable. | 已离线。危险提醒仍开启，暂时无法提问。 |
| error | Sorry, I couldn't check that. | 抱歉，我无法确认。 |
| demo | Demo mode. Location is simulated. | 演示模式，位置为模拟。 |

---

## 14. Startup, privacy, accessibility

**Startup:** open the page → full screen says (and speaks once the user taps) *"Tap anywhere to start"*. Browsers need a user gesture for audio, microphone and orientation. On the first tap: request camera (rear, `facingMode: "environment"`), microphone, location, orientation → load the MediaPipe model → say **"Ready. Hazard alerts on."**

**Heading:** use `deviceorientationabsolute` alpha. **VERIFY** in the chest mount: an upright phone can give a wrong compass heading. If unreliable, fall back to the walking direction from consecutive GPS fixes.

**Privacy rules (also say them in the pitch):**
1. Hazard detection runs **on the phone only**. Frames are **never saved or uploaded**.
2. A photo goes to the cloud when the user asks, **and every ~1.5 s while the walkway check is on** (it can be turned off). Photos are **not stored** (no server logging of image data).
3. **No face recognition.**

**Accessibility:** no information shown only visually. Large high-contrast status text (for sighted judges and low-vision users). Every state change is spoken.

---

## 15. Hour-1 test (Person B, before building the vision features)

1. Confirm the key is an **ILMU Console API key** (`sk-…`), not just an ILMUcode app login.
2. Send the **same 5 photos** + "What is in front of me?" to `ilmu-vision-v1.3`. For each, record the **time from request to full answer** and whether the description is correct.
3. Also test one Chinese answer.
4. **Decision:** if the median is ≤ ~3 s and the answers are accurate → keep it. If not → try `ilmu-glm-5.3` with an image (sources conflict on whether it accepts images). If still bad → switch to the Claude Haiku 5.5 backup (needs an Anthropic key).

---

## 16. Team split and cut order

| Person | Owns |
|---|---|
| **A** | `hazards.js` + `speech.js` (detector, rules, beep, priority queue). **Start first; this is the selling point.** |
| **B** | Hosting + `api/vision.js` + `vision.js` + `listen.js` (tap-to-talk, commands) + the hour-1 test |
| **C** | `route.js` + `api/route.js` + `api/geocode.js` + `demo.js` + `demo-route.json` + `entrance.js` + `api/places.js` |
| **D** | Pitch deck, demo script, rehearsal, `settings.html` + language switching, testing on a real phone |

**If behind at hour 16, cut in this order:**
1. Voice commands for settings (keep the settings page)
2. Offline handling / service worker
3. Real routing (keep demo mode with the saved route)

**Never cut:** hazard alerts, the priority queue, tap-to-talk vision answers, demo mode.

---

## 17. Live demo script (indoors, ~3 min)

1. **Hazard (key moment):** the presenter wears the chest-mounted phone. A teammate steps in front → beep + **"Obstacle ahead."** Repeat with a chair.
2. **Route:** turn on demo mode → spoken turn instructions along the saved route → *"You've arrived near 7-Eleven. Want me to find the entrance?"* → "Yes" → point at the hall door → *"Entrance at 1 o'clock, about 6 steps."*
3. **Ask:** tap → "What's in front of me?" → spoken answer.
4. Close with the pitch line and the privacy rules.

**Safety rule while testing outdoors:** any blindfolded teammate **always has a sighted teammate beside them**. Stay away from traffic lanes.

---

## 18. Roadmap slide (do not build)

- Drains, stairs, potholes (custom-trained model)
- Walls and any obstacle (depth estimation from the camera)
- Malay and Tamil
- Real glasses hardware
- User testing with the Malaysian Association for the Blind

---

## 19. Known risks / unverified facts

- ILMU image message format, real latency, and Chinese support: **VERIFY in hour 1.**
- OpenRouteService and Google Places request shapes: **VERIFY** against current docs.
- Compass heading with an upright, chest-mounted phone may be unreliable (fallback in §14).
- Google Maps Platform terms ban "high-risk" use and building turn-by-turn from Google directions. That's why routing uses ORS, and the app is pitched as a cane backup, not a safety device.
- No user testing with blind people was done. Back the problem with research instead: in a Microsoft study, finding the entrance in the last few metres was the hardest step for half the blind participants, and a study found users trust confident AI answers even when they're wrong (hence "I'm not sure").
