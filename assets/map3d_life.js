// t200 — 3D harita: YAŞAYAN DÜNYA (2D haritadaki LIFE sisteminin 3D karşılığı). Ayrı modül; map3d.js yalnızca init/tick/probe çağırır.
// Kervanlar ve konvoylar yollarda (yol ağı, kavşaklarda devam), atlı yolcular, yayalar; deniz yollarında büyük gemiler (limana girip çıkar, kıyıdan geçmez),
// kıyı boyunca balıkçı tekneleri; açık denizde avlanan korsanlar (kovalar, saldırır, kaçar; refakatli konvoylar), nadir ejderha ve deniz yılanı (çağırma düğmesi yok).
// Gece fenerleri, dümen suyu, araba tozu, top ateşi; sesler map-audio motoru üzerinden (mesafe + yakınlaştırmaya göre).
// Performans: instanced mesh, görüş yarıçapı dışında çizim yok, küre modunda tick çağrılmaz.
import * as THREE from './vendor/three/three.module.min.js';
let X;
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sst = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;
const angD = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

// ------------------------------------------------------------ geometry helper (merged, vertex coloured, optional leg attribute)
class GB {
  constructor(){ this.p = []; this.n = []; this.c = []; this.l = []; }
  add(geo, m4, hex, leg = null){
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); g.applyMatrix4(m4); g.computeVertexNormals();
    const P = g.attributes.position.array, N = g.attributes.normal.array, col = new THREE.Color(hex);
    for (let i = 0; i < P.length; i++){ this.p.push(P[i]); this.n.push(N[i]); }
    for (let i = 0; i < P.length / 3; i++){ this.c.push(col.r, col.g, col.b); this.l.push(leg ? leg[0] : 0, leg ? leg[1] : 0); }
    return this;
  }
  geo(){ const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aLeg', new THREE.Float32BufferAttribute(this.l, 2)); g.computeBoundingSphere(); return g; }
}
const M4 = (x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));
const Box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const Cyl = (r0, r1, h, n = 8) => new THREE.CylinderGeometry(r0, r1, h, n);

// hull: half cylinder, tapered bow/stern (length 1 along x, bow at +x)
function hull(b, len, wid, dep, hex, sternFlat = .35){
  const g = new THREE.CylinderGeometry(.5, .5, 1, 16, 6, false, 0, Math.PI); g.rotateZ(Math.PI / 2); g.rotateX(Math.PI);
  const P = g.attributes.position; for (let i = 0; i < P.count; i++){ const x = P.getX(i), t = x * 2; const bow = t > 0 ? Math.pow(t, 2.2) * .92 : Math.pow(-t, 3) * (1 - sternFlat);
    P.setZ(i, P.getZ(i) * (1 - bow)); P.setY(i, P.getY(i) * (1 - Math.pow(Math.abs(t), 4) * .25) + (t > .6 ? (t - .6) * .12 : 0)); }
  b.add(g, M4(0, dep * .5, 0, 0, len, dep * 2, wid), hex);
}
function sail(b, x, y, w, h, hex, belly = .06, tri = false){
  const s = new THREE.PlaneGeometry(w, h, 4, 4), P = s.attributes.position;
  for (let i = 0; i < P.count; i++){ const u = P.getX(i) / w + .5, v = P.getY(i) / h + .5; P.setZ(i, Math.sin(v * Math.PI) * Math.sin(u * Math.PI) * belly);
    if (tri){ P.setX(i, (P.getX(i) + w * .5) * (1 - v * .9) - w * .5); } }
  b.add(s, M4(x, y, 0, Math.PI / 2), hex);
}
function shipGeo(kind){
  const b = new GB();
  if (kind === 'fish'){
    hull(b, 1, .34, .13, 0x7b5434, .5);
    b.add(Box(.8, .015, .22), M4(0, .135, 0), 0xa98258);
    b.add(Box(.2, .1, .18), M4(-.25, .18, 0), 0x8a6a48);
    b.add(Cyl(.008, .011, .62, 5).translate(0, .31, 0), M4(.08, .13, 0), 0x4a3420);
    sail(b, .13, .44, .42, .5, 0xe6d6b4, .04, true);
    b.add(Cyl(.004, .004, .5, 4), M4(.32, .2, 0, 0, 1, 1, 1, 0, 1.1), 0x5b4a3a);   // fishing pole / boom
    return b.geo();
  }
  const pir = kind === 'pirate', navy = kind === 'navy';
  const hc = pir ? 0x2e2620 : navy ? 0x3b3a44 : 0x6e4a2b, dc = pir ? 0x4a3d33 : 0x9c7a52, sc = pir ? 0x232325 : navy ? 0xf4f1ea : 0xefe3c8;
  hull(b, 1, .27, .1, hc);
  b.add(Box(.86, .016, .2), M4(0, .1, 0), dc);
  b.add(Box(.2, .09, .22), M4(-.36, .15, 0), hc);            // sterncastle
  b.add(Box(.12, .05, .18), M4(.33, .13, 0), hc);            // forecastle
  b.add(Box(.9, .02, .012), M4(0, .1, .118), navy ? 0xd8c070 : pir ? 0x6a1a14 : 0x3c2a1a);   // gunwale stripe
  b.add(Box(.9, .02, .012), M4(0, .1, -.118), navy ? 0xd8c070 : pir ? 0x6a1a14 : 0x3c2a1a);
  const masts = [[-.14, .66], [.14, .56], [.36, .3]];
  for (const [x, h] of masts){
    b.add(Cyl(.007, .011, h, 5).translate(0, h / 2, 0), M4(x, .1, 0), 0x3e2c1c);
    if (x < .3){ sail(b, x + .012, .1 + h * .58, .22, h * .36, sc, .05); sail(b, x + .012, .1 + h * .86, .17, h * .2, sc, .04);
      b.add(Box(.004, .004, .24), M4(x, .1 + h * .78, 0), 0x3e2c1c); }
    else b.add(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(.18, -.22, 0), new THREE.Vector3(0, -.22, 0)]), M4(x, .1 + h, 0), sc);
  }
  b.add(Cyl(.004, .004, .3, 4), M4(.5, .16, 0, 0, 1, 1, 1, 0, -1.2), 0x3e2c1c);   // bowsprit
  // pennant on the main mast
  b.add(Box(.09, .03, .003), M4(-.1, .1 + .66 + .02, 0), pir ? 0xb01810 : navy ? 0x2b55a8 : [0xb33a2a, 0x2f6d3a, 0x2a4f8a][(Math.random() * 3) | 0]);
  if (navy) sail(b, -.128, .1 + .66 * .58, .02, .66 * .36 * .3, 0x2b55a8, 0);
  return b.geo();
}
// horse (+ optional wagon / rider), model units: metres-ish; legs swing (aLeg = [phase, hipY])
function horse(b, x, z, hex){
  b.add(Box(1.9, .75, .55), M4(x, 1.2, z), hex);
  b.add(Box(.7, .35, .3), M4(x + 1.05, 1.55, z, 0, 1, 1, 1, 0, .9), hex);
  b.add(Box(.55, .28, .26), M4(x + 1.45, 1.78, z, 0, 1, 1, 1, 0, -.35), hex);
  b.add(Box(.5, .1, .1), M4(x - 1.05, 1.15, z, 0, 1, 1, 1, 0, -1.0), 0x2a1c12);
  const L = [[.7, .18, 0], [.7, -.18, Math.PI], [-.7, .18, Math.PI], [-.7, -.18, 0]];
  for (const [lx, lz, ph] of L) b.add(Cyl(.08, .06, .95, 5), M4(x + lx, .5, z + lz), 0x3a2a1e, [ph + .01, .95]);
}
function cartGeo(kind){
  const b = new GB();
  const hc = [0x6b4a30, 0x4a3426, 0x8a6a4a][kind === 'ox' ? 2 : kind === 'merch' ? 1 : 0];
  if (kind === 'rider' || kind === 'army'){
    horse(b, 0, 0, kind === 'army' ? 0x2b2622 : 0x6e4e34);
    b.add(Box(.32, .62, .36), M4(-.05, 1.95, 0), kind === 'army' ? 0x8a8f99 : 0x5a3a2a);   // rider
    b.add(new THREE.SphereGeometry(.15, 6, 4), M4(-.05, 2.42, 0), kind === 'army' ? 0x9aa0aa : 0xd9b48c);
    if (kind === 'army'){ b.add(Cyl(.025, .025, 2.0, 4), M4(-.25, 2.6, .2), 0x3a2a1e); b.add(Box(.6, .45, .02), M4(.06, 3.3, .2), 0xa8221a); }
    return {geo: b.geo(), len: 3.2};
  }
  if (kind === 'walk'){
    b.add(Box(.32, .7, .3), M4(0, 1.15, 0), 0x6a5038); b.add(new THREE.SphereGeometry(.16, 6, 4), M4(0, 1.68, 0), 0xd9b48c);
    b.add(Cyl(.07, .06, .8, 4), M4(0, .4, .09), 0x3a2e24, [0, .8]); b.add(Cyl(.07, .06, .8, 4), M4(0, .4, -.09), 0x3a2e24, [Math.PI, .8]);
    b.add(Box(.35, .45, .32), M4(-.25, 1.25, 0), 0x7a6040);   // pack
    return {geo: b.geo(), len: 1.2};
  }
  const ox = kind === 'ox';
  if (ox){ for (const z of [.4, -.4]){ b.add(Box(1.7, .8, .6), M4(1.3, 1.0, z), 0x8a7a66); b.add(Box(.5, .45, .4), M4(2.3, 1.05, z), 0x7a6a56);
      for (const [lx, lz, ph] of [[.6, .18, 0], [.6, -.18, Math.PI], [-.6, .18, Math.PI], [-.6, -.18, 0]]) b.add(Cyl(.1, .08, .7, 5), M4(1.3 + lx, .35, z + lz), 0x4a3e30, [ph, .7]); } }
  else { horse(b, 1.55, .38, 0x5e3f2a); horse(b, 1.55, -.38, 0x7a5636); }
  // wagon
  const wl = kind === 'merch' ? 3.4 : 2.8;
  b.add(Box(wl, .35, 1.4), M4(-wl / 2 + .2, 1.0, 0), hc);
  for (const [wx, wz] of [[-.2, .72], [-.2, -.72], [-wl + .5, .72], [-wl + .5, -.72]]) b.add(Cyl(.48, .48, .1, 10).rotateX(Math.PI / 2), M4(wx, .5, wz), 0x2c2018);
  b.add(Box(1.2, .06, .06), M4(.7, .95, .3), 0x4a3426); b.add(Box(1.2, .06, .06), M4(.7, .95, -.3), 0x4a3426);
  if (kind !== 'ox'){ const cv = new THREE.CylinderGeometry(.75, .75, wl - .3, 10, 1, true, -Math.PI / 2, Math.PI).rotateZ(Math.PI / 2);
    b.add(cv, M4(-wl / 2 + .2, 1.18, 0), kind === 'merch' ? 0xc9a24a : 0xe9e0cc); }
  else { b.add(Box(1.6, .5, 1.1), M4(-1.1, 1.4, 0), 0xb08a50); }
  b.add(Box(.3, .55, .3), M4(.15, 1.55, 0), 0x5a3a2a); b.add(new THREE.SphereGeometry(.14, 6, 4), M4(.15, 1.95, 0), 0xd9b48c);   // driver
  return {geo: b.geo(), len: wl + (ox ? 2.6 : 2.6)};
}
function animMat(){
  const m = new THREE.MeshLambertMaterial({vertexColors: true});
  m.onBeforeCompile = (sh) => { sh.uniforms.time = X.U.time;
    sh.vertexShader = 'uniform float time; attribute vec2 aLeg; attribute vec2 iAnim;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n if (aLeg.y > 0.0){ float sw = sin(time * 9.0 + iAnim.x + aLeg.x) * .45 * iAnim.y; transformed.x += sw * (aLeg.y - position.y); }'); };
  return m;
}

