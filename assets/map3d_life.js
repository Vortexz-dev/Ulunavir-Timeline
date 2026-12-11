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
const MERCH = new Set(['merch', 'cog', 'galley', 'longship']);
const KIND_SPEED = {wagon: .045, merch: .04, ox: .028, rider: .085, army: .026, walk: .014};
function newCar(){
  const e = pickEdge(); const r = Math.random();
  let kind = r < .2 ? 'rider' : r < .5 ? 'wagon' : r < .7 ? 'merch' : r < .84 ? 'ox' : 'walk';
  if (e.t === 'track' && kind !== 'walk' && Math.random() < .5) kind = Math.random() < .5 ? 'walk' : 'ox';
  const armies = CARS.filter((c) => c.kind === 'army').length;
  if ((e.t === 'trade' || e.t === 'road' || e.t === 'path') && armies < 9 && Math.random() < .03) kind = 'army';
  const n = kind === 'army' ? 18 + ((Math.random() * 26) | 0) : (kind === 'wagon' || kind === 'merch') && Math.random() < .4 ? 2 + ((Math.random() * 5) | 0) : kind === 'walk' && Math.random() < .35 ? 2 + ((Math.random() * 3) | 0) : kind === 'rider' && Math.random() < .25 ? 2 + ((Math.random() * 3) | 0) : 1;
  const c = {kind, n, e, rev: Math.random() < .5, s: rnd(0, e.tot), v: KIND_SPEED[kind] * rnd(.85, 1.15), ph: rnd(0, 9), trail: [], hops: 0, wait: 0, yaw: 0, x: 0, z: 0, tint: rnd(.82, 1.08), lamp: Math.random() < .8};
  e.n++; if (n > 1) prefill(c); return c;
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
  if (c.n > 1){ const tr = c.trail; if (!tr.length || Math.hypot(tr[0][0] - c.x, tr[0][1] - c.z) > .03){ tr.unshift([c.x, c.z, c.yaw]); if (tr.length > (c.kind === 'army' ? 420 : 160)) tr.pop(); } }
}
function trailAt(c, dist){ const tr = c.trail; let acc = 0; for (let i = 1; i < tr.length; i++){ const d = Math.hypot(tr[i][0] - tr[i - 1][0], tr[i][1] - tr[i - 1][1]); if (acc + d >= dist){ const t = (dist - acc) / d; return [tr[i - 1][0] + (tr[i][0] - tr[i - 1][0]) * t, tr[i - 1][1] + (tr[i][1] - tr[i - 1][1]) * t, tr[i][2]]; } acc += d; } return null; }

