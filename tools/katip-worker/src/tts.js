// Pirdevis voice: Gemini TTS (free tier) behind the worker. The key stays a Cloudflare secret (env.GEMINI_API_KEY).
// POST /tts {t: "plain text"} -> audio/wav (24 kHz mono 16-bit). Audio is cached per text hash in KV (30 days), so a repeated
// answer never costs quota. Only called on a user click. On upstream quota exhaustion a short "down" flag is set and the
// browser falls back to its own Turkish voice.
// Free tier = ~10 requests/day PER MODEL, so the models are chained: when one is exhausted the next one is tried (Turkish checked with ASR:
// Charon on 3.8 / 3.1 is clean; 2.5-flash mispronounces and is left out; a designed 'voice_...' persona mispronounced Turkish and was dropped).
const TTS_MODELS = [{ m: 'gemini-3.8-flash-lite-tts', api: 'i' }, { m: 'gemini-3.8-flash-tts', api: 'i' }, { m: 'gemini-3.1-flash-tts-preview', api: 'g' }];
const VOICE = 'Charon';                                                       // prebuilt, deep, clear
const STYLE = 'Speak very slowly in a deep, solemn, majestic voice: an ancient immortal sage of superior wisdom, calm and weighty, with long dramatic pauses between sentences. Never cheerful, never hurried.';
const MAX_CHARS = 900, TTS_RL_MIN = 5, TTS_RL_HOUR = 40;
const hitsT = new Map();

function rl(ip) {
  const now = Date.now(), a = (hitsT.get(ip) || []).filter((t) => now - t < 3600e3);
  if (a.filter((t) => now - t < 60e3).length >= TTS_RL_MIN || a.length >= TTS_RL_HOUR) { hitsT.set(ip, a); return true; }
  a.push(now); hitsT.set(ip, a); if (hitsT.size > 3000) hitsT.clear(); return false;
}
async function sha(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 40);
}
function clean(t) {
  t = String(t || '').replace(/\[\[[^\]]*\|([^\]]*)\]\]/g, '$1').replace(/\[\[[^\]]*\]\]|⟦[^⟧]*⟧/g, '').replace(/[*_#>`▒]+/g, ' ')
    .replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
  if (t.length > MAX_CHARS) {                       // cut at the last sentence end that fits
    const cut = t.slice(0, MAX_CHARS), k = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '), cut.lastIndexOf('.\n'), cut.lastIndexOf('…'));
    t = (k > MAX_CHARS * 0.5 ? cut.slice(0, k + 1) : cut).trim();
  }
  return t;
}
function findAudio(o) {
  if (!o || typeof o !== 'object') return null;
  if (o.type === 'audio' && typeof o.data === 'string') return o;
  for (const v of Object.values(o)) { const x = findAudio(v); if (x) return x; }
  return null;
}
function wavOf(bytes) {                              // guarantee a RIFF/WAVE container (the API returns one for unary calls)
  if (bytes.length > 44 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) return bytes;
  const h = new ArrayBuffer(44), v = new DataView(h), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + bytes.length, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 24000, true); v.setUint32(28, 48000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, bytes.length, true);
  const out = new Uint8Array(44 + bytes.length); out.set(new Uint8Array(h), 0); out.set(bytes, 44); return out;
}
async function synthG(env, text, voice, model) {   // generateContent API (3.1 preview): style goes into the prompt, output is raw L16 24 kHz
  const body = { contents: [{ parts: [{ text: STYLE + ' Text: ' + text }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } } };
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY }, body: JSON.stringify(body) });
  if (!r.ok) { await r.text().catch(() => {}); return { status: r.status }; }
  const d = await r.json(), p = d.candidates && d.candidates[0] && d.candidates[0].content && d.candidates[0].content.parts && d.candidates[0].content.parts[0] && d.candidates[0].content.parts[0].inlineData;
  if (!p || !p.data) return { status: 502 };
  const bin = atob(p.data), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return { status: 200, bytes: wavOf(u) };
}
async function synth(env, text, voice, model) {
  const body = { model, input: [{ type: 'user_input', content: [{ type: 'text', text, annotations: [{ type: 'speech_metadata', style: STYLE }] }] }],
    response_format: { type: 'audio' }, generation_config: { speech_config: [{ voice }] } };
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY }, body: JSON.stringify(body) });
  if (!r.ok) { await r.text().catch(() => {}); return { status: r.status }; }
  const a = findAudio(await r.json());
  if (!a) return { status: 502 };
  const bin = atob(a.data), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return { status: 200, bytes: wavOf(u) };
}
export async function handleTts(req, env, origin, allowed, corsHeaders) {
  const J = (o, s) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json; charset=utf-8', ...corsHeaders(origin) } });
  if (!allowed(origin)) return new Response('Forbidden', { status: 403 });
  let b; try { b = await req.json(); } catch (e) { return J({ err: 'bad' }, 400); }
  const text = clean(b && b.t);
  if (text.length < 2) return J({ err: 'empty' }, 400);
  const voice = VOICE;
  const key = 'tts2:' + (await sha(voice + '|' + text));
  const hdr = { 'content-type': 'audio/wav', 'cache-control': 'no-store', ...corsHeaders(origin), 'Access-Control-Expose-Headers': 'x-tts' };
  if (env.CACHE) { const c = await env.CACHE.get(key, 'arrayBuffer'); if (c) return new Response(c, { headers: { ...hdr, 'x-tts': 'hit' } }); }
  if (rl(req.headers.get('CF-Connecting-IP') || 'x')) return J({ err: 'rate' }, 429);
  let res = { status: 0 }, used = '', tried = 0;
  for (const M of TTS_MODELS) {
    if (env.CACHE && await env.CACHE.get('tts2:down:' + M.m)) continue;               // this model is known to be out of quota for a while
    tried++;
    res = await (M.api === 'g' ? synthG : synth)(env, text, voice, M.m); used = M.m;
    if (res.status === 200) break;
    if (res.status === 429 && env.CACHE) await env.CACHE.put('tts2:down:' + M.m, '1', { expirationTtl: 1800 });   // 30 min
    if (res.status !== 429 && res.status !== 404 && res.status < 500) break;
  }
  if (res.status !== 200) return J({ err: (res.status === 429 || !tried) ? 'quota' : 'upstream' }, (res.status === 429 || !tried) ? 429 : 502);
  if (env.CACHE) await env.CACHE.put(key, res.bytes, { expirationTtl: 30 * 86400 });
  return new Response(res.bytes, { headers: { ...hdr, 'x-tts': 'new:' + used } });
}