// ------------------------------------------------------------ particles (immediate mode: rebuilt each frame from the live lists)
class PSys {
  constructor(max, opt){
    this.max = max; this.n = 0; const g = new THREE.InstancedBufferGeometry(); const q = new THREE.PlaneGeometry(1, 1);
    g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
    this.pos = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3); this.siz = new THREE.InstancedBufferAttribute(new Float32Array(max), 1); this.col = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    for (const a of [this.pos, this.siz, this.col]) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', this.pos); g.setAttribute('iSize', this.siz); g.setAttribute('iCol', this.col); g.instanceCount = 0;
    const hz = !!opt.horizontal, add = !!opt.additive;
    this.mat = new THREE.ShaderMaterial({transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: {fogCol: X.U.fogCol, fogK: X.U.fogK, soft: {value: opt.soft || 1.6}},
      vertexShader: `uniform float fogK; attribute vec3 iPos; attribute float iSize; attribute vec4 iCol; varying vec4 vC; varying vec2 vU; varying float vF;
        void main(){ vU = uv; vC = iCol; ${hz ? 'vec4 mv = viewMatrix * vec4(iPos + vec3(position.x, 0.0, -position.y) * iSize, 1.0);' : 'vec4 mv = viewMatrix * vec4(iPos, 1.0); mv.xy += position.xy * iSize;'}
          gl_Position = projectionMatrix * mv; float d = -mv.z; vF = 1.0 - exp(-fogK * fogK * d * d); }`,
      fragmentShader: `uniform vec3 fogCol; uniform float soft; varying vec4 vC; varying vec2 vU; varying float vF;
        void main(){ float r = length(vU - .5) * 2.0; if (r > 1.0) discard; float a = pow(1.0 - r, soft) * vC.a;
          ${add ? 'gl_FragColor = vec4(vC.rgb * a * (1.0 - vF), 1.0);' : 'gl_FragColor = vec4(mix(vC.rgb, fogCol, vF), a);'} }`});
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = opt.ro || 7; this.g = g; X.scene.add(this.mesh);
  }
  push(x, y, z, s, r, g, b, a){ if (this.n >= this.max) return; const i = this.n++; this.pos.array[i * 3] = x; this.pos.array[i * 3 + 1] = y; this.pos.array[i * 3 + 2] = z; this.siz.array[i] = s;
    this.col.array[i * 4] = r; this.col.array[i * 4 + 1] = g; this.col.array[i * 4 + 2] = b; this.col.array[i * 4 + 3] = a; }
  flush(){ const n = this.n; this.g.instanceCount = n; this.mesh.visible = n > 0;
    if (n){ for (const [a, k] of [[this.pos, 3], [this.siz, 1], [this.col, 4]]){ a.clearUpdateRanges(); a.addUpdateRange(0, n * k); a.needsUpdate = true; } }
    this.n = 0; }
}

// ------------------------------------------------------------ world helpers
const Hm = (x, z) => X.yMesh(x, z);
const wet = (x, z) => Hm(x, z) < -.008;
function clearAt(x, z, r){ if (!wet(x, z)) return false; for (let a = 0; a < 8; a++){ const q = a * Math.PI / 4; if (!wet(x + Math.cos(q) * r, z + Math.sin(q) * r)) return false; } return true; }
function groundY(x, z){ let h = Math.max(0, Hm(x, z)); h = Math.max(h, Hm(x + .06, z), Hm(x - .06, z), Hm(x, z + .06), Hm(x, z - .06)); return h + .006; }

