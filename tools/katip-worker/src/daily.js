// t211-t213: daily "Günlük Horaghfus Bilmecesi" — Discord cron teaser, anonymous global stats, optional Discord login (feature-flagged).
// Riddle day rolls over at 20:00 TSİ (17:00 UTC): dayKey = UTC date of (now + 7h). Site (katip.js) uses the same rule.
export function dayKey(t = Date.now()) { return new Date(t + 7 * 3600e3).toISOString().slice(0, 10); }
const J = (o, s = 200, h = {}) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json; charset=utf-8', ...h } });
async function pick(env, d) {
  const base = env.SITE;
  const [k, r] = await Promise.all([fetch(base + '/assets/katip/kehanet.json', { cf: { cacheTtl: 600 } }).then(x => x.json()), fetch(base + '/assets/katip/riddles.json', { cf: { cacheTtl: 600 } }).then(x => x.json())]);
  const n = Math.round((Date.parse(d + 'T00:00:00Z') - Date.parse(k.start + 'T00:00:00Z')) / 864e5);
  const slug = k.seq[((n % k.seq.length) + k.seq.length) % k.seq.length];
  return (r.r || []).find(x => x.s === slug);
}
const TEASE = ['Kumlar bu gece bir ad fısıldıyor, ölümlüler.', 'Çölün derinliklerine yeni bir sır gömdüm.', 'Kum saati döndü; yeni bir kehanet yazıldı.', 'Defterlerimin arasından bir sayfa koptu ve rüzgâra karıştı.'];
export async function buildPost(env, d) {
  const r = await pick(env, d); if (!r) return null;
  const url = env.SITE + '/?bilmece=' + d + '#bilmece-' + d;
  const n = Math.round(Date.parse(d + 'T00:00:00Z') / 864e5);
  let clue = r.c[0]; if (clue.length > 160) clue = clue.slice(0, 157).replace(/\s+\S*$/, '') + '…';
  const dd = d.slice(8, 10) + '.' + d.slice(5, 7);
  const desc = TEASE[n % TEASE.length] + '\n\nBir **' + r.k + '** adı arıyorum. İlk iz:\n> ' + clue + '\n\nGeri kalan izler kumların altında. Bilgeliğine güveniyorsan gel, cevabını bana yaz.\n— *Kâtip Pirdevis*';
  const embed = { title: 'Günlük Horaghfus Bilmecesi · ' + dd, url, description: desc, color: 0xC8A04A, footer: { text: 'Yeni kehanet her akşam 20:00’de (TSİ)' } };
  return { username: 'Kâtip Pirdevis', avatar_url: env.SITE + '/assets/katip/pirdevis.webp', embeds: [embed], allowed_mentions: { parse: [] },
    components: [{ type: 1, components: [{ type: 2, style: 5, label: 'Cevapla', url, emoji: { name: '⏳' } }] }] };
}
export async function postDaily(env, d) {
  if (env.DAILY_ON !== '1' || !env.DISCORD_WEBHOOK) return 'off';
  if (env.DAILY_FROM && d < env.DAILY_FROM) return 'not-yet';
  const done = await env.CACHE.get('daily:posted:' + d); if (done) return 'dup';
  const p = await buildPost(env, d); if (!p) return 'nopick';
  let r = await fetch(env.DISCORD_WEBHOOK + '?with_components=true', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(p) });
  if (r.status === 400) { const q = { ...p }; delete q.components; r = await fetch(env.DISCORD_WEBHOOK, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(q) }); }
  if (r.ok) await env.CACHE.put('daily:posted:' + d, '1', { expirationTtl: 172800 });
  return 'status ' + r.status;
}
// ---- auth (only when DISCORD_CLIENT_ID + DISCORD_CLIENT_SECRET secrets exist)
const enc = new TextEncoder();
const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function hmac(env, s) { const k = await crypto.subtle.importKey('raw', enc.encode('katip-sess|' + env.DISCORD_CLIENT_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); return b64u(await crypto.subtle.sign('HMAC', k, enc.encode(s))); }
async function who(req, env) {
  if (!env.DISCORD_CLIENT_SECRET) return null;
  const m = /^Bearer\s+(\d+)\.(\d+)\.([\w-]+)$/.exec(req.headers.get('authorization') || ''); if (!m) return null;
  if (+m[2] < Date.now() / 1000) return null;
  return (await hmac(env, m[1] + '.' + m[2])) === m[3] ? m[1] : null;
}
const authOn = env => !!(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET);
const CB = 'https://katip-pirdeviz.ulunavir.workers.dev/auth/discord/callback';
async function auth(req, env, url) {
  if (!authOn(env)) return new Response('Not found', { status: 404 });
  if (url.pathname === '/auth/discord/login') {
    const st = b64u(crypto.getRandomValues(new Uint8Array(16)));
    await env.CACHE.put('oauth:' + st, '1', { expirationTtl: 600 });
    const q = new URLSearchParams({ client_id: env.DISCORD_CLIENT_ID, response_type: 'code', scope: 'identify', redirect_uri: CB, state: st, prompt: 'none' });
    return Response.redirect('https://discord.com/oauth2/authorize?' + q, 302);
  }
  if (url.pathname === '/auth/discord/callback') {
    const code = url.searchParams.get('code'), st = url.searchParams.get('state');
    if (!code || !st || !(await env.CACHE.get('oauth:' + st))) return Response.redirect(env.SITE + '/#katip-auth=err', 302);
    await env.CACHE.delete('oauth:' + st);
    const t = await fetch('https://discord.com/api/oauth2/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: env.DISCORD_CLIENT_ID, client_secret: env.DISCORD_CLIENT_SECRET, grant_type: 'authorization_code', code, redirect_uri: CB }) }).then(r => r.json());
    if (!t.access_token) return Response.redirect(env.SITE + '/#katip-auth=err', 302);
    const u = await fetch('https://discord.com/api/users/@me', { headers: { authorization: 'Bearer ' + t.access_token } }).then(r => r.json());
    if (!u.id) return Response.redirect(env.SITE + '/#katip-auth=err', 302);
    const key = 'du:' + u.id, rec = JSON.parse((await env.PINS.get(key)) || 'null') || { st: 0, best: 0, solved: 0, played: 0, a: [0, 0, 0, 0, 0, 0], last: '' };
    rec.u = u.global_name || u.username; rec.av = u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=64` : '';
    await env.PINS.put(key, JSON.stringify(rec));
    const exp = Math.floor(Date.now() / 1000) + 90 * 86400, s = u.id + '.' + exp;
    return Response.redirect(env.SITE + '/#katip-auth=' + s + '.' + (await hmac(env, s)), 302);
  }
  return new Response('Not found', { status: 404 });
}
// ---- stats: one aggregate KV value per day + one dedupe key per browser/day (cap keeps KV writes far below the free 1000/day)
const CAP = 400;
async function stats(env, d) { return JSON.parse((await env.CACHE.get('ks:' + d)) || 'null') || { n: 0, a: [0, 0, 0, 0, 0, 0] }; }
async function lb(env) { return JSON.parse((await env.PINS.get('lb')) || 'null') || { st: [], so: [] }; }
export async function handleDaily(req, env, url, origin, allowed, cors) {
  const H = allowed ? cors(origin) : {};
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...H, 'access-control-allow-headers': 'content-type, authorization' } });
  if (url.pathname.startsWith('/auth/')) return auth(req, env, url);
  if (url.pathname === '/daily/preview') { const d = url.searchParams.get('d') || dayKey(); return J({ d, payload: await buildPost(env, d) }, 200, H); }
  if (url.pathname !== '/kstat') return new Response('Not found', { status: 404 });
  const uid = await who(req, env);
  if (req.method === 'GET') {
    const d = /^\d{4}-\d\d-\d\d$/.test(url.searchParams.get('d') || '') ? url.searchParams.get('d') : dayKey();
    const me = uid ? JSON.parse((await env.PINS.get('du:' + uid)) || 'null') : null;
    return J({ d, today: dayKey(), auth: authOn(env), s: await stats(env, d), me, lb: authOn(env) ? await lb(env) : null }, 200, H);
  }
  if (req.method !== 'POST' || !allowed) return J({ err: 'x' }, 403, H);
  let b; try { b = await req.json(); } catch (e) { return J({ err: 'x' }, 400, H); }
  const d = dayKey(), id = String(b.id || '').replace(/[^\w-]/g, '').slice(0, 40), r = Math.max(1, Math.min(6, b.r | 0));
  if (b.d !== d || id.length < 12) return J({ err: 'day', d, s: await stats(env, b.d || d) }, 200, H);
  let s = await stats(env, d);
  const dk = 'ksu:' + d + ':' + (uid ? 'u' + uid : id);
  if (s.n < CAP && !(await env.CACHE.get(dk))) {
    await env.CACHE.put(dk, '1', { expirationTtl: 172800 });
    s = await stats(env, d); s.n++; s.a[r - 1]++; await env.CACHE.put('ks:' + d, JSON.stringify(s), { expirationTtl: 40 * 86400 });
    if (uid) {
      const key = 'du:' + uid, rec = JSON.parse((await env.PINS.get(key)) || 'null');
      if (rec && rec.last !== d) {
        const y = new Date(Date.parse(d + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10);
        rec.played++; rec.a[r - 1]++; if (r < 6) { rec.solved++; rec.st = rec.last === y ? rec.st + 1 : 1; } else rec.st = 0;
        rec.best = Math.max(rec.best, rec.st); rec.last = d; await env.PINS.put(key, JSON.stringify(rec));
        const L = await lb(env), row = { id: uid, u: rec.u, av: rec.av, st: rec.st, so: rec.solved };
        const up = (arr, f) => arr.filter(x => x.id !== uid).concat([row]).sort((a, c) => c[f] - a[f]).slice(0, 10);
        L.st = up(L.st, 'st'); L.so = up(L.so, 'so'); await env.PINS.put('lb', JSON.stringify(L));
      }
    }
  }
  const me = uid ? JSON.parse((await env.PINS.get('du:' + uid)) || 'null') : null;
  return J({ d, s, me, auth: authOn(env), lb: authOn(env) ? await lb(env) : null }, 200, H);
}