// ------------------------------------------------------------ ships
function shipOnLane(s, ln, fromNode){ s.ln = ln; s.rev = ln.b === fromNode; s.s = 0; s.state = 'sail'; s.off = rnd(-1.2, 1.2) * (s.kind === 'navy' ? 1 : 1); }
function newShip(kind, ln, s0){ const s = {kind, ln, rev: Math.random() < .5, s: s0 != null ? s0 : rnd(0, ln.tot), v: rnd(.38, .55), off: rnd(-1.2, 1.2), x: 0, z: 0, yaw: 0, state: 'sail', t: 0, ph: rnd(0, 9), len: (kind === 'fish' ? .16 : kind === 'cog' ? rnd(.34, .42) : kind === 'galley' ? rnd(.42, .5) : kind === 'longship' ? rnd(.3, .38) : rnd(.4, .5)) * 1.2, foamT: 0, smoke: 0, sink: 0, escort: null, lead: null, vis: false, alive: true}; return s; }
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
      for (const s of SHIPS){ if (!MERCH.has(s.kind) || s.state !== 'sail' || s.sink || s.hunted) continue; const d = Math.hypot(s.x - p.x, s.z - p.z); if (d > bd) continue;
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
    const spots = []; for (let i = 0; i < 60 && spots.length < 8; i++){ const a = rnd(0, TAU), r = rnd(1.5, 9), x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (clearAt(x, z, .35) && !clearAt(x, z, 4)) spots.push([x, z]); }
    if (spots.length < 2) continue;
    const n = p.kind === 'capital' ? 16 : p.kind === 'city' ? 9 : 5;
    for (let k = 0; k < n; k++){ const sp = spots[(Math.random() * spots.length) | 0]; FISH.push({kind: 'fish', x: sp[0], z: sp[1], yaw: rnd(0, TAU), hx: p.x, hz: p.z, spots, wp: null, wait: rnd(0, 20), v: rnd(.05, .09), ph: rnd(0, 9), len: .17 * 1.2, foamT: 0, vis: false}); }
    const nr = p.kind === 'capital' ? 10 : p.kind === 'city' ? 6 : 2;
    for (let k = 0; k < nr; k++){ const sp = spots[(Math.random() * spots.length) | 0]; FISH.push({kind: 'row', x: sp[0] + rnd(-.2, .2), z: sp[1] + rnd(-.2, .2), yaw: rnd(0, TAU), hx: p.x, hz: p.z, spots, wp: null, wait: rnd(0, 10), v: rnd(.03, .05), ph: rnd(0, 9), len: .075 * 1.2, foamT: 0, vis: false}); }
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

// ------------------------------------------------------------ t204: more ship types (cog, galley with oars, longship, barge, rowboat)
function oar(b, x, side, len, hipY){ const g = Cyl(.0035, .0035, len, 4); g.translate(0, -len / 2, 0); b.add(g, M4(x, hipY, side * .11, 0, 1, 1, 1, side * -1.0, 0), 0x6a4a2a, [x * 2.0, hipY]); }
function shipGeo2(kind){
  const b = new GB();
  if (kind === 'cog'){
    hull(b, .82, .32, .12, 0x7a5232, .15);
    b.add(Box(.7, .016, .24), M4(0, .12, 0), 0xa07a50);
    b.add(Box(.24, .13, .27), M4(-.27, .19, 0), 0x6a4628); b.add(Box(.16, .09, .22), M4(.27, .17, 0), 0x6a4628);
    b.add(Box(.26, .012, .29), M4(-.27, .26, 0), 0x8a6440);
    b.add(Cyl(.009, .013, .62, 5).translate(0, .31, 0), M4(.0, .12, 0), 0x3e2c1c);
    sail(b, .015, .5, .3, .3, [0xe9dcc0, 0xd8c49a, 0xc95a3a][(Math.random() * 3) | 0], .07);
    b.add(Box(.004, .004, .32), M4(0, .66, 0), 0x3e2c1c);
    b.add(Box(.07, .025, .003), M4(-.01, .76, 0), [0xb33a2a, 0x2a4f8a, 0xd8b040][(Math.random() * 3) | 0]);
    return b.geo();
  }
  if (kind === 'galley'){
    hull(b, 1.15, .2, .075, 0x5a3a22, .4);
    b.add(Box(1.0, .012, .16), M4(0, .075, 0), 0x9c7a52);
    b.add(Box(.16, .07, .17), M4(-.46, .11, 0), 0x6e2a1e);
    b.add(Box(.2, .03, .005), M4(-.44, .15, .086), 0xc8a040); b.add(Box(.2, .03, .005), M4(-.44, .15, -.086), 0xc8a040);
    b.add(new THREE.ConeGeometry(.02, .16, 5).rotateZ(-Math.PI / 2), M4(.64, .03, 0), 0x6a5030);   // ram
    b.add(Cyl(.006, .009, .5, 5).translate(0, .25, 0), M4(.08, .075, 0), 0x3e2c1c);
    sail(b, .1, .38, .34, .32, 0xf0e6cc, .05, true);
    for (let i = 0; i < 9; i++){ const x = -.34 + i * .085; oar(b, x, 1, .22, .07); oar(b, x, -1, .22, .07); }
    return b.geo();
  }
  if (kind === 'longship'){
    hull(b, .9, .2, .07, 0x4a3420, .9);
    b.add(Box(.78, .01, .16), M4(0, .07, 0), 0x8a6a48);
    b.add(Cyl(.008, .014, .22, 5), M4(.47, .14, 0, 0, 1, 1, 1, 0, -.5), 0x3a2616);   // dragon prow
    b.add(new THREE.SphereGeometry(.025, 6, 4), M4(.53, .25, 0), 0x3a2616);
    b.add(Cyl(.008, .014, .2, 5), M4(-.46, .13, 0, 0, 1, 1, 1, 0, .5), 0x3a2616);
    for (let i = 0; i < 8; i++){ const x = -.3 + i * .085; for (const sd of [1, -1]) b.add(Cyl(.022, .022, .006, 8).rotateX(Math.PI / 2), M4(x, .085, sd * .102), [0xb02a20, 0xe8d8a0, 0x2a4f8a, 0x3a6a3a][i % 4]); }
    b.add(Cyl(.006, .009, .44, 5).translate(0, .22, 0), M4(0, .07, 0), 0x3e2c1c);
    const st = new GB(); sail(st, .012, .36, .3, .22, 0xe8e0d0, .06);
    for (let k = 0; k < st.p.length / 3; k++){ const y = st.p[k * 3 + 1]; const red = Math.floor((y - .25) / .045) % 2 === 0; st.c[k * 3] = red ? .62 : .9; st.c[k * 3 + 1] = red ? .12 : .86; st.c[k * 3 + 2] = red ? .1 : .78; }
    b.p.push(...st.p); b.n.push(...st.n); b.c.push(...st.c); b.l.push(...st.l);
    for (let i = 0; i < 7; i++){ const x = -.27 + i * .085; oar(b, x, 1, .17, .065); oar(b, x, -1, .17, .065); }
    return b.geo();
  }
  if (kind === 'barge'){
    b.add(Box(1, .06, .32), M4(0, .03, 0), 0x6a4c30);
    b.add(Box(1.02, .02, .34), M4(0, .065, 0), 0x4a3420);
    b.add(Box(.3, .12, .24), M4(-.25, .13, 0), 0x8a6a44); b.add(Box(.34, .02, .28), M4(-.25, .2, 0, 0, 1, 1, 1, .0, 0), 0x5a3a24);
    for (let i = 0; i < 5; i++) b.add(Box(.1, .07, .1), M4(.05 + i * .085, .1, (i % 2 ? .06 : -.06)), [0xb08a50, 0x8a6a40, 0x9a8060][i % 3]);
    b.add(Cyl(.004, .004, .5, 4), M4(.42, .2, .1, 0, 1, 1, 1, .5, 0), 0x5b4a3a);   // pole
    return b.geo();
  }
  if (kind === 'row'){
    hull(b, 1, .38, .12, 0x7a5434, .6);
    b.add(Box(.12, .02, .3), M4(0, .1, 0), 0x9a7650); b.add(Box(.12, .02, .3), M4(-.28, .1, 0), 0x9a7650);
    b.add(Box(.16, .22, .14), M4(-.02, .21, 0), 0x6a4a34); b.add(new THREE.SphereGeometry(.06, 6, 4), M4(-.02, .36, 0), 0xd9b48c);
    oar(b, .0, 1, .55, .13); oar(b, .0, -1, .55, .13);
    return b.geo();
  }
}
// infantry (marching, spear + shield; legs swing), tent, campfire, livestock, birds
function footGeo(){ const b = new GB();
  b.add(Box(.32, .62, .3), M4(0, 1.15, 0), 0x6e7480); b.add(new THREE.SphereGeometry(.15, 6, 4), M4(0, 1.62, 0), 0x9aa0aa);
  b.add(Cyl(.07, .06, .8, 4), M4(0, .4, .09), 0x3a2e24, [0, .8]); b.add(Cyl(.07, .06, .8, 4), M4(0, .4, -.09), 0x3a2e24, [Math.PI, .8]);
  b.add(Cyl(.02, .02, 2.3, 4), M4(.05, 1.5, .22), 0x4a3828); b.add(new THREE.ConeGeometry(.05, .2, 4), M4(.05, 2.72, .22), 0xb8bcc4);
  b.add(Box(.06, .55, .42), M4(.05, 1.15, -.22), 0x8a2a1e);
  return {geo: b.geo(), len: 1.0}; }
function bannerGeo(){ const b = new GB(); horse(b, 0, 0, 0x3a2a20);
  b.add(Box(.32, .62, .36), M4(-.05, 1.95, 0), 0x9a1e18); b.add(new THREE.SphereGeometry(.15, 6, 4), M4(-.05, 2.42, 0), 0x9aa0aa);
  b.add(Cyl(.03, .03, 3.4, 4), M4(-.2, 3.0, .25), 0x3a2a1e); b.add(new THREE.ConeGeometry(.06, .25, 4), M4(-.2, 4.8, .25), 0xd8c070);
  const fl = new THREE.PlaneGeometry(1.1, .75, 6, 2); fl.translate(.55, 0, 0); b.add(fl, M4(-.2, 4.25, .25), 0xc8221a, [0, 0]);
  return {geo: b.geo(), len: 3.2}; }
function tentGeo(){ const b = new GB(); b.add(new THREE.ConeGeometry(1, 1.6, 6, 1, true), M4(0, .8, 0), 0xd8cba8); b.add(new THREE.ConeGeometry(.25, .5, 6), M4(0, 1.75, 0), 0x8a6a44); return b.geo(); }
function tent2Geo(){ const b = new GB(); const g = new THREE.CylinderGeometry(1, 1, 2.2, 3, 1, false); g.rotateZ(Math.PI / 2); g.rotateX(Math.PI / 6); b.add(g, M4(0, .5, 0, 0, 1, .9, 1), 0xa8906a); return b.geo(); }
function fireGeo(){ const b = new GB(); for (let i = 0; i < 4; i++) b.add(Cyl(.06, .06, .9, 5).rotateZ(Math.PI / 2), M4(0, .08, 0, i * Math.PI / 4), 0x3a2414);
  for (let i = 0; i < 9; i++){ const a = i / 9 * TAU; b.add(Box(.22, .18, .2), M4(Math.cos(a) * .6, .08, Math.sin(a) * .6, a), 0x6a6a68); } return b.geo(); }
function sheepGeo(cow){ const b = new GB(), c = cow ? 0x7a5a3a : 0xe8e2d4, h = cow ? 0x4a3424 : 0x3a3430;
  b.add(Box(cow ? 1.7 : 1.0, cow ? .8 : .6, cow ? .7 : .55), M4(0, cow ? .95 : .62, 0), c); b.add(Box(cow ? .5 : .3, cow ? .4 : .3, cow ? .36 : .26), M4(cow ? 1.0 : .62, cow ? 1.1 : .75, 0, 0, 1, 1, 1, 0, -.3), h);
  for (const [lx, lz, ph] of [[.5, .2, 0], [.5, -.2, Math.PI], [-.5, .2, Math.PI], [-.5, -.2, 0]]) b.add(Cyl(.07, .06, cow ? .6 : .38, 4), M4(lx * (cow ? 1.3 : 1), cow ? .3 : .19, lz), h, [ph, cow ? .6 : .38]);
  return b.geo(); }
function birdGeo(){ const g = new THREE.BufferGeometry(); const P = [], L = [];
  const tri = (a, b, c, s) => { for (const p of [a, b, c]){ P.push(...p); L.push(s, Math.abs(p[2])); } };
  tri([.35, 0, 0], [-.25, 0, 0], [0, 0, .06], 0); tri([.35, 0, 0], [0, 0, -.06], [-.25, 0, 0], 0);
  tri([.12, 0, .04], [-.12, 0, .04], [-.02, 0, .9], 1); tri([.12, 0, -.04], [-.02, 0, -.9], [-.12, 0, -.04], -1);
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aLeg', new THREE.Float32BufferAttribute(L, 2)); g.computeVertexNormals();
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(P.length).fill(1), 3)); return g; }
function birdMat(){ const m = new THREE.MeshLambertMaterial({vertexColors: true, side: THREE.DoubleSide});
  m.onBeforeCompile = (sh) => { sh.uniforms.time = X.U.time; sh.vertexShader = 'uniform float time; attribute vec2 aLeg; attribute vec2 iAnim;\n' + sh.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\n if (aLeg.y > .05){ float f = sin(time * (iAnim.y > .5 ? 5.0 : 9.0) + iAnim.x) * (iAnim.y > .5 ? .55 : .9); transformed.y += sin(f) * aLeg.y; transformed.z *= cos(f * .6); }'); };
  return m; }
function animMat2(freq){ const m = new THREE.MeshLambertMaterial({vertexColors: true, side: THREE.DoubleSide});
  m.onBeforeCompile = (sh) => { sh.uniforms.time = X.U.time;
    sh.vertexShader = 'uniform float time; attribute vec2 aLeg; attribute vec2 iAnim;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n if (aLeg.y > 0.0){ float sw = sin(time * ' + freq.toFixed(2) + ' + iAnim.x + aLeg.x * .15) * .55 * iAnim.y; transformed.x += sw * (aLeg.y - position.y); transformed.y += max(0.0, -sw) * (aLeg.y - position.y) * .25; }'); };
  m.customProgramCacheKey = () => 'anim2_' + freq; return m; }

