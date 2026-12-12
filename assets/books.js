/* Ulunavir Kütüphanesi — karakter kitapları ve Horaghfus Ansiklopedisi (t200 #13),
   "Kaldığın yerden devam et" (t200 #16) ve hafif kâğıt / yağmur sesleri (t200 #17).
   Sahne görseli, sayfa dizimi ve ses grafiği yalnızca kütüphane ilk açıldığında kurulur;
   ana sayfa yüklenirken bu dosya sadece iki küçük düğme ekler.
   İçerik tamamen var olan verilerden gelir: window.TIMELINE (olay kartları) + window.TAGINFO (etiket kartları). */
(function(){
'use strict';
var D = window.TIMELINE || {events:[], chapters:[]}, INFO = window.TAGINFO || {};
var EV = D.events || [], EVO = {}, CH = {}, CHN = [];
EV.forEach(function(e, i){ EVO[e.o] = i; });
(D.chapters || []).forEach(function(c){ CH[c.id] = c; CHN.push(c.id); });
var RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
function lite(){ return RM || document.body.classList.contains('fx-lite'); }
function U(){ return window.__ulv || {}; }
function NAV(){ return window.__ulvNav || null; }
function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
function store(k, v){ try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || 'null'); localStorage.setItem(k, JSON.stringify(v)); } catch(e){} return null; }
function trCmp(a, b){ return a.localeCompare(b, 'tr', {sensitivity:'base'}); }
function upTR(s){ return String(s).replace(/i/g, 'İ').replace(/ı/g, 'I').toUpperCase(); }
var ROMAN = ['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII','XIII','XIV','XV','XVI','XVII','XVIII','XIX','XX'];

// ------------------------------------------------------------------ tag resolution (same rules as the tag cards)
function keyOf(name){
  var tc = U().TagCard, r = null;
  try { r = tc && tc.resolve ? tc.resolve(name) : null; } catch(e){}
  return r ? r.key : (INFO[name] ? name : null);
}
function kindOf(k){
  var i = INFO[k] || {}; if (i.t !== 'f') return i.t || 'f';
  return /\bırk|halk|varlık|yaratık|elfleri\b/i.test(i.sub || '') || /^(Elfler|İnsanlar|Cüceler|Orclar|Goblinler|Hobbitler|Devler|Entler|Koboldlar|Druidler|Elementaller)$/.test(k) ? 'r' : 'f';
}
var EVK = null;
function evKeys(){
  if (EVK) return EVK;
  EVK = EV.map(function(e){
    var o = {};
    ['chars', 'places', 'factions'].forEach(function(f){
      var s = [], seen = {};
      (e[f] || []).forEach(function(n){ var k = keyOf(n), id = k || n; if (!seen[id]){ seen[id] = 1; s.push({n:n, k:k}); } });
      o[f] = s;
    });
    return o;
  });
  return EVK;
}
function charEvents(key){ var ek = evKeys(), out = []; EV.forEach(function(e, i){ if (ek[i].chars.some(function(c){ return c.k === key; })) out.push(i); }); return out; }
function anyEvents(key){ var ek = evKeys(), out = []; EV.forEach(function(e, i){ var x = ek[i]; if (x.chars.concat(x.places, x.factions).some(function(c){ return c.k === key; })) out.push(i); }); return out; }