// ------------------------------------------------------------ sea grid (3 km) + A* lanes between harbours
const SG = {x0: -72, z0: -92, c: 3, n: 768, w: null, cd: null};
function seaGrid(){
  const n = SG.n, w = new Uint8Array(n * n), cd = new Uint8Array(n * n).fill(255);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++){ const x = SG.x0 + (i + .5) * SG.c, z = SG.z0 + (j + .5) * SG.c;
    w[j * n + i] = (wet(x, z) && wet(x + 1.2, z) && wet(x - 1.2, z) && wet(x, z + 1.2) && wet(x, z - 1.2)) ? 1 : 0; }
  const Q = new Int32Array(n * n); let qh = 0, qt = 0;
  for (let k = 0; k < n * n; k++) if (!w[k]){ cd[k] = 0; Q[qt++] = k; }
  while (qh < qt){ const k = Q[qh++], i = k % n, j = (k / n) | 0, d = cd[k] + 1; if (d > 30) continue;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]){ const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue; const kk = jj * n + ii; if (cd[kk] > d){ cd[kk] = d; Q[qt++] = kk; } } }
  SG.w = w; SG.cd = cd;
}
const sgK = (x, z) => { const i = Math.floor((x - SG.x0) / SG.c), j = Math.floor((z - SG.z0) / SG.c); return (i < 0 || j < 0 || i >= SG.n || j >= SG.n) ? -1 : j * SG.n + i; };
const sgCD = (x, z) => { const k = sgK(x, z); return k < 0 ? 30 : SG.cd[k]; };
function astar(k0, k1){
  const n = SG.n, g = new Float32Array(n * n).fill(1e9), from = new Int32Array(n * n).fill(-1), heap = [], i1 = k1 % n, j1 = (k1 / n) | 0;
  const h = (k) => Math.hypot(k % n - i1, ((k / n) | 0) - j1);
  const push = (k, f) => { heap.push([f, k]); let c = heap.length - 1; while (c > 0){ const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length){ heap[0] = last; let c = 0; for (;;){ const l = c * 2 + 1, r = l + 1; let m = c; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m; } } return top; };
  g[k0] = 0; push(k0, h(k0)); let it = 0;
  while (heap.length && it++ < 1500000){
    const [, k] = pop(); if (k === k1) break; const i = k % n, j = (k / n) | 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++){ if (!di && !dj) continue; const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
      const kk = jj * n + ii; if (!SG.w[kk]) continue; if (di && dj && (!SG.w[j * n + ii] || !SG.w[jj * n + i])) continue;
      const cdv = SG.cd[kk], cost = (di && dj ? 1.4142 : 1) * (1 + 7 * Math.max(0, 1 - cdv / 6)); const ng = g[k] + cost;
      if (ng < g[kk]){ g[kk] = ng; from[kk] = k; push(kk, ng + h(kk)); } }
  }
  if (from[k1] < 0) return null;
  const out = []; for (let k = k1; k >= 0 && k !== k0; k = from[k]) out.push(k); out.push(k0); out.reverse();
  return out.map((k) => [SG.x0 + (k % n + .5) * SG.c, SG.z0 + (((k / n) | 0) + .5) * SG.c]);
}
// harbour: nearest water point (0.25 km steps), then a fine BFS (0.5 km) out to open water (>= 6 km offshore)
function harbourOut(px, pz){
  let best = null;
  for (let r = 0; r <= 40 && !best; r += r < 10 ? .25 : .6) for (let a = 0; a < Math.max(1, Math.min(r * 12, 160)); a++){ const q = a / Math.max(1, Math.min(r * 12, 160)) * TAU, x = px + Math.cos(q) * r, z = pz + Math.sin(q) * r; if (clearAt(x, z, .12)){ best = [x, z]; break; } }
  if (!best) return null;
  const S = .5, N = 160, ox = best[0] - N * S / 2, oz = best[1] - N * S / 2, prev = new Int32Array(N * N).fill(-2), Q = [];
  const k0 = (N / 2) * N + N / 2; prev[k0] = -1; Q.push(k0); let goal = -1;
  for (let qh = 0; qh < Q.length; qh++){ const k = Q[qh], i = k % N, j = (k / N) | 0, x = ox + i * S, z = oz + j * S;
    const ck = sgK(x, z); if (ck >= 0 && SG.w[ck] && SG.cd[ck] >= 2){ goal = k; break; }
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]){ const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue; const kk = jj * N + ii; if (prev[kk] !== -2) continue;
      if (!clearAt(ox + ii * S, oz + jj * S, .15)) { prev[kk] = -3; continue; } prev[kk] = k; Q.push(kk); } }
  if (goal < 0) return null;
  const path = []; for (let k = goal; k >= 0; k = prev[k]) path.push([ox + (k % N) * S, oz + ((k / N) | 0) * S]); path.reverse(); path[0] = best;
  return path;
}
function segWater(a, b, r){ const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / .3)); for (let i = 0; i <= n; i++){ const t = i / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; if (r ? !clearAt(x, z, r) : !wet(x, z)) return false; } return true; }
function simplify(P){   // string pulling with water line-of-sight (looser clearance near the harbour ends)
  const out = [P[0]]; let i = 0;
  while (i < P.length - 1){ let j = Math.min(P.length - 1, i + 60); for (; j > i + 1; j--){ const nearEnd = i < 25 || j > P.length - 25; if (segWater(P[i], P[j], nearEnd ? .1 : .5)) break; } out.push(P[j]); i = j; }
  return out;
}
function chaikin(P, it = 3){
  for (let k = 0; k < it; k++){ const Q = [P[0]]; for (let i = 0; i < P.length - 1; i++){ const a = P[i], b = P[i + 1]; const q = [a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], r = [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75];
      Q.push(wet(q[0], q[1]) ? q : a, wet(r[0], r[1]) ? r : b); } Q.push(P[P.length - 1]); P = Q; }
  return P;
}
function densify(P, step = .6){ const out = [P[0]]; for (let i = 1; i < P.length; i++){ const a = P[i - 1], b = P[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / step)); for (let k = 1; k <= n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } return out; }
function polyline(P){ const L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); return {p: P, L, tot: L[L.length - 1]}; }
function at(pl, s, out){ const L = pl.L, P = pl.p; s = clamp(s, 0, pl.tot); let lo = 0, hi = L.length - 1; while (hi - lo > 1){ const m = (lo + hi) >> 1; if (L[m] <= s) lo = m; else hi = m; }
  const a = P[lo], b = P[hi], t = (s - L[lo]) / Math.max(1e-6, L[hi] - L[lo]); out.x = a[0] + (b[0] - a[0]) * t; out.z = a[1] + (b[1] - a[1]) * t; out.a = Math.atan2(b[1] - a[1], b[0] - a[0]); return out; }

// ------------------------------------------------------------ state
const LANES = [], NODES = [], SHIPS = [], FISH = [], PIR = [], CARS = [], EDGES = [], NADJ = new Map(), FX = {foam: [], puff: [], glow: []};
let PS = null, IM = {}, T = 0, ready = false, readyLanes = false, nextPirScan = 0;
const PROBE = {ship: 0, car: 0}; const DIAG = {};
const V = {x: 0, z: 0, d: 1000, R: 0, fp: false};
const BEAST = {dragon: null, serpent: null, nextD: rnd(200, 360), nextS: rnd(260, 480)};

function nodeAt(x, z, harbour){ for (const n of NODES) if (Math.hypot(n.x - x, n.z - z) < 4){ if (harbour) n.h = true; return n; } const n = {x, z, h: !!harbour, lanes: [], id: NODES.length}; NODES.push(n); return n; }
function bfsWater(a, b){   // 0.25 km BFS between two water points (repairs short dry stretches of a lane)
  const S = .25, pad = 6, x0 = Math.min(a[0], b[0]) - pad, z0 = Math.min(a[1], b[1]) - pad, W = Math.ceil((Math.abs(a[0] - b[0]) + pad * 2) / S) + 1, Hh = Math.ceil((Math.abs(a[1] - b[1]) + pad * 2) / S) + 1;
  if (W * Hh > 400000) return null;
  const id = (p) => Math.round((p[1] - z0) / S) * W + Math.round((p[0] - x0) / S), k0 = id(a), k1 = id(b), prev = new Int32Array(W * Hh).fill(-2), Q = [k0]; prev[k0] = -1;
  for (let qh = 0; qh < Q.length; qh++){ const k = Q[qh]; if (k === k1) break; const i = k % W, j = (k / W) | 0;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]){ const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= W || jj >= Hh) continue; const kk = jj * W + ii; if (prev[kk] !== -2) continue;
      if (kk !== k1 && !clearAt(x0 + ii * S, z0 + jj * S, .1)){ prev[kk] = -3; continue; } prev[kk] = k; Q.push(kk); } }
  if (prev[k1] < 0) return null; const out = []; for (let k = k1; k >= 0; k = prev[k]) out.push([x0 + (k % W) * S, z0 + ((k / W) | 0) * S]); out.reverse(); out[0] = a; out[out.length - 1] = b; return out;
}
function repair(P){
  P = densify(P, .25); const ok = P.map((p) => wet(p[0], p[1]));
  let i0 = 0; while (i0 < P.length && !ok[i0]) i0++; let i1 = P.length - 1; while (i1 > i0 && !ok[i1]) i1--;
  if (i1 - i0 < 8) return null; DIAG.trim = (DIAG.trim || 0) + i0 + (P.length - 1 - i1);
  const out = []; let i = i0;
  while (i <= i1){ if (ok[i]){ out.push(P[i]); i++; continue; } let j = i; while (j <= i1 && !ok[j]) j++; const fix = bfsWater(P[i - 1], P[j]); if (!fix) return null; for (const q of fix.slice(1, -1)) out.push(q); DIAG.fix = (DIAG.fix || 0) + 1; i = j; }
  return out;
}
function addLane(P, harA, harB, name){
  P = repair(P); if (!P){ (DIAG.drop = DIAG.drop || []).push(name); return; }
  const pl = polyline(densify(P, .5)); if (pl.tot < 10) return; const a = nodeAt(P[0][0], P[0][1], harA), b = nodeAt(P[P.length - 1][0], P[P.length - 1][1], harB);
  const ln = {...pl, a, b, name, id: LANES.length}; LANES.push(ln); a.lanes.push(ln); b.lanes.push(ln);
}