// ------------------------------------------------------------ t204: rivers (barges), camps, herds, birds
const BARGES = [], CAMPS = [], HERDS = [], FLOCKS = [], ANCH = [];
function riverPaths(){
  const img = X.U && X.U.watTex && X.U.watTex.value && X.U.watTex.value.image; if (!img || !img.width) return [];
  let data; try { const W = img.width, H = img.height, cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(W, H) : Object.assign(document.createElement('canvas'), {width: W, height: H});
    const c2 = cv.getContext('2d', {willReadFrequently: true}); c2.drawImage(img, 0, 0); data = c2.getImageData(0, 0, W, H).data; } catch (e){ DIAG.riverErr = String(e); return []; }
  const W = img.width, H = img.height, sx = 1024 / W, sz = 768 / H;
  const riv = (i, j) => i >= 0 && j >= 0 && i < W && j < H && Math.abs(Math.floor(data[(j * W + i) * 4] / 64 + .01) - 2) < .5;
  const cells = []; for (let j = 0; j < H; j += 3) for (let i = 0; i < W; i += 3) if (riv(i, j)) cells.push([i, j]);
  DIAG.riverCells = cells.length; const paths = [];
  for (let k = 0; k < 60 && cells.length && paths.length < 26; k++){
    const [i0, j0] = cells[(Math.random() * cells.length) | 0]; const prev = new Map(), q = [[i0, j0]]; prev.set(j0 * W + i0, -1); let last = [i0, j0], qi = 0;
    while (qi < q.length && q.length < 6000){ const [i, j] = q[qi++]; last = [i, j];
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]){ const ni = i + di, nj = j + dj, key = nj * W + ni; if (prev.has(key) || !riv(ni, nj)) continue; prev.set(key, j * W + i); q.push([ni, nj]); } }
    const P = []; let key = last[1] * W + last[0]; while (key >= 0){ const i = key % W, j = (key / W) | 0; P.push([(i + .5) * sx, (j + .5) * sz]); key = prev.get(key); }
    if (P.length < 30) continue; const S = []; for (let n = 0; n < P.length; n += 4) S.push(P[n]);
    const pl = polyline(chaikin(S, 2)); if (pl.tot > 12) paths.push(pl);
  }
  return paths;
}
function buildBarges(){ const ps = riverPaths(); DIAG.rivers = ps.length;
  for (const pl of ps){ const n = 1 + ((pl.tot / 25) | 0); for (let k = 0; k < Math.min(4, n); k++) BARGES.push({kind: 'barge', pl, s: rnd(0, pl.tot), dir: Math.random() < .5 ? 1 : -1, v: rnd(.012, .022), x: 0, z: 0, yaw: 0, ph: rnd(0, 9), len: .1, foamT: 0, wait: 0, state: 'sail', wp: 1}); } }
function stepBarge(b, dt){ if (b.wait > 0){ b.wait -= dt; b.state = 'wait'; return; } b.state = 'sail';
  b.s += b.v * b.dir * dt; if (b.s > b.pl.tot - .2 || b.s < .2){ b.dir *= -1; b.s = clamp(b.s, .2, b.pl.tot - .2); b.wait = rnd(10, 30); }
  at(b.pl, b.s, _p); const yaw = b.dir > 0 ? _p.a : _p.a + Math.PI; b.x = _p.x; b.z = _p.z; b.yaw += angD(b.yaw, yaw) * Math.min(1, dt * 2); }