// ------------------------------------------------------------------ books
function gearPath(){
  var p = '', n = 10, R1 = 25, R2 = 19.5;
  for (var i = 0; i < n * 4; i++){
    var a = (i / (n * 4)) * Math.PI * 2 - Math.PI / 2, r = (i % 4 === 1 || i % 4 === 2) ? R1 : R2;
    p += (i ? 'L' : 'M') + (32 + r * Math.cos(a)).toFixed(2) + ' ' + (32 + r * Math.sin(a)).toFixed(2);
  }
  return p + 'Z';
}
var EMB = {
  gear: '<path d="' + gearPath() + '"/><circle cx="32" cy="32" r="9"/><circle cx="32" cy="32" r="3.2"/>',
  eye: '<path d="M5 32Q32 8 59 32Q32 56 5 32Z"/><circle cx="32" cy="32" r="10"/><circle cx="32" cy="32" r="4" fill="currentColor"/><path d="M32 6v6M32 52v6M14 14l4 4M50 14l-4 4"/>',
  spear: '<path d="M12 52L46 18"/><path d="M46 18l9-9-2 13-7-4z" fill="currentColor"/><path d="M10 38h14M6 45h14M14 31h10"/><circle cx="12" cy="52" r="2.5"/>',
  lyre: '<path d="M21 12c-9 9-6 30 4 37h14c10-7 13-28 4-37"/><path d="M18 20h28M27 20v29M32 20v29M37 20v29"/><path d="M21 12c3-4 7-4 9 0M43 12c-3-4-7-4-9 0"/>',
  voice: '<circle cx="32" cy="32" r="4" fill="currentColor"/><path d="M24 24a11 11 0 000 16M40 24a11 11 0 010 16M18 18a19 19 0 000 28M46 18a19 19 0 010 28M12 12a27 27 0 000 40M52 12a27 27 0 010 40"/>',
  moon: '<path d="M40 8a22 22 0 1 0 14 34A18 18 0 0 1 40 8z"/><path d="M14 56l26-26"/><path d="M40 30l6-2-2 6M14 56l-4 1 3-5"/><circle cx="48" cy="16" r="1.4" fill="currentColor"/><circle cx="54" cy="26" r="1" fill="currentColor"/>',
  sigil: '<circle cx="32" cy="32" r="25"/><path d="M32 8L46 52 9 25h46L18 52z"/>',
  shield: '<path d="M32 6l20 7v15c0 14-9 24-20 30C21 52 12 42 12 28V13z"/><path d="M32 16v32M24 24h16"/>',
  rose: '<path d="M32 22c-6 0-9 5-9 9 0 6 5 10 9 10s9-4 9-10c0-4-3-9-9-9z"/><path d="M32 27c-3 0-4 2-4 4s2 4 4 4 4-2 4-4"/><path d="M32 41v17M32 50c-6 0-10-3-12-7 5 0 9 2 12 7zM32 47c5-1 9-4 10-8-5 1-8 3-10 8z"/>',
  horag: '<polygon points="32,5 48,11 58,26 55,44 43,56 21,56 9,44 6,26 16,11"/><circle cx="32" cy="32" r="16"/><circle cx="32" cy="32" r="5" fill="currentColor"/><path d="M32 16v-6M32 48v6M16 32h-6M48 32h6"/>'
};
function EM(n){ return '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (EMB[n] || EMB.sigil) + '</svg>'; }
var CORNER = '<svg class="cv-c" viewBox="0 0 40 40" aria-hidden="true"><path d="M2 38V8a6 6 0 016-6h30M2 22c8 0 12-4 12-12V2M8 30c0-12 10-22 22-22" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="14" cy="14" r="2.2" fill="currentColor"/></svg>';

var BOOKS = [
  {id:'ansiklopedi', enc:true, title:'Horaghfus Ansiklopedisi', sub:'Çağlar · kişiler · mekânlar · topluluklar · ırklar', l1:'#4b3119', l2:'#160b03', mt:'#e9c26c', em:'horag'},
  {id:'aldric', key:'Aldric Vorn Arkwright', l1:'#661a1e', l2:'#210506', mt:'#e8bb66', em:'gear'},
  {id:'gideon', key:'Gideon Blackwood', l1:'#15493a', l2:'#03140e', mt:'#d9e2d2', em:'eye'},
  {id:'ayrton', key:'Ayrton Octappen', l1:'#183262', l2:'#050b1d', mt:'#dde6f5', em:'spear'},
  {id:'julius', key:'Julius Vane', l1:'#4a1f5e', l2:'#14061c', mt:'#e6dcf2', em:'lyre'},
  {id:'serylda', key:'Serylda', l1:'#11474d', l2:'#021416', mt:'#f3e5c4', em:'voice'},
  {id:'river', key:'River Lane', l1:'#2c3d1f', l2:'#0a1106', mt:'#de9560', em:'moon'},
  {id:'levi', key:'Levi', l1:'#2b2034', l2:'#08050b', mt:'#c3a8ff', em:'sigil'},
  {id:'tom', key:'Tom Barehand', l1:'#3f4650', l2:'#111316', mt:'#e8ebf0', em:'shield'},
  {id:'daria', key:'Daria', l1:'#641b3e', l2:'#1e0512', mt:'#f2cbd8', em:'rose'}
].filter(function(b){ return b.enc || (INFO[b.key] && INFO[b.key].t === 'c'); });
var BY = {}; BOOKS.forEach(function(b){ BY[b.id] = b; b.title = b.title || b.key; });
var MAINKEY = {}; BOOKS.forEach(function(b){ if (b.key) MAINKEY[b.key] = b.id; });
function bookEvents(b){ if (b._ev == null) b._ev = b.enc ? EV.length : charEvents(b.key).length; return b._ev; }

// cover title: fit the longest word on one line (Cinzel Decorative capitals ~0.8em wide)
function titleEm(t, enc){
  var L = Math.max.apply(null, String(t).split(/\s+/).map(function(w){ return w.length; }));
  return Math.max(0.5, Math.min(enc ? 1.0 : 1.02, 5.3 / (L * 0.8))).toFixed(3);
}
function coverHTML(b, fs){
  var info = b.enc ? null : INFO[b.key], ph = info && info.ph && info.ph[0];
  var med = ph ? '<div class="cv-med"><img src="' + esc(ph.f) + '" alt="" loading="lazy" decoding="async"></div>' : '<div class="cv-med cv-med-em">' + EM(b.em) + '</div>';
  return '<div class="cv' + (b.enc ? ' cv-enc' : '') + '" style="--l1:' + b.l1 + ';--l2:' + b.l2 + ';--mt:' + b.mt + (fs ? ';font-size:' + fs + 'px' : '') + '">' +
    '<i class="cv-spine"></i><i class="cv-tex"></i><div class="cv-fr">' + CORNER + CORNER + CORNER + CORNER +
    '<div class="cv-k">' + (b.enc ? 'Ulunavir Arşivi' : 'Ulunavir Arşivi · Hayat Kitabı') + '</div>' + med +
    '<div class="cv-t" style="font-size:' + titleEm(b.title, b.enc) + 'em">' + esc(b.title) + '</div><div class="cv-rule"><i></i>' + EM(b.em) + '<i></i></div>' +
    '<div class="cv-s">' + esc(b.enc ? b.sub : (info.sub || '')) + '</div></div></div>';
}
function backHTML(b){
  return '<div class="cv cv-back" style="--l1:' + b.l1 + ';--l2:' + b.l2 + ';--mt:' + b.mt + '"><i class="cv-spine r"></i><i class="cv-tex"></i><div class="cv-fr"><div class="cv-bem">' + EM(b.em) + '</div><div class="cv-k">Ulunavir Arşivi</div></div></div>';
}
function endpaperHTML(b, front){
  return '<div class="ep" style="--l1:' + b.l1 + ';--l2:' + b.l2 + ';--mt:' + b.mt + '"><div class="ep-marble"></div>' +
    (front ? '<div class="ep-plate"><span>Ex Libris</span><b>Ulunavir Arşivi</b><em>Horaghfus Evreni</em></div>' : '') + '</div>';
}

// ------------------------------------------------------------------ book content -> blocks
// block: {h:html, sec, brk, keep, pcls, anchor, split:{o,c,t}, img:{src,w,h,maxf,cap,cls}, toc, ix}
function tagBtn(n, k){
  if (!k) return '<span class="tg0">' + esc(n) + '</span>';
  return '<button type="button" class="tg tg-' + (INFO[k].t || 'f') + '" data-tag="' + esc(k) + '">' + esc(n === k ? k : n) + '</button>';
}
function sentences(t){ return String(t).replace(/\s+/g, ' ').trim().split(/(?<=[.!?…»”"])\s+(?=[A-ZÇĞİÖŞÜ“"'‘(0-9])/); }
function para(t, cls, pre){ return {split:{o:'<p class="b-p' + (cls ? ' ' + cls : '') + '">' + (pre || ''), c:'</p>', t:t}}; }
function factsHTML(f){
  if (!f || !f.length) return '';
  return '<dl class="b-facts">' + f.map(function(x){ return '<dt>' + esc(x[0]) + '</dt><dd>' + esc(x[1]) + '</dd>'; }).join('') + '</dl>';
}
function evBlocks(i, bl, sec, selfKey){
  var e = EV[i], ek = evKeys()[i], img = e.imgs && e.imgs[0];
  bl.push({keep:1, sec:sec, anchor:'ev' + e.o, h:'<div class="b-evh"><div class="b-date">' + esc(e.big || e.date) + (e.major ? ' <span class="b-major">✦ Büyük olay</span>' : '') + (e.unc ? ' <span class="b-unc">≈ tarihi belirsiz</span>' : '') + '</div><h3 class="b-evt">' + esc(e.title) + '</h3></div>'});
  if (img) bl.push({sec:sec, img:{src:img.c || img.f, w:img.w || 1100, h:img.h || 619, maxf:.36}});
  if (e.sum) { var p = para(e.sum, 'first'); p.sec = sec; bl.push(p); }
  if (e.cons) { var c = para(e.cons, 'b-cons', '<b>Sonuç.</b> '); c.sec = sec; bl.push(c); }
  var who = ek.chars.filter(function(c){ return c.k !== selfKey; }).slice(0, 10), where = ek.places.slice(0, 6), fac = ek.factions.slice(0, 5);
  var m = '';
  if (where.length) m += '<span class="b-ml">Yer:</span> ' + where.map(function(c){ return tagBtn(c.n, c.k); }).join(', ') + '. ';
  if (who.length) m += '<span class="b-ml">' + (selfKey ? 'Birlikte:' : 'Kişiler:') + '</span> ' + who.map(function(c){ return tagBtn(c.n, c.k); }).join(', ') + '. ';
  if (fac.length) m += '<span class="b-ml">Topluluklar:</span> ' + fac.map(function(c){ return tagBtn(c.n, c.k); }).join(', ') + '.';
  bl.push({sec:sec, h:'<div class="b-meta">' + m + ' <button type="button" class="b-go" data-card="' + e.o + '">Zaman çizelgesinde aç ↗</button></div>'});
  bl.push({sec:sec, h:'<div class="b-sep">✦ ✦ ✦</div>'});
}
function buildChar(b){
  var key = b.key, info = INFO[key] || {}, bl = [], idx = charEvents(key);
  var eras = [], byEra = {};
  idx.forEach(function(i){ var er = EV[i].era; if (!byEra[er]){ byEra[er] = []; eras.push(er); } byEra[er].push(i); });
  bl.push({brk:1, pcls:'pg-full', h:'<div class="tp"><div class="tp-k">Ulunavir Arşivi</div><div class="tp-em" style="color:' + b.l1 + '">' + EM(b.em) + '</div><h1 class="tp-t">' + esc(key) + '</h1><div class="tp-rule"><i></i>❦<i></i></div><p class="tp-s">' + esc(info.sub || '') + '</p><p class="tp-n">' + idx.length + ' kayıt · ' + eras.length + ' bölüm</p></div>'});
  var ph = (info.ph || []);
  bl.push({brk:1, sec:'Portre', keep:1, h:'<h2 class="b-h2">Portre</h2>'});
  if (ph[0]) bl.push({sec:'Portre', img:{src:ph[0].f, w:ph[0].w, h:ph[0].h, maxf:.6, cap:ph[0].cap, cls:'b-port'}});
  if (info.facts && info.facts.length) bl.push({sec:'Portre', h:factsHTML(info.facts)});
  if (info.alias && info.alias.length) bl.push({sec:'Portre', h:'<p class="b-alias"><span class="b-ml">Diğer adları:</span> ' + info.alias.map(esc).join(' · ') + '</p>'});
  var toc = [{l:'Hakkında', a:'about'}];
  if (ph.length > 1) toc.push({l:'Portreler', a:'plates'});
  eras.forEach(function(er, n){ toc.push({l:(CH[er] ? CH[er].name : er), a:'era-' + er, k:'Bölüm ' + (ROMAN[n] || n + 1)}); });
  bl.push({brk:1, sec:'İçindekiler', keep:1, h:'<h2 class="b-h2">İçindekiler</h2>'});
  toc.forEach(function(t){ bl.push({sec:'İçindekiler', toc:t}); });
  bl.push({brk:1, sec:'Hakkında', anchor:'about', keep:1, h:'<h2 class="b-h2">Hakkında</h2>'});
  (info.bio || []).forEach(function(t, n){ var p = para(t, n ? '' : 'first'); p.sec = 'Hakkında'; bl.push(p); });
  if (ph.length > 1){
    bl.push({brk:1, sec:'Portreler', anchor:'plates', keep:1, h:'<h2 class="b-h2">Portreler</h2>'});
    ph.slice(1).forEach(function(p){ bl.push({sec:'Portreler', img:{src:p.f, w:p.w, h:p.h, maxf:.42, cap:p.cap, cls:'b-plate'}}); });
  }
  eras.forEach(function(er, n){
    var c = CH[er] || {name:er}, sec = c.name;
    bl.push({brk:1, sec:sec, anchor:'era-' + er, keep:1, h:'<div class="ch"><div class="ch-k">Bölüm ' + (ROMAN[n] || n + 1) + '</div><h2 class="ch-t">' + esc(c.name) + '</h2>' + (c.sub ? '<div class="ch-s">' + esc(c.sub) + '</div>' : '') + '<div class="ch-o">❦</div></div>'});
    if (c.sum){ var p = para(c.sum, 'ch-sum'); p.sec = sec; bl.push(p); }
    byEra[er].forEach(function(i){ evBlocks(i, bl, sec, key); });
  });
  bl.push({brk:1, pcls:'pg-full', h:'<div class="endp"><div class="endp-o">❦</div><p>' + esc(key) + ' için arşivdeki kayıtlar şimdilik burada bitiyor.</p><p class="endp-n">' + idx.length + ' kayıt</p></div>'});
  return bl;
}
function buildEnc(b){
  var bl = [], tags = Object.keys(INFO), groups = {c:[], p:[], f:[], r:[]}, main = [];
  tags.forEach(function(k){ if (MAINKEY[k]) main.push(k); else groups[kindOf(k)].push(k); });
  Object.keys(groups).forEach(function(g){ groups[g].sort(trCmp); });
  main.sort(function(a, b){ return BOOKS.indexOf(BY[MAINKEY[a]]) - BOOKS.indexOf(BY[MAINKEY[b]]); });
  var eras = CHN.filter(function(id){ return EV.some(function(e){ return e.era === id; }); });
  bl.push({brk:1, pcls:'pg-full', h:'<div class="tp"><div class="tp-k">Ulunavir Arşivi</div><div class="tp-em" style="color:' + b.l1 + '">' + EM(b.em) + '</div><h1 class="tp-t">Horaghfus Ansiklopedisi</h1><div class="tp-rule"><i></i>❦<i></i></div><p class="tp-s">' + esc(b.sub) + '</p><p class="tp-n">' + tags.length + ' madde · ' + EV.length + ' olay · ' + eras.length + ' bölüm</p></div>'});
  var SECS = [['era', 'Çağlar ve Bölümler'], ['main', 'Ana Karakterler'], ['c', 'Kişiler'], ['p', 'Mekânlar'], ['f', 'Topluluklar ve Örgütler'], ['r', 'Irklar ve Halklar'], ['ix', 'Dizin']];
  bl.push({brk:1, sec:'İçindekiler', keep:1, h:'<h2 class="b-h2">İçindekiler</h2>'});
  SECS.forEach(function(s, n){ var cnt = s[0] === 'era' ? eras.length : s[0] === 'main' ? main.length : s[0] === 'ix' ? null : groups[s[0]].length;
    bl.push({sec:'İçindekiler', toc:{l:s[1], a:'s-' + s[0], k:(ROMAN[n] || '') + (cnt != null ? ' · ' + cnt + ' madde' : '')}}); });
  // eras
  var S = 'Çağlar ve Bölümler';
  bl.push({brk:1, sec:S, anchor:'s-era', keep:1, h:'<div class="ch"><div class="ch-k">Kısım I</div><h2 class="ch-t">' + S + '</h2><div class="ch-o">❦</div></div>'});
  eras.forEach(function(id){
    var c = CH[id], evs = EV.filter(function(e){ return e.era === id; });
    var a = evs[0], z = evs[evs.length - 1];
    bl.push({sec:S, keep:1, anchor:'era-' + id, h:'<div class="en-h"><h3 class="en-t">' + esc(c.name) + '</h3>' + (c.sub ? '<div class="en-s">' + esc(c.sub) + '</div>' : '') + '</div>'});
    if (c.sum){ var p = para(c.sum, 'first'); p.sec = S; bl.push(p); }
    bl.push({sec:S, h:'<div class="b-meta"><span class="b-ml">' + evs.length + ' olay</span> · ' + esc(a.big || a.date) + (z !== a && (z.big || z.date) !== (a.big || a.date) ? ' → ' + esc(z.big || z.date) : '') + ' <button type="button" class="b-go" data-era="' + esc(id) + '">Bölüme git ↗</button></div>'});
    bl.push({sec:S, h:'<div class="b-sep sm">✦</div>'});
  });
  function entry(k, sec, short){
    var i = INFO[k], ph = i.ph && i.ph[0], n = anyEvents(k).length;
    bl.push({sec:sec, keep:1, anchor:'t:' + k, h:'<div class="en-h"><h3 class="en-t">' + esc(k) + '</h3>' + (i.sub ? '<div class="en-s">' + esc(i.sub) + '</div>' : '') + '</div>'});
    if (ph) bl.push({sec:sec, img:{src:ph.f, w:ph.w, h:ph.h, maxf:short ? .3 : .26, cap:ph.cap, cls:'b-enimg'}});
    var bio = i.bio || [];
    (short ? bio.slice(0, 1) : bio).forEach(function(t, j){ var p = para(t, j ? '' : 'first'); p.sec = sec; bl.push(p); });
    if (!short && i.facts && i.facts.length) bl.push({sec:sec, h:factsHTML(i.facts)});
    var links = (n ? '<span class="b-ml">' + n + ' olayda geçiyor</span> · ' : '') + '<button type="button" class="b-go" data-tag="' + esc(k) + '">Bilgi kâğıdı</button>' +
      (MAINKEY[k] ? ' · <button type="button" class="b-go b-gob" data-book="' + MAINKEY[k] + '">Kendi kitabını aç ❧</button>' : '');
    bl.push({sec:sec, h:'<div class="b-meta">' + links + '</div>'});
    bl.push({sec:sec, h:'<div class="b-sep sm">✦</div>'});
  }
  S = 'Ana Karakterler';
  bl.push({brk:1, sec:S, anchor:'s-main', keep:1, h:'<div class="ch"><div class="ch-k">Kısım II</div><h2 class="ch-t">' + S + '</h2><div class="ch-s">Her birinin kendi hayat kitabı kütüphanede</div><div class="ch-o">❦</div></div>'});
  main.forEach(function(k){ entry(k, S, true); });
  [['c', 'Kişiler', 'III'], ['p', 'Mekânlar', 'IV'], ['f', 'Topluluklar ve Örgütler', 'V'], ['r', 'Irklar ve Halklar', 'VI']].forEach(function(g){
    var S2 = g[1], last = '';
    bl.push({brk:1, sec:S2, anchor:'s-' + g[0], keep:1, h:'<div class="ch"><div class="ch-k">Kısım ' + g[2] + '</div><h2 class="ch-t">' + S2 + '</h2><div class="ch-s">' + groups[g[0]].length + ' madde</div><div class="ch-o">❦</div></div>'});
    groups[g[0]].forEach(function(k){
      var L = upTR(k.replace(/^[^A-Za-zÇĞİÖŞÜçğıöşüÂâ]+/, '').charAt(0) || '#');
      if (L !== last){ last = L; bl.push({sec:S2, keep:1, h:'<div class="b-letter"><i></i><b>' + esc(L) + '</b><i></i></div>'}); }
      entry(k, S2, false);
    });
  });
  S = 'Dizin';
  bl.push({brk:1, sec:S, anchor:'s-ix', keep:1, h:'<h2 class="b-h2">Dizin</h2>'});
  var all = tags.slice().sort(trCmp), lastL = '';
  all.forEach(function(k){
    var L = upTR(k.replace(/^[^A-Za-zÇĞİÖŞÜçğıöşüÂâ]+/, '').charAt(0) || '#');
    if (L !== lastL){ lastL = L; bl.push({sec:S, keep:1, h:'<div class="ix-l">' + esc(L) + '</div>'}); }
    bl.push({sec:S, ix:{l:k, a:'t:' + k, t:INFO[k].t}});
  });
  return bl;
}

// ------------------------------------------------------------------ pagination
function imgHTML(m, bw, bh, capH){
  var s = Math.min(bw / m.w, (bh * m.maxf) / m.h, capH ? capH / m.h : 9), w = Math.max(40, Math.round(m.w * s)), h = Math.max(30, Math.round(m.h * s));
  return '<figure class="b-fig' + (m.cls ? ' ' + m.cls : '') + '"><img src="' + esc(m.src) + '" alt="" width="' + w + '" height="' + h + '" style="width:' + w + 'px;height:' + h + 'px" decoding="async">' +
    (m.cap ? '<figcaption>' + esc(m.cap) + '</figcaption>' : '') + '</figure>';
}
function tocHTML(t, pg){
  return '<button type="button" class="toc" data-anchor="' + esc(t.a) + '">' + (t.k ? '<em>' + esc(t.k) + '</em>' : '') + '<span>' + esc(t.l) + '</span><i></i><b>' + (pg != null ? pg : '000') + '</b></button>';
}
function ixHTML(t, pg){
  return '<button type="button" class="ix ix-' + t.t + '" data-anchor="' + esc(t.a) + '"><span>' + esc(t.l) + '</span><i></i><b>' + (pg != null ? pg : '000') + '</b></button>';
}
function paginate(blocks, meas, anchorsIn){
  var body = meas.querySelector('.pg-body'), BH = body.clientHeight, BW = body.clientWidth;
  var pages = [], cur = null, anchors = {};
  blocks.forEach(function(x){ x._sw = 0; });
  function fits(){ return body.scrollHeight <= BH + 1; }
  function newPage(pcls, brk){ if (cur) cur.fill = usedH() / BH; cur = {h:[], sec:null, brk:!!brk, pcls:pcls || '', first:-1, keepStart:-1}; pages.push(cur); body.innerHTML = ''; }
  function htmlOf(b){
    if (b.img) return imgHTML(b.img, BW, BH);
    if (b.toc) return tocHTML(b.toc, anchorsIn ? (anchorsIn[b.toc.a] != null ? anchorsIn[b.toc.a] + 1 : '–') : null);
    if (b.ix) return ixHTML(b.ix, anchorsIn ? (anchorsIn[b.ix.a] != null ? anchorsIn[b.ix.a] + 1 : '–') : null);
    if (b.split) return b.split.o + esc(b.split.t) + b.split.c;
    return b.h;
  }
  function usedH(){ var l = body.lastElementChild; if (!l) return 0; var cs = getComputedStyle(l); return l.offsetTop + l.offsetHeight + (parseFloat(cs.marginBottom) || 0) - body.offsetTop; }
  function shrinkImg(b, i){   // an image that does not fit whole: scale it into the room left on this page (not below ~25% of a page)
    var room = BH - usedH() - 14 - (b.img.cap ? 26 : 0);
    if (room < BH * 0.13) return false;
    for (var tries = 0; tries < 4; tries++){
      var h = imgHTML(b.img, BW, BH, room);
      if (put(h, b, i)) return true;
      room *= 0.88; if (room < BH * 0.12) return false;
    }
    return false;
  }
  function put(html, b, i){
    body.insertAdjacentHTML('beforeend', html);
    if (fits()){ cur.h.push(html); if (cur.sec == null && b.sec) cur.sec = b.sec; if (cur.first < 0) cur.first = b._i != null ? b._i : i; if (b.anchor && anchors[b.anchor] == null) anchors[b.anchor] = pages.length - 1; return true; }
    body.removeChild(body.lastElementChild); return false;
  }
  newPage();
  var keepRun = [];   // consecutive keep-with-next blocks at the end of the current page: [{i, html, b}]
  for (var i = 0; i < blocks.length; i++){
    var b = blocks[i];
    if (b.brk && cur.h.length){ newPage(b.pcls, true); keepRun = []; }
    else if (b.pcls) cur.pcls = b.pcls;
    var html = htmlOf(b);
    if (put(html, b, i)){ if (b.keep) keepRun.push({i:i, html:html, b:b}); else keepRun = []; continue; }
    // does not fit on this page
    if (b.img && cur.h.length && shrinkImg(b, i)){ keepRun = []; continue; }
    // still no room for the picture: let the text that follows it fill this page first, picture goes on top of the next one
    if (b.img && cur.h.length && !b._sw && blocks[i + 1] && blocks[i + 1].split && keepRun.length){
      b._sw = 1; blocks[i] = blocks[i + 1]; blocks[i + 1] = b; i--; continue;
    }
    if (b.split){
      var parts = sentences(b.split.t), lo = 0, hi = parts.length - 1, best = 0;
      while (lo <= hi){ var mid = (lo + hi) >> 1, h2 = b.split.o + esc(parts.slice(0, mid + 1).join(' ')) + b.split.c;
        body.insertAdjacentHTML('beforeend', h2); var ok = fits(); body.removeChild(body.lastElementChild);
        if (ok){ best = mid + 1; lo = mid + 1; } else hi = mid - 1; }
      if (best > 0 && best < parts.length){
        var hA = b.split.o + esc(parts.slice(0, best).join(' ')) + b.split.c;
        put(hA, b, i);
        newPage(); keepRun = [];
        var rest = {_i:b._i, sec:b.sec, split:{o:b.split.o.replace(/\bfirst\b/, 'cont').replace(/<b>Sonuç\.<\/b> ?/, '').replace('class="b-p', 'class="b-p cont'), c:b.split.c, t:parts.slice(best).join(' ')}};
        blocks.splice(i + 1, 0, rest);   // continue on the next page (may split again)
        continue;
      }
    }
    // move the trailing keep-with-next run along with this block
    var carry = keepRun.length && keepRun.length < cur.h.length ? keepRun : [];
    if (carry.length){
      for (var c = 0; c < carry.length; c++){ cur.h.pop(); body.removeChild(body.lastElementChild); var aa = carry[c].b.anchor; if (aa && anchors[aa] === pages.length - 1) delete anchors[aa]; }
    }
    if (cur.h.length || carry.length) newPage(carry.length && carry[0].b.pcls ? carry[0].b.pcls : '');
    carry.forEach(function(k){ put(k.html, k.b, k.i); });
    keepRun = [];
    if (!put(html, b, i)){
      if (b.split){ blocks.splice(i + 1, 0, {sec:b.sec, split:b.split}); i++; }  // unreachable in practice (handled above)
      // too tall even for an empty page: place it anyway (images are sized to fit, so this is only a safety net)
      body.insertAdjacentHTML('beforeend', html); cur.h.push(html); if (cur.first < 0) cur.first = i; if (b.anchor && anchors[b.anchor] == null) anchors[b.anchor] = pages.length - 1;
    } else if (b.keep) keepRun.push({i:i, html:html, b:b});
  }
  if (cur) cur.fill = usedH() / BH;
  pages = pages.filter(function(p){ return p.h.length; });
  // section header for pages with no own heading: inherit from previous
  var lastSec = '';
  pages.forEach(function(p){ if (p.sec) lastSec = p.sec; else p.sec = lastSec; p.html = p.h.join(''); delete p.h; });
  return {pages:pages, anchors:anchors};
}

// ------------------------------------------------------------------ audio (WebAudio synthesis: no files, always quiet)
var Sfx = (function(){
  var ctx = null, out = null, wn = null, bn = null, rain = null, last = 0, rainBuf = null, rainLoad = 0, rainWant = false, rainLvl = 0;
  function ensure(){
    if (ctx){ if (ctx.state === 'suspended') try { ctx.resume(); } catch(e){} return ctx; }
    var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    try { ctx = new AC(); } catch(e){ return null; }
    var comp = ctx.createDynamicsCompressor(); comp.threshold.value = -20; comp.ratio.value = 4;
    out = ctx.createGain(); out.gain.value = 1; out.connect(comp); comp.connect(ctx.destination);
    wn = noiseBuf(false); bn = noiseBuf(true);
    return ctx;
  }
  function noiseBuf(brown){
    var len = ctx.sampleRate * 3, b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0), l = 0;
    for (var i = 0; i < len; i++){ var w = Math.random() * 2 - 1; if (brown){ l = (l + 0.02 * w) / 1.02; d[i] = l * 3.5; } else d[i] = w; }
    return b;
  }
  function src(buf, loop){ var s = ctx.createBufferSource(); s.buffer = buf; s.loop = !!loop; return s; }
  // site level: follows the "dönem ambiyansı ve olay sesleri" switch + its volume slider; 0 when switched off
  function siteLevel(){
    try { var a = U().Ambience.state().st; if (!a.on) return 0; return Math.max(0, Math.min(1, (+a.vol || 0) / 100)); } catch(e){ return 0; }
  }
  function env(g, t, peak, a, d){ g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  // page turn: an airy swish (band sweep) + paper grain (tiny random crackles) + a soft flap as it lands
  function paper(level, dur){
    if (!(level > 0)) return; var c = ensure(); if (!c) return;
    var now = c.currentTime; if (now - last < 0.12) return; last = now;
    var t = now + 0.01, d = dur || 0.42;
    var s = src(wn), bp = c.createBiquadFilter(), hp = c.createBiquadFilter(), g = c.createGain(), pan = c.createStereoPanner ? c.createStereoPanner() : null;
    bp.type = 'bandpass'; bp.Q.value = 0.55; bp.frequency.setValueAtTime(1400 + Math.random() * 300, t); bp.frequency.exponentialRampToValueAtTime(4200, t + d * 0.45); bp.frequency.exponentialRampToValueAtTime(1100, t + d);
    hp.type = 'highpass'; hp.frequency.value = 420;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.32 * level, t + d * 0.18); g.gain.exponentialRampToValueAtTime(0.4 * level, t + d * 0.45); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    if (pan){ pan.pan.setValueAtTime(0.35, t); pan.pan.linearRampToValueAtTime(-0.35, t + d); }
    s.connect(bp); bp.connect(hp); hp.connect(g); (pan ? (g.connect(pan), pan) : g).connect(out); s.start(t, Math.random() * 2); s.stop(t + d + 0.05);
    for (var k = 0; k < 7; k++){   // grain
      var tk = t + d * (0.1 + Math.random() * 0.6), gk = c.createGain(), sk = src(wn), fk = c.createBiquadFilter();
      fk.type = 'bandpass'; fk.frequency.value = 2500 + Math.random() * 3500; fk.Q.value = 2.5;
      env(gk, tk, (0.12 + Math.random() * 0.18) * level, 0.002, 0.012 + Math.random() * 0.02);
      sk.connect(fk); fk.connect(gk); gk.connect(out); sk.start(tk, Math.random() * 2); sk.stop(tk + 0.05);
    }
    var tf = t + d * 0.92, sf = src(bn), lf = c.createBiquadFilter(), gf = c.createGain();
    lf.type = 'lowpass'; lf.frequency.value = 700; env(gf, tf, 0.35 * level, 0.008, 0.09);
    sf.connect(lf); lf.connect(gf); gf.connect(out); sf.start(tf, Math.random()); sf.stop(tf + 0.15);
  }
  // candle: one to three faint wick crackles
  function crackle(level){
    if (!(level > 0)) return; var c = ensure(); if (!c) return;
    var n = 1 + Math.floor(Math.random() * 3), t = c.currentTime + 0.02;
    for (var i = 0; i < n; i++){
      var ti = t + i * (0.03 + Math.random() * 0.09), g = c.createGain(), s = src(wn), f = c.createBiquadFilter();
      f.type = 'highpass'; f.frequency.value = 1800 + Math.random() * 1500;
      env(g, ti, (0.05 + Math.random() * 0.06) * level, 0.001, 0.008 + Math.random() * 0.012);
      s.connect(f); f.connect(g); g.connect(out); s.start(ti, Math.random() * 2); s.stop(ti + 0.04);
    }
  }
  function thump(level){
    if (!(level > 0)) return; var c = ensure(); if (!c) return;
    var t = c.currentTime + 0.01, s = src(bn), lp = c.createBiquadFilter(), g = c.createGain();
    lp.type = 'lowpass'; lp.frequency.value = 420; env(g, t, 0.9 * level, 0.012, 0.32);
    s.connect(lp); lp.connect(g); g.connect(out); s.start(t, Math.random()); s.stop(t + 0.4);
  }
  function thunder(level){
    if (!(level > 0)) return; var c = ensure(); if (!c) return;
    var t = c.currentTime + 0.02, d = 3 + Math.random() * 2.5, s = src(bn), lp = c.createBiquadFilter(), g = c.createGain();
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(260, t); lp.frequency.exponentialRampToValueAtTime(70, t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.75 * level, t + 0.35 + Math.random() * 0.4); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(lp); lp.connect(g); g.connect(out); s.start(t, Math.random() * 2); s.stop(t + d + 0.1);
  }
  // t220: a real recorded rain loop (CC0, assets/sfx/lib/lib-rain.mp3) replaces the old synthesised noise bed; the synth stays only as a fallback if the file cannot load
  function rainStart(level, buf){
    var c = ctx; if (!c || !rainWant || rain) return;
    var g = c.createGain(); g.gain.value = 0.0001; g.connect(out);
    var a, b = null;
    if (buf){
      a = c.createBufferSource(); a.buffer = buf; a.loop = true;
      var lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7600; lp.Q.value = 0.4;
      a.connect(lp); lp.connect(g); a.start(0, Math.random() * Math.max(1, buf.duration - 1));
    } else {
      a = src(wn, true); var hp = c.createBiquadFilter(), lp1 = c.createBiquadFilter(), ga = c.createGain();
      hp.type = 'highpass'; hp.frequency.value = 700; lp1.type = 'lowpass'; lp1.frequency.value = 5200; ga.gain.value = 0.07;
      a.connect(hp); hp.connect(lp1); lp1.connect(ga); ga.connect(g);
      b = src(bn, true); var lp2 = c.createBiquadFilter(), gb = c.createGain();
      lp2.type = 'lowpass'; lp2.frequency.value = 380; gb.gain.value = 0.22; b.connect(lp2); lp2.connect(gb); gb.connect(g);
      a.start(); b.start(c.currentTime, 1.3);
    }
    g.gain.setTargetAtTime(buf ? level : level * 0.55, c.currentTime, 1.2);
    rain = {g:g, a:a, b:b, buf:!!buf};
  }
  function rainOn(level){
    var c = ensure(); if (!c) return;
    rainWant = true; rainLvl = level;
    if (rain){ rain.g.gain.cancelScheduledValues(c.currentTime); rain.g.gain.setTargetAtTime(rain.buf ? level : level * 0.55, c.currentTime, 0.6); return; }
    if (rainBuf) return rainStart(level, rainBuf);
    if (rainLoad === 1) return;
    if (rainLoad === 2) return rainStart(level, null);
    rainLoad = 1;
    try {
      fetch('assets/sfx/lib/lib-rain.mp3?v=t220').then(function(r){ if (!r.ok) throw 0; return r.arrayBuffer(); })
        .then(function(ab){ return new Promise(function(ok, no){ var p = c.decodeAudioData(ab, ok, no); if (p && p.then) p.then(ok, no); }); })
        .then(function(buf){ rainBuf = buf; rainLoad = 0; rainStart(rainLvl, buf); })
        .catch(function(){ rainLoad = 2; rainStart(rainLvl, null); });
    } catch(e){ rainLoad = 2; rainStart(level, null); }
  }
  function rainOff(){
    rainWant = false;
    if (!rain || !ctx) return; var r = rain; rain = null;
    r.g.gain.cancelScheduledValues(ctx.currentTime); r.g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.25);
    setTimeout(function(){ try { r.a.stop(); if (r.b) r.b.stop(); r.g.disconnect(); } catch(e){} }, 1400);
  }
  function rainState(){ return {on:!!rain, sample:!!(rain && rain.buf), loaded:!!rainBuf, load:rainLoad, gain:rain ? +rain.g.gain.value.toFixed(3) : 0, dur:rainBuf ? +rainBuf.duration.toFixed(1) : 0}; }
  return {paper:paper, crackle:crackle, thump:thump, thunder:thunder, rainOn:rainOn, rainOff:rainOff, rainState:rainState, siteLevel:siteLevel, ensure:ensure};
})();

// soft parchment rustle when a tag card ("bilgi kâğıdı") opens: once per open, quiet, follows the ambience switch/volume
(function(){
  var was = document.body.classList.contains('tc-open'), lastT = 0;
  new MutationObserver(function(){
    var on = document.body.classList.contains('tc-open');
    if (on && !was && Date.now() - lastT > 1500){ lastT = Date.now(); Sfx.paper(Sfx.siteLevel() * 0.55, 0.42); }
    was = on;
  }).observe(document.body, {attributes:true, attributeFilter:['class']});
})();


// ------------------------------------------------------------------ t220: per-book music (Phoenix's own songs already in the repo, crossfaded)
// g = loudness trim (tracks differ by up to 10 LU); the base level sits under the rain and thunder
var BOOK_MUSIC = {
  ansiklopedi:{n:'Kadim Çağ',            src:'assets/music/event/kadim-cag.mp3',          g:1.0},
  aldric:     {n:'Main Theme',            src:'assets/music/08.mp3',                       g:0.9},
  gideon:     {n:'Balahnur’un Düşüşü',    src:'assets/music/event/balahnurun-dususu.mp3',  g:0.92},
  ayrton:     {n:'Güney Seferi',          src:'assets/music/event/guney-seferi.mp3',       g:1.4},
  julius:     {n:'Bard’s Banquet',        src:'assets/music/03.mp3',                       g:1.0},
  serylda:    {n:'Serylda’nın Sesi',      src:'assets/music/event/seryldanin-sesi.mp3',    g:1.6},
  river:      {n:'The Tree When We Sat Once', src:'assets/music/07.mp3',                   g:1.0},
  levi:       {n:'Girift Âlem',           src:'assets/music/event/girift-alem.mp3',        g:1.8},
  tom:        {n:'Mital Alari',           src:'assets/music/event/mital-alari.mp3',        g:1.0},
  daria:      {n:'People of the Land',    src:'assets/music/06.mp3',                       g:0.55}
};
var Mus = (function(){
  var list = [], curId = null, tmr = 0, BASE = 0.09, FADE = 2.4;
  function pref(){ var p = store('ulv-lib-mus') || {}; return {on:p.on !== false, vol:p.vol == null ? 55 : +p.vol}; }
  function setPref(o){ var p = pref(); for (var k in o) p[k] = o[k]; store('ulv-lib-mus', p); }
  function target(e){ if (!L || !isOpen() || !e.want) return 0; var p = pref(); if (!p.on) return 0;
    var lv = Math.max(0.5, Math.min(2, musLevel() / 0.24));   // follows the site's ambience volume (default 24%); t229: independent of the SFX switch
    return Math.min(1, BASE * (p.vol / 55) * e.g * lv); }
  function tick(){
    var st = 0.0042, busy = false;
    list.forEach(function(e){
      var t = target(e), d = t - e.v;
      if (Math.abs(d) > 0.0008){ e.v += Math.max(-st, Math.min(st, d)); busy = true; } else e.v = t;
      try { e.el.volume = Math.max(0, Math.min(1, e.v)); } catch(x){}
      if (!e.want && e.v <= 0.0009){ try { e.el.pause(); e.el.removeAttribute('src'); e.el.load(); } catch(x){} e.dead = true; }
      else if (e.want && t === 0 && e.v <= 0.0009){ if (!e.el.paused) try { e.el.pause(); } catch(x){} }
      else if (e.want && t > 0 && e.el.paused && !e.dead){ var pr = e.el.play(); if (pr && pr.catch) pr.catch(function(){}); }
    });
    list = list.filter(function(e){ return !e.dead; });
    if (!busy && !list.some(function(e){ return !e.want; })){ clearInterval(tmr); tmr = 0; }
  }
  function kick(){ if (!tmr) tmr = setInterval(tick, 50); }
  function play(id){
    var m = BOOK_MUSIC[id]; if (!m){ stop(); return; }
    if (curId === id){ kick(); return; }
    curId = id;
    list.forEach(function(e){ e.want = false; });
    var el = new Audio(); el.loop = true; el.preload = 'auto'; el.volume = 0; el.src = m.src;
    var e = {el:el, v:0, g:m.g, want:true, id:id}; list.push(e);
    var pr = el.play(); if (pr && pr.catch) pr.catch(function(){});
    kick();
  }
  function stop(){ curId = null; list.forEach(function(e){ e.want = false; }); kick(); }
  function nowName(){ var m = curId && BOOK_MUSIC[curId]; return m ? m.n : ''; }
  function dbg(){ return list.map(function(e){ return {id:e.id, want:e.want, v:+e.v.toFixed(4), paused:e.el.paused, t:+e.el.currentTime.toFixed(1), rs:e.el.readyState, err:e.el.error ? e.el.error.code : 0}; }); }
  return {dbg:dbg, play:play, stop:stop, kick:kick, pref:pref, setPref:setPref, name:nowName, id:function(){ return curId; }};
})();


// t222: click an illustration inside a page -> fullscreen lightbox (never flips the page)
var LB = null;
function lbClose(){ if (LB){ LB.remove(); LB = null; } }
function lbOpen(img){
  lbClose();
  var fig = img.closest('figure'), cap = fig && fig.querySelector('figcaption');
  var d = document.createElement('div'); d.className = 'lib-lb'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Büyütülmüş resim');
  d.innerHTML = '<button type="button" class="lib-lb-x" aria-label="Kapat (Esc)">×</button><img src="' + esc(img.currentSrc || img.src) + '" alt="">' + (cap && cap.textContent.trim() ? '<p class="lib-lb-cap">' + esc(cap.textContent.trim()) + '</p>' : '');
  d.addEventListener('click', function(ev){ ev.stopPropagation(); if (!ev.target.closest('.lib-lb img') || ev.target.closest('.lib-lb-x')) lbClose(); });
  d.addEventListener('pointerdown', function(ev){ ev.stopPropagation(); });
  document.body.appendChild(d); LB = d;
  requestAnimationFrame(function(){ d.classList.add('on'); });
}

// ------------------------------------------------------------------ the library overlay
var ICON_LIB = '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M3.5 5.5c2.6-1 5.6-1 8.5 1 2.9-2 5.9-2 8.5-1V19c-2.6-1-5.6-1-8.5 1-2.9-2-5.9-2-8.5-1z"/><path d="M12 6.5V20"/><path d="M6 9.2c1.4-.3 2.9-.2 4 .4M6 12.2c1.4-.3 2.9-.2 4 .4M14 9.6c1.1-.6 2.6-.7 4-.4" stroke-linecap="round" stroke-opacity=".75"/></g></svg>';
var ICON_X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
var ICON_MUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 17.5V6.2l9-2v11.3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/><ellipse cx="6.8" cy="17.6" rx="2.6" ry="2.1" fill="currentColor"/><ellipse cx="15.8" cy="15.6" rx="2.6" ry="2.1" fill="currentColor"/><path class="x" d="M3 21L21 3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
var ICON_ORB = '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.2l7.4 3.9v7.4L12 18.4l-7.4-3.9V7.1z"/><path d="M12 11l7.4-3.9M12 11L4.6 7.1M12 11v7.4"/><path d="M3 19.6c2.4 1.6 5.6 2.4 9 2.4s6.6-.8 9-2.4" stroke-opacity=".7"/></g></svg>';
var ICON_RST = '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5"/><path d="M4 4.5v4.2h4.2"/><rect x="9" y="9.2" width="6" height="5.6" rx=".8"/></g></svg>';
var ICON_SND = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path class="w" d="M16 8.5a5 5 0 010 7M18.5 6a8.5 8.5 0 010 12" fill="none" stroke="currentColor" stroke-width="1.8"/><path class="x" d="M16 9l6 6M22 9l-6 6" stroke="currentColor" stroke-width="2"/></svg>';

var libBtn = document.createElement('button');
libBtn.type = 'button'; libBtn.className = 'xb xb-lib'; libBtn.title = 'Kütüphane: karakter kitapları ve Horaghfus Ansiklopedisi';
libBtn.setAttribute('aria-label', 'Kütüphane'); libBtn.setAttribute('aria-haspopup', 'dialog'); libBtn.setAttribute('aria-expanded', 'false');
libBtn.innerHTML = ICON_LIB + '<span class="xb-ring" aria-hidden="true"></span>';
document.body.appendChild(libBtn);
function placeBtn(){
  var s = document.querySelector('.xb-srch'); if (!s) return;
  var r = s.getBoundingClientRect(); if (!r.width) return;
  var gap = innerWidth <= 860 ? 8 : 10;
  libBtn.style.width = libBtn.style.height = r.width + 'px'; libBtn.style.top = r.top + 'px';
  libBtn.style.right = (innerWidth - r.left + gap) + 'px';
}
placeBtn(); addEventListener('resize', function(){ setTimeout(placeBtn, 0); });
addEventListener('load', function(){ placeBtn(); setTimeout(placeBtn, 700); }); setTimeout(placeBtn, 60);

var L = null;   // built lazily
function build(){
  if (L) return L;
  var el = document.createElement('div'); el.className = 'lib'; el.hidden = true;
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Ulunavir Kütüphanesi');
  el.innerHTML =
    '<div class="lib-bg"></div><canvas class="lib-rain" aria-hidden="true"></canvas><div class="lib-glow" aria-hidden="true"></div><div class="lib-flash" aria-hidden="true"></div><div class="lib-vig" aria-hidden="true"></div><canvas class="lib-dust" aria-hidden="true"></canvas>' +
    '<header class="lib-top"><div class="lib-tt"><span>Ulunavir Arşivi</span><b>Kütüphane</b></div><p class="lib-hint">Bir kitap seç — kapağına dokun, sayfaları çevir.</p>' +
        '<button type="button" class="lib-ib lib-rst rd-only" title="Okuma açısına dön">' + ICON_RST + '</button>' +
    '<span class="lib-mw"><button type="button" class="lib-ib lib-mus" aria-pressed="true" title="Kitap müziği">' + ICON_MUS + '</button>' +
    '<input type="range" class="lib-vol" min="0" max="100" step="1" aria-label="Müzik sesi" title="Müzik sesi"></span>' +
    '<span class="lib-mw lib-sw"><button type="button" class="lib-ib lib-snd" aria-pressed="true" title="Ses efektleri (yağmur, gök gürültüsü, sayfa)">' + ICON_SND + '</button>' +
    '<input type="range" class="lib-vol lib-svol" min="0" max="100" step="1" aria-label="Ses efektleri sesi" title="Ses efektleri sesi (yağmur, gök gürültüsü, sayfa)"></span>' +
    '<button type="button" class="lib-ib lib-x" aria-label="Kütüphaneyi kapat (Esc)" title="Kapat (Esc)">' + ICON_X + '</button></header>' +
    '<div class="lib-shelf" role="list"></div>' +
    '<div class="rd" aria-live="polite"><div class="rd-stage"><div class="bk-orb"><div class="bk"><div class="bk-pgs">' +
    '<i class="bk-sh"></i><div class="bk-spine"></div>' +
    '<div class="bd bd-l"><i class="bd-in"></i><div class="bd-out"></div><i class="bd-t"></i><i class="bd-bt"></i><i class="bd-e"></i></div>' +
    '<div class="bd bd-r"><i class="bd-in"></i><div class="bd-out"></div><i class="bd-t"></i><i class="bd-bt"></i><i class="bd-e"></i></div>' +
    '<div class="bl bl-l"><i class="bl-t"></i><i class="bl-b"></i><i class="bl-f"></i></div><div class="bl bl-r"><i class="bl-t"></i><i class="bl-b"></i><i class="bl-f"></i></div>' +
    '<div class="bk-half bk-L"></div><div class="bk-half bk-R"></div><div class="bk-leaf"></div></div></div></div>' +
    '<div class="bk-meas fc pg pg-r" aria-hidden="true"><div class="pg-hd">.</div><div class="pg-body"></div><div class="pg-no">0</div></div></div>' +
    '<div class="rd-tip" aria-hidden="true"></div><div class="lib-flash2" aria-hidden="true"></div><nav class="rd-nav"><button type="button" class="rd-b rd-shelf" title="Kitaplığa dön">❮ Kitaplık</button><button type="button" class="rd-b rd-toc" title="İçindekiler">İçindekiler</button>' +
    '<button type="button" class="rd-b rd-res" hidden></button>' +
    '<span class="rd-sp"></span><button type="button" class="rd-ar rd-prev" aria-label="Önceki sayfa (←)">‹</button>' +
    '<input type="range" class="rd-rng" min="0" max="1" value="0" aria-label="Sayfa"><span class="rd-pg"></span>' +
    '<button type="button" class="rd-ar rd-next" aria-label="Sonraki sayfa (→)">›</button></nav></div>';
  document.body.appendChild(el);
  L = {el:el, shelf:el.querySelector('.lib-shelf'), bg:el.querySelector('.lib-bg'), rain:el.querySelector('.lib-rain'), glow:el.querySelector('.lib-glow'), flash:el.querySelector('.lib-flash'),
       bk:el.querySelector('.bk'), orb:el.querySelector('.bk-orb'), pgs:el.querySelector('.bk-pgs'), Lh:el.querySelector('.bk-L'), Rh:el.querySelector('.bk-R'), leaf:el.querySelector('.bk-leaf'),
       meas:el.querySelector('.bk-meas'), stage:el.querySelector('.rd-stage'), nav:el.querySelector('.rd-nav'), rng:el.querySelector('.rd-rng'), pg:el.querySelector('.rd-pg'), res:el.querySelector('.rd-res'),
       snd:el.querySelector('.lib-snd'), mus:el.querySelector('.lib-mus'), vol:el.querySelector('.lib-mw:not(.lib-sw) .lib-vol'), svol:el.querySelector('.lib-svol'), rst:el.querySelector('.lib-rst'), hint:el.querySelector('.lib-hint'), hint0:el.querySelector('.lib-hint').textContent, tip:el.querySelector('.rd-tip'), dust:el.querySelector('.lib-dust'), flash2:el.querySelector('.lib-flash2')};
  // shelf
  L.shelf.innerHTML = BOOKS.map(function(b){
    return '<button type="button" class="lb-book' + (b.enc ? ' lb-enc' : '') + '" data-b="' + b.id + '" role="listitem" aria-label="' + esc(b.title) + ' kitabını aç">' +
      '<i class="lb-sh"></i><span class="lb-3d"><span class="lb-cv"></span><i class="lb-pages"></i><i class="lb-bkc"></i><i class="lb-sp"></i></span><span class="lb-cap"><b>' + esc(b.enc ? 'Horaghfus Ansiklopedisi' : b.title) + '</b><em>' + (b.enc ? Object.keys(INFO).length + ' madde' : bookEvents(b) + ' kayıt') + '</em></span></button>';
  }).join('');
  sizeShelf();
  wire();
  return L;
}
function sizeShelf(){
  if (!L) return;
  var W = innerWidth, n = BOOKS.length + 0.35, gap = W < 700 ? 14 : Math.min(26, W * 0.016);
  var w = Math.max(W < 700 ? 104 : 84, Math.min(138, (W - 60 - gap * n) / n));
  L.shelf.style.setProperty('--gap', gap + 'px');
  L.shelf.querySelectorAll('.lb-book').forEach(function(btn){
    var b = BY[btn.dataset.b], bw = Math.round(b.enc ? w * 1.22 : w);
    btn.style.setProperty('--w', bw + 'px');
    btn.querySelector('.lb-cv').innerHTML = coverHTML(b, bw / 8.6);
  });
}
// scene geometry: the desk picture is drawn "cover"; map picture coordinates (window, candle flame) to the screen
function geo(){
  var W = innerWidth, H = innerHeight, s = Math.max(W / 1280, H / 720), iw = 1280 * s, ih = 720 * s, ox = (W - iw) / 2, oy = (H - ih) / 2;
  return {pt:function(x, y){ return [ox + iw * x, oy + ih * y]; }, s:s};
}
var fx = {on:false, raf:0, drops:[], flashT:0, t0:0};
function sceneLayout(){
  var g = geo(), a = g.pt(0.447, 0.03), b = g.pt(0.81, 0.585), c = g.pt(0.205, 0.385);
  var cv = L.rain, w = Math.max(10, b[0] - a[0]), h = Math.max(10, b[1] - a[1]), dpr = Math.min(1.5, window.devicePixelRatio || 1);
  cv.style.left = a[0] + 'px'; cv.style.top = a[1] + 'px'; cv.style.width = w + 'px'; cv.style.height = h + 'px';
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); fx.dpr = dpr;
  L.el.style.setProperty('--cx', c[0] + 'px'); L.el.style.setProperty('--cy', c[1] + 'px');
  L.el.style.setProperty('--wx', (a[0] + b[0]) / 2 + 'px'); L.el.style.setProperty('--wy', (a[1] + b[1]) / 2 + 'px');
  fx.drops = []; var n = Math.round(w * h / 2600);
  for (var i = 0; i < Math.min(260, n); i++) fx.drops.push({x:Math.random() * w, y:Math.random() * h, l:8 + Math.random() * 22, v:420 + Math.random() * 520, o:0.08 + Math.random() * 0.22});
  fx.w = w; fx.h = h; fx.cx = c[0]; fx.cy = c[1];
  var dc = L.dust, dd = Math.min(1.25, window.devicePixelRatio || 1); dc.width = Math.round(innerWidth * dd); dc.height = Math.round(innerHeight * dd); fx.dd = dd;
  fx.motes = []; var nm = innerWidth < 700 ? 26 : 48;
  for (var m = 0; m < nm; m++) fx.motes.push({x:Math.random() * innerWidth, y:Math.random() * innerHeight, r:0.5 + Math.random() * 1.5, vx:(Math.random() - 0.5) * 6, vy:-2 - Math.random() * 6, ph:Math.random() * 6.28});
}
function sceneLoop(t){
  if (!fx.on) return;
  fx.raf = requestAnimationFrame(sceneLoop);
  var dt = Math.min(0.05, (t - (fx.t || t)) / 1000); fx.t = t;
  // candle flicker (layered sines + a little noise)
  var s = t / 1000, f = 0.86 + 0.07 * Math.sin(s * 7.1) + 0.04 * Math.sin(s * 13.7 + 1.3) + 0.03 * Math.sin(s * 23.1 + 0.4) + (Math.random() - 0.5) * 0.04;
  L.el.style.setProperty('--fl', f.toFixed(3));
  L.el.style.setProperty('--lx', (-10 + (f - 0.86) * 60).toFixed(1) + '%'); L.el.style.setProperty('--ly', (28 + Math.sin(s * 2.3) * 2.5).toFixed(1) + '%');
  // dust motes drifting through the candle light (brighter near the flame)
  var dx = L.dust.getContext('2d'), q = fx.dd; dx.setTransform(q, 0, 0, q, 0, 0); dx.clearRect(0, 0, innerWidth, innerHeight);
  for (var m = 0; m < fx.motes.length; m++){
    var o = fx.motes[m]; o.x += (o.vx + Math.sin(s * 0.7 + o.ph) * 4) * dt; o.y += o.vy * dt;
    if (o.y < -10){ o.y = innerHeight + 10; o.x = Math.random() * innerWidth; } if (o.x < -10) o.x = innerWidth + 10; else if (o.x > innerWidth + 10) o.x = -10;
    var dist = Math.hypot(o.x - fx.cx, o.y - fx.cy), near = Math.max(0, 1 - dist / (innerWidth * 0.55));
    var al = (0.05 + near * 0.45) * (0.6 + 0.4 * Math.sin(s * 1.3 + o.ph)) * f;
    if (al < 0.02) continue;
    dx.fillStyle = 'rgba(255,214,150,' + al.toFixed(3) + ')'; dx.beginPath(); dx.arc(o.x, o.y, o.r, 0, 6.283); dx.fill();
  }
  // rain on the window glass
  var ctx = L.rain.getContext('2d'), d = fx.dpr; ctx.setTransform(d, 0, 0, d, 0, 0); ctx.clearRect(0, 0, fx.w, fx.h);
  ctx.lineCap = 'round'; ctx.lineWidth = 1;
  for (var i = 0; i < fx.drops.length; i++){
    var p = fx.drops[i]; p.y += p.v * dt; p.x -= p.v * dt * 0.08;
    if (p.y - p.l > fx.h){ p.y = -Math.random() * 40; p.x = Math.random() * (fx.w + 30); }
    ctx.strokeStyle = 'rgba(190,200,255,' + p.o + ')'; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + p.l * 0.08, p.y - p.l); ctx.stroke();
  }
}
function scheduleFlash(){
  clearTimeout(fx.flashT);
  fx.flashT = setTimeout(function(){
    if (!fx.on) return;
    if (!RM){
      [L.flash, L.flash2].forEach(function(fl){ fl.classList.remove('go'); void fl.offsetWidth; fl.classList.add('go'); });
      if (sndOn()) setTimeout(function(){ if (fx.on) Sfx.thunder(level() * 0.9); }, 700 + Math.random() * 1700);
    }
    scheduleFlash();
  }, 11000 + Math.random() * 22000);
}
function scheduleCrackle(){
  clearTimeout(fx.crT);
  fx.crT = setTimeout(function(){ if (!fx.on) return; if (sndOn()) Sfx.crackle(level()); scheduleCrackle(); }, 2600 + Math.random() * 6500);
}
function sceneStart(){
  sceneLayout(); fx.on = true; fx.t = 0;
  if (lite()){ L.el.style.setProperty('--fl', '0.9'); var ctx = L.rain.getContext('2d'); ctx.clearRect(0, 0, L.rain.width, L.rain.height); L.dust.getContext('2d').clearRect(0, 0, L.dust.width, L.dust.height); }
  else fx.raf = requestAnimationFrame(sceneLoop);
  fx.flashT = setTimeout(scheduleFlash, 2500); scheduleCrackle();
}
function sceneStop(){ fx.on = false; cancelAnimationFrame(fx.raf); clearTimeout(fx.flashT); clearTimeout(fx.crT); }

// t229: sound effects (rain, thunder, crackle, page turns) have their own switch + volume, fully separate from the book music
function sndPref(){ var v = store('ulv-lib-snd'); return v == null ? null : !!v; }
function sndVol(){ var v = store('ulv-lib-sndvol'); v = v == null ? 100 : +v; return isNaN(v) ? 100 : Math.max(0, Math.min(100, v)); }
function sndOn(){ var p = sndPref(); if (p === false || sndVol() <= 0) return false; return level() > 0; }
function level(){ var l = Sfx.siteLevel(); if (!l && sndPref() === true){ try { var a = U().Ambience.state().st; l = Math.max(0.12, (+a.vol || 0) / 100); } catch(e){ l = 0.25; } } return l * sndVol() / 100; }
// music level: the site's ambience volume only, never touched by the SFX switch/slider
function musLevel(){ var l = Sfx.siteLevel(); if (!l){ try { var a = U().Ambience.state().st; l = Math.max(0.12, (+a.vol || 0) / 100); } catch(e){ l = 0.24; } } return l; }
function syncSnd(){
  var on = sndOn(); L.snd.setAttribute('aria-pressed', on ? 'true' : 'false'); L.snd.classList.toggle('off', !on);
  if (L.svol) L.svol.value = sndPref() === false ? 0 : sndVol();
  if (isOpen() && on) Sfx.rainOn(rainGain()); else Sfx.rainOff();
  syncMus();
}
function syncMus(){
  var mp = Mus.pref(); L.mus.setAttribute('aria-pressed', mp.on ? 'true' : 'false'); L.mus.classList.toggle('off', !mp.on); L.vol.value = mp.vol;
  Mus.kick();
}
function rainGain(){ return Math.min(0.7, Math.max(0.1, level() * 1.5)); }

var opener = null, held = false;
function isOpen(){ return !!(L && !L.el.hidden); }
function open(bookId){
  build();
  if (isOpen()){ if (bookId) openBook(bookId); return; }
  opener = document.activeElement;
  try { var X = window.__ulvExplore; if (X){ X.Search.close(true); X.Net.close(true); } } catch(e){}
  try { if (U().TagCard && U().TagCard.isOpen()) U().TagCard.close(); } catch(e){}
  try { if (window.__katip && window.__katip.close) window.__katip.close(); } catch(e){}
  if (!L.bg.style.backgroundImage){
    var big = Math.max(innerWidth, innerHeight) * (window.devicePixelRatio || 1), small = innerWidth <= 900 && innerHeight <= 900 && (window.devicePixelRatio || 1) < 2;
    L.bg.style.backgroundImage = 'url(assets/library/' + (small ? 'desk2-s' : big > 1700 ? 'desk2' : 'desk2-m') + '.webp)';
  }
  L.el.hidden = false; L.el.classList.remove('reading');
  document.body.classList.add('lib-open'); libBtn.setAttribute('aria-expanded', 'true');
  if (window.__ulvAudioHold){ window.__ulvAudioHold(true); held = true; }
  requestAnimationFrame(function(){ L.el.classList.add('on'); });
  sizeShelf(); sceneStart(); syncSnd();
  if (bookId) openBook(bookId, null);
  else setTimeout(function(){ var f = L.shelf.querySelector('.lb-book'); if (f) f.focus({preventScroll:true}); }, 60);
}
function close(quick){
  if (!isOpen()) return;
  lbClose();
  closeBook(true);
  L.el.classList.remove('on'); document.body.classList.remove('lib-open'); libBtn.setAttribute('aria-expanded', 'false');
  sceneStop(); Sfx.rainOff(); Mus.stop(); orbReset(false);
  setTimeout(function(){ if (!L.el.classList.contains('on')) L.el.hidden = true; }, quick || lite() ? 0 : 480);
  if (held){ held = false; setTimeout(function(){ if (!isOpen() && window.__ulvAudioHold && !(window.__ulvMap && window.__ulvMap.isOpen && window.__ulvMap.isOpen())) window.__ulvAudioHold(false); }, 350); }
  if (!quick && opener && opener.focus && opener !== document.body) opener.focus({preventScroll:true});
}
libBtn.addEventListener('click', function(){ isOpen() ? close() : open(); });

// ------------------------------------------------------------------ reader
var R = {b:null, F:0, k:0, mode:'d', pages:null, anchors:{}, blocks:null, flip:null, pw:0, ph:0};
function face(i){
  var b = R.b; if (!b || i < 0 || i >= R.F) return '';
  if (i === 0) return '<div class="fc fc-cover">' + coverHTML(b, R.pw / 8.6) + '</div>';
  if (i === 1) return '<div class="fc fc-ep">' + endpaperHTML(b, true) + '</div>';
  if (i === R.F - 2) return '<div class="fc fc-ep">' + endpaperHTML(b, false) + '</div>';
  if (i === R.F - 1) return '<div class="fc fc-cover fc-backc">' + backHTML(b) + '</div>';
  var p = R.pages[i - 2], n = i - 1, left = n % 2 === 0;
  if (!p) return '<div class="fc pg ' + (left ? 'pg-l' : 'pg-r') + ' pg-blank"><div class="pg-body"><div class="blank-o">❦</div></div></div>';
  return '<div class="fc pg ' + (left ? 'pg-l' : 'pg-r') + (p.pcls ? ' ' + p.pcls : '') + '"><div class="pg-hd">' + esc(left ? R.b.title : p.sec || '') + '</div><div class="pg-body">' + p.html + '</div><div class="pg-no"><i>—</i> ' + n + ' <i>—</i></div></div>';
}
function backside(){ return '<div class="fc pg pg-backside"></div>'; }
function kMax(){ return R.mode === 'd' ? R.F / 2 : R.F - 1; }
function shiftOf(k){ if (R.mode !== 'd') return 0; return k === 0 ? -R.pw / 2 : (k === kMax() ? R.pw / 2 : 0); }
function tilt(){ return lite() ? 0 : (R.mode === 's' ? 4 : 10); }
function setShift(x){ L.bk.style.transform = 'translateX(' + x.toFixed(1) + 'px) rotateX(' + tilt() + 'deg)'; }
function renderStatic(){
  var k = R.k;
  if (R.mode === 'd'){ L.Lh.innerHTML = face(2 * k - 1); L.Rh.innerHTML = face(2 * k); }
  else { L.Lh.innerHTML = ''; L.Rh.innerHTML = face(k); }
  setShift(shiftOf(k)); caseState(k); navState(); preload();
}
// t220: the book is a real 3D object. Pages live in a group that see-saws about the gutter with the page-block
// thickness (the thick side rises); real page-block wedges (striped edges), two cover boards that swing flat when the
// book opens, a rounded spine and the cover art on the outside of the boards (seen when you orbit round it).
function bookT(){ return Math.max(14, Math.min(42, 10 + (R.pages ? R.pages.length : 20) * 0.3)) * Math.max(0.6, Math.min(1.15, R.pw / 480)); }
function gst(kk){
  var km = kMax();
  if (R.mode === 's') return {fr:0.5, oR:1, oL:0, hR:1, hL:0};
  return {fr:(km - kk) / km, oR:kk === 0 ? 0 : 1, oL:kk === km ? 0 : 1, hR:kk < km ? 1 : 0, hL:kk > 0 ? 1 : 0};
}
function geomUpdate(k, t, p){
  if (!L || !R.b) return;
  var A = gst(k), B = gst(t), fr = A.fr + (B.fr - A.fr) * p, oR = A.oR + (B.oR - A.oR) * p, oL = A.oL + (B.oL - A.oL) * p;
  var hR = p < 0.5 ? A.hR : B.hR, hL = p < 0.5 ? A.hL : B.hL, T = bookT(), dR = fr * T, dL = T - dR;
  var a = R.mode === 's' ? 0 : Math.atan((dR - T / 2) / R.pw) * 180 / Math.PI, st = L.pgs.style;
  st.setProperty('--ta', a.toFixed(3)); st.setProperty('--dR', dR.toFixed(2)); st.setProperty('--dL', dL.toFixed(2));
  st.setProperty('--gR', (T * (1 - oR / 2)).toFixed(2)); st.setProperty('--gL', (T * (1 - oL / 2)).toFixed(2));
  st.setProperty('--oR', oR.toFixed(3)); st.setProperty('--oL', oL.toFixed(3)); st.setProperty('--so', Math.max(0, 1 - Math.max(hR ? oR : 0, hL ? oL : 0)).toFixed(3));
  var c = L.pgs.classList; c.toggle('no-r', !hR); c.toggle('no-l', !hL || R.mode === 's');
  c.toggle('no-sp', (1 - Math.max(hR ? oR : 0, hL ? oL : 0)) < 0.03); c.toggle('cl-r', oR < 0.5 && !!hR); c.toggle('cl-l', oL < 0.5 && !!hL);
}
function book3d(){   // static parts that depend on the book + page size: cover art on the boards, the rounded spine
  var b = R.b, pw = R.pw, T = bookT(), tb = Math.max(5, Math.round(pw * 0.014)), m = Math.max(9, Math.round(pw * 0.03)), fs = pw / 8.6;
  var bk = L.bk.style; bk.setProperty('--T', T.toFixed(2)); bk.setProperty('--tb', tb); bk.setProperty('--m', m);
  var pl = L.el.querySelector('.bd-l .bd-out'), pr = L.el.querySelector('.bd-r .bd-out');
  pl.innerHTML = '<div class="bo-c" style="left:0;top:' + m + 'px;width:' + pw + 'px;height:' + R.ph + 'px"><div class="fc fc-cover">' + coverHTML(b, fs) + '</div></div>';
  pr.innerHTML = '<div class="bo-c" style="left:' + m + 'px;top:' + m + 'px;width:' + pw + 'px;height:' + R.ph + 'px"><div class="fc fc-cover fc-backc">' + backHTML(b) + '</div></div>';
  // rounded spine: a half-cylinder from N chained strips (outward normal does not matter: leather both sides)
  var N = 9, d = T + tb, r = d / 2, dl = 180 / N, sl = 2 * r * Math.sin(dl * Math.PI / 360), h = '';
  for (var i = 0; i < N; i++){
    var sh = 0.1 + 0.5 * Math.abs(Math.sin((i + 0.5) / N * Math.PI - Math.PI / 2)) * 0 + 0.32 * (1 - Math.sin((i + 0.5) / N * Math.PI));
    h += '<div class="sp" style="width:' + (sl + 0.6).toFixed(2) + 'px;' + (i ? 'left:' + sl.toFixed(2) + 'px;transform:rotateY(' + (-dl) + 'deg)' : 'left:0;transform:rotateY(' + (180 - dl / 2) + 'deg)') + ';--spd:' + (0.05 + sh * 0.6).toFixed(2) + '"><i class="spg"></i>';
  }
  for (var j = 0; j < N; j++) h += '</div>';
  L.el.querySelector('.bk-spine').innerHTML = h;
}
function caseState(k){ geomUpdate(k, k, 0); }
function curPageNums(){
  if (R.mode === 'd'){ var a = 2 * R.k - 2, b = 2 * R.k - 1; return [a, b]; }
  return [R.k - 1, R.k - 1];
}
function navState(){
  var km = kMax(), np = R.pages ? R.pages.length : 0, nums = curPageNums(), lo = Math.max(1, nums[0]), hi = Math.min(np, nums[1]);
  L.rng.max = km; L.rng.value = R.k;
  L.pg.textContent = R.k === 0 ? 'Kapak' : R.k === km ? 'Arka kapak' : (hi < 1 || lo > np) ? 'İç kapak' : (lo === hi ? 'Sayfa ' + lo : 'Sayfa ' + lo + '–' + hi) + ' / ' + np;
  L.el.querySelector('.rd-prev').disabled = R.k <= 0; L.el.querySelector('.rd-next').disabled = R.k >= km;
}
function preload(){
  var html = '', k = R.k;
  for (var j = 1; j <= 4; j++) html += R.mode === 'd' ? face(2 * (k + 1) - 2 + j) : face(k + j);
  var re = /src="([^"]+)"/g, m; while ((m = re.exec(html))){ var im = new Image(); im.decoding = 'async'; im.src = m[1].replace(/&amp;/g, '&'); }
}
function layout(){
  var W = innerWidth, H = innerHeight, top = W < 700 ? 54 : 62, bot = W < 700 ? 104 : 70;
  // on roomy screens leave a margin so the candlelit desk and stormy window stay visible around the book
  var roomy = W >= 1000 && H >= 640, avH = (H - top - bot - 16) * (roomy ? 0.93 : 1), avW = W - (W < 700 ? 20 : roomy ? Math.min(360, W * 0.2) : 90), ratio = 0.7;
  var ph = Math.min(avH, 900), pw = ph * ratio, mode = 'd';
  if (pw * 2 > avW){ pw = avW / 2; ph = pw / ratio; }
  if (pw < 330){ mode = 's'; pw = Math.min(avW, avH * 0.72, 560); ph = Math.min(avH, pw / 0.64); }
  pw = Math.floor(pw); ph = Math.floor(ph);
  var changed = pw !== R.pw || ph !== R.ph || mode !== R.mode;
  R.pw = pw; R.ph = ph; R.mode = mode;
  var fs = Math.max(13, Math.min(19, pw * 0.0345));
  L.bk.style.setProperty('--pw', pw + 'px'); L.bk.style.setProperty('--ph', ph + 'px'); L.bk.style.setProperty('--fs', fs.toFixed(2) + 'px');
  L.meas.style.setProperty('--pw', pw + 'px'); L.meas.style.setProperty('--ph', ph + 'px'); L.meas.style.setProperty('--fs', fs.toFixed(2) + 'px');
  L.bk.classList.toggle('single', mode === 's'); L.orb.classList.toggle('single', mode === 's');
  L.orb.style.setProperty('--pw', pw + 'px'); L.orb.style.setProperty('--ph', ph + 'px');
  L.stage.style.top = top + 'px'; L.stage.style.bottom = bot + 'px';
  return changed;
}
function paginateBook(){
  var b = R.b, t0 = performance.now();
  var blocks = (b.enc ? buildEnc(b) : buildChar(b));
  blocks.forEach(function(x, i){ x._i = i; });
  var first = paginate(blocks.slice(), L.meas, null);
  var second = paginate(blocks.slice(), L.meas, first.anchors), n = 0;
  // table-of-contents / index page numbers must match where the anchors really land: repeat until stable
  while (n++ < 3 && JSON.stringify(second.anchors) !== JSON.stringify(first.anchors)){ first = second; second = paginate(blocks.slice(), L.meas, first.anchors); }
  R.stable = JSON.stringify(second.anchors) === JSON.stringify(first.anchors);
  R.pages = second.pages; R.anchors = second.anchors; R.blocks = blocks;
  var c = R.pages.length; R.F = 4 + c + (c % 2);
  R.ms = Math.round(performance.now() - t0);
  book3d();
}
function pageOfFace(i){ return i - 2; }
function kForPage(p){ var i = p + 2; return R.mode === 'd' ? Math.ceil(i / 2) : i; }   // face index -> spread containing it
function firstPageShown(){ return R.mode === 'd' ? Math.max(0, 2 * R.k - 3) : Math.max(0, R.k - 2); }