function buildRoads(){
  const D = X.D, snap = (p) => Math.round(p[0] / .5) + ',' + Math.round(p[1] / .5);
  for (const r of D.roads){
    if (r.t === 'sea' || !r.p || r.p.length < 2) continue;
    const pl = polyline(r.p); if (pl.tot < .3) continue;
    const nm = (r.a || '') + '|' + (r.b || '');
    let w = r.t === 'trade' ? 2.4 : r.t === 'road' ? 2 : r.t === 'path' ? 1.3 : .45;
    if (/Halldor/.test(nm) && /Balahnur/.test(nm)) w *= .3;   // Halldor–Balahnur: lighter traffic
    const e = {...pl, t: r.t, w, ka: snap(r.p[0]), kb: snap(r.p[r.p.length - 1]), n: 0, id: EDGES.length};
    EDGES.push(e); for (const k of [e.ka, e.kb]){ if (!NADJ.has(k)) NADJ.set(k, []); NADJ.get(k).push(e); }
  }
}
function pickEdge(){ let sum = 0; for (const e of EDGES) sum += e.w * Math.sqrt(e.tot); let r = Math.random() * sum; for (const e of EDGES){ r -= e.w * Math.sqrt(e.tot); if (r <= 0) return e; } return EDGES[0]; }
const KIND_SPEED = {wagon: .045, merch: .04, ox: .028, rider: .085, army: .03, walk: .014};
function newCar(){
  const e = pickEdge(); const r = Math.random();
  let kind = r < .2 ? 'rider' : r < .5 ? 'wagon' : r < .7 ? 'merch' : r < .84 ? 'ox' : 'walk';
  if (e.t === 'track' && kind !== 'walk' && Math.random() < .5) kind = Math.random() < .5 ? 'walk' : 'ox';
  const armies = CARS.filter((c) => c.kind === 'army').length;
  if ((e.t === 'trade' || e.t === 'path') && armies < 2 && Math.random() < .03) kind = 'army';
  const n = kind === 'army' ? 8 + ((Math.random() * 8) | 0) : (kind === 'wagon' || kind === 'merch') && Math.random() < .35 ? 2 + ((Math.random() * 3) | 0) : kind === 'walk' && Math.random() < .3 ? 2 : 1;
  const c = {kind, n, e, rev: Math.random() < .5, s: rnd(0, e.tot), v: KIND_SPEED[kind] * rnd(.85, 1.15), ph: rnd(0, 9), trail: [], hops: 0, wait: 0, yaw: 0, x: 0, z: 0, tint: rnd(.82, 1.08), lamp: Math.random() < .8};
  e.n++; prefill(c); return c;
}
function prefill(c){ c.trail = []; for (let k = 0; k < 150; k++){ const d = c.s - k * .03; if (d < 0) break; at(c.e, c.rev ? c.e.tot - d : d, _p); c.trail.push([_p.x, _p.z, c.rev ? _p.a + Math.PI : _p.a]); } }
const _p = {x: 0, z: 0, a: 0};
function stepCar(c, dt){
  if (c.wait > 0){ c.wait -= dt; return; }
  c.s += c.v * dt;
  if (c.s >= c.e.tot){ const endK = c.rev ? c.e.ka : c.e.kb, opts = (NADJ.get(endK) || []).filter((e) => e !== c.e);
    c.hops++;
    if (!opts.length || c.hops > 7 || Math.random() < .12){ // turn back after a rest at the town / dead end
      c.rev = !c.rev; c.s = 0; c.wait = rnd(4, 14); c.hops = 0; }
    else { let sum = 0; for (const e of opts) sum += e.w; let r = Math.random() * sum, ne = opts[0]; for (const e of opts){ r -= e.w; if (r <= 0){ ne = e; break; } }
      c.e.n--; ne.n++; c.e = ne; c.rev = ne.kb === endK; c.s = 0; }
  }
  at(c.e, c.rev ? c.e.tot - c.s : c.s, _p); const yaw = c.rev ? _p.a + Math.PI : _p.a;
  c.x = _p.x; c.z = _p.z; c.yaw += angD(c.yaw, yaw) * Math.min(1, dt * 4);
  const tr = c.trail; if (!tr.length || Math.hypot(tr[0][0] - c.x, tr[0][1] - c.z) > .03){ tr.unshift([c.x, c.z, c.yaw]); if (tr.length > 160) tr.pop(); }
}
function trailAt(c, dist){ const tr = c.trail; let acc = 0; for (let i = 1; i < tr.length; i++){ const d = Math.hypot(tr[i][0] - tr[i - 1][0], tr[i][1] - tr[i - 1][1]); if (acc + d >= dist){ const t = (dist - acc) / d; return [tr[i - 1][0] + (tr[i][0] - tr[i - 1][0]) * t, tr[i - 1][1] + (tr[i][1] - tr[i - 1][1]) * t, tr[i][2]]; } acc += d; } return null; }

// ------------------------------------------------------------ ships
function shipOnLane(s, ln, fromNode){ s.ln = ln; s.rev = ln.b === fromNode; s.s = 0; s.state = 'sail'; s.off = rnd(-1.2, 1.2) * (s.kind === 'navy' ? 1 : 1); }
function newShip(kind, ln, s0){ const s = {kind, ln, rev: Math.random() < .5, s: s0 != null ? s0 : rnd(0, ln.tot), v: rnd(.38, .55), off: rnd(-1.2, 1.2), x: 0, z: 0, yaw: 0, state: 'sail', t: 0, ph: rnd(0, 9), len: kind === 'fish' ? .16 : rnd(.4, .5), foamT: 0, smoke: 0, sink: 0, escort: null, lead: null, vis: false, alive: true}; return s; }
function laneEnd(s){ return s.rev ? s.ln.a : s.ln.b; }
function stepShip(s, dt){
  if (s.sink > 0){ s.sink += dt; if (s.sink > 16){ respawnShip(s); } return; }
  if (s.state === 'fight'){ s.t -= dt; return; }
  if (s.lead){ // escort: hold station behind/beside the merchant
    const L = s.lead; if (!L.alive || L.sink){ s.lead = null; } else { s.ln = L.ln; s.rev = L.rev; s.state = L.state; s.s = Math.max(0, L.s - 1.1); s.off = L.off > 0 ? L.off - 1.0 : L.off + 1.0; if (L.state === 'dock') s.s = Math.max(0, L.s - .9); } }
  if (s.state === 'dock'){ s.t -= dt; if (s.t <= 0 && !s.lead){ const nd = laneEnd(s), opts = nd.lanes; const ln = opts[(Math.random() * opts.length) | 0]; shipOnLane(s, ln, nd); s.v = rnd(.38, .55); if (s.escort) shipOnLane(s.escort, ln, nd); } }
  else if (!s.lead){
    const slow = sst(0, 6, s.ln.tot - s.s) * .8 + .2;    // slow down entering the harbour
    s.s += s.v * dt * (s.s < 4 ? .4 + .6 * s.s / 4 : slow);
    if (s.s >= s.ln.tot - .1){ const nd = laneEnd(s);
      if (nd.h || nd.lanes.length < 2){ s.state = 'dock'; s.t = rnd(18, 50); s.s = s.ln.tot - .1 - rnd(0, .8); }
      else { const opts = nd.lanes.filter((l) => l !== s.ln); shipOnLane(s, opts[(Math.random() * opts.length) | 0] || s.ln, nd); } }
  }
  at(s.ln, s.rev ? s.ln.tot - s.s : s.s, _p); let yaw = s.rev ? _p.a + Math.PI : _p.a;
  // lateral offset (only out in open water; fades to zero near the lane ends so harbour channels are followed exactly)
  const endF = Math.min(1, s.s / 8, (s.ln.tot - s.s) / 8);
  let off = s.off * endF, nx = -Math.sin(yaw), nz = Math.cos(yaw);
  if (off && !wet(_p.x + nx * off * 1.4, _p.z + nz * off * 1.4)) off = 0;
  s.offC = (s.offC || 0) + (off - (s.offC || 0)) * Math.min(1, dt * .5);
  const nxp = _p.x + nx * s.offC, nzp = _p.z + nz * s.offC;
  if (s.state !== 'dock'){ const dyaw = Math.atan2(nzp - s.z, nxp - s.x); if (Math.hypot(nxp - s.x, nzp - s.z) > 1e-4 && s.x) yaw = dyaw; }
  s.x = nxp; s.z = nzp; s.yaw += angD(s.yaw, yaw) * Math.min(1, dt * 1.5);
}
function respawnShip(s){
  // reappear docked at a harbour that is not in view
  const hs = NODES.filter((n) => n.h && Math.hypot(n.x - V.x, n.z - V.z) > V.R + 20); const nd = hs.length ? hs[(Math.random() * hs.length) | 0] : NODES[0];
  if (!nd || !nd.lanes.length){ s.alive = false; return; }
  const ln = nd.lanes[(Math.random() * nd.lanes.length) | 0]; shipOnLane(s, ln, nd); s.sink = 0; s.state = 'dock'; s.t = rnd(10, 30); s.smoke = 0;
  if (s.kind === 'pirate'){ s.state = 'roam'; const p = openSeaPt(nd.x, nd.z, 200); if (p){ s.x = p[0]; s.z = p[1]; } s.cool = 60; }
}
function openSeaPt(cx, cz, R){ for (let i = 0; i < 60; i++){ const a = rnd(0, TAU), r = rnd(R * .2, R), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; if (sgCD(x, z) >= 3 && clearAt(x, z, 2)) return [x, z]; } return null; }
// free steering on the open sea (pirates, escorts in a fight): turn away from land ahead
function steer(s, tx, tz, v, dt){
  let a = Math.atan2(tz - s.z, tx - s.x);
  for (let k = 0; k < 7; k++){ const look = 2.5, qa = a + (k ? (k % 2 ? 1 : -1) * Math.ceil(k / 2) * .45 : 0); if (wet(s.x + Math.cos(qa) * look, s.z + Math.sin(qa) * look) && wet(s.x + Math.cos(qa) * .8, s.z + Math.sin(qa) * .8)){ a = qa; break; } if (k === 6) v *= .2; }
  s.yaw += angD(s.yaw, a) * Math.min(1, dt * 1.2);
  const nx = s.x + Math.cos(s.yaw) * v * dt, nz = s.z + Math.sin(s.yaw) * v * dt; if (wet(nx, nz)){ s.x = nx; s.z = nz; }
}
function pirSfx(name, x, z, g){ const A = X.sndA && X.sndA(); if (!A || !A.sfx) return; const dist = Math.hypot(x - V.x, z - V.z), zoom = 1 - sst(40, 260, V.d), prox = 1 - sst(V.d * .4 + 2, V.d * 1.6 + 8, dist);
  const vv = g * zoom * prox; if (vv < .03) return; const sp = new THREE.Vector3(x, .1, z).project(X.camera); A.sfx(name, vv, clamp(sp.x, -1, 1) * .8); }