function buildCamps(){
  for (let k = 0; k < 400 && CAMPS.length < 120; k++){ const e = EDGES[(Math.random() * EDGES.length) | 0]; if (!e || e.tot < 1) continue; at(e, rnd(0, e.tot), _p);
    const sd = Math.random() < .5 ? 1 : -1, off = rnd(.35, 1.6), x = _p.x - Math.sin(_p.a) * off * sd, z = _p.z + Math.cos(_p.a) * off * sd, h = Hm(x, z);
    if (h < .04 || h > 4 || Hm(x + .2, z) < .02 || Hm(x, z + .2) < .02) continue;
    if (Math.abs(Hm(x + .15, z) - Hm(x - .15, z)) > .06) continue;
    if (CAMPS.some((c) => Math.hypot(c.x - x, c.z - z) < 3)) continue;
    const big = Math.random() < .25, tents = []; const nt = big ? 5 + ((Math.random() * 5) | 0) : 2 + ((Math.random() * 3) | 0);
    for (let i = 0; i < nt; i++){ const a = i / nt * TAU + rnd(-.3, .3), r = rnd(.03, .06) * (big ? 1.4 : 1); tents.push([x + Math.cos(a) * r, z + Math.sin(a) * r, a + Math.PI / 2 + rnd(-.3, .3), Math.random() < .6 ? 0 : 1]); }
    CAMPS.push({x, z, y: groundY(x, z), tents, big, ph: rnd(0, 9), smokeT: 0, horse: big && Math.random() < .7});
  } }
function buildHerds(){ const F = X.D.fields || [];
  for (const f of F){ if (HERDS.length > 220) break; if (Math.random() > .28) continue; const [fx, fz, fw, fl, th] = f; const c = Math.cos(th), s = Math.sin(th), side = Math.random() < .5 ? 1 : -1;
    const lx = 0, lz = side * (fl / 2 + rnd(.06, .16)), cx = fx + c * lx - s * lz, cz = fz + s * lx + c * lz; if (Hm(cx, cz) < .03) continue;
    const cow = Math.random() < .4, n = cow ? 3 + ((Math.random() * 5) | 0) : 6 + ((Math.random() * 10) | 0), an = [];
    for (let i = 0; i < n; i++) an.push({x: cx + rnd(-.13, .13), z: cz + rnd(-.13, .13), yaw: rnd(0, TAU), v: 0, t: rnd(0, 8), ph: rnd(0, 9)});
    HERDS.push({x: cx, z: cz, cow, an, r: cow ? .16 : .18}); } }
function stepHerd(h, dt){ for (const a of h.an){ a.t -= dt; if (a.t <= 0){ a.t = rnd(3, 12); a.v = Math.random() < .45 ? rnd(.0015, .004) : 0; a.yaw += rnd(-1.4, 1.4); const d = Math.hypot(a.x - h.x, a.z - h.z); if (d > h.r) a.yaw = Math.atan2(h.z - a.z, h.x - a.x); }
  if (a.v){ const nx = a.x + Math.cos(a.yaw) * a.v * dt, nz = a.z + Math.sin(a.yaw) * a.v * dt; if (Hm(nx, nz) > .03){ a.x = nx; a.z = nz; } else a.yaw += 1; } } }
// birds: flocks live only around the camera (spawned / dropped as the view moves)
function stepFlocks(dt){
  const want = V.d < 90 ? (V.d < 30 ? 14 : 9) : 0;
  for (let i = FLOCKS.length - 1; i >= 0; i--){ const f = FLOCKS[i]; if (Math.hypot(f.x - V.x, f.z - V.z) > Math.max(25, V.d * 1.8) || !want){ FLOCKS.splice(i, 1); } }
  let tries = 0; while (FLOCKS.length < want && tries++ < 6){ const a = rnd(0, TAU), r = rnd(.2, 1) * Math.max(5, V.d * .9), x = V.x + Math.cos(a) * r, z = V.z + Math.sin(a) * r;
    const sea = wet(x, z), coast = sea ? !clearAt(x, z, 3) : (wet(x + 2.5, z) || wet(x - 2.5, z) || wet(x, z + 2.5) || wet(x, z - 2.5));
    const gull = coast || (sea && Math.random() < .5); if (sea && !gull) continue;
    const n = gull ? 5 + ((Math.random() * 9) | 0) : 8 + ((Math.random() * 22) | 0), B = [];
    for (let k = 0; k < n; k++) B.push({ox: rnd(-1, 1), oy: rnd(-1, 1), oz: rnd(-1, 1), ph: rnd(0, TAU), r: rnd(.4, 1)});
    FLOCKS.push({x, z, gull, n, B, yaw: rnd(0, TAU), v: gull ? rnd(.02, .035) : rnd(.03, .05), alt: gull ? rnd(.08, .25) : rnd(.15, .45), spread: gull ? rnd(.12, .3) : rnd(.08, .18), ph: rnd(0, 9), circ: gull && Math.random() < .6, cx: x, cz: z, call: rnd(2, 10)}); }
  for (const f of FLOCKS){ f.ph += dt;
    if (f.circ){ f.yaw += dt * .18; } else f.yaw += Math.sin(f.ph * .13) * dt * .12;
    f.x += Math.cos(f.yaw) * f.v * dt; f.z += Math.sin(f.yaw) * f.v * dt; }
}
// ------------------------------------------------------------ t204: own atmospheric one-shots (synthesised; follows the map sound switch + volume)
const SND = {ctx: null, out: null, nb: null, last: {}};
function sndLevel(){ const A = X.sndA && X.sndA(); if (!A || !A.isOn || !A.isOn()) return 0; let st; try { st = A.state(); } catch (e){ return 0; } if (!st || !st.active || st.ctx !== 'running') return 0; return .5 * (A.getVol() / 100); }
function sndCtx(){ if (SND.ctx) return SND.ctx.state === 'running' ? SND.ctx : null; const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  try { SND.ctx = new AC(); } catch (e){ return null; } const c = SND.ctx; SND.out = c.createGain(); SND.out.gain.value = 1; const comp = c.createDynamicsCompressor(); SND.out.connect(comp); comp.connect(c.destination);
  const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; SND.nb = nb; return c.state === 'running' ? c : null; }