var bookOpenT = 0;
function openBook(id, fromEl){
  var b = BY[id]; if (!b) return; build();
  if (R.flip) endFlip(true);
  R.b = b; R.k = 0; R.pw = 0;
  L.bk.style.setProperty('--l1', b.l1); L.bk.style.setProperty('--l2', b.l2);
  L.el.classList.add('reading');
  layout(); paginateBook();
  renderStatic();
  var bk = L.bk;
  // fly from the shelf cover to the reading position (FLIP)
  bk.style.transition = 'none';
  var to = bk.getBoundingClientRect();
  if (fromEl && !lite()){
    var fr = fromEl.getBoundingClientRect(), rx = L.Rh.getBoundingClientRect(), sc = fr.width / rx.width;
    bk.style.transformOrigin = '0 0';
    var dx = fr.left - rx.left * 1, dy = fr.top - rx.top;
    bk.style.transform = 'translate(' + (shiftOf(0) + dx + (rx.left - to.left) * (1 - sc)) + 'px,' + (dy + (rx.top - to.top) * (1 - sc)) + 'px) scale(' + sc + ')';
    void bk.offsetWidth;
    bk.style.transition = 'transform .75s cubic-bezier(.2,.75,.2,1)';
    setShift(shiftOf(0));
  } else { bk.style.transformOrigin = '0 0'; setShift(shiftOf(0)); }
  var res = store('ulv-lib-pos') || {}, rp = res[b.id];
  if (rp && rp.p > 2 && rp.p < R.pages.length){ L.res.hidden = false; L.res.textContent = 'Kaldığın sayfa: ' + (rp.p + 1); L.res.dataset.p = rp.p; } else L.res.hidden = true;
  if (sndOn()) Sfx.thump(level() * 0.8);
  orbReset(false); Mus.play(b.id); L.hint.textContent = '♪  ' + Mus.name();
  if (!store('ulv-lib-tip')){ store('ulv-lib-tip', 1); setTimeout(function(){ tip('Kitabı çevresine sürükleyerek döndürebilirsin  ·  üstteki ⟲ okuma açısına döndürür'); }, 1700); }
  clearTimeout(bookOpenT);
  bookOpenT = setTimeout(function(){ bk.style.transition = 'none'; flipTo(1); }, fromEl && !lite() ? 820 : 120);
  setTimeout(function(){ L.el.querySelector('.rd-next').focus({preventScroll:true}); }, 50);
}
function closeBook(quick){
  if (!R.b) return;
  clearTimeout(bookOpenT);
  if (R.flip) endFlip(true);
  savePos();
  L.el.classList.remove('reading');
  R.b = null; L.Lh.innerHTML = L.Rh.innerHTML = ''; L.leaf.style.display = 'none'; L.leaf.innerHTML = '';
  Mus.stop(); L.hint.textContent = L.hint0; orbReset(false);
  if (!quick){ var f = L.shelf.querySelector('.lb-book'); if (f) f.focus({preventScroll:true}); }
}
function savePos(){
  if (!R.b || !R.pages) return;
  var p = firstPageShown(), all = store('ulv-lib-pos') || {};
  if (R.k > 0 && R.k < kMax()){ all[R.b.id] = {p:p, t:Date.now()}; store('ulv-lib-pos', all); }
}

