// Shared map positions (t124): players can drag history pins / place labels on the world map; moves are stored here
// for everyone. Move-only: POST accepts {moves:[{id,x,y}]} for ids that exist in the published places.json,
// integer map coordinates inside the map bounds; nothing can be created or deleted. GET returns all overrides.
// KV: PINS  key 'pos:v1' = {"pl:balahnur":[x,y,ts], "pin:12":[x,y,ts], ...}; 'pos:log' = last 300 moves (audit / undo by hand).
const KEY = 'pos:v1', LOG = 'pos:log';
const MAX_MOVES = 120, RL_MIN = 8, RL_HOUR = 80, ISO_HOUR = 400;
const hits = new Map(); let isoHits = [];
let known = { t: 0, ids: null, W: 5112, H: 4920 };
let memo = { t: 0, body: null };
async function knownIds(env) {
  if (known.ids && Date.now() - known.t < 600e3) return known;
  const bust = Math.floor(Date.now() / 600e3);
  const [pr, cr] = await Promise.all([
    fetch(env.SITE + '/assets/map/places.json?t=' + bust, { cf: { cacheTtl: 600, cacheEverything: true } }),
    fetch(env.SITE + '/assets/map/config.json?t=' + bust, { cf: { cacheTtl: 600, cacheEverything: true } })]);
  if (!pr.ok) throw new Error('places ' + pr.status);
  const d = await pr.json(), ids = new Set();
  (d.places || []).forEach((p) => { if (p && p.id && p.rank !== 'hidden' && p.lx != null) ids.add('pl:' + p.id); });
  (d.pins || []).forEach((q) => { if (q && q.o != null) ids.add('pin:' + q.o); });
  let W = 5112, H = 4920;
  if (cr.ok) { try { const c = await cr.json(); W = +c.width || W; H = +c.height || H; } catch (e) {} }
  known = { t: Date.now(), ids, W, H };
  return known;
}
function limited(ip) {
  const now = Date.now(), arr = (hits.get(ip) || []).filter((t) => now - t < 3600e3);
  isoHits = isoHits.filter((t) => now - t < 3600e3);
  if (arr.filter((t) => now - t < 60e3).length >= RL_MIN || arr.length >= RL_HOUR || isoHits.length >= ISO_HOUR) { hits.set(ip, arr); return true; }
  arr.push(now); isoHits.push(now); hits.set(ip, arr); if (hits.size > 5000) hits.clear();
  return false;
}
async function ipTag(ip) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('ulv-pins|' + ip));
  return [...new Uint8Array(b)].slice(0, 4).map((x) => x.toString(16).padStart(2, '0')).join('');
}
export async function handlePins(req, env, origin, allowed, cors) {
  const H = (extra) => ({ 'content-type': 'application/json; charset=utf-8', ...(allowed(origin) ? cors(origin) : {}), ...(extra || {}) });
  if (!env.PINS) return new Response(JSON.stringify({ err: 'no-kv' }), { status: 503, headers: H() });
  if (req.method === 'GET') {
    if (!memo.body || Date.now() - memo.t > 5e3) {
      const all = (await env.PINS.get(KEY, 'json')) || {};
      const o = {}; let v = 0;
      for (const k in all) { o[k] = [all[k][0], all[k][1]]; v = Math.max(v, all[k][2] || 0); }
      memo = { t: Date.now(), body: JSON.stringify({ v, n: Object.keys(o).length, o }) };
    }
    return new Response(memo.body, { headers: H({ 'cache-control': 'public, max-age=15' }) });
  }
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  if (!allowed(origin)) return new Response('Forbidden', { status: 403 });
  const ip = req.headers.get('CF-Connecting-IP') || 'x';
  if (limited(ip)) return new Response(JSON.stringify({ err: 'rate' }), { status: 429, headers: H({ 'retry-after': '60' }) });
  if (+(req.headers.get('content-length') || 0) > 16000) return new Response(JSON.stringify({ err: 'big' }), { status: 413, headers: H() });
  let body; try { body = await req.json(); } catch (e) { return new Response(JSON.stringify({ err: 'bad' }), { status: 400, headers: H() }); }
  const moves = Array.isArray(body && body.moves) ? body.moves : null;
  if (!moves || !moves.length || moves.length > MAX_MOVES) return new Response(JSON.stringify({ err: 'moves' }), { status: 400, headers: H() });
  let K; try { K = await knownIds(env); } catch (e) { return new Response(JSON.stringify({ err: 'ids' }), { status: 503, headers: H() }); }
  const ok = [], bad = [];
  for (const m of moves) {
    const id = m && typeof m.id === 'string' ? m.id : '', x = Number(m && m.x), y = Number(m && m.y);
    if (!/^(pl:[a-z0-9-]{1,40}|pin:\d{1,4}(\.\d{1,2})?)$/.test(id) || !K.ids.has(id) || !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > K.W || y > K.H) { bad.push(id.slice(0, 50)); continue; }
    ok.push([id, Math.round(x), Math.round(y)]);
  }
  if (!ok.length) return new Response(JSON.stringify({ err: 'invalid', bad }), { status: 400, headers: H() });
  const now = Date.now(), tag = await ipTag(ip);
  const all = (await env.PINS.get(KEY, 'json')) || {};
  ok.forEach(([id, x, y]) => { all[id] = [x, y, now]; });
  const log = ((await env.PINS.get(LOG, 'json')) || []).concat(ok.map(([id, x, y]) => [id, x, y, now, tag])).slice(-300);
  await env.PINS.put(KEY, JSON.stringify(all)); await env.PINS.put(LOG, JSON.stringify(log));
  memo = { t: 0, body: null };
  return new Response(JSON.stringify({ ok: ok.length, bad, v: now }), { headers: H() });
}