function play(kind, g, pan, force){
  const lv = force ? .5 : sndLevel(); if (lv <= 0 || g < .02) return; const c = sndCtx(); if (!c) return; const now = c.currentTime;
  const gap = {gull: .35, crackle: .05, drum: .25, creak: 1.2, oars: .8, bleat: 3, crow: .6}[kind] || .2; if (SND.last[kind] && now - SND.last[kind] < gap) return; SND.last[kind] = now;
  const G = c.createGain(), P = c.createStereoPanner ? c.createStereoPanner() : null; const vol = clamp(g, 0, 1) * lv * .55; G.gain.value = 0;
  if (P){ P.pan.value = clamp(pan || 0, -1, 1) * .8; G.connect(P); P.connect(SND.out); } else G.connect(SND.out);
  const env = (a, h, r, pk = 1) => { G.gain.setValueAtTime(0, now); G.gain.linearRampToValueAtTime(vol * pk, now + a); G.gain.setValueAtTime(vol * pk, now + a + h); G.gain.exponentialRampToValueAtTime(.0001, now + a + h + r); return now + a + h + r + .05; };
  const noise = (dur) => { const s = c.createBufferSource(); s.buffer = SND.nb; s.loop = true; s.start(now, Math.random()); s.stop(now + dur); return s; };
  if (kind === 'gull'){ const n = 1 + ((Math.random() * 3) | 0); for (let k = 0; k < n; k++){ const t0 = now + k * rnd(.16, .26), o = c.createOscillator(), og = c.createGain(), f0 = rnd(1500, 2100);
      o.type = 'triangle'; o.frequency.setValueAtTime(f0 * .8, t0); o.frequency.linearRampToValueAtTime(f0 * 1.15, t0 + .05); o.frequency.exponentialRampToValueAtTime(f0 * .55, t0 + .22);
      const vb = c.createOscillator(), vg = c.createGain(); vb.frequency.value = 38; vg.gain.value = 60; vb.connect(vg); vg.connect(o.frequency);
      og.gain.setValueAtTime(0, t0); og.gain.linearRampToValueAtTime(vol * .5, t0 + .03); og.gain.exponentialRampToValueAtTime(.0001, t0 + .26); const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1700; bp.Q.value = 1.2;
      o.connect(bp); bp.connect(og); og.connect(P || SND.out); o.start(t0); o.stop(t0 + .3); vb.start(t0); vb.stop(t0 + .3); } return; }
  if (kind === 'crow'){ for (let k = 0; k < 2; k++){ const t0 = now + k * .32, s = c.createBufferSource(); s.buffer = SND.nb; const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = rnd(700, 950); bp.Q.value = 6; const og = c.createGain();
      og.gain.setValueAtTime(0, t0); og.gain.linearRampToValueAtTime(vol * .9, t0 + .02); og.gain.exponentialRampToValueAtTime(.0001, t0 + .22); s.connect(bp); bp.connect(og); og.connect(P || SND.out); s.start(t0, Math.random()); s.stop(t0 + .25); } return; }
  if (kind === 'crackle'){ const s = noise(.08), hp = c.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = rnd(1800, 4200); hp.Q.value = 2.5; s.connect(hp); hp.connect(G); env(.002, .005, rnd(.02, .06)); return; }
  if (kind === 'drum'){ const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(95, now); o.frequency.exponentialRampToValueAtTime(52, now + .25); const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260;
    o.connect(lp); lp.connect(G); const end = env(.004, .02, .45); o.start(now); o.stop(end); const s = noise(.08), bp = c.createBiquadFilter(); bp.type = 'lowpass'; bp.frequency.value = 600; const ng = c.createGain(); ng.gain.value = .35; s.connect(bp); bp.connect(ng); ng.connect(G); return; }
  if (kind === 'creak'){ const o = c.createOscillator(); o.type = 'sawtooth'; const f = rnd(70, 120); o.frequency.setValueAtTime(f, now); o.frequency.linearRampToValueAtTime(f * rnd(1.2, 1.6), now + .5); o.frequency.linearRampToValueAtTime(f * 1.05, now + .9);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = rnd(500, 800); bp.Q.value = 9; const am = c.createOscillator(), ag = c.createGain(); am.frequency.value = rnd(18, 30); ag.gain.value = .5; am.connect(ag); ag.connect(G.gain);
    o.connect(bp); bp.connect(G); const end = env(.15, .45, .35, .55); o.start(now); o.stop(end); am.start(now); am.stop(end); return; }
  if (kind === 'oars'){ for (let k = 0; k < 2; k++){ const t0 = now + k * .7, s = c.createBufferSource(); s.buffer = SND.nb; const bp = c.createBiquadFilter(); bp.type = 'lowpass'; bp.frequency.value = 900; const og = c.createGain();
      og.gain.setValueAtTime(0, t0); og.gain.linearRampToValueAtTime(vol * .6, t0 + .08); og.gain.exponentialRampToValueAtTime(.0001, t0 + .45); s.connect(bp); bp.connect(og); og.connect(P || SND.out); s.start(t0, Math.random()); s.stop(t0 + .5); } return; }
  if (kind === 'bleat'){ const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = rnd(380, 520); const vb = c.createOscillator(), vg = c.createGain(); vb.frequency.value = 7; vg.gain.value = 25; vb.connect(vg); vg.connect(o.frequency);
    const lp = c.createBiquadFilter(); lp.type = 'bandpass'; lp.frequency.value = 900; lp.Q.value = 3; o.connect(lp); lp.connect(G); const end = env(.04, .25, .2, .4); o.start(now); o.stop(end); vb.start(now); vb.stop(end); }
}
function ambSound(kind, x, z, g, near){ const dist = Math.hypot(x - V.x, z - V.z), zoom = 1 - sst(near * 1.2, near * 4, V.d), prox = 1 - sst(V.d * .3 + near * .3, V.d * 1.2 + near, dist); const vv = g * zoom * prox; if (vv < .03) return;
  const sp = new THREE.Vector3(x, .1, z).project(X.camera); play(kind, vv, sp.x); }

// t204: the ocean is one 9000 km quad (2 triangles); its interpolated depth is too coarse up close and the sea surface was drawn over
// low hulls (decks, shields, oars, fishing boats, rowboats). Swap in a subdivided plane with the same extent (cells ~37 km).
function oceanFix(){ let n = 0; X.scene.traverse((o) => { const g = o.geometry, pr = g && g.parameters;
  if (o.isMesh && o.renderOrder === 2 && o.material && o.material.uniforms && o.material.uniforms.watTex && pr && pr.width === 9000 && pr.widthSegments === 1){
    const q = new THREE.PlaneGeometry(9000, 9000, 240, 240); q.rotateX(-Math.PI / 2); q.translate(512, 0, 384); o.geometry = q; g.dispose(); n++; } }); DIAG.oceanFix = n; }