// ---- page flipping (one 3D leaf; front/back faces filled for any target spread, so TOC jumps flip too)
function ease(p){ return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; }
// The turning leaf is a chain of N vertical strips (each a clipped copy of the front page and of the real
// back page). Chained rotateY gives a true curved bend; every face is backface-hidden AND explicitly hidden
// past 90°, so mirrored text can never show (t204 fix: the old leaf had a CSS filter, which flattens 3D).
function stripChain(fh, bh, N){
  var pw = R.pw, w = pw / N, h = '';
  fh = fh.replace(/loading="lazy"/g, 'loading="eager"'); bh = bh.replace(/loading="lazy"/g, 'loading="eager"');
  for (var i = 0; i < N; i++){
    h += '<div class="sg" style="width:' + (w + (i < N - 1 ? 1 : 0)).toFixed(2) + 'px;left:' + (i ? w.toFixed(2) : 0) + 'px">' +
      '<div class="sf sf-f"><div class="si" style="left:' + (-i * w).toFixed(2) + 'px">' + fh + '</div><i class="ssh"></i></div>' +
      '<div class="sf sf-b"><div class="si" style="left:' + (-(pw - (i + 1) * w - (i < N - 1 ? 1 : 0))).toFixed(2) + 'px">' + bh + '</div><i class="ssh"></i></div>';
  }
  for (var j = 0; j < N; j++) h += '</div>';
  return h;
}
function startFlip(t){
  var k = R.k, km = kMax(); t = Math.max(0, Math.min(km, t));
  if (t === k) return null;
  var fwd = t > k, d = R.mode === 'd', fh, bh;
  if (d){
    if (fwd){ fh = face(2 * k); bh = face(2 * t - 1); L.Rh.innerHTML = face(2 * t); }
    else { fh = face(2 * t); bh = face(2 * k - 1); L.Lh.innerHTML = face(2 * t - 1); }
  } else {
    if (fwd){ fh = face(k); bh = backside(); L.Rh.innerHTML = face(t); }
    else { fh = face(t); bh = backside(); }
  }
  var hard = d && ((fwd && k === 0) || (!fwd && t === 0) || (fwd && t === km) || (!fwd && k === km));
  var N = hard || RM ? 1 : (lite() ? 4 : (R.mode === 's' || R.pw < 420 ? 6 : 10));
  L.leaf.classList.toggle('hard', hard);
  L.leaf.innerHTML = stripChain(fh, bh, N);
  L.leaf.style.display = 'block';
  var segs = Array.prototype.slice.call(L.leaf.querySelectorAll('.sg'));
  R.flip = {t:t, fwd:fwd, p:0, s0:shiftOf(k), s1:shiftOf(t), raf:0, N:N,
    segs:segs.map(function(g){ return {g:g, f:g.children[0], b:g.children[1], vis:null}; })};
  setP(0);
  return R.flip;
}
function setP(p){
  var f = R.flip; if (!f) return; f.p = p;
  var lift = Math.sin(p * Math.PI), N = f.N, base = f.fwd ? -180 * p : -180 * (1 - p);
  // the leading (free) edge runs ahead of the spine side: up to ~70° of bend across the page mid-turn
  var dl = N > 1 ? (f.fwd ? -1 : 1) * (70 * lift) / N : 0;
  var r0 = Math.min(0, Math.max(-180, base - (N - 1) / 2 * dl));
  for (var i = 0; i < N; i++){
    var sg = f.segs[i], phi = r0 + i * dl;
    phi = Math.max(-180, Math.min(0, phi));
    var rot = i ? dl : r0;
    sg.g.style.transform = 'rotateY(' + rot.toFixed(2) + 'deg)';
    // light from the candle (left, front): faces turned edge-on / away darken, a soft sheen near 30–60°
    var c = Math.cos(phi * Math.PI / 180), dark = (1 - Math.abs(c)) * 0.55, sheen = Math.max(0, Math.sin(Math.abs(phi) * Math.PI / 90)) * 0.08 * lift;
    sg.g.style.setProperty('--d', dark.toFixed(3)); sg.g.style.setProperty('--sh2', sheen.toFixed(3));
  }
  geomUpdate(R.k, f.t, p);
  L.bk.style.setProperty('--fsh', lift.toFixed(3));
  L.leaf.style.setProperty('--op', R.mode === 's' ? (f.fwd ? (p > 0.55 ? 1 - (p - 0.55) / 0.45 : 1) : (p < 0.45 ? p / 0.45 : 1)).toFixed(3) : '1');
  setShift(f.s0 + (f.s1 - f.s0) * ease(p));
}
function animP(to, dur, done){
  var f = R.flip; if (!f) return; cancelAnimationFrame(f.raf);
  var from = f.p, t0 = performance.now(); dur = lite() ? Math.min(dur, 260) : dur;
  function step(t){
    if (R.flip !== f) return;
    var q = Math.min(1, (t - t0) / dur), e = ease(q);
    setP(from + (to - from) * e);
    if (q < 1) f.raf = requestAnimationFrame(step); else done && done();
  }
  f.raf = requestAnimationFrame(step);
}
function endFlip(commit){
  var f = R.flip; if (!f) return; cancelAnimationFrame(f.raf);
  R.flip = null;
  if (commit !== false) R.k = f.t;
  L.leaf.style.display = 'none'; L.leaf.innerHTML = ''; L.bk.style.setProperty('--fsh', 0);
  renderStatic(); savePos();
}
function flipTo(t, dur){
  if (!R.b) return;
  if (R.flip) endFlip(true);
  var f = startFlip(t); if (!f) return;
  if (sndOn()){ var hard = L.leaf.classList.contains('hard'); hard ? Sfx.thump(level() * 0.7) : Sfx.paper(level() * 0.8, 0.44); }
  var far = Math.abs(t - R.k) > 1;
  animP(1, dur || (L.leaf.classList.contains('hard') ? 950 : far ? 820 : 720), function(){ endFlip(true); });
}
function next(){ if (R.b) flipTo((R.flip ? R.flip.t : R.k) + 1); }
function prev(){ if (R.b) flipTo((R.flip ? R.flip.t : R.k) - 1); }
function goAnchor(a){
  var p = R.anchors[a]; if (p == null) return false;
  flipTo(kForPage(p)); return true;
}
function goPage(p){ flipTo(kForPage(Math.max(0, Math.min(R.pages.length - 1, p)))); }