function stepPirate(p, dt){
  if (p.sink > 0){ p.sink += dt; if (p.sink > 16){ p.sink = 0; respawnShip(p); } return; }
  p.cool = Math.max(0, (p.cool || 0) - dt);
  if (p.state === 'roam'){
    if (!p.wp || Math.hypot(p.wp[0] - p.x, p.wp[1] - p.z) < 3){ let w = null; if (p.hl){ at(p.hl, p.hl.tot * rnd(.15, .85), _p); w = openSeaPt(_p.x, _p.z, 14); } p.wp = w || openSeaPt(p.hx, p.hz, 60) || [p.hx, p.hz]; }
    steer(p, p.wp[0], p.wp[1], .42, dt);
    if (T > p.scan && !p.cool){ p.scan = T + 3; let best = null, bd = 45;
      for (const s of SHIPS){ if (s.kind !== 'merch' || s.state !== 'sail' || s.sink || s.hunted) continue; const d = Math.hypot(s.x - p.x, s.z - p.z); if (d > bd) continue;
        if (sgCD(s.x, s.z) < 2 || Math.min(s.s, s.ln.tot - s.s) < 15) continue; if (s.escort && Math.random() < .8) continue; best = s; bd = d; }
      if (best){ p.state = 'chase'; p.vic = best; best.hunted = p; p.t = 100; } }
  } else if (p.state === 'chase'){
    const v = p.vic; p.t -= dt;
    if (!v || v.sink || v.state !== 'sail' || p.t < 0 || Math.min(v.s, v.ln.tot - v.s) < 8){ if (v) v.hunted = null; p.state = 'roam'; p.cool = 40; p.vic = null; return; }
    const lead = 1.5; steer(p, v.x + Math.cos(v.yaw) * lead, v.z + Math.sin(v.yaw) * lead, .78, dt); v.v = Math.min(.62, v.v + dt * .02);   // the merchant tries to outrun
    if (Math.hypot(v.x - p.x, v.z - p.z) < .75){ p.state = 'fight'; p.t = rnd(10, 18); v.state = 'fight'; v.t = 1e9; p.shot = 0; if (v.escort){ v.escort.lead = null; v.escort.state = 'help'; v.escort.tgt = p; } }
  } else if (p.state === 'fight'){
    const v = p.vic; p.t -= dt;
    const esc = v && v.escort && v.escort.state === 'help' ? v.escort : null;
    if (esc) steer(esc, p.x, p.z, .7, dt);
    if (T > p.shot){ p.shot = T + rnd(.45, 1.4); const from = Math.random() < (esc ? .45 : .6) ? p : (Math.random() < .5 && esc ? esc : v); const to = from === p ? (esc && Math.random() < .5 ? esc : v) : p;
      cannon(from, to); pirSfx('cannon', from.x, from.z, .75); if (Math.hypot(v.x - p.x, v.z - p.z) < .5 && Math.random() < .35) pirSfx('clash', p.x, p.z, .55); }
    if (p.t <= 0){
      const r = Math.random(); v.hunted = null;
      if (esc){ esc.state = 'sail'; esc.lead = v; esc.tgt = null; }
      if (esc ? r < .3 : r < .2){ p.sink = .01; v.state = 'sail'; v.smoke = 25; }                         // pirate sunk / repelled for good
      else if (!esc && r < .45){ v.sink = .01; p.state = 'flee'; p.t = 30; p.cool = 90; }                  // merchant lost
      else { v.state = 'sail'; v.smoke = 30; p.state = 'flee'; p.t = 35; p.cool = 70; }                    // merchant escapes, pirate withdraws
      p.vic = null;
    }
  } else if (p.state === 'flee'){
    p.t -= dt; const away = p.wp && p.t > 0 ? p.wp : (p.wp = openSeaPt(p.x, p.z, 60) || [p.hx, p.hz]); steer(p, away[0], away[1], .7, dt); if (p.t <= 0){ p.state = 'roam'; p.wp = null; }
  }
}
function cannon(a, b){
  const ang = Math.atan2(b.z - a.z, b.x - a.x), sx = a.x + Math.cos(ang) * .06, sz = a.z + Math.sin(ang) * .06;
  FX.glow.push({x: sx, y: .08, z: sz, s: .16, age: 0, life: .18, r: 1, g: .6, b: .2});
  FX.puff.push({x: sx, y: .09, z: sz, vx: Math.cos(ang) * .03, vy: .012, vz: Math.sin(ang) * .03, s0: .06, s1: .32, age: 0, life: rnd(3, 5), r: .82, g: .8, b: .78, a: .55});
  const hit = Math.random() < .55, tx = b.x + (hit ? 0 : rnd(-.3, .3)), tz = b.z + (hit ? 0 : rnd(-.3, .3));
  setTimeout(() => { if (hit) FX.glow.push({x: tx, y: .07, z: tz, s: .1, age: 0, life: .25, r: 1, g: .45, b: .15}); else FX.puff.push({x: tx, y: .02, z: tz, vx: 0, vy: .03, vz: 0, s0: .03, s1: .14, age: 0, life: 1.1, r: .92, g: .96, b: 1, a: .7}); }, 350);
}

// ------------------------------------------------------------ fishing boats (coastal, around their home village)
function buildFish(){
  const homes = X.D.places.filter((p) => /village|city|capital|district/.test(p.kind));
  for (const p of homes){
    const spots = []; for (let i = 0; i < 40 && spots.length < 6; i++){ const a = rnd(0, TAU), r = rnd(1.5, 9), x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (clearAt(x, z, .35) && !clearAt(x, z, 4)) spots.push([x, z]); }
    if (spots.length < 2) continue;
    const n = p.kind === 'capital' ? 9 : p.kind === 'city' ? 5 : 3;
    for (let k = 0; k < n; k++){ const sp = spots[(Math.random() * spots.length) | 0]; FISH.push({kind: 'fish', x: sp[0], z: sp[1], yaw: rnd(0, TAU), hx: p.x, hz: p.z, spots, wp: null, wait: rnd(0, 20), v: rnd(.05, .09), ph: rnd(0, 9), len: .17, foamT: 0, vis: false}); }
  }
}
function stepFish(f, dt){
  if (f.wait > 0){ f.wait -= dt; f.yaw += Math.sin(T * .2 + f.ph) * dt * .05; return; }
  if (!f.wp){ const s = f.spots[(Math.random() * f.spots.length) | 0]; f.wp = [s[0] + rnd(-.8, .8), s[1] + rnd(-.8, .8)]; if (!clearAt(f.wp[0], f.wp[1], .25)) f.wp = s; }
  const d = Math.hypot(f.wp[0] - f.x, f.wp[1] - f.z); if (d < .15){ f.wp = null; f.wait = rnd(8, 35); return; }
  const a = Math.atan2(f.wp[1] - f.z, f.wp[0] - f.x); f.yaw += angD(f.yaw, a) * Math.min(1, dt * 1.5);
  const nx = f.x + Math.cos(f.yaw) * f.v * dt, nz = f.z + Math.sin(f.yaw) * f.v * dt; if (wet(nx, nz)){ f.x = nx; f.z = nz; } else { f.wp = null; f.yaw += .5; }
}