// ------------------------------------------------------------ build
function build(){
  try { oceanFix(); } catch (e){ DIAG.oceanErr = String(e); }
  PS = {foam: new PSys(5000, {horizontal: true, soft: 1.2, ro: 5}), puff: new PSys(3000, {soft: 1.4, ro: 8}), glow: new PSys(2500, {additive: true, soft: 2.2, ro: 9})}; buildFarLights();
  const am = animMat(), sm = new THREE.MeshLambertMaterial({vertexColors: true, side: THREE.DoubleSide});
  const mk = (geo, mat, n, sc) => { const im = new THREE.InstancedMesh(geo, mat, n); im.count = 0; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const ia = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2); ia.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('iAnim', ia); im.userData.ia = ia; im.userData.sc = sc;
    im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); im.instanceColor.setUsage(THREE.DynamicDrawUsage); X.scene.add(im); return im; };
  for (const k of ['merch', 'navy', 'pirate', 'fish']) IM[k] = mk(shipGeo(k), sm, k === 'fish' ? 900 : 360, 1);
  const om = animMat2(3.2); IM.cog = mk(shipGeo2('cog'), sm, 360, 1); IM.barge = mk(shipGeo2('barge'), sm, 200, 1);
  for (const k of ['galley', 'longship', 'row']) IM[k] = mk(shipGeo2(k), om, k === 'row' ? 600 : 240, 1);
  const fm = animMat2(6.0); { const f = footGeo(); IM.c_foot = mk(f.geo, fm, 3000, 1); IM.c_foot.userData.len = f.len; const bn = bannerGeo(); IM.c_banner = mk(bn.geo, am, 400, 1); IM.c_banner.userData.len = bn.len; }
  IM.tent = mk(tentGeo(), sm, 900, 1); IM.tent2 = mk(tent2Geo(), sm, 900, 1); IM.fire = mk(fireGeo(), sm, 200, 1); IM.sheep = mk(sheepGeo(false), am, 2500, 1); IM.cow = mk(sheepGeo(true), am, 1200, 1);
  IM.bird = mk(birdGeo(), birdMat(), 500, 1);
  for (const k of ['wagon', 'merch_c', 'ox', 'rider', 'army', 'walk']){ const c = cartGeo(k === 'merch_c' ? 'merch' : k); IM['c_' + k] = mk(c.geo, am, k === 'walk' ? 1600 : 1300, 1); IM['c_' + k].userData.len = c.len; }
  buildRoads(); for (let i = 0; i < 1000; i++) CARS.push(newCar());
  for (const c of CARS){ stepCar(c, 0); }
  buildFish(); buildCamps(); buildHerds(); try { buildBarges(); } catch (e){ DIAG.riverErr = String(e); }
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
    const DENS = [.35, .6, 1, 1, 1.6, 2.6, 3.4];   // some lanes crowded, some nearly empty
    for (const l of LANES){ l.dens = /coast/.test(l.name) ? 2.2 : DENS[(l.id * 5 + 3) % DENS.length]; const north = l.a.z < 200 || l.b.z < 200, south = l.a.z > 1000 || l.b.z > 1000;
      const n = Math.max(1, Math.round(l.tot / tot * 380 * l.dens));
      for (let i = 0; i < n; i++){ const r = Math.random(); const kind = north && r < .35 ? 'longship' : south && r < .3 ? 'galley' : r < .5 ? 'merch' : r < .78 ? 'cog' : r < .9 ? 'galley' : 'longship';
        const s = newShip(kind, l); SHIPS.push(s);
        if ((kind === 'merch' || kind === 'cog') && Math.random() < .2){ const e = newShip('navy', l); e.lead = s; s.escort = e; SHIPS.push(e); }
        if (kind === 'merch' && Math.random() < .18){ for (let q = 0; q < 2; q++){ const c2 = newShip(Math.random() < .5 ? 'cog' : 'merch', l, clamp(s.s - 1.4 * (q + 1), 0, l.tot)); c2.rev = s.rev; c2.v = s.v; c2.off = s.off; SHIPS.push(c2); } } } }
    for (let k = 0; k < 14; k++){ const l = LANES[(Math.random() * LANES.length) | 0]; const s = newShip('navy', l); SHIPS.push(s); }   // patrols
    // ships riding at anchor off every harbour (static, cheap) - harbours feel busy
    for (const nd of NODES){ if (!nd.h) continue; const n = 6 + ((Math.random() * 9) | 0);
      for (let k = 0, tries = 0; k < n && tries < 80; tries++){ const a = rnd(0, TAU), r = rnd(.8, 4.5), x = nd.x + Math.cos(a) * r, z = nd.z + Math.sin(a) * r; if (!clearAt(x, z, .45) || Hm(x, z) > -.04 || !wet(x + .5, z) || !wet(x - .5, z) || !wet(x, z + .5) || !wet(x, z - .5)) continue;
        const kind = ['merch', 'cog', 'cog', 'galley', 'longship', 'navy'][(Math.random() * 6) | 0]; ANCH.push({kind, x, z, yaw: rnd(0, TAU), ph: rnd(0, 9), len: newShip(kind, LANES[0]).len, state: 'dock', sink: 0, smoke: 0, foamT: 0}); k++; } }
    for (const s of SHIPS) stepShip(s, 0);
    // pirates haunt the open-sea stretches of the long lanes (homes = mid-lane points pushed offshore)
    const long = LANES.filter((l) => l.tot > 300);
    for (let k = 0; k < 11 && long.length; k++){ const l = long[k % long.length]; at(l, l.tot * rnd(.3, .7), _p); const p = openSeaPt(_p.x, _p.z, 40); if (!p) continue;
      PIR.push({kind: 'pirate', x: p[0], z: p[1], yaw: rnd(0, TAU), hx: _p.x, hz: _p.z, hl: l, state: 'roam', scan: 0, cool: rnd(20, 90), ph: rnd(0, 9), len: .46, foamT: 0, sink: 0, vis: false, ln: null, s: 0}); }
  });
  let ji = 0; const run = () => { const t0 = performance.now(); while (ji < jobs.length && performance.now() - t0 < 25){ try { jobs[ji](); } catch (e){ console.warn('life job', ji, e); } ji++; } if (ji < jobs.length) setTimeout(run, 30); };
  setTimeout(run, 400);
}