// ---- t220: orbit the book (drag the empty desk, right-drag, or the "Döndür" switch), gentle mouse parallax, reset button
var O = {yaw:0, pit:0, ty:0, tp:0, px:0, py:0, mode:false, drag:null, raf:0, moved:false};
function orbApply(){ L.orb.style.transform = 'rotateX(' + (O.pit + O.py).toFixed(2) + 'deg) rotateY(' + (O.yaw + O.px).toFixed(2) + 'deg)'; }
function orbLoop(){
  O.raf = 0; if (!isOpen()) return;
  var dy = O.ty - O.yaw, dp = O.tp - O.pit;
  if (O.drag){ O.yaw = O.ty; O.pit = O.tp; } else { O.yaw += dy * 0.16; O.pit += dp * 0.16; }
  orbApply();
  if (O.drag || Math.abs(dy) > 0.05 || Math.abs(dp) > 0.05) O.raf = requestAnimationFrame(orbLoop);
}
function orbKick(){ if (!O.raf) O.raf = requestAnimationFrame(orbLoop); }
function orbReset(anim){
  var wrap = function(a){ a = a % 360; return a > 180 ? a - 360 : a < -180 ? a + 360 : a; };
  O.yaw = wrap(O.yaw); O.ty = 0; O.tp = 0; O.px = 0; O.py = 0;
  if (anim && !RM) orbKick(); else { O.yaw = 0; O.pit = 0; if (L){ L.orb.style.transform = ''; } }
}
var tipT = 0;
function tip(t){ if (!L) return; L.tip.textContent = t; L.tip.classList.add('on'); clearTimeout(tipT); tipT = setTimeout(function(){ L.tip.classList.remove('on'); }, 4200); }
function wireOrbit(){
  var st = L.stage;
  st.addEventListener('contextmenu', function(ev){ if (R.b) ev.preventDefault(); });
  st.addEventListener('pointerdown', function(ev){
    if (!R.b) return;
    var onPage = ev.target.closest && ev.target.closest('.bk-half,.bk-leaf');
    var right = ev.button === 2;
    if (ev.target.closest && ev.target.closest('button,a,input')) return;
    if (!(right || !onPage)) return;
    if (ev.button > 2) return;
    O.drag = {x:ev.clientX, y:ev.clientY, yaw:O.ty, pit:O.tp, id:ev.pointerId, moved:false};
    try { st.setPointerCapture(ev.pointerId); } catch(e){}
    ev.preventDefault(); orbKick();
  });
  st.addEventListener('pointermove', function(ev){
    if (O.drag && ev.pointerId === O.drag.id){
      var dx = ev.clientX - O.drag.x, dy = ev.clientY - O.drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) O.drag.moved = true;
      O.ty = O.drag.yaw + dx * 0.32; O.tp = Math.max(-38, Math.min(78, O.drag.pit - dy * 0.26));
      orbKick(); ev.preventDefault(); return;
    }
    if (ev.pointerType === 'mouse' && R.b && !lite() && !R.flip){
      var r = st.getBoundingClientRect(); O.px = ((ev.clientX - r.left) / r.width - 0.5) * 5; O.py = -((ev.clientY - r.top) / r.height - 0.5) * 3.2; orbKick();
    }
  });
  function up(ev){ if (O.drag && ev.pointerId === O.drag.id){ var m = O.drag.moved; O.drag = null; if (m){ O.suppress = Date.now(); } orbKick(); } }
  st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up);
  st.addEventListener('dblclick', function(ev){ if (R.b && !ev.target.closest('.bk-half,.bk-leaf')) orbReset(true); });
  // a drag that rotated the book must not also open a tag card
  st.addEventListener('click', function(ev){ if (O.suppress && Date.now() - O.suppress < 250){ ev.stopPropagation(); ev.preventDefault(); } }, true);
}