// ------------------------------------------------------------ dragon + sea serpent (rare, ~3x scale, no summon button)
function dragonGeo(){
  const b = new GB(), dk = 0x3a1612, bel = 0x7a3a22;
  const body = new THREE.SphereGeometry(.5, 12, 8); b.add(body, M4(0, 0, 0, 0, 1.0, .28, .3), dk);
  b.add(new THREE.SphereGeometry(.5, 10, 6), M4(.02, -.04, 0, 0, .8, .2, .24), bel);
  b.add(Cyl(.05, .1, .55, 8).rotateZ(-Math.PI / 2), M4(.62, .1, 0, 0, 1, 1, 1, 0, .35), dk);           // neck
  b.add(new THREE.ConeGeometry(.08, .32, 8).rotateZ(-Math.PI / 2), M4(.98, .2, 0), dk);                 // head
  b.add(new THREE.ConeGeometry(.02, .12, 5), M4(.9, .29, .04, 0, 1, 1, 1, -.4, .9), 0x1a0a08); b.add(new THREE.ConeGeometry(.02, .12, 5), M4(.9, .29, -.04, 0, 1, 1, 1, .4, .9), 0x1a0a08);
  b.add(new THREE.ConeGeometry(.1, 1.1, 8).rotateZ(Math.PI / 2), M4(-.95, -.02, 0), dk);                // tail
  b.add(new THREE.ConeGeometry(.06, .14, 3).rotateZ(Math.PI / 2), M4(-1.55, -.02, 0, Math.PI / 2), 0x1a0a08);
  // wings: membrane triangles (aLeg.x = side, aLeg.y = span distance for flapping)
  for (const sd of [1, -1]){
    const g = new THREE.BufferGeometry(), pts = [[.25, 0, .1], [-.35, 0, .12], [.05, 0, 1.25], [-.35, 0, .12], [-.55, 0, .9], [.05, 0, 1.25], [.25, 0, .1], [.05, 0, 1.25], [.35, .02, .8]];
    const P = new Float32Array(pts.flat().map((v, i) => i % 3 === 2 ? v * sd : v)); g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    const m = M4(0, .08, 0); const bb = new GB(); bb.add(g, m, 0x4a1c16); for (let i = 0; i < bb.p.length / 3; i++){ b.p.push(bb.p[i * 3], bb.p[i * 3 + 1], bb.p[i * 3 + 2]); b.n.push(bb.n[i * 3], bb.n[i * 3 + 1], bb.n[i * 3 + 2]); b.c.push(bb.c[i * 3], bb.c[i * 3 + 1], bb.c[i * 3 + 2]); b.l.push(sd, Math.abs(bb.p[i * 3 + 2])); }
  }
  const g = b.geo(), m = new THREE.MeshLambertMaterial({vertexColors: true, side: THREE.DoubleSide});
  m.onBeforeCompile = (sh) => { sh.uniforms.time = X.U.time; sh.vertexShader = 'uniform float time; attribute vec2 aLeg;\n' + sh.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\n if (aLeg.y > .05){ float f = sin(time * 3.2) * .9; float s = aLeg.y; transformed.y += sin(f) * s * 1.1 * (0.6 + 0.4 * s); transformed.z -= (1.0 - cos(f)) * s * aLeg.x * .5; }'); };
  return new THREE.Mesh(g, m);
}
function serpentGeo(){
  const b = new GB(), N = 60, col = 0x1f4a44, bel = 0x7a9a6a;
  for (let i = 0; i < N; i++){ const t = i / (N - 1), r = .07 * (t > .9 ? 1.25 : .5 + .5 * Math.sin(Math.min(1, t * 1.3) * Math.PI * .5)) * (t < .05 ? t / .05 * .7 + .3 : 1);
    b.add(new THREE.SphereGeometry(r, 8, 6), M4(t * 3.0 - 1.5, 0, 0), i % 2 ? col : 0x255650, [t, 0]);
    if (i % 3 === 0 && t < .92) b.add(new THREE.ConeGeometry(r * .5, r * 1.6, 4), M4(t * 3.0 - 1.5, r * 1.2, 0), 0x2a7a5a, [t, 0]); }
  b.add(new THREE.ConeGeometry(.09, .3, 8).rotateZ(-Math.PI / 2), M4(1.62, .02, 0), col, [1.02, 0]);
  b.add(new THREE.SphereGeometry(.018, 5, 4), M4(1.6, .07, .06), 0xffd040, [1.02, 0]); b.add(new THREE.SphereGeometry(.018, 5, 4), M4(1.6, .07, -.06), 0xffd040, [1.02, 0]);
  void bel;
  const g = b.geo(), m = new THREE.MeshLambertMaterial({vertexColors: true}); const amp = {value: 0};
  m.onBeforeCompile = (sh) => { sh.uniforms.time = X.U.time; sh.uniforms.amp = amp; sh.vertexShader = 'uniform float time, amp; attribute vec2 aLeg;\n' + sh.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\n float t = aLeg.x; float w = sin(t * 15.0 - time * 1.6); transformed.y += (w * .26 - .1) * amp + (t > 1.0 ? .12 * amp : 0.0); transformed.z += cos(t * 7.0 - time * .8) * .12;'); };
  const mesh = new THREE.Mesh(g, m); mesh.userData.amp = amp; return mesh;
}
function beasts(dt){
  const B = BEAST;
  // dragon: first after 3-6 min, then every 7-14 min; flies across the current view at altitude (sometimes breathes fire)
  if (!B.dragon){ B.nextD -= dt; if (B.nextD <= 0 && V.d < 700){ const a = rnd(0, TAU), R = clamp(V.d * 1.5, 40, 500);
      const p0 = [V.x + Math.cos(a) * R, V.z + Math.sin(a) * R], p2 = [V.x - Math.cos(a) * R, V.z - Math.sin(a) * R], p1 = [V.x + rnd(-.3, .3) * R, V.z + rnd(-.3, .3) * R];
      if (!IM.dragon){ IM.dragon = dragonGeo(); X.scene.add(IM.dragon); }
      B.dragon = {p0, p1, p2, t: B.dbgT || 0, dur: clamp(R * 2 / 2.2, 35, 120), alt: rnd(5, 8), fire: 0}; B.nextD = rnd(420, 840); } }
  else { const d = B.dragon; d.t += dt / d.dur; if (d.t >= 1){ B.dragon = null; IM.dragon.visible = false; }
    else { const q = d.t, u = 1 - q, x = u * u * d.p0[0] + 2 * u * q * d.p1[0] + q * q * d.p2[0], z = u * u * d.p0[1] + 2 * u * q * d.p1[1] + q * q * d.p2[1];
      const dx = 2 * u * (d.p1[0] - d.p0[0]) + 2 * q * (d.p2[0] - d.p1[0]), dz = 2 * u * (d.p1[1] - d.p0[1]) + 2 * q * (d.p2[1] - d.p1[1]);
      const y = Math.max(Hm(x, z), 0) * .5 + d.alt + Math.sin(T * .7) * .4, M = IM.dragon; M.visible = true; M.position.set(x, y, z); M.rotation.set(0, -Math.atan2(dz, dx), Math.sin(T * .5) * .12); M.scale.setScalar(1.45);
      if (d.fire <= 0 && Math.random() < dt / 14) d.fire = 2.2;
      if (d.fire > 0){ d.fire -= dt; const ca = Math.atan2(dz, dx); for (let k = 0; k < 3; k++){ const r = rnd(.2, 1.4); FX.glow.push({x: x + Math.cos(ca) * (1.5 + r), y: y + .2 - r * .25, z: z + Math.sin(ca) * (1.5 + r), s: .12 + r * .18, age: 0, life: .35, r: 1, g: .5 + Math.random() * .3, b: .12}); } }
      if (Math.random() < dt / 9) pirSfx('creature', x, z, .5); } }
  // sea serpent: open sea near the view; rises, swims a while, sinks
  if (!B.serpent){ B.nextS -= dt; if (B.nextS <= 0){ B.nextS = 30; if (V.d < 260 && SG.cd){ const p = openSeaPt(V.x, V.z, Math.max(10, V.d * .9));
        if (p){ if (!IM.serp){ IM.serp = serpentGeo(); X.scene.add(IM.serp); } B.serpent = {x: p[0], z: p[1], yaw: rnd(0, TAU), t: 0, dur: rnd(35, 55)}; B.nextS = rnd(540, 960); } } } }
  else { const s = B.serpent; s.t += dt; const M = IM.serp; if (s.t > s.dur){ B.serpent = null; M.visible = false; }
    else { const env = Math.min(1, s.t / 6, (s.dur - s.t) / 6); s.yaw += Math.sin(T * .15) * dt * .08; const nx = s.x + Math.cos(s.yaw) * .12 * dt, nz = s.z + Math.sin(s.yaw) * .12 * dt; if (clearAt(nx, nz, 2)){ s.x = nx; s.z = nz; } else s.yaw += dt;
      M.visible = true; M.position.set(s.x, 0, s.z); M.rotation.set(0, -s.yaw, 0); M.scale.setScalar(1.3); M.userData.amp.value = env;
      if (Math.random() < dt * 6 * env){ const t = Math.random(), ca = Math.cos(s.yaw), sa = Math.sin(s.yaw), lx = (t * 3 - 1.5) * 1.3; FX.foam.push({x: s.x + ca * lx, z: s.z + sa * lx, vx: 0, vz: 0, s0: .05, s1: .25, age: 0, life: 3, a: .55}); } } }
}

// ------------------------------------------------------------ build
function build(){
  PS = {foam: new PSys(5000, {horizontal: true, soft: 1.2, ro: 5}), puff: new PSys(3000, {soft: 1.4, ro: 8}), glow: new PSys(2500, {additive: true, soft: 2.2, ro: 9})};
  const am = animMat(), sm = new THREE.MeshLambertMaterial({vertexColors: true, side: THREE.DoubleSide});
  const mk = (geo, mat, n, sc) => { const im = new THREE.InstancedMesh(geo, mat, n); im.count = 0; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const ia = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2); ia.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('iAnim', ia); im.userData.ia = ia; im.userData.sc = sc;
    im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); im.instanceColor.setUsage(THREE.DynamicDrawUsage); X.scene.add(im); return im; };
  for (const k of ['merch', 'navy', 'pirate', 'fish']) IM[k] = mk(shipGeo(k), sm, k === 'fish' ? 400 : 160, 1);
  for (const k of ['wagon', 'merch_c', 'ox', 'rider', 'army', 'walk']){ const c = cartGeo(k === 'merch_c' ? 'merch' : k); IM['c_' + k] = mk(c.geo, am, k === 'army' || k === 'rider' ? 700 : 500, 1); IM['c_' + k].userData.len = c.len; }
  buildRoads(); for (let i = 0; i < 260; i++) CARS.push(newCar());
  for (const c of CARS){ stepCar(c, 0); }
  buildFish();
  ready = true;
  // sea lanes: computed in slices so the first frames stay smooth
  const jobs = [];
  jobs.push(() => seaGrid());
  jobs.push(() => {
    for (const r of X.D.roads) if (r.t === 'sea' && r.p.length > 1) addLane(r.p, Math.hypot(r.p[0][0] - 254.86, r.p[0][1] - 322.25) < 3, false, 'coast');
  });
  const HB = {south: [537.17, 678.25], east: [863.33, 311.86], nw: [124.58, 175.94], narnia: [559.18, 29.17], mital: [1479.6, 345], ivar: [640, 1170], gok: [900, 1938], kizil: [757, 1910], kemafaki: [515, 1822], buz: [1180, 120], unk: [1700, 1420], ilgen: [920, 1775]};
  const OUT = {}; DIAG.out = OUT; DIAG.fail = [];
  for (const k in HB) jobs.push(() => { const P = harbourOut(HB[k][0], HB[k][1]); if (P) OUT[k] = P; });
  const PAIRS = [['east', 'mital'], ['south', 'ivar'], ['ivar', 'gok'], ['ivar', 'kizil'], ['mital', 'unk'], ['narnia', 'buz'], ['narnia', 'mital'], ['ivar', 'kemafaki'], ['unk', 'gok'], ['buz', 'mital'], ['nw', 'ivar'], ['south', 'kemafaki']];
  for (const [a, b] of PAIRS) jobs.push(() => {
    const A = OUT[a], B = OUT[b]; if (!A || !B){ DIAG.fail.push(a + '-' + b + ':noout'); return; } const ka = sgK(A[A.length - 1][0], A[A.length - 1][1]), kb = sgK(B[B.length - 1][0], B[B.length - 1][1]); if (ka < 0 || kb < 0) return;
    const mid = astar(ka, kb); if (!mid){ DIAG.fail.push(a + '-' + b + ':astar'); return; } const full = A.concat(mid, B.slice().reverse());
    addLane(chaikin(simplify(full), 3), !/south|east|nw/.test(a), true, a + '-' + b);
  });
  jobs.push(() => {
    readyLanes = true; let tot = 0; for (const l of LANES) tot += l.tot;
    for (const l of LANES){ const n = Math.max(1, Math.round(l.tot / tot * 46)); for (let i = 0; i < n; i++){ const s = newShip('merch', l); SHIPS.push(s);
      if (Math.random() < .2){ const e = newShip('navy', l); e.lead = s; s.escort = e; SHIPS.push(e); } } }
    for (const s of SHIPS) stepShip(s, 0);
    // pirates haunt the open-sea stretches of the long lanes (homes = mid-lane points pushed offshore)
    const long = LANES.filter((l) => l.tot > 300);
    for (let k = 0; k < 7 && long.length; k++){ const l = long[k % long.length]; at(l, l.tot * rnd(.3, .7), _p); const p = openSeaPt(_p.x, _p.z, 40); if (!p) continue;
      PIR.push({kind: 'pirate', x: p[0], z: p[1], yaw: rnd(0, TAU), hx: _p.x, hz: _p.z, hl: l, state: 'roam', scan: 0, cool: rnd(20, 90), ph: rnd(0, 9), len: .46, foamT: 0, sink: 0, vis: false, ln: null, s: 0}); }
  });
  let ji = 0; const run = () => { const t0 = performance.now(); while (ji < jobs.length && performance.now() - t0 < 25){ try { jobs[ji](); } catch (e){ console.warn('life job', ji, e); } ji++; } if (ji < jobs.length) setTimeout(run, 30); };
  setTimeout(run, 400);
}

