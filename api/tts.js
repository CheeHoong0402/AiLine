// ElevenLabs Flash v2.5 云端语音代理（默认 Bella 音色），仅用于非紧急播报（P2 导航 / P3 问答）
// P1 危险警报永远走手机本地离线语音，绝不经过此接口，保证 0ms 网络延迟

const DEFAULT_VOICE_ID = 'EXAVITQu4vr4xnSDxMaL'; // Bella
const MODEL_ID = 'eleven_flash_v2_5';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method not allowed' });

  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) return res.status(503).json({ error: 'tts not configured' });

  const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 400) : '';
  if (!text) return res.status(400).json({ error: 'missing text' });

  const voiceId = process.env.ELEVENLABS_VOICE_ID || DEFAULT_VOICE_ID;
  try {
    const upstream = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify({
        text,
        model_id: MODEL_ID,
        voice_settings: { stability: 0.5, similarity_boost: 0.75 },
      }),
      signal: AbortSignal.timeout(3000),
    });

    if (!upstream.ok) {
      return res.status(502).json({ error: `elevenlabs ${upstream.status}` });
    }
    const audio = Buffer.from(await upstream.arrayBuffer()).toString('base64');
    return res.status(200).json({ audio, mime: 'audio/mpeg' });
  } catch (e) {
    console.error('tts error:', e.message);
    return res.status(504).json({ error: 'tts timeout' });
  }
}