// ---- drag to turn
var drag = null;
function onDown(ev){
  if (!R.b || ev.button > 0) return;
  if (ev.target.closest('button,a,input,[data-tag],[data-card],[data-anchor],[data-era],[data-book]')) return;
  if (ev.target.closest('.b-fig img')) return;
  var half = ev.target.closest('.bk-L,.bk-R,.bk-leaf'); if (!half) return;
  if (R.flip) endFlip(true);
  var r = L.bk.getBoundingClientRect(), fwd;
  if (R.mode === 'd') fwd = half.classList.contains('bk-R') || (half.classList.contains('bk-leaf'));
  else fwd = (ev.clientX - r.left) > r.width * 0.32;
  drag = {x0:ev.clientX, y0:ev.clientY, t0:performance.now(), fwd:fwd, started:false, id:ev.pointerId};
}
function onMove(ev){
  if (!drag || ev.pointerId !== drag.id) return;
  var dx = ev.clientX - drag.x0;
  if (!drag.started){
    if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(ev.clientY - drag.y0)) return;
    var t = R.k + (drag.fwd ? 1 : -1);
    if (!startFlip(t)){ drag = null; return; }
    drag.started = true; try { L.bk.setPointerCapture(ev.pointerId); } catch(e){}
    if (sndOn()) L.leaf.classList.contains('hard') ? Sfx.thump(level() * 0.6) : Sfx.paper(level() * 0.7, 0.4);
  }
  var span = R.mode === 'd' ? R.pw * 1.5 : R.pw * 1.1;
  setP(Math.max(0, Math.min(1, (drag.fwd ? -dx : dx) / span)));
  drag.lastX = ev.clientX; drag.lastT = performance.now();
  ev.preventDefault();
}
function onUp(ev){
  if (!drag || ev.pointerId !== drag.id) return;
  var d = drag; drag = null;
  if (!d.started){
    if (Math.abs(ev.clientX - d.x0) < 8 && Math.abs(ev.clientY - d.y0) < 8 && !window.getSelection().toString()) d.fwd ? next() : prev();
    return;
  }
  var f = R.flip; if (!f) return;
  var v = (ev.clientX - d.x0) / Math.max(1, performance.now() - d.t0);   // px/ms overall
  var fling = (d.fwd ? -v : v) > 0.6;
  if (f.p > 0.33 || fling) animP(1, 420 * (1 - f.p) + 160, function(){ endFlip(true); });
  else animP(0, 320 * f.p + 120, function(){ endFlip(false); });
}