// ------------------------------------------------------------ per-frame
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _v = new THREE.Vector3(), _s = new THREE.Vector3();
function put(im, x, y, z, yaw, pitch, roll, sc, a0 = 0, a1 = 0, tint = 1){
  const i = im.count; if (i >= im.instanceMatrix.count) return; _e.set(pitch, -yaw, roll); _q.setFromEuler(_e); _v.set(x, y, z); _s.set(sc, sc, sc); _m.compose(_v, _q, _s); im.setMatrixAt(i, _m);
  const ia = im.userData.ia.array; ia[i * 2] = a0; ia[i * 2 + 1] = a1; im.instanceColor.array[i * 3] = im.instanceColor.array[i * 3 + 1] = im.instanceColor.array[i * 3 + 2] = tint; im.count = i + 1;
}
function flushIM(){ for (const k in IM){ const im = IM[k]; if (!im.isInstancedMesh) continue; im.visible = im.count > 0; if (!im.count) continue;
  for (const a of [im.instanceMatrix, im.userData.ia, im.instanceColor]){ a.clearUpdateRanges(); a.addUpdateRange(0, im.count * a.itemSize); a.needsUpdate = true; } } }
function lamp(x, y, z, k, warm = 1){ if (k < .02) return; const d = Math.hypot(x - X.camera.position.x, y - X.camera.position.y, z - X.camera.position.z), s = clamp(d * .014, .035, 1.4);
  PS.glow.push(x, y, z, s, 1 * warm, .72 * warm, .38 * warm, k); PS.glow.push(x, y, z, s * .35, 1, .9, .7, k); }
