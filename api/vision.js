// POST { image: data-URL JPEG, question, lang, mode? } -> { text }. Proxies to ILMU so the key never reaches the browser.
// mode 'path' = the continuous walkway check (src/pathcheck.js): it replies with a fixed code, parsed in src/path-rules.js.
// The image is forwarded once and never logged or stored (BUILD_SPEC §14 privacy rules).
const LANGS = {
  en: { name: 'English', start: 'I can see' },
  zh: { name: 'Chinese', start: '我看到' },
  ms: { name: 'Malay (Bahasa Melayu, Malaysian usage)', start: 'Saya nampak' },
};

const SYSTEM = (lang) =>
  [
    'You are the eyes of a blind person wearing a chest camera pointing forward.',
    `Answer in at most 2 short sentences, in ${(LANGS[lang] ?? LANGS.en).name}.`,
    "Give directions as clock positions (12 o'clock = straight ahead) and distances in steps (1 step ≈ 0.7 m).",
    'Only give a step count when you can judge the distance from the image; otherwise leave the distance out.',
    `Start with "${(LANGS[lang] ?? LANGS.en).start}".`,
    'Only describe what is clearly visible. Never invent text, signs or objects.',
    'If you are not sure, say "I\'m not sure" instead of guessing.',
    "Do not describe people's faces or identify anyone.",
  ].join('\n');

// TUNE: what to look for and how far ahead. Fixed codes so a chatty reply can never be spoken as an alert.
const PATH_SYSTEM = [
  'You check the walkway for a blind pedestrian. The photo is from a chest camera facing forward.',
  'Look at the walking path within about 6 metres ahead: its ground, and anything standing in it.',
  'Reply with ONE line and no other words:',
  'CLEAR - none of the below is clearly visible',
  'HOLE <side> - a hole, pothole or missing drain cover',
  'DRAIN <side> - an open drain or gutter (longkang) beside or across the path',
  'END <side> - the walkway ends, drops off, or has a high kerb edge',
  'BLOCKED <side> - something stands in the path within about 3 metres, so walking straight on would hit it: a wall, pillar, closed door, glass wall or door, railing, furniture, parked motorbike, construction barrier or stall',
  'STEPS <side> - steps going up or down',
  'If a wall, door, pillar or large object fills most of the photo, it is close: reply BLOCKED AHEAD.',
  '<side> is LEFT, AHEAD or RIGHT. If you are not sure, reply CLEAR.',
].join('\n');

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const { image, question, lang, mode } = req.body ?? {};
  const path = mode === 'path';
  if (typeof image !== 'string' || !image.startsWith('data:image/jpeg;base64,') || image.length > 2_000_000) {
    return res.status(400).json({ error: 'image must be a JPEG data URL under 2 MB' });
  }
  if (!path && (typeof question !== 'string' || !question.trim() || question.length > 500)) {
    return res.status(400).json({ error: 'question must be 1-500 characters' });
  }
  const key = process.env.ILMU_API_KEY;
  if (!key) return res.status(500).json({ error: 'ILMU_API_KEY is not set' });

  try {
    // VERIFY (hour-1 test): ILMU accepts OpenAI-style image_url content parts.
    const r = await fetch('https://api.ilmu.ai/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: process.env.VISION_MODEL || 'ilmu-vision-v1.3',
        max_tokens: path ? 10 : 150,
        messages: [
          { role: 'system', content: path ? PATH_SYSTEM : SYSTEM(lang) },
          {
            role: 'user',
            content: [
              { type: 'text', text: path ? 'Check the walkway.' : question },
              { type: 'image_url', image_url: { url: image } },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) {
      console.error('ILMU error', r.status, (await r.text()).slice(0, 300));
      return res.status(502).json({ error: 'vision request failed' });
    }
    const data = await r.json();
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) return res.status(502).json({ error: 'empty vision answer' });
    return res.status(200).json({ text });
  } catch (e) {
    console.error('ILMU request failed:', e.name);
    return res.status(502).json({ error: 'vision request failed' });
  }
}
