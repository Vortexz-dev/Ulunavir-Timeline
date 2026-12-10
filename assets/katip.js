/* Kâtip Pirdevis — chronicle chatbot (UI + client-side retrieval).
   The browser ranks the published corpus (assets/katip/kb.json) with BM25 + entity matching and sends only the
   question, a short history and the ids of the best chunks to the worker; the worker fetches those chunks itself. */
(function(){
'use strict';
var API = 'https://katip-pirdeviz.ulunavir.workers.dev/chat';
var KB_URL = 'assets/katip/kb.json';
var AV = 'assets/katip/pirdevis.webp';
var STORE = 'ulv-katip', MAXQ = 1500, CTX_CHARS = 14000, MAX_IDS = 12, SEND_TURNS = 6;
var GREET = 'Demek kumlarıma bir ölümlü daha ulaştı. Ben **Kâtip Pirdevis**; güneyin mühürlü piramidinde ölümü aştım ve bildiğim her şeyi kum tanelerine yazıp bir çöl ettim. Kadim Çağ’dan bugüne ne yaşandıysa sor evlat; kumlarda yazılı olanı söylerim, yazılı olmayanı uydurmam.';

// ---------------------------------------------------------------- retrieval
var FOLD = {'ç':'c','ğ':'g','ı':'i','ö':'o','ş':'s','ü':'u','â':'a','î':'i','û':'u','é':'e','ë':'e','ä':'a'};
var STOP = {};
('ve ile bir bu su o ne mi mu da de ki icin gibi kim kimdi kimdir nedir nasil neden niye oldu olan olarak hangi zaman hakkinda anlat anlatir bana bize sen ben biz siz onu ona onun bunu buna sunu daha cok en ya veya ama fakat ise yani peki hem hic her sey seyi seyler mi mudur midir varmi var yok neler nerede nereye nereden kac kadar sonra once icinde uzerine the of and to in a is was who what when where why how did does about tell me')
  .split(' ').forEach(function(w){ STOP[w] = 1; });
function fold(s){ return String(s).toLocaleLowerCase('tr').replace(/[çğıöşüâîûéëä]/g, function(c){ return FOLD[c]; }).replace(/['’`´]/g, ' '); }
function toks(s){
  var out = [], m = fold(s).match(/[a-z0-9]+/g) || [];
  for (var i=0;i<m.length;i++){ var w = m[i]; if (w.length < 2 || STOP[w]) continue; out.push(w.length > 5 ? w.slice(0,5) : w); }
  return out;
}
var KB = null, KBP = null;
function loadKB(){
  loadPlaces();
  if (KBP) return KBP;
  KBP = fetch(KB_URL, {cache:'no-cache'}).then(function(r){ if (!r.ok) throw 0; return r.json(); }).then(function(d){
    var N = d.chunks.length, df = {}, tot = 0, ent = {};
    d.chunks.forEach(function(c){
      var tf = {}, t = toks(c.t + ' ' + c.t + ' ' + c.x + ' ' + (c.e || []).join(' '));
      t.forEach(function(w){ tf[w] = (tf[w]||0) + 1; });
      c._tf = tf; c._len = t.length; tot += t.length;
      for (var w in tf) df[w] = (df[w]||0) + 1;
      if (c.k === 'tag') (c.e || []).forEach(function(n){
        var key = toks(n).join(' '); if (key) (ent[key] = ent[key] || []).push(n);
        toks(n).forEach(function(w){ if (w.length >= 4) (ent[w] = ent[w] || []).push(n); });
      });
    });
    KB = {d:d, N:N, df:df, avg:tot/Math.max(1,N), ent:ent};
    return KB;
  });
  return KBP;
}
function retrieve(q, prev){
  if (!KB) return [];
  var qt = toks(q), pt = prev ? toks(prev) : [], w = {};
  qt.forEach(function(t){ w[t] = 1; });
  pt.forEach(function(t){ if (!w[t]) w[t] = 0.45; });
  // entities named in the question (full names, then distinctive single words)
  var ents = {}, qs = ' ' + qt.join(' ') + ' ', ps = ' ' + pt.join(' ') + ' ';
  for (var key in KB.ent){
    var hit = qs.indexOf(' ' + key + ' ') >= 0 ? 1 : (ps.indexOf(' ' + key + ' ') >= 0 ? 0.5 : 0);
    if (hit && (key.indexOf(' ') > 0 || KB.ent[key].length <= 3)) KB.ent[key].forEach(function(n){ ents[n] = Math.max(ents[n]||0, hit); });
  }
  var k1 = 1.2, b = 0.75, res = [];
  KB.d.chunks.forEach(function(c){
    var s = 0;
    for (var t in w){ var f = c._tf[t]; if (!f) continue;
      var idf = Math.log(1 + (KB.N - KB.df[t] + 0.5) / (KB.df[t] + 0.5));
      s += w[t] * idf * f * (k1 + 1) / (f + k1 * (1 - b + b * c._len / KB.avg)); }
    var eb = 0; (c.e || []).forEach(function(n){ if (ents[n]) eb += ents[n] * (c.k === 'tag' ? 9 : c.k === 'ev' ? 2.2 : 1.6); });
    s += eb;
    if (c.k === 'kb' && /^Hikâye \(/.test(c.t)) s *= 0.85;
    if (s > 0) res.push([s, c]);
  });
  res.sort(function(a, b){ return b[0] - a[0]; });
  var out = [], chars = 0, top = res.length ? res[0][0] : 0, per = {};
  for (var i=0;i<res.length && out.length < MAX_IDS;i++){
    var c = res[i][1], len = c.x.length + c.t.length + 8, doc = c.k === 'kb' ? c.t.split(' › ')[0] : c.i;
    if (res[i][0] < top * 0.18) break;
    if (chars + len > CTX_CHARS || (per[doc]||0) >= 2) continue;
    per[doc] = (per[doc]||0) + 1;
    out.push(c.i); chars += len;
  }
  return out;
}

// ---------------------------------------------------------------- markdown (escaped)
function esc(s){ return s.replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
function fmt(s){ return esc(s).replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<i>$2</i>'); }
// deep links [[kart:ID|Başlık]] / [[tag:slug|Ad]] -> buttons; ids that do not exist on the site are dropped (label kept as text)
var LSEEN = {}, LN = 0;   // per message: each target linked once, at most 6 buttons
var LINK = /\[\[\s*(kart|tag|yer)\s*:\s*([^|\]]{1,80}?)\s*(?:\|([^\]]{1,120}))?\]\]|⟦\s*(kart|tag|yer)\s*:\s*([^⟧|]{1,80}?)\s*⟧/gi;
// t200: map places (assets/map/places.json) for [[yer:id|Ad]] links -> opens the map at that place
var PLACES = null;
function loadPlaces(){ if (PLACES) return; PLACES = {}; fetch('assets/map/places.json').then(function(r){ return r.ok ? r.json() : []; }).then(function(a){ if (a && !Array.isArray(a)) a = a.places; (a || []).forEach(function(p){ if (p && p.id) PLACES[p.id] = p; }); if (typeof rendered !== 'undefined' && rendered && !busy && st.msgs.some(function(m){ return /\[\[\s*yer\s*:/i.test(m.t); })) render(); }).catch(function(){}); }
function placeOf(id){ if (!PLACES) return null; id = String(id).trim(); if (PLACES[id]) return PLACES[id]; var f = fold(id).replace(/[^a-z0-9]+/g, ''); for (var k in PLACES){ var p = PLACES[k]; if (fold(p.name).replace(/[^a-z0-9]+/g, '') === f) return p; } return null; }
function linkHTML(kind, id, label){
  var N = window.__ulvNav, D = window.TIMELINE, TI = window.TAGINFO || {};
  kind = String(kind).toLowerCase();
  if (kind === 'yer'){
    var p = placeOf(id);
    if (!p || LSEEN['y' + p.id] || LN >= 6) return label ? fmt(label) : (p ? esc(p.name) : '');
    LSEEN['y' + p.id] = 1; LN++;
    return '<button type="button" class="kp-link kp-l-yer" data-yer="' + esc(p.id) + '" title="Haritada göster: ' + esc(p.name) + '"><i aria-hidden="true">⚲</i>' + esc(label || p.name) + '</button>';
  }
  if (kind === 'kart'){
    var o = parseFloat(String(id).replace(',', '.')), e = null; if (D) for (var i = 0; i < D.events.length; i++) if (D.events[i].o === o){ e = D.events[i]; break; }   // fractional card ids (155.6) must not be truncated
    if (!e || LSEEN['k' + o] || LN >= 6) return label ? fmt(label) : '';
    LSEEN['k' + o] = 1; LN++;
    return '<button type="button" class="kp-link kp-l-kart" data-kart="' + o + '" title="Zaman çizelgesinde göster: ' + esc(e.title) + '"><i aria-hidden="true">✦</i>' + esc(label || e.title) + '</button>';
  }
  var k = N && (N.tagBySlug(id.toLowerCase()) || N.tagBySlug(N.slug(id))); if (!k && TI[id]) k = id;
  if (!k){ try { var r = window.__ulv.TagCard.resolve(id); if (r && !r.via) k = r.key; } catch(e){} }
  if (!k || LSEEN['t' + k] || LN >= 6) return label ? fmt(label) : fmt(k || '');
  LSEEN['t' + k] = 1; LN++;
  return '<button type="button" class="kp-link kp-l-tag" data-tag="' + esc(k) + '" title="Bilgi kartını aç: ' + esc(k) + '"><i aria-hidden="true">☉</i>' + esc(label || k) + '</button>';
}
function inline(s){
  var out = '', last = 0, m; LINK.lastIndex = 0;
  while ((m = LINK.exec(s))){ out += fmt(s.slice(last, m.index)) + (m[1] ? linkHTML(m[1], m[2], m[3] && m[3].trim()) : linkHTML(m[4], m[5], '')); last = LINK.lastIndex; }
  return out + fmt(s.slice(last));
}
function unlink(s){ return s.replace(/\[\[(?!\s*(?:kart|tag|yer)\s*:)([^\]|\n]{0,120})(?:\|([^\]\n]{1,120}))?\]\]/gi, function(m, a, b){ return b || a; }); }   // t200: stray [[x|label]] -> label
function md(src){
  LSEEN = {}; LN = 0;
  src = src.replace(/\[\[[^\]\n]*\]?$/, '').replace(/⟦[^⟧\n]*$/, '').replace(/⟦(?!\s*(?:kart|tag|yer)\s*:)[^⟧\n]*⟧\s?/gi, '');   // hide a link still being typed; ⟦kart:N⟧ markers become links, other raw markers are hidden
  src = unlink(src);
  var lines = src.replace(/\r/g,'').split('\n'), html = '', list = null, para = [];
  function flushP(){ if (para.length){ html += '<p>' + para.map(inline).join('<br>') + '</p>'; para = []; } }
  function flushL(){ if (list){ html += '</' + list + '>'; list = null; } }
  lines.forEach(function(l){
    var m;
    if (/^\s*$/.test(l)){ flushP(); flushL(); return; }
    if ((m = l.match(/^\s*[-*•]\s+(.*)/))){ flushP(); if (list !== 'ul'){ flushL(); html += '<ul>'; list = 'ul'; } html += '<li>' + inline(m[1]) + '</li>'; return; }
    if ((m = l.match(/^\s*\d+[.)]\s+(.*)/))){ flushP(); if (list !== 'ol'){ flushL(); html += '<ol>'; list = 'ol'; } html += '<li>' + inline(m[1]) + '</li>'; return; }
    if ((m = l.match(/^\s*>\s?(.*)/))){ flushP(); flushL(); html += '<blockquote class="kp-q">' + inline(m[1]) + '</blockquote>'; return; }
    if ((m = l.match(/^\s*#{1,4}\s+(.*)/))){ flushP(); flushL(); html += '<p><b>' + inline(m[1]) + '</b></p>'; return; }
    if (/^\s*[—–-]{1,2}\s*(Defter|Kumlarda)/i.test(l)){ flushP(); flushL(); html += '<p class="kp-cite">' + inline(l.trim()) + '</p>'; return; }
    flushL(); para.push(l);
  });
  flushP(); flushL();
  return html;
}

// ---------------------------------------------------------------- state
var st = {msgs:[]};
try { var sv = JSON.parse(localStorage.getItem(STORE) || 'null'); if (sv && Array.isArray(sv.msgs)) st.msgs = sv.msgs.filter(function(m){ return m && (m.r==='u'||m.r==='m') && typeof m.t==='string'; }).slice(-60); if (sv && sv.rd) st.rd = sv.rd; } catch(e){}
function save(){ try { localStorage.setItem(STORE, JSON.stringify({msgs: st.msgs.slice(-60), rd: st.rd || null})); } catch(e){} }

// ---------------------------------------------------------------- DOM
var lite = function(){ return document.body.classList.contains('fx-lite') || matchMedia('(prefers-reduced-motion: reduce)').matches; };
var btn = document.createElement('button');
btn.className = 'kp-btn'; btn.type = 'button'; btn.setAttribute('aria-expanded','false'); btn.setAttribute('aria-controls','kpPanel');
btn.setAttribute('aria-label','Kâtip Pirdevis ile konuş'); btn.title = 'Kâtip Pirdevis — kumlara yazılanı sor';
btn.innerHTML = '<img src="' + AV + '" alt="" width="44" height="44" decoding="async"><i class="kp-ring" aria-hidden="true"></i>';
var panel = document.createElement('section');
panel.className = 'kp-panel'; panel.id = 'kpPanel'; panel.hidden = true;
panel.setAttribute('role','dialog'); panel.setAttribute('aria-label','Kâtip Pirdevis sohbeti');
panel.innerHTML =
  '<header class="kp-head"><img class="kp-hav" src="' + AV + '" alt="" width="34" height="34">' +
  '<div class="kp-ht"><b>Kâtip Pirdevis</b><span>Güney çölünün ölümsüz kâtibi</span></div>' +
  '<button type="button" class="kp-riddle" title="Kumlardan bir sır — günün bilmecesi" aria-label="Günün bilmecesi"><svg viewBox="0 0 24 24"><path d="M7 3h10M7 21h10M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M10 18.5h4l-2-2z" fill="currentColor"/></svg></button>' +
  '<button type="button" class="kp-voice" title="Pirdevis’in sesi (kapalı)" aria-label="Sesli okuma" aria-pressed="false"><svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path class="kp-v-on" d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path class="kp-v-off" d="M16 9l5 6M21 9l-5 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></button>' +
  '<button type="button" class="kp-new" title="Yeni sayfa (sohbeti temizle)" aria-label="Yeni sayfa"><svg viewBox="0 0 24 24"><path d="M6 3h9l4 4v14H6z M14 3v5h5 M12 11v6 M9 14h6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg></button>' +
  '<button type="button" class="kp-min" title="Küçült" aria-label="Küçült"><svg viewBox="0 0 24 24"><path d="M6 12h12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button></header>' +
  '<div class="kp-log" aria-live="polite"></div>' +
  '<form class="kp-form" autocomplete="off"><textarea class="kp-in" rows="1" maxlength="' + MAXQ + '" placeholder="Sorunu kumlara yaz…" aria-label="Sorunuz"></textarea>' +
  '<button type="submit" class="kp-send" title="Gönder (Enter)" aria-label="Gönder"><svg viewBox="0 0 24 24"><path d="M20 3C12 4 7 9 5 17l-1 4 4-1c1-3 2-5 4-7l-3 1c2-4 5-7 11-11z" fill="currentColor"/></svg></button></form>';
document.body.appendChild(panel); document.body.appendChild(btn);
var log = panel.querySelector('.kp-log'), inp = panel.querySelector('.kp-in'), form = panel.querySelector('.kp-form'), sendB = panel.querySelector('.kp-send');
var busy = false, lastIds = [];

// "İlgili kartlar": when an answer names no card, offer the timeline cards behind the best retrieved passages
function cardOfChunk(c){
  var D = window.TIMELINE; if (!c || c.k !== 'ev' || !D) return null;
  var m = c.r && /^kart:([\d.]+)$/.exec(c.r); if (m) return parseFloat(m[1]);
  for (var i = 0; i < D.events.length; i++){ var e = D.events[i]; if (c.t === e.date + ' — ' + e.title || c.t === e.title) return e.o; }
  return null;
}
function relatedCards(ids, answer){
  if (!KB || !ids || !ids.length) return [];
  var by = {}; KB.d.chunks.forEach(function(c){ by[c.i] = c; });
  var a = fold(answer || ''), out = [], seen = {};
  ids.forEach(function(id, rank){ var c = by[id], o = cardOfChunk(c); if (o == null || seen[o]) return; seen[o] = 1;
    var e = null; window.TIMELINE.events.forEach(function(x){ if (x.o === o) e = x; }); if (!e) return;
    var hit = toks(e.title).filter(function(w){ return w.length >= 4 && a.indexOf(w) >= 0; }).length;
    out.push({o: o, s: hit * 2 + (ids.length - rank) / ids.length, t: e.title}); });
  out.sort(function(x, y){ return y.s - x.s; });
  return out.slice(0, 3).map(function(x){ return x.o; });
}
function relHTML(rel){
  var D = window.TIMELINE; if (!rel || !rel.length || !D) return '';
  var h = rel.map(function(o){ var e = null; D.events.forEach(function(x){ if (x.o === o) e = x; }); return e ? '<button type="button" class="kp-link kp-l-kart" data-kart="' + o + '" title="Zaman çizelgesinde göster: ' + esc(e.title) + '"><i aria-hidden="true">✦</i>' + esc(e.title.length > 60 ? e.title.slice(0, 58) + '…' : e.title) + '</button>' : ''; }).join('');
  return h ? '<div class="kp-rel"><span>İlgili kartlar</span>' + h + '</div>' : '';
}
function bubble(r, text, anim, rel){
  var row = document.createElement('div'); row.className = 'kp-msg ' + (r === 'u' ? 'kp-u' : 'kp-m') + (anim && !lite() ? ' kp-in-anim' : '');
  if (r === 'm') row.innerHTML = '<img class="kp-av" src="' + AV + '" alt="" width="30" height="30">';
  var b = document.createElement('div'); b.className = 'kp-b';
  if (r === 'u') b.textContent = text; else b.innerHTML = md(text) + relHTML(rel);
  row.appendChild(b); log.appendChild(row); scroll(); if (r === 'm' && text && typeof Voice !== 'undefined') Voice.attach(b, text); return b;
}
function scroll(){ log.scrollTop = log.scrollHeight; }
function render(){
  log.innerHTML = '';
  bubble('m', GREET, false);
  st.msgs.forEach(function(m){ bubble(m.r, m.t, false, m.rel); });
}
function typing(){
  var row = document.createElement('div'); row.className = 'kp-msg kp-m kp-typing';
  row.innerHTML = '<img class="kp-av" src="' + AV + '" alt="" width="30" height="30"><div class="kp-b"><svg class="kp-quill" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 3C12 4 7 9 5 17l-1 4 4-1c1-3 2-5 4-7l-3 1c2-4 5-7 11-11z" fill="currentColor"/></svg><span class="kp-dots"><i></i><i></i><i></i></span><span class="sr">Kâtip kumları okuyor…</span></div>';
  log.appendChild(row); scroll(); return row;
}
function errText(code){
  return {rate:'Sabırsızsın ölümlü. Kumlar bir solukta okunmaz; biraz bekle, sonra yeniden sor.',
          quota:'Bugünlük çölün rüzgârı dindi, kumlar konuşmuyor. Yarın yeniden gel evlat.',
          long:'Sözlerin bir kum tanesine sığmayacak kadar uzun, ölümlü. Kısalt ve yeniden sor.',
          net:'Sesin çölün öte yakasında kayboldu, evlat; bana ulaşmadı. Yeniden seslen.'}[code] ||
         'Kumlarda bir fırtına koptu; sözlerim dağıldı. Az sonra yeniden sor, ölümlü.';
}

// typewriter that follows the incoming stream
function Writer(el){
  var target = '', shown = 0, done = false, raf = 0, last = 0, cb = null;
  function tick(t){
    raf = 0;
    var dt = last ? t - last : 16; last = t;
    var behind = target.length - shown;
    var speed = lite() ? 4000 : Math.max(55, behind * 3.2);   // chars / second, catches up when far behind
    shown = Math.min(target.length, shown + Math.max(1, Math.round(speed * dt / 1000)));
    el.innerHTML = md(target.slice(0, shown)) ; el.classList.toggle('kp-ink', shown < target.length || !done);
    var row = el.parentNode;   // follow the text, but never scroll the start of a long answer out of view
    log.scrollTop = Math.min(log.scrollHeight - log.clientHeight, row.offsetTop - 10);
    if (shown < target.length) raf = requestAnimationFrame(tick);
    else { last = 0; if (done && cb){ el.classList.remove('kp-ink'); var f = cb; cb = null; f(); } }
  }
  function kick(){ if (!raf) raf = requestAnimationFrame(tick); }
  return {push:function(s){ target += s; kick(); }, end:function(f){ done = true; cb = f; kick(); }, text:function(){ return target; }};
}

function history(){
  return st.msgs.filter(function(m){ return !m.x; }).slice(-SEND_TURNS).map(function(m){ return {r:m.r, t:m.t.slice(0, 900)}; });
}
function ask(q){
  if (busy) return;
  q = q.trim(); if (!q) return;
  if (q.length > MAXQ){ bubble('m', errText('long'), true); return; }
  busy = true; sendB.disabled = true;
  var hist = history();
  var prevU = null; for (var i = st.msgs.length - 1; i >= 0; i--) if (st.msgs[i].r === 'u' && !st.msgs[i].x){ prevU = st.msgs[i].t; break; }
  st.msgs.push({r:'u', t:q}); save(); bubble('u', q, true);
  var ty = typing();
  loadKB().catch(function(){ return null; }).then(function(){
    var ids = retrieve(q, prevU); lastIds = ids;
    return fetch(API, {method:'POST', headers:{'content-type':'application/json'}, body: JSON.stringify({q:q, h:hist, ids:ids})});
  }).then(function(r){
    if (!r.ok) return r.json().catch(function(){ return {}; }).then(function(j){ throw {code: j.err || (r.status === 429 ? 'rate' : 'x')}; });
    ty.remove();
    var b = bubble('m', '', true), wr = Writer(b);
    var rd = r.body.getReader(), dec = new TextDecoder(), buf = '', failed = false;
    function finish(){
      wr.end(function(){
        var t = wr.text().trim();
        if (t){ var m0 = {r:'m', t:t};
          if (!/\[\[\s*kart\s*:|⟦\s*kart\s*:/i.test(t) || !b.querySelector('.kp-l-kart')){ var rel = relatedCards(lastIds, t); if (rel.length){ m0.rel = rel; b.insertAdjacentHTML('beforeend', relHTML(rel)); scroll(); } }
          st.msgs.push(m0); save(); Voice.attach(b, t); Voice.say(t); }
        else { b.innerHTML = md(errText(failed ? 'x' : 'x')); }
        busy = false; sendB.disabled = false;
      });
    }
    function pump(){
      return rd.read().then(function(x){
        if (x.done){ finish(); return; }
        buf += dec.decode(x.value, {stream:true});
        var k; while ((k = buf.indexOf('\n\n')) >= 0){
          var ev = buf.slice(0, k); buf = buf.slice(k + 2);
          var line = ev.split('\n').filter(function(l){ return l.indexOf('data:') === 0; }).map(function(l){ return l.slice(5); }).join('');
          if (!line) continue;
          try { var d = JSON.parse(line); if (d.t) wr.push(d.t); if (d.err) failed = true; if (d.done) window.__katipLast = d; } catch(e){}
        }
        return pump();
      });
    }
    return pump().catch(function(){ failed = true; finish(); });
  }).catch(function(e){
    if (ty.parentNode) ty.remove();
    bubble('m', errText(e && e.code === 'rate' ? 'rate' : e && e.code === 'quota' ? 'quota' : e && e.code === 'long' ? 'long' : (e && e.code) ? 'x' : 'net'), true);
    busy = false; sendB.disabled = false;
  });
}


// ---------------------------------------------------------------- t204: voice — Gemini TTS (Charon, via the worker, cached per text) + WebAudio warmth/reverb;
// browser Turkish voice only as fallback. Audio is requested ONLY when the user clicks a speaker button (or has switched auto-read on).
var TTS_API = API.replace(/\/chat$/, '/tts');
var Voice = (function(){
  var S = window.speechSynthesis, sOK = !!(S && window.SpeechSynthesisUtterance), KEY = 'ulv-katip-voice', on = false, vb = panel.querySelector('.kp-voice');
  try { on = localStorage.getItem(KEY) === '1'; } catch(e){}
  var AC = null, IR = null, cache = {}, cur = null, seq = 0, quotaUntil = 0, held = false;
  function plain(t){
    return String(t).replace(/\[\[\s*(?:kart|tag|yer)\s*:[^|\]]*\|([^\]]*)\]\]/gi, '$1').replace(/\[\[[^\]]*\]\]|⟦[^⟧]*⟧/g, '')
      .split('\n').filter(function(l){ return !/^\s*[—–-]{1,2}\s*(Defter|Kumlarda)/i.test(l); }).join('\n')
      .replace(/[*_#>`▒]+/g, ' ').replace(/^\s*[-•]\s+/gm, '').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
  }
  // ---- WebAudio chain: low warmth + softened highs + short dark hall reverb (kept subtle so words stay clear)
  function ctx(){ if (!AC){ var C = window.AudioContext || window.webkitAudioContext; if (!C) return null; try { AC = new C(); } catch(e){ return null; } } if (AC.state === 'suspended') AC.resume(); return AC; }
  function ir(c){
    if (IR) return IR; var sr = c.sampleRate, n = Math.floor(sr * 1.9), pre = Math.floor(sr * .028), b = c.createBuffer(2, n + pre, sr), e = 0;
    for (var ch = 0; ch < 2; ch++){ var d = b.getChannelData(ch), lp = 0;
      for (var k = 0; k < n; k++){ var t = k / sr, x = (Math.random() * 2 - 1) * Math.exp(-t * 6.9 / 1.9); lp += (x - lp) * 0.38; d[pre + k] = 0.5 * x + 0.5 * lp; e += d[pre + k] * d[pre + k]; } }
    var g = 1 / Math.sqrt(e / 2); for (var c2 = 0; c2 < 2; c2++){ var dd = b.getChannelData(c2); for (var q = 0; q < dd.length; q++) dd[q] *= g; }
    return (IR = b);
  }
  function hold(on2){ try { if (window.__ulvAudioHold && on2 !== held){ window.__ulvAudioHold(on2); held = on2; } } catch(e){} }
  function ui(btn, state){ if (!btn) return; btn.classList.toggle('loading', state === 'load'); btn.classList.toggle('playing', state === 'play'); btn.setAttribute('aria-pressed', state === 'play' ? 'true' : 'false');
    btn.title = state === 'play' ? 'Sesi durdur' : state === 'load' ? 'Kumlar çözülüyor…' : 'Pirdevis’in sesiyle dinle'; }
  function stop(){
    seq++;
    if (cur){ var c = cur; cur = null; try { c.src.onended = null; if (c.src.stop) c.src.stop(); else c.src.pause(); } catch(e){} try { if (c.mes) c.mes.disconnect(); c.out.disconnect(); } catch(e){} try { if (c.url) URL.revokeObjectURL(c.url); } catch(e){} ui(c.btn, 'idle'); }
    if (sOK) try { S.cancel(); } catch(e){}
    hold(false); log.querySelectorAll('.kp-spk.loading,.kp-spk.playing').forEach(function(b){ ui(b, 'idle'); });
  }
  function fetchBuf(text){
    if (cache[text]) return Promise.resolve(cache[text]);
    var c = ctx(); if (!c) return Promise.reject({code: 'noaudio'});
    return fetch(TTS_API, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({t: text})}).then(function(r){
      if (!r.ok) return r.json().catch(function(){ return {}; }).then(function(j){ throw {code: j.err || (r.status === 429 ? 'quota' : 'x')}; });
      var ct = r.headers.get('content-type') || ''; if (!/audio/i.test(ct)) throw {code: 'x'};
      return r.arrayBuffer();
    }).then(function(ab){
      return new Promise(function(res, rej){ var p = c.decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); });
    }).then(function(buf){ if (!buf || buf.duration < 0.4) throw {code: 'x'}; var k = Object.keys(cache); if (k.length > 6) delete cache[k[0]]; cache[text] = buf; return buf; });
  }
  function playBuf(buf, btn, my){
    var c = ctx(); if (my !== seq) return;
    var src = c.createBufferSource(); src.buffer = buf;
    var lo = chain(c);
    src.connect(lo[0]);
    cur = {src: src, out: lo[1], btn: btn}; ui(btn, 'play'); hold(true);
    src.onended = function(){ var me = cur; setTimeout(function(){ if (cur === me){ cur = null; try { lo[1].disconnect(); } catch(e){} hold(false); } }, 1900); ui(btn, 'idle'); };
    src.start();
  }
  // t209: playback speed-up (~11%), pitch preserved; applied to cached audio too (no new Gemini calls)
  var SPEED = 1.11, FAST = window.Audio && ('preservesPitch' in new Audio() || 'webkitPreservesPitch' in new Audio() || 'mozPreservesPitch' in new Audio());
  function chain(c){
    var lo = c.createBiquadFilter(); lo.type = 'lowshelf'; lo.frequency.value = 180; lo.gain.value = 3;
    var hi = c.createBiquadFilter(); hi.type = 'highshelf'; hi.frequency.value = 6500; hi.gain.value = -3;
    var dry = c.createGain(); dry.gain.value = 0.88; var wet = c.createGain(); wet.gain.value = 0.30; var cv = c.createConvolver(); cv.buffer = ir(c);
    var comp = c.createDynamicsCompressor(); comp.threshold.value = -20; comp.knee.value = 18; comp.ratio.value = 2.2; comp.attack.value = 0.01; comp.release.value = 0.25;
    var master = c.createGain(); master.gain.value = 0.95;
    lo.connect(hi); hi.connect(dry); hi.connect(cv); cv.connect(wet); dry.connect(comp); wet.connect(comp); comp.connect(master); master.connect(c.destination);
    return [lo, master];
  }
  // t209: faster route — HTMLAudioElement (the browser's time-stretch keeps the pitch) -> MediaElementSource -> the same chain.
  // Falls back to the old AudioBufferSource route if preservesPitch is unsupported.
  function playFast(buf, btn, my){
    var c = ctx(); if (my !== seq) return;
    try {
      var url = wavURL(buf), el = new Audio(); el.src = url; el.preservesPitch = true; el.webkitPreservesPitch = true; el.mozPreservesPitch = true; el.playbackRate = SPEED;
      var mes = c.createMediaElementSource(el), ch = chain(c); mes.connect(ch[0]);
      cur = {src: el, out: ch[1], mes: mes, url: url, btn: btn}; ui(btn, 'play'); hold(true);
      el.onended = function(){ var me = cur; setTimeout(function(){ if (cur === me){ cur = null; try { mes.disconnect(); ch[1].disconnect(); } catch(e){} try { URL.revokeObjectURL(url); } catch(e){} hold(false); } }, 1900); ui(btn, 'idle'); };
      el.onerror = function(){ var me = cur; if (cur === me){ cur = null; ui(btn, 'idle'); } };
      var pr = el.play(); if (pr && pr.catch) pr.catch(function(){ if (cur && cur.src === el){ cur = null; } ui(btn, 'idle'); });
    } catch(e){ playBuf(buf, btn, my); }
  }
  function wavURL(buf){                                  // AudioBuffer -> 16-bit WAV blob URL (local only)
    var ch = buf.numberOfChannels, n = buf.length, sr = buf.sampleRate, ab = new ArrayBuffer(44 + n * ch * 2), v = new DataView(ab);
    function w(o, str){ for (var i = 0; i < str.length; i++) v.setUint8(o + i, str.charCodeAt(i)); }
    w(0, 'RIFF'); v.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * ch * 2, true);
    var d = []; for (var k = 0; k < ch; k++) d.push(buf.getChannelData(k));
    var o = 44; for (var i = 0; i < n; i++) for (var k2 = 0; k2 < ch; k2++){ var x = Math.max(-1, Math.min(1, d[k2][i])); v.setInt16(o, x < 0 ? x * 0x8000 : x * 0x7fff, true); o += 2; }
    return URL.createObjectURL(new Blob([ab], {type: 'audio/wav'}));
  }
  // ---- fallback: best available browser Turkish voice
  function bvoice(){
    var vs = (S.getVoices() || []).filter(function(v){ return /^tr([-_]|$)/i.test(v.lang); }); if (!vs.length) return null;
    function sc(v){ var n = v.name, x = 0; if (/natural|neural|online/i.test(n)) x += 6; if (/google/i.test(n)) x += 4; if (/tolga|ahmet|cem|emre|male|erkek/i.test(n)) x += 5; if (/emel|filiz|female|kad[ıi]n/i.test(n)) x -= 3; if (!v.localService) x += 1; return x; }
    return vs.sort(function(a, b){ return sc(b) - sc(a); })[0];
  }
  function browserSay(text, btn, my){
    if (!sOK){ ui(btn, 'idle'); return; }
    S.cancel(); var v = bvoice(), parts = [], cur2 = '';
    (text.match(/[^.!?…\n]+[.!?…]*["”’]?\s*/g) || [text]).forEach(function(x){ if ((cur2 + x).length > 200 && cur2){ parts.push(cur2); cur2 = ''; } cur2 += x; }); if (cur2.trim()) parts.push(cur2);
    hold(true); ui(btn, 'play');
    parts.forEach(function(x, i){ var u = new SpeechSynthesisUtterance(x.trim()); u.lang = v ? v.lang : 'tr-TR'; if (v) u.voice = v; u.pitch = 0.78; u.rate = 0.90; u.volume = 1;   // t209: fallback slightly faster (pitch unchanged)
      if (i === parts.length - 1){ u.onend = u.onerror = function(){ if (my === seq){ ui(btn, 'idle'); hold(false); } }; } S.speak(u); });
  }
  function note(btn, msg){
    if (!btn) return; var b = btn.parentNode, n = b && b.querySelector('.kp-vnote');
    if (!msg){ if (n) n.remove(); return; }
    if (!n && b){ n = document.createElement('div'); n.className = 'kp-vnote'; b.appendChild(n); } if (n) n.textContent = msg;
  }
  function speak(raw, btn){
    var text = plain(raw); if (!text) return; stop(); var my = seq;
    if (Date.now() < quotaUntil){ note(btn, 'Pirdevis’in gerçek sesi bugünlük dinleniyor; tarayıcı sesi okuyor.'); return browserSay(text, btn, my); }
    ui(btn, 'load'); note(btn, '');
    fetchBuf(text).then(function(buf){ if (my !== seq) return; (FAST ? playFast : playBuf)(buf, btn, my); }).catch(function(e){
      if (my !== seq) return;
      if (e && (e.code === 'quota' || e.code === 'rate')){ if (e.code === 'quota') quotaUntil = Date.now() + 30 * 60e3; note(btn, e.code === 'quota' ? 'Pirdevis’in gerçek sesi bugünlük dinleniyor; tarayıcı sesi okuyor.' : 'Biraz bekle, ölümlü; tarayıcı sesi okuyor.'); }
      browserSay(text, btn, my);
    });
  }
  function say(t){ if (on) speak(t, null); }
  function attach(b, t){
    if (!b || !t || t.length < 25 || (!sOK && !(window.AudioContext || window.webkitAudioContext))) return;
    if (b.querySelector('.kp-spk')) return;
    var k = document.createElement('button'); k.type = 'button'; k.className = 'kp-spk'; k.setAttribute('aria-label', 'Sesli oku'); k._t = t; ui(k, 'idle');
    k.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
    b.appendChild(k);
  }
  log.addEventListener('click', function(ev){ var k = ev.target.closest && ev.target.closest('.kp-spk'); if (!k) return;
    ev.preventDefault(); if (k.classList.contains('playing') || k.classList.contains('loading')){ stop(); return; } speak(k._t, k); });
  function sync(){ if (!vb) return; vb.setAttribute('aria-pressed', on ? 'true' : 'false'); vb.classList.toggle('on', on); vb.title = on ? 'Otomatik sesli okuma açık (kapatmak için tıkla)' : 'Otomatik sesli okuma kapalı (her cevapta 🔊 ile tek tek dinleyebilirsin)'; }
  if (!sOK && !(window.AudioContext || window.webkitAudioContext)){ if (vb) vb.hidden = true; }
  else if (vb){
    vb.addEventListener('click', function(){ on = !on; try { localStorage.setItem(KEY, on ? '1' : '0'); } catch(e){} sync(); if (!on) stop(); });
    sync();
  }
  addEventListener('pagehide', stop);
  return {say: say, speak: speak, stop: stop, attach: attach, on: function(){ return on; }, _plain: plain};
})();

// ---------------------------------------------------------------- t200: "Kumlardan bir sır" — daily riddle, judged locally (no Gemini call)
var Riddle = (function(){
  var R = null, RP = null, cur = null, rb = panel.querySelector('.kp-riddle');
  var GEN = {}; 'katip kâtip doktor prof kral kralice the of adasi madeni dagi cadisi bey bay lord sir buyuk kara kizil eski yeni ordu ordusu kilisesi sirketi loncasi ekibi savasi cagi budun elfleri iscileri imparatorlugu antik guney prens prenses kuzey bati dogu'.split(' ').forEach(function(w){ GEN[fold(w)] = 1; });
  function load(){ if (!RP) RP = fetch('assets/katip/riddles.json', {cache:'no-cache'}).then(function(r){ if (!r.ok) throw 0; return r.json(); }).then(function(d){ R = d.r || []; return R; }); return RP; }
  function today(){ var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function dayIdx(ds){ return Math.floor(Date.parse(ds + 'T12:00:00Z') / 864e5); }
  function norm(x){ return fold(x).replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim(); }
  function lev(a, b){ if (Math.abs(a.length - b.length) > 2) return 9; var p = [], i, j; for (j = 0; j <= b.length; j++) p[j] = j;
    for (i = 1; i <= a.length; i++){ var q = [i]; for (j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = q; } return p[b.length]; }
  function near(a, b){ if (a === b) return true; var n = Math.min(a.length, b.length); return n >= 5 && lev(a, b) <= (n >= 8 ? 2 : 1); }
  function match(g, r){
    g = norm(g); if (!g) return false; var gt = g.split(' '), gj = g.replace(/ /g, '');
    return [r.a].concat(r.al || []).some(function(c){
      c = norm(c); if (!c) return false;
      if (near(gj, c.replace(/ /g, ''))) return true;
      return c.split(' ').some(function(w){ return w.length >= 4 && !GEN[w] && gt.some(function(x){ return near(x, w); }); });
    });
  }
  function mk(t){ var m = {r:'m', t:t, x:1}; st.msgs.push(m); save(); bubble('m', t, true); Voice.say(t); }
  function mku(t){ st.msgs.push({r:'u', t:t, x:1}); save(); bubble('u', t, true); }
  function clueTxt(n){ return '> ' + cur.r.c[n]; }
  function ph(on){ inp.placeholder = on ? 'Tahminini yaz… (“ipucu” ya da “pes”)' : 'Sorunu kumlara yaz…'; rb && rb.classList.toggle('on', !!on); }
  function save2(){ st.rd = cur ? {d: cur.d, i: cur.i, n: cur.n, daily: cur.daily, tries: cur.tries} : (st.rd && st.rd.done ? st.rd : null); if (cur) st.rd.done = 0; save(); }
  function finish(win){
    var r = cur.r, link = '[[tag:' + r.s + '|' + r.a + ']]';
    var rec = st.rdone || {}; try { rec = JSON.parse(localStorage.getItem('ulv-katip-riddle') || '{}'); } catch(e){}
    if (cur.daily){ var y = rec.last && dayIdx(rec.last) === dayIdx(cur.d) - 1; rec.streak = win ? (y ? (rec.streak || 0) + 1 : 1) : 0; rec.last = cur.d; rec.day = cur.d; rec.won = win ? 1 : 0; try { localStorage.setItem('ulv-katip-riddle', JSON.stringify(rec)); } catch(e){} }
    var s = win
      ? ['Doğru bildin, ölümlü. Kumların gizlediği ad: **' + r.a + '**.', 'Gözün keskinmiş evlat; aradığın **' + r.a + '** idi.', 'Kumlar sana boyun eğdi bu kez: **' + r.a + '**.'][cur.tries % 3]
      : 'Kumlar sırrını kendi söylesin öyleyse: aradığın **' + r.a + '** idi. Bir dahaki sefere, ölümlü.';
    if (cur.daily && win && rec.streak > 1) s += ' ' + rec.streak + ' gündür sırlarımı çözüyorsun; nadir bir ölümlüsün.';
    s += '\n' + link + (cur.daily ? '\nYarın kumlara yeni bir sır gömeceğim.' : '');
    cur = null; st.rd = null; save(); ph(false); mk(s);
  }
  function start(){
    load().then(function(){
      if (!R.length) throw 0;
      var d = today(), rec = {}; try { rec = JSON.parse(localStorage.getItem('ulv-katip-riddle') || '{}'); } catch(e){}
      var daily = rec.day !== d, i = daily ? ((dayIdx(d) % R.length) + R.length) % R.length : Math.floor(Math.random() * R.length);
      if (!daily && i === ((dayIdx(d) % R.length) + R.length) % R.length) i = (i + 1) % R.length;
      cur = {d: d, i: i, r: R[i], n: 0, daily: daily, tries: 0}; save2(); ph(true);
      mk((daily ? '**Kumlardan bir sır** · bugünün bilmecesi\n' : '**Kumlardan bir sır daha** · bugünkü sırrı zaten gördün; işte bir başkası\n') +
         'Kumlara bir ' + cur.r.k + ' adı gömdüm, ölümlü. İlk iz:\n' + clueTxt(0) + '\nAdı yaz. “ipucu” dersen bir iz daha veririm, “pes” dersen sırrı açarım.');
    }).catch(function(){ bubble('m', 'Kumlar bugün sırlarını saklıyor; az sonra yeniden dene, ölümlü.', true); });
  }
  function guess(q){
    if (!cur) return false;
    var t = q.trim(), f = norm(t);
    if (/\?\s*$/.test(t) && f.split(' ').length > 3) return false;          // a real question -> normal Kâtip answer, riddle stays open
    mku(t);
    if (/^(pes|pes ediyorum|vazgec|vazgectim|cevap|cevabi soyle|bilmiyorum)$/.test(f)) { finish(false); return true; }
    if (/^(ipucu|iz|bir iz|ipucu ver|baska ipucu|yardim)$/.test(f)){
      if (cur.n + 1 < cur.r.c.length){ cur.n++; save2(); mk('Bir iz daha:\n' + clueTxt(cur.n)); }
      else mk('Verebileceğim bütün izleri verdim, ölümlü. Ya adı söyle ya da “pes” de.');
      return true;
    }
    cur.tries++;
    if (match(t, cur.r)) { finish(true); return true; }
    if (cur.n + 1 < cur.r.c.length){ cur.n++; save2(); mk(['Hayır. Kumlar başka bir ad fısıldıyor.', 'Yanıldın, evlat.', 'O değil, ölümlü.'][cur.tries % 3] + ' Bir iz daha:\n' + clueTxt(cur.n)); }
    else if (cur.tries >= cur.r.c.length + 1) finish(false);
    else { save2(); mk('O da değil. İzlerin hepsi önünde; son bir kez dene ya da “pes” de.'); }
    return true;
  }
  function restore(){
    var s0 = st.rd; if (!s0 || s0.done || s0.i == null) return;
    load().then(function(){ var r = R[s0.i]; if (!r) { st.rd = null; save(); return; } cur = {d: s0.d, i: s0.i, r: r, n: s0.n || 0, daily: !!s0.daily, tries: s0.tries || 0}; ph(true); }).catch(function(){});
  }
  if (rb) rb.addEventListener('click', function(){
    if (busy) return;
    if (cur){ mk('Sır hâlâ kumlarda, ölümlü. Şu ana dek verdiğim izler:\n' + cur.r.c.slice(0, cur.n + 1).map(function(c){ return '> ' + c; }).join('\n')); return; }
    start();
  });
  restore();
  return {active: function(){ return !!cur; }, guess: guess, drop: function(){ cur = null; st.rd = null; ph(false); }, start: start, _match: match, _load: load};
})();

// ---------------------------------------------------------------- open / close
var rendered = false, closeT = 0;
function setOpen(o){
  clearTimeout(closeT);
  btn.setAttribute('aria-expanded', o ? 'true' : 'false');
  document.body.classList.toggle('kp-open', o);
  if (o){
    if (!rendered){ render(); rendered = true; }
    panel.hidden = false; void panel.offsetWidth; panel.classList.add('on');
    loadKB().catch(function(){});
    setTimeout(function(){ scroll(); if (matchMedia('(pointer:fine)').matches) inp.focus(); }, 60);
  } else {
    Voice.stop();
    panel.classList.remove('on');
    closeT = setTimeout(function(){ panel.hidden = true; }, lite() ? 0 : 280);
  }
}
btn.addEventListener('click', function(){ setOpen(panel.hidden || !panel.classList.contains('on')); });
btn.addEventListener('pointerenter', function(){ loadKB().catch(function(){}); }, {once:true});
panel.querySelector('.kp-min').addEventListener('click', function(){ setOpen(false); btn.focus(); });
panel.querySelector('.kp-new').addEventListener('click', function(){
  if (busy) return;
  st.msgs = []; Riddle.drop(); save(); render(); Voice.stop(); inp.focus();
});
form.addEventListener('submit', function(ev){ ev.preventDefault(); var q = inp.value; if (!q.trim() || busy) return; inp.value = ''; grow(); if (Riddle.active() && Riddle.guess(q)) return; ask(q); });
inp.addEventListener('keydown', function(ev){
  if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing){ ev.preventDefault(); form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', {cancelable:true})); }
});
function grow(){ inp.style.height = 'auto'; inp.style.height = Math.min(inp.scrollHeight, 110) + 'px'; }
inp.addEventListener('input', grow);
panel.addEventListener('keydown', function(ev){ if (ev.key === 'Escape'){ ev.stopPropagation(); setOpen(false); btn.focus(); } });
document.addEventListener('keydown', function(ev){ if (ev.key === 'Escape' && !panel.hidden && panel.contains(document.activeElement) === false && document.activeElement === btn){ setOpen(false); } });
log.addEventListener('click', function(ev){
  var a = ev.target.closest && ev.target.closest('.kp-link'); if (!a || !window.__ulvNav) return;
  ev.preventDefault();
  if (a.dataset.kart){ var small = innerWidth <= 860; if (small) setOpen(false); window.__ulvNav.card(+a.dataset.kart, {keepKatip: !small}); }
  else if (a.dataset.tag) window.__ulvNav.tag(a.dataset.tag, a);
  else if (a.dataset.yer){ var p = placeOf(a.dataset.yer); if (p){ if (innerWidth <= 860) setOpen(false); window.__ulvNav.place(p); } }
});
// keep wheel/touch scrolling inside the log from scrolling the timeline
log.addEventListener('wheel', function(ev){ ev.stopPropagation(); }, {passive:true});

// sit exactly above the music button (its height/position differs per device and when the player is open)
var mpEl = document.querySelector('.mp');
function place(){
  var mb = document.querySelector('.mp-btn'); if (!mb) return;
  var r = mb.getBoundingClientRect(), top = r.top, w = btn.offsetWidth || 40;
  var pp = mpEl && mpEl.classList.contains('open') && innerWidth <= 860 ? mpEl.querySelector('.mp-panel') : null;
  if (pp){ var pr = pp.getBoundingClientRect(); if (pr.height) top = Math.min(top, pr.top); }
  var bottom = Math.max(8, innerHeight - top + 10);
  btn.style.bottom = bottom + 'px';
  btn.style.right = Math.max(4, innerWidth - (r.left + r.right) / 2 - w / 2) + 'px';
  panel.style.bottom = (bottom + w + 10) + 'px';
}
place();
addEventListener('resize', place); addEventListener('load', place);
if (mpEl && window.MutationObserver) new MutationObserver(function(){ place(); setTimeout(place, 320); }).observe(mpEl, {attributes:true, attributeFilter:['class']});

// t200: shareable deep links — #e239 (timeline card, fractional ids like #e239.5 too) and #yer-balahnur (map place)
function deep(){
  var h = decodeURIComponent(location.hash || ''), m, n = 0;
  if ((m = /^#e(\d+(?:\.\d+)?)$/.exec(h))){ var o = parseFloat(m[1]);
    (function go(){ var N = window.__ulvNav; if (N && N.hasCard(o) && document.querySelector('.ev[data-o="' + o + '"]')) N.card(o, {keepKatip: true}); else if (++n < 40) setTimeout(go, 150); })(); }
  else if ((m = /^#yer[-:]([\w-]+)$/.exec(h))){ loadPlaces();
    (function go(){ var p = placeOf(m[1]); if (p && window.__ulvNav && window.__ulvMap) window.__ulvNav.place(p); else if (++n < 40) setTimeout(go, 150); })(); }
}
if (document.readyState === 'complete') setTimeout(deep, 300); else addEventListener('load', function(){ setTimeout(deep, 300); });
addEventListener('hashchange', deep);

window.__katip = {open:function(){ setOpen(true); }, close:function(){ setOpen(false); }, ask:ask, riddle:Riddle, voice:Voice, retrieve:function(q, p){ return loadKB().then(function(){ return retrieve(q, p); }); }, _md:md};
})();