function tick(dt){
  if (!ready) return;
  T += dt; const cam = X.cam, fp = X.FP && X.FP.on;
  V.fp = fp; V.x = fp ? X.camera.position.x : cam.x; V.z = fp ? X.camera.position.z : cam.z; V.d = fp ? 3 : cam.d;
  const nk = X.U.nightK.value, cp = X.camera.position;
  // simulate (everything; cheap)
  for (const c of CARS) stepCar(c, dt);
  for (const f of FISH) stepFish(f, dt);
  if (readyLanes){ for (const s of SHIPS) stepShip(s, dt); for (const p of PIR) stepPirate(p, dt); }
  for (const s of SHIPS) if (s.state === 'help' && s.tgt && s.tgt.state !== 'fight'){ s.state = 'sail'; }
  beasts(dt);
  for (const k in IM) if (IM[k].isInstancedMesh) IM[k].count = 0;
  // ---- ships (visible within R of the view centre, not from very far)
  const shipR = V.d < 450 ? Math.max(30, V.d * 2.4) : 0; V.R = shipR;
  let pShip = 0, pCar = 0;
  const shipVis = (s) => shipR && Math.abs(s.x - V.x) < shipR && Math.abs(s.z - V.z) < shipR;
  const drawShip = (s, im, sc) => {
    const sink = s.sink > 0 ? s.sink / 16 : 0, roll = Math.sin(T * .9 + s.ph) * .035 + sink * .9, pitch = Math.sin(T * 1.2 + s.ph * 1.7) * .02 + sink * .25;
    const y = Math.sin(T * 1.3 + s.ph) * .004 - sink * .32;
    put(im, s.x, y, s.z, s.yaw, roll, pitch, sc);   // (Euler: x = roll about the length axis after yaw)
    const moving = s.state === 'sail' || s.state === 'roam' || s.state === 'chase' || s.state === 'flee' || s.state === 'help' || s.wp;
    if (moving && !sink && V.d < 300){ s.foamT -= dt; if (s.foamT <= 0){ s.foamT = .28; const ca = Math.cos(s.yaw), sa = Math.sin(s.yaw), bx = s.x - ca * sc * .45, bz = s.z - sa * sc * .45;
        FX.foam.push({x: bx, z: bz, vx: -sa * .012, vz: ca * .012, s0: sc * .18, s1: sc * .7, age: 0, life: 7, a: .42}); FX.foam.push({x: bx, z: bz, vx: sa * .012, vz: -ca * .012, s0: sc * .18, s1: sc * .7, age: 0, life: 7, a: .42});
        if (s.kind !== 'fish') FX.foam.push({x: s.x + ca * sc * .5, z: s.z + sa * sc * .5, vx: 0, vz: 0, s0: sc * .12, s1: sc * .3, age: 0, life: 1.5, a: .5}); } }
    if (s.smoke > 0 && !sink){ s.smoke -= dt; if (Math.random() < dt * 3) FX.puff.push({x: s.x, y: .12, z: s.z, vx: .01, vy: .02, vz: .005, s0: .05, s1: .35, age: 0, life: 5, r: .3, g: .28, b: .27, a: .5}); }
    if (nk > .02 && !sink){ const ca = Math.cos(s.yaw), sa = Math.sin(s.yaw); lamp(s.x - ca * sc * .4, .16 * sc / .45, s.z - sa * sc * .4, nk); if (s.kind !== 'fish') lamp(s.x + ca * sc * .05, .62 * sc / .45 + .05, s.z + sa * sc * .05, nk * .7); }
    const dd = Math.hypot(s.x - V.x, s.z - V.z); pShip = Math.max(pShip, 1 - sst(.3, 2.6, dd));
  };
  if (shipR){
    for (const s of SHIPS){ if (!s.alive || !shipVis(s) || !readyLanes) continue; drawShip(s, s.kind === 'navy' ? IM.navy : IM.merch, s.len); }
    for (const p of PIR){ if (!shipVis(p)) continue; drawShip(p, IM.pirate, p.len); }
    if (V.d < 220) for (const f of FISH){ if (Math.abs(f.x - V.x) > shipR * .7 || Math.abs(f.z - V.z) > shipR * .7) continue; f.state = f.wait > 0 ? 'wait' : 'sail'; drawShip(f, IM.fish, f.len); }
  }
  // ---- carts / riders / walkers (close zoom only)
  const carR = fp ? 6 : V.d < 140 ? Math.max(10, V.d * 1.7) : 0;
  if (carR){
    for (const c of CARS){ if (Math.abs(c.x - V.x) > carR || Math.abs(c.z - V.z) > carR) continue;
      const key = c.kind === 'merch' ? 'c_merch_c' : 'c_' + c.kind, im = IM[key], len = im.userData.len, S = (c.kind === 'walk' ? .045 : .16) / len * (c.kind === 'walk' ? 1.2 : len / 6.2);
      const moving = c.wait > 0 ? 0 : 1, gap = (len + (c.kind === 'army' ? .4 : 1.2)) * S;
      for (let i = 0; i < c.n; i++){ let x = c.x, z = c.z, yaw = c.yaw; if (i){ const q = trailAt(c, gap * i); if (!q) break; x = q[0]; z = q[1]; yaw = q[2]; }
        const y = groundY(x, z); put(im, x, y, z, yaw, 0, 0, S, c.ph + i * 1.3, moving, c.tint);
        if (moving && i === c.n - 1 && c.kind !== 'walk' && V.d < 60 && Math.random() < dt * 2.2 && y > .03){ const ca = Math.cos(yaw), sa = Math.sin(yaw); const back = len * S * .6;
          FX.puff.push({x: x - ca * back, y: y + .01, z: z - sa * back, vx: rnd(-.002, .002), vy: .004, vz: rnd(-.002, .002), s0: S * .9, s1: S * 3.5, age: 0, life: 2.6, r: .6, g: .52, b: .4, a: .28}); }
        if (nk > .02 && c.lamp && i === 0 && c.kind !== 'walk') { const ca = Math.cos(yaw), sa = Math.sin(yaw); lamp(x + ca * len * S * .45, y + 2.2 * S, z + sa * len * S * .45, nk * .9); }
      }
      pCar = Math.max(pCar, (1 - sst(.15, 1.4, Math.hypot(c.x - V.x, c.z - V.z))) * (c.kind === 'walk' ? .3 : 1));
    }
  }
  PROBE.ship = pShip; PROBE.car = pCar;
  // ---- particles
  const sun = nk > .5 ? .35 : 1 - nk * .65;
  for (let i = FX.foam.length - 1; i >= 0; i--){ const f = FX.foam[i]; f.age += dt; if (f.age > f.life){ FX.foam[i] = FX.foam[FX.foam.length - 1]; FX.foam.pop(); continue; }
    f.x += f.vx * dt; f.z += f.vz * dt; const t = f.age / f.life; if (shipR && Math.abs(f.x - V.x) < shipR && Math.abs(f.z - V.z) < shipR) PS.foam.push(f.x, .004, f.z, f.s0 + (f.s1 - f.s0) * Math.sqrt(t), .86 * sun, .92 * sun, .96 * sun, f.a * (1 - t) * Math.min(1, f.age * 4)); }
  for (let i = FX.puff.length - 1; i >= 0; i--){ const f = FX.puff[i]; f.age += dt; if (f.age > f.life){ FX.puff[i] = FX.puff[FX.puff.length - 1]; FX.puff.pop(); continue; }
    f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; const t = f.age / f.life; PS.puff.push(f.x, f.y, f.z, f.s0 + (f.s1 - f.s0) * Math.sqrt(t), f.r * sun, f.g * sun, f.b * sun, f.a * (1 - t) * Math.min(1, f.age * 5)); }
  for (let i = FX.glow.length - 1; i >= 0; i--){ const f = FX.glow[i]; f.age += dt; if (f.age > f.life){ FX.glow[i] = FX.glow[FX.glow.length - 1]; FX.glow.pop(); continue; }
    const t = f.age / f.life; PS.glow.push(f.x, f.y, f.z, f.s * (1 + t), f.r, f.g, f.b, 1 - t); }
  if (FX.foam.length > 6000) FX.foam.splice(0, FX.foam.length - 6000);
  PS.foam.flush(); PS.puff.flush(); PS.glow.flush(); flushIM();
  void cp;
}
function probe(){ return {ship: PROBE.ship, car: PROBE.car}; }
export function init(ctx){
  X = ctx; build();
  const api = {stats: () => ({ready, lanes: LANES.length, laneKm: Math.round(LANES.reduce((a, l) => a + l.tot, 0)), nodes: NODES.length, ships: SHIPS.length, pirates: PIR.map((p) => p.state), fish: FISH.length, cars: CARS.length, edges: EDGES.length,
      vis: Object.fromEntries(Object.entries(IM).filter(([, v]) => v.isInstancedMesh).map(([k, v]) => [k, v.count])), fx: [FX.foam.length, FX.puff.length, FX.glow.length], dragon: !!BEAST.dragon, serpent: !!BEAST.serpent, probe: PROBE}),
    laneCheck: () => { let bad = 0, n = 0; const per = []; for (const l of LANES){ let b = 0, first = null; for (let s = 0; s < l.tot; s += .5){ at(l, s, _p); n++; if (!wet(_p.x, _p.z)){ bad++; b++; if (!first) first = [Math.round(_p.x * 10) / 10, Math.round(_p.z * 10) / 10, Math.round(s)]; } } per.push([l.name, b, first]); } return {bad, n, per, out: Object.keys(DIAG.out || {}), fail: DIAG.fail, drop: DIAG.drop, trim: DIAG.trim, fix: DIAG.fix}; },
    lanes: () => LANES.map((l) => ({name: l.name, km: Math.round(l.tot), a: [Math.round(l.a.x), Math.round(l.a.z)], b: [Math.round(l.b.x), Math.round(l.b.z)]})),
    ship: (i) => { const s = SHIPS[i] || PIR[0]; return s && {x: s.x, z: s.z, yaw: s.yaw, state: s.state, kind: s.kind}; }, pir: () => PIR.map((p) => ({x: Math.round(p.x), z: Math.round(p.z), st: p.state})),
    fish: (i) => { const f = FISH[i]; return f && {x: f.x, z: f.z}; }, car: (i) => { const c = CARS[i]; return c && {x: c.x, z: c.z, kind: c.kind, n: c.n, t: c.e.t}; },
    carDbg: (i) => { const c = CARS[i]; at(c.e, c.rev ? c.e.tot - c.s : c.s, _p); return {x: c.x, z: c.z, px: _p.x, pz: _p.z, s: c.s, tot: c.e.tot, rev: c.rev, t: c.e.t, n: c.n, wait: c.wait, trail: c.trail.length, tr0: c.trail[0], p0: c.e.p[0], gy: groundY(c.x, c.z), h: Hm(c.x, c.z)}; }, carIdx: () => CARS.findIndex((c) => (c.kind === 'wagon') && c.n > 1 && c.e.t === 'trade'),
    sim: (sec) => { const dt = .1; for (let t = 0; t < sec; t += dt){ T += dt; for (const c of CARS) stepCar(c, dt); for (const f of FISH) stepFish(f, dt); if (readyLanes){ for (const s2 of SHIPS) stepShip(s2, dt); for (const p of PIR) stepPirate(p, dt); } } return PIR.map((p) => p.state); },
    fights: () => PIR.filter((p) => p.state === 'chase' || p.state === 'fight').map((p) => ({st: p.state, x: p.x, z: p.z, vx: p.vic && p.vic.x, vz: p.vic && p.vic.z})),
    _beast: (k, t) => { if (k === 'dragon'){ BEAST.nextD = 0; if (t != null) BEAST.dbgT = t; } if (k === 'serpent') BEAST.nextS = 0; }};   // test hook only (console), no UI
  return {tick, probe, api};
}