// t218: distant ship lights — tiny warm pinpoints that stay visible at ANY zoom (the close glow quads shrink below a pixel far away).
let FARL = null;
function buildFarLights(){
  const N = 3000, g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aA', new THREE.BufferAttribute(new Float32Array(N), 1).setUsage(THREE.DynamicDrawUsage));
  const m = new THREE.ShaderMaterial({transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: {px: {value: 3}, fogK: X.U.fogK},
    vertexShader: `attribute float aA; uniform float px, fogK; varying float vA; void main(){ vec4 mv = viewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = px;
      float d = -mv.z; vA = aA * (1.0 - 0.55 * (1.0 - exp(-fogK * fogK * d * d))); }`,
    fragmentShader: `varying float vA; void main(){ vec2 q = gl_PointCoord - .5; float r = length(q) * 2.0; if (r > 1.0) discard;
      float core = smoothstep(1.0, .25, r), halo = pow(1.0 - r, 3.0) * .5; gl_FragColor = vec4(mix(vec3(1.0, .62, .28), vec3(1.0, .9, .7), core) * (core + halo) * vA, 1.0); }`});
  FARL = {pts: new THREE.Points(g, m), g, m, n: 0, N}; FARL.pts.frustumCulled = false; FARL.pts.renderOrder = 9; X.scene.add(FARL.pts);
}
function farLamp(x, y, z, a){ if (!FARL || FARL.n >= FARL.N || a < .02) return; const i = FARL.n++; FARL.g.attributes.position.array.set([x, y, z], i * 3); FARL.g.attributes.aA.array[i] = a; }
function flushFarLights(k){
  if (!FARL) return; const n = FARL.n; FARL.pts.visible = n > 0 && k > .01;
  if (n){ for (const a of [FARL.g.attributes.position, FARL.g.attributes.aA]){ a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; } }
  FARL.m.uniforms.px.value = Math.max(2.2, X.renderer.getPixelRatio() * 2.6); FARL.n = 0;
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
  for (const b of BARGES) stepBarge(b, dt);
  if (V.d < 60) for (const h of HERDS){ if (Math.abs(h.x - V.x) < 40 && Math.abs(h.z - V.z) < 40) stepHerd(h, dt); }
  stepFlocks(dt);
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
    const moving = s.state === 'sail' || s.state === 'roam' || s.state === 'chase' || s.state === 'flee' || s.state === 'help' || s.wp;
    put(im, s.x, y, s.z, s.yaw, roll, pitch, sc, s.ph, moving ? 1 : 0);   // (Euler: x = roll about the length axis after yaw)
    if (V.d < 30 && !sink){ if (Math.random() < dt / 9) ambSound('creak', s.x, s.z, s.kind === 'row' || s.kind === 'fish' ? .35 : .6, 2); if (moving && (s.kind === 'galley' || s.kind === 'longship' || s.kind === 'row') && Math.random() < dt / 2.5) ambSound('oars', s.x, s.z, .4, 1.5); }
    if (moving && !sink && V.d < 300){ s.foamT -= dt; if (s.foamT <= 0){ s.foamT = .28; const ca = Math.cos(s.yaw), sa = Math.sin(s.yaw), bx = s.x - ca * sc * .45, bz = s.z - sa * sc * .45;
        FX.foam.push({x: bx, z: bz, vx: -sa * .012, vz: ca * .012, s0: sc * .18, s1: sc * .7, age: 0, life: 7, a: .42}); FX.foam.push({x: bx, z: bz, vx: sa * .012, vz: -ca * .012, s0: sc * .18, s1: sc * .7, age: 0, life: 7, a: .42});
        if (s.kind !== 'fish') FX.foam.push({x: s.x + ca * sc * .5, z: s.z + sa * sc * .5, vx: 0, vz: 0, s0: sc * .12, s1: sc * .3, age: 0, life: 1.5, a: .5}); } }
    if (s.smoke > 0 && !sink){ s.smoke -= dt; if (Math.random() < dt * 3) FX.puff.push({x: s.x, y: .12, z: s.z, vx: .01, vy: .02, vz: .005, s0: .05, s1: .35, age: 0, life: 5, r: .3, g: .28, b: .27, a: .5}); }
    if (nk > .02 && !sink){ const ca = Math.cos(s.yaw), sa = Math.sin(s.yaw); lamp(s.x - ca * sc * .4, .16 * sc / .45, s.z - sa * sc * .4, nk); if (s.kind !== 'fish') lamp(s.x + ca * sc * .05, .62 * sc / .45 + .05, s.z + sa * sc * .05, nk * .7); }
    const dd = Math.hypot(s.x - V.x, s.z - V.z); pShip = Math.max(pShip, 1 - sst(.3, 2.6, dd));
  };
  if (shipR){
    for (const s of SHIPS){ if (!s.alive || !shipVis(s) || !readyLanes) continue; drawShip(s, IM[s.kind] || IM.merch, s.len); }
    if (V.d < 260) for (const a of ANCH){ if (!shipVis(a)) continue; a.yaw += Math.sin(T * .05 + a.ph) * dt * .02; drawShip(a, IM[a.kind] || IM.merch, a.len); }
    if (V.d < 200) for (const b of BARGES){ if (Math.abs(b.x - V.x) > shipR * .8 || Math.abs(b.z - V.z) > shipR * .8) continue; drawShip(b, IM.barge, b.len); }
    for (const p of PIR){ if (!shipVis(p)) continue; drawShip(p, IM.pirate, p.len); }
    if (V.d < 220) for (const f of FISH){ if (Math.abs(f.x - V.x) > shipR * .7 || Math.abs(f.z - V.z) > shipR * .7) continue; f.state = f.wait > 0 ? 'wait' : 'sail'; drawShip(f, f.kind === 'row' ? IM.row : IM.fish, f.len); }
  }
  // ---- carts / riders / walkers (close zoom only)
  const carR = fp ? 6 : V.d < 140 ? Math.max(10, V.d * 1.7) : 0;
  if (carR){
    for (const c of CARS){ if (Math.abs(c.x - V.x) > carR || Math.abs(c.z - V.z) > carR) continue;
      const army = c.kind === 'army', key = c.kind === 'merch' ? 'c_merch_c' : 'c_' + c.kind; let im = IM[key]; const len = im.userData.len, S = (c.kind === 'walk' ? .045 : .16) / len * (c.kind === 'walk' ? 1.2 : len / 6.2);
      const moving = c.wait > 0 ? 0 : 1, gap = (len + (army ? .4 : 1.2)) * S, SF = .05, gapF = .018;
      if (army && moving && V.d < 45 && Math.random() < dt * 1.6) ambSound('drum', c.x, c.z, .5, 3);
      let dist = 0;
      for (let i = 0; i < c.n; i++){ let x = c.x, z = c.z, yaw = c.yaw; let ki = im, Si = S;
        if (army){ const ban = i === 0 || i % 9 === 0, rider = !ban && i % 9 < 2; ki = ban ? IM.c_banner : rider ? IM.c_army : IM.c_foot; Si = ban || rider ? S : SF; if (i){ dist += ban || rider ? gap : (i % 3 === 0 ? gapF * 2.6 : 0); } }
        else dist = gap * i;
        if (i){ const q = trailAt(c, dist); if (!q) break; x = q[0]; z = q[1]; yaw = q[2]; if (army && ki === IM.c_foot){ const lat = ((i % 3) - 1) * .02, nx = -Math.sin(yaw), nz = Math.cos(yaw); x += nx * lat; z += nz * lat; } }
        const y = groundY(x, z); put(ki, x, y, z, yaw, 0, 0, Si, c.ph + i * 1.3, moving, c.tint);
        if (moving && i === c.n - 1 && c.kind !== 'walk' && V.d < 60 && Math.random() < dt * 2.2 && y > .03){ const ca = Math.cos(yaw), sa = Math.sin(yaw); const back = len * S * .6;
          FX.puff.push({x: x - ca * back, y: y + .01, z: z - sa * back, vx: rnd(-.002, .002), vy: .004, vz: rnd(-.002, .002), s0: S * .9, s1: S * 3.5, age: 0, life: 2.6, r: .6, g: .52, b: .4, a: .28}); }
        if (nk > .02 && c.lamp && i === 0 && c.kind !== 'walk') { const ca = Math.cos(yaw), sa = Math.sin(yaw); lamp(x + ca * len * S * .45, y + 2.2 * S, z + sa * len * S * .45, nk * .9); }
      }
      pCar = Math.max(pCar, (1 - sst(.15, 1.4, Math.hypot(c.x - V.x, c.z - V.z))) * (c.kind === 'walk' ? .3 : 1));
    }
  }
  // ---- camps (tents + campfire + smoke; glow at night)
  if (V.d < 160){ const R = Math.max(8, V.d * 1.6);
    for (const c of CAMPS){ if (Math.abs(c.x - V.x) > R || Math.abs(c.z - V.z) > R) continue;
      const near = V.d < 70;
      if (near){ for (const t of c.tents){ put(t[3] ? IM.tent2 : IM.tent, t[0], groundY(t[0], t[1]) - .002, t[1], t[2], 0, 0, .03, 0, 0, .9 + (t[2] % .2)); }
        put(IM.fire, c.x, c.y, c.z, c.ph, 0, 0, .022); }
      const fl = .75 + .25 * Math.sin(T * 11 + c.ph) * Math.sin(T * 7.3 + c.ph * 2);
      if (near) lamp(c.x, c.y + .008, c.z, (.35 + nk * .9) * fl, 1.15);
      c.smokeT -= dt; if (c.smokeT <= 0){ c.smokeT = near ? .5 : 1.2; FX.puff.push({x: c.x + rnd(-.004, .004), y: c.y + .01, z: c.z + rnd(-.004, .004), vx: .004 + rnd(-.002, .002), vy: .022, vz: rnd(-.002, .002), s0: .012, s1: .12, age: 0, life: rnd(7, 10), r: .55, g: .54, b: .53, a: .38}); }
      if (V.d < 14 && Math.random() < dt * 5) ambSound('crackle', c.x, c.z, .45 * fl, .8); } }
  // ---- herds near farms
  if (V.d < 45){ const hs = clamp(V.d / 10, 1, 2); for (const h of HERDS){ if (Math.abs(h.x - V.x) > 30 || Math.abs(h.z - V.z) > 30) continue; const im = h.cow ? IM.cow : IM.sheep;
      for (const a of h.an) put(im, a.x, groundY(a.x, a.z) - .001, a.z, a.yaw, 0, 0, (h.cow ? .03 : .024) * hs, a.ph, a.v ? .5 : 0, .92 + (a.ph % .16));
      if (V.d < 10 && !h.cow && Math.random() < dt / 25) ambSound('bleat', h.x, h.z, .3, .6); } }
  // ---- birds
  for (const f of FLOCKS){ const gy = f.gull ? 0 : Math.max(0, Hm(f.x, f.z)); const ca = Math.cos(f.yaw), sa = Math.sin(f.yaw);
    for (const b of f.B){ const t = f.ph * .3 + b.ph, ox = (b.ox + Math.sin(t) * .3) * f.spread, oz = (b.oz + Math.cos(t * .8) * .3) * f.spread, oy = (b.oy * .4 + Math.sin(t * 1.7) * .15) * f.spread;
      const x = f.x + ox * ca - oz * sa, z = f.z + ox * sa + oz * ca, glide = f.gull && Math.sin(t * .7) > .2 ? 1 : 0;
      put(IM.bird, x, gy + f.alt + oy, z, f.yaw + Math.sin(t) * .25, 0, Math.sin(t * .9) * .2, ((f.gull ? .011 : .008) * b.r + .004) * clamp(V.d / 6, 1, 4), b.ph * 3, glide, f.gull ? 1 : .13); }
    f.call -= dt; if (f.call <= 0){ f.call = f.gull ? rnd(3, 9) : rnd(6, 16); ambSound(f.gull ? 'gull' : 'crow', f.x, f.z, f.gull ? .45 : .3, 2); } }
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
  // far pinpoints: fade in as the close glow quads become sub-pixel (d > ~140), full from ~420 out to the farthest zoom
  { const fk = sst(140, 420, V.d) * nk;
    if (fk > .01 && readyLanes){ for (const s of SHIPS){ if (!s.alive || (s.sink > 0)) continue; farLamp(s.x, .12, s.z, fk * .95); }
      for (const a of ANCH){ if (a.sink > 0) continue; farLamp(a.x, .12, a.z, fk * .8); } for (const p of PIR){ if (p.sink > 0) continue; farLamp(p.x, .12, p.z, fk * .7); } }
    flushFarLights(fk); }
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
    bench: (n = 30) => { const t0 = performance.now(); for (let i = 0; i < n; i++) tick(1 / 60); const tk = (performance.now() - t0) / n; let inst = 0, dc = 0; for (const k in IM) if (IM[k].isInstancedMesh && IM[k].count){ inst += IM[k].count; dc++; } return {tickMs: +tk.toFixed(2), inst, dc, vis: Object.fromEntries(Object.entries(IM).filter(([, v]) => v.isInstancedMesh && v.count).map(([k, v]) => [k, v.count]))}; },
    life2: () => ({oceanFix: DIAG.oceanFix, oceanErr: DIAG.oceanErr, barges: BARGES.length, rivers: DIAG.rivers, riverCells: DIAG.riverCells, riverErr: DIAG.riverErr, camps: CAMPS.length, herds: HERDS.length, flocks: FLOCKS.length, anch: ANCH.length, ships: SHIPS.length, kinds: SHIPS.reduce((o, s) => (o[s.kind] = (o[s.kind] || 0) + 1, o), {}), armies: CARS.filter((c) => c.kind === 'army').length, cars: CARS.length, fish: FISH.length}),
    camp: (i) => CAMPS[i] && {x: CAMPS[i].x, z: CAMPS[i].z}, herd: (i) => HERDS[i] && {x: HERDS[i].x, z: HERDS[i].z}, anch: (i) => ANCH[i] && {x: ANCH[i].x, z: ANCH[i].z}, barge: (i) => BARGES[i] && {x: BARGES[i].x, z: BARGES[i].z}, army: () => { const c = CARS.find((q) => q.kind === 'army'); return c && {x: c.x, z: c.z, n: c.n}; }, shipK: (k, j = 0) => { const L = SHIPS.filter((q) => q.kind === k && q.state === 'sail' && !q.sink); const s = L[j % Math.max(1, L.length)]; return s && {x: s.x, z: s.z, yaw: s.yaw, sink: s.sink, st: s.state}; },
    _snd: () => { const out = {}; for (const k of ['gull', 'crow', 'crackle', 'drum', 'creak', 'oars', 'bleat']){ try { SND.last[k] = 0; play(k, .5, 0, true); out[k] = 'ok'; } catch (e){ out[k] = String(e); } } return [out, SND.ctx && SND.ctx.state]; },
    _beast: (k, t) => { if (k === 'dragon'){ BEAST.nextD = 0; if (t != null) BEAST.dbgT = t; } if (k === 'serpent') BEAST.nextS = 0; }};   // test hook only (console), no UI
  return {tick, probe, api};
}