function wire(){
  var el = L.el;
  el.querySelector('.lib-x').addEventListener('click', function(){ close(); });
  L.mus.addEventListener('click', function(){ var on = !Mus.pref().on; Mus.setPref({on:on}); syncMus(); if (on && R.b) Mus.play(R.b.id); Mus.kick(); });
  L.vol.addEventListener('input', function(){ Mus.setPref({vol:+L.vol.value, on:+L.vol.value > 0 ? true : Mus.pref().on}); L.mus.classList.toggle('off', !Mus.pref().on); Mus.kick(); });
  L.rst.addEventListener('click', function(){ orbReset(true); });
  wireOrbit();
  L.snd.addEventListener('click', function(){ var on = !sndOn(); store('ulv-lib-snd', on); if (on && sndVol() <= 0) store('ulv-lib-sndvol', 100); syncSnd(); if (on) Sfx.paper(level() * 0.7); });
  if (L.svol) L.svol.addEventListener('input', function(){ var v = +L.svol.value; store('ulv-lib-sndvol', v); store('ulv-lib-snd', v > 0); syncSnd(); });
  L.shelf.addEventListener('click', function(ev){ var b = ev.target.closest('.lb-book'); if (b) openBook(b.dataset.b, b.querySelector('.lb-3d')); });
  el.querySelector('.rd-shelf').addEventListener('click', function(){ closeBook(); });
  el.querySelector('.rd-toc').addEventListener('click', function(){ var p = null; for (var i = 0; i < R.pages.length; i++){ if (R.pages[i].sec === 'İçindekiler'){ p = i; break; } } if (p != null) goPage(p); });
  L.res.addEventListener('click', function(){ goPage(+L.res.dataset.p); L.res.hidden = true; });
  el.querySelector('.rd-prev').addEventListener('click', prev);
  el.querySelector('.rd-next').addEventListener('click', next);
  L.rng.addEventListener('change', function(){ flipTo(+L.rng.value); });
  L.rng.addEventListener('input', function(){ var v = +L.rng.value, km = kMax(); L.pg.textContent = v === 0 ? 'Kapak' : v === km ? 'Arka kapak' : 'Sayfa ' + Math.max(1, R.mode === 'd' ? 2 * v - 2 : v - 1); });
  L.bk.addEventListener('pointerdown', onDown);
  L.bk.addEventListener('pointermove', onMove);
  L.bk.addEventListener('pointerup', onUp);
  L.bk.addEventListener('pointercancel', onUp);
  L.bk.addEventListener('click', function(ev){
    var t;
    if ((t = ev.target.closest('.b-fig img'))){ lbOpen(t); return; }
    if ((t = ev.target.closest('[data-tag]'))){ var k = t.dataset.tag; try { U().TagCard.open((INFO[k] || {}).t || 'c', k, t); } catch(e){} return; }
    if ((t = ev.target.closest('[data-card]'))){ var o = +t.dataset.card; close(true); setTimeout(function(){ var N = NAV(); if (N) N.card(o); }, 30); return; }
    if ((t = ev.target.closest('[data-era]'))){ var id = t.dataset.era; close(true); setTimeout(function(){ var N = NAV(); if (N) N.era(id); }, 30); return; }
    if ((t = ev.target.closest('[data-book]'))){ var bid = t.dataset.book; closeBook(true); openBook(bid, null); return; }
    if ((t = ev.target.closest('[data-anchor]'))){ goAnchor(t.dataset.anchor); return; }
  });
  // a jump from a tag card opened inside the library goes to the timeline: get out of the way first
  document.addEventListener('click', function(ev){ if (isOpen() && ev.target.closest && ev.target.closest('.tc [data-go]')) close(true); }, true);
  var rz = 0;
  addEventListener('resize', function(){
    clearTimeout(rz); rz = setTimeout(function(){
      if (!isOpen()) return;
      sizeShelf(); sceneLayout();
      if (R.b){
        if (R.flip) endFlip(true);
        var first = firstPageShown(), firstBlock = R.pages[first] ? R.pages[first].first : 0;
        if (layout()){
          paginateBook();
          var p = 0; for (var i = 0; i < R.pages.length; i++){ if (R.pages[i].first <= firstBlock) p = i; else break; }
          R.k = R.k === 0 ? 0 : Math.min(kMax(), kForPage(p));
          renderStatic();
        }
      }
    }, 180);
  });
}
// keys (capture phase so a tag card on top keeps its own Esc / arrows)
addEventListener('keydown', function(ev){
  if (!isOpen()) return;
  try { if (U().TagCard && U().TagCard.isOpen()) return; } catch(e){}
  var t = ev.target, typing = t && (t.tagName === 'INPUT' && t.type !== 'range' || t.tagName === 'TEXTAREA' || t.isContentEditable);
  if (ev.key === 'Escape' && LB){ ev.preventDefault(); ev.stopPropagation(); lbClose(); return; }
  if (ev.key === 'Escape'){ ev.preventDefault(); ev.stopPropagation(); if (R.b) closeBook(); else close(); return; }
  if ((ev.ctrlKey || ev.metaKey) && (ev.key === 'k' || ev.key === 'K')){ ev.stopPropagation(); ev.preventDefault(); return; }
  if (ev.key === '/' && !typing){ ev.stopPropagation(); ev.preventDefault(); return; }
  if (!R.b || typing) return;
  if (t && t.type === 'range' && (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft')) { ev.stopPropagation(); ev.preventDefault(); }
  if (ev.key === 'ArrowRight' || ev.key === 'PageDown' || (ev.key === ' ' && !(t && t.tagName === 'BUTTON'))){ ev.preventDefault(); ev.stopPropagation(); next(); }
  else if (ev.key === 'ArrowLeft' || ev.key === 'PageUp'){ ev.preventDefault(); ev.stopPropagation(); prev(); }
  else if (ev.key === 'Home'){ ev.preventDefault(); flipTo(1); }
  else if (ev.key === 'End'){ ev.preventDefault(); flipTo(kMax() - 1); }
  else if (ev.key === 'Tab'){
    var f = Array.prototype.slice.call(L.el.querySelectorAll('button,input')).filter(function(b){ return b.offsetParent && !b.disabled && !b.closest('.bk-meas,.bk-leaf'); });
    if (!f.length) return; var i = f.indexOf(document.activeElement); ev.preventDefault(); f[(i + (ev.shiftKey ? -1 : 1) + f.length) % f.length].focus();
  }
}, true);

// ------------------------------------------------------------------ "Kaldığın yerden devam et" (manual button; position saved while reading)
var Cont = (function(){
  var KEY = 'ulv-continue', hero = document.querySelector('.hero-inner'), heroEl = document.querySelector('.hero');
  if (!hero) return null;
  var btn = document.createElement('a'); btn.className = 'tj-btn cont-btn'; btn.href = '#timeline'; btn.hidden = true;
  btn.innerHTML = '<span class="tj-ic" aria-hidden="true"><svg viewBox="0 0 24 24" width="15" height="15"><path d="M6 3h12v18l-6-4.5L6 21z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg></span><span class="cont-l"><span>Kaldığın yerden devam et</span><em class="cont-t"></em></span>';
  var tj = hero.querySelector('.tj-btn');
  var wrap = document.createElement('div'); wrap.className = 'tj-row';
  if (tj){ tj.parentNode.insertBefore(wrap, tj); wrap.appendChild(tj); wrap.appendChild(btn); } else hero.appendChild(btn);
  function get(){ var s = store(KEY); return s && EVO[s.o] != null ? s : null; }
  function refresh(){
    var s = get(); if (!s){ btn.hidden = true; return; }
    var e = EV[EVO[s.o]]; btn.hidden = false;
    btn.querySelector('.cont-t').textContent = (e.big || e.date) + ' · ' + e.title;
    btn.title = 'En son okuduğun yere git: ' + e.title;
  }
  var T = 0;
  function overlay(){ var c = document.body.classList; return c.contains('tc-open') || c.contains('lb-open') || c.contains('lib-open') || c.contains('sr-open'); }
  addEventListener('scroll', function(){
    clearTimeout(T); T = setTimeout(function(){
      var h = heroEl ? heroEl.offsetHeight : innerHeight;
      if (window.scrollY < h * 0.9 || overlay()) return;
      try { if (U().TimeJump && U().TimeJump.jumping()) return; } catch(e){}
      var o = null; try { o = U().focus ? U().focus() : null; } catch(e){}
      if (o == null) return;
      store(KEY, {o:o, y:Math.round(window.scrollY), t:Date.now()});
    }, 900);
  }, {passive:true});
  btn.addEventListener('click', function(ev){
    ev.preventDefault(); var s = get(); if (!s) return;
    var N = NAV(); if (!(N && N.card(s.o))) window.scrollTo({top:s.y, behavior:RM ? 'auto' : 'smooth'});
  });
  refresh();
  return {refresh:refresh, get:get};
})();

window.__ulvBooks = {
  open:open, close:close, isOpen:isOpen, openBook:function(id){ open(id); },
  list:function(){ return BOOKS.map(function(b){ return {id:b.id, title:b.title, key:b.key || null, events:bookEvents(b)}; }); },
  searchItems:function(){
    return BOOKS.map(function(b){
      var info = b.key ? INFO[b.key] : null;
      return {k:'book', id:b.id, label:b.enc ? 'Horaghfus Ansiklopedisi' : b.title + ' — hayat kitabı', sub:'Kütüphane · ' + (b.enc ? Object.keys(INFO).length + ' madde' : bookEvents(b) + ' kayıt'),
        keys:(b.enc ? ['Horaghfus Ansiklopedisi', 'Ansiklopedi', 'Kütüphane', 'Kitap'] : [b.title + ' kitabı'].concat((info && info.alias || []).map(function(a){ return a + ' kitabı'; }), ['Kitap', 'Kütüphane'])), body:'', boost:3};
    });
  },
  _state:function(){ return {open:isOpen(), book:R.b && R.b.id, k:R.k, kMax:R.b ? kMax() : 0, pages:R.pages ? R.pages.length : 0, mode:R.mode, pw:R.pw, ph:R.ph, ms:R.ms, flipping:!!R.flip, stable:R.stable, low:R.pages ? R.pages.filter(function(p, i){ return p.fill < 0.6 && !(R.pages[i + 1] && R.pages[i + 1].brk); }).length : 0, brks:R.pages ? R.pages.filter(function(p){ return p.brk; }).length : 0, anchors:R.anchors ? Object.keys(R.anchors).length : 0}; },
  _dbg:function(){ return {music:Mus.dbg(), rain:Sfx.rainState(), name:Mus.name()}; }, _next:next, _prev:prev, _flipTo:flipTo, _setP:function(t, p){ if (!R.flip) startFlip(t); setP(p); }, _end:function(){ endFlip(true); }, _face:function(i){ return face(i); }, Cont:Cont, Sfx:Sfx
};
})();
