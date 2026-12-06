// t200 — 3D harita: HAVA DURUMU + MEVSİMLER (2D haritadaki kademeli hava sisteminin 3D karşılığı). Ayrı modül; map3d.js yalnızca init/tick/probe çağırır.
// Kademeler (yeni hücre olasılığı): 1 hafif çisenti (%46), 2 sık bulut + yağmur (%28), 3 kara bulut + yağmur (%17), 4 gök gürültülü fırtına + şimşek (%9, aynı anda en çok 2),
// 5 hortumlu fırtına: kendi zamanlayıcısı, açılışta asla yok, ilki 5-8 dk sonra, en çok 1. Güney Topraklarında yağmur/fırtına yok (arada kum fırtınası).
// Yüksek dağlarda ve kuzeyde kar, Karduwh ormanlarında rüzgâr esintileri; mevsim döngüsü (zemin tonu, kışın kar örtüsü). "Mevsim ve hava" düğmesi hepsini kapatır.
import * as THREE from './vendor/three/three.module.min.js';
let X;
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sst = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const Hm = (x, z) => X.yMesh(x, z);
const SOUTH = (x, z) => x > 400 && x < 1090 && z > 1690 && z < 2040;          // Güney Toprakları
const KARD = {x: 546, z: 425, r: 42};                                        // Karduwh Ormanları
const SEASON_LEN = 480;                                                      // 2 gün-gece döngüsü = 1 mevsim (yıl 32 dk)
let WX_ON = (() => { try { return localStorage.getItem('ulv-m3d-wx') !== '0'; } catch (e){ return true; } })();
const active = () => WX_ON && X.clouds();
const TI = [null, {w: .46, r: [22, 34], life: [40, 80], dark: 0, rain: .35}, {w: .28, r: [28, 42], life: [50, 95], dark: .4, rain: .62},
  {w: .17, r: [32, 48], life: [60, 105], dark: .72, rain: .86}, {w: .09, r: [36, 54], life: [65, 110], dark: 1, rain: 1}, {w: 0, r: [40, 52], life: [85, 115], dark: 1, rain: 1}];
const NC = 4, cells = Array.from({length: NC}, () => ({x: -1e4, z: -1e4, r: 30, a: 0, fl: 0, life: 0, age: 0, vx: 0, vz: 0, next: 0, f2: 0, tier: 0, dark: 0, rain: 0, seed: Math.random() * 100}));
let T = 0, clockOn = 0, cap = 1 + ((Math.random() * 2) | 0), nextCap = rnd(90, 200), nextSpawn = rnd(3, 10), nextT5 = rnd(300, 480);
const sand = {x: 0, z: 0, r: 60, a: 0, life: 0, age: 0, vx: 0, vz: 0, next: rnd(30, 90)};
const gust = {a: 0, t: 0, next: rnd(8, 25), dir: 0};
const V = {x: 0, z: 0, d: 1000};
const SEA = {v: new THREE.Vector4(0, 0, 0, 0), u: null, p: 0, k: 0};   // x: autumn, y: winter, z: spring, w: on

function rr(a){ return a[0] + Math.random() * (a[1] - a[0]); }
const alive = (c) => c.age < c.life;
const nTier = (lo) => cells.filter((c) => alive(c) && c.tier >= lo).length;
function landPt(cx, cz, R){ for (let i = 0; i < 40; i++){ const a = rnd(0, 6.283), r = Math.sqrt(Math.random()) * R, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; if (Hm(x, z) > .05 || Hm(x + 20, z) > .05) return [x, z]; } return null; }
function spawn(c, tier){
  const P = TI[tier], r = rr(P.r); let ok = false, x = 0, z = 0;
  for (let i = 0; i < 30 && !ok; i++){
    const near = Math.random() < .7 && V.d < 900, p = near ? landPt(V.x - 60, V.z, clamp(V.d * 1.6, 120, 420)) : landPt(1000, 900, 1100); if (!p) continue; [x, z] = p;
    if (SOUTH(x, z) || SOUTH(x + 60, z + 20)) continue;
    if (cells.some((o) => o !== c && alive(o) && Math.hypot(o.x - x, o.z - z) < o.r + r + 30)) continue;
    if (Math.hypot(x - V.x, z - V.z) < r * 1.2 && T < 30) continue;   // not right on top of the viewer at load
    ok = true;
  }
  if (!ok) return false;
  Object.assign(c, {x, z, r, tier, dark: P.dark, rain: P.rain, age: 0, life: Math.min(118, rr(P.life)), a: 0, fl: 0, vx: rnd(.25, .55), vz: rnd(-.08, .2), next: T + rnd(5, 10), seed: Math.random() * 100, bolts: 0, torn: tier === 5 ? {ox: rnd(-.3, .3), oz: rnd(-.3, .3), ph: rnd(0, 6)} : null});
  return true;
}
function pickTier(){ let u = Math.random(), k = 1; for (; k < 4; k++){ if (u < TI[k].w) break; u -= TI[k].w; } if (k === 4 && (nTier(4) >= 2 || clockOn < 45)) k = 3; return k; }
function stepCells(dt){
  const on = active(); if (on) clockOn += dt;
  if (on){
    nextCap -= dt; if (nextCap <= 0){ const u = Math.random(); cap = u < .12 ? 0 : u < .4 ? 1 : u < .72 ? 2 : u < .92 ? 3 : 4; nextCap = rnd(90, 200); }
    nextT5 -= dt; if (nextT5 <= 0){ const f = nTier(5) < 1 && nTier(4) < 2 ? cells.find((c) => !alive(c)) : null; if (f && spawn(f, 5)) nextT5 = 1e9; else nextT5 = 20; }
    nextSpawn -= dt; if (nextSpawn <= 0){ nextSpawn = rnd(8, 30); if (cells.filter(alive).length < cap){ const f = cells.find((c) => !alive(c)); if (f) spawn(f, pickTier()); } }
  }
  for (const c of cells){
    if (!alive(c)){ if (c.tier){ if (c.tier === 5) nextT5 = rnd(480, 900); c.tier = 0; c.a = 0; c.x = -1e4; } continue; }
    if (!on) c.life = Math.min(c.life, c.age + 5);
    c.age += dt; c.x += c.vx * dt; c.z += c.vz * dt;
    if (SOUTH(c.x + c.r * .5, c.z)) c.life = Math.min(c.life, c.age + 10);
    const fin = c.tier >= 4 ? 14 : 10; c.a = clamp(Math.min(c.age / fin, (c.life - c.age) / fin), 0, 1);
    if (c.tier >= 4 && c.a > .3){ if (T > c.next && bolts.filter((b) => b.t < .7).length < 2){ c.f2 = T; c.next = T + rnd(3, 11); strike(c); }
      const e = T - c.f2; c.fl = e < 0 || e > .7 ? 0 : e < .08 ? 1 : e < .16 ? .25 : e < .24 ? .8 : Math.max(0, .8 - (e - .24) * 2); } else c.fl = 0;
  }
  // sandstorm over the Southern Lands
  if (!on){ sand.a = Math.max(0, sand.a - dt / 5); if (sand.a <= 0) sand.age = sand.life; }
  else if (sand.age >= sand.life){ sand.a = 0; sand.next -= dt; if (sand.next <= 0){ for (let k = 0; k < 30; k++){ const x = rnd(480, 1000), z = rnd(1760, 1990); if (Hm(x, z) > .05){ Object.assign(sand, {x: x - 40, z, r: rnd(55, 85), age: 0, life: rnd(70, 115), vx: rnd(.5, .9), vz: rnd(-.15, .15)}); break; } } sand.next = rnd(140, 300); } }
  else { sand.age += dt; sand.x += sand.vx * dt; sand.z += sand.vz * dt; sand.a = clamp(Math.min(sand.age / 18, (sand.life - sand.age) / 20), 0, 1); }
  // Karduwh wind gusts
  gust.next -= dt; if (gust.next <= 0 && on){ gust.t = rnd(5, 9); gust.next = rnd(18, 40); gust.dir = rnd(-.6, .6); }
  gust.t = Math.max(0, gust.t - dt); gust.a += ((gust.t > 0 ? 1 : 0) - gust.a) * Math.min(1, dt * 1.5);
}

// ------------------------------------------------------------ materials
const NOISE = `float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p){ float s = 0.0, a = .5; for (int i = 0; i < 5; i++){ s += vn(p) * a; p = p * 2.03 + 17.1; a *= .5; } return s; }`;
const FOG = 'float fogF(float d){ return 1.0 - exp(-fogK * fogK * d * d); }';
let CLM, VEIL, BOLT, TORN, RAINP, SNOWP, SANDP, LEAFP, FLASH;
const SLICES = 7;
function instGeo(base, n, attrs){ const g = new THREE.InstancedBufferGeometry(); g.index = base.index; for (const k in base.attributes) g.setAttribute(k, base.attributes[k]); const A = {};
  for (const [k, s] of attrs){ A[k] = new THREE.InstancedBufferAttribute(new Float32Array(n * s), s); A[k].setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, A[k]); } g.instanceCount = 0; return {g, A}; }
function buildClouds(){
  const pg = new THREE.PlaneGeometry(2, 2, 1, 1); pg.rotateX(-Math.PI / 2);
  const {g, A} = instGeo(pg, NC * SLICES + SLICES, [['iC', 4], ['iP', 4], ['iS', 2]]);
  const m = new THREE.ShaderMaterial({transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: {time: X.U.time, sunCol: X.U.sunCol, skyCol: X.U.skyCol, fogCol: X.U.fogCol, fogK: X.U.fogK, nightK: X.U.nightK, camPos: X.U.camPos},
    vertexShader: `attribute vec4 iC; attribute vec4 iP; attribute vec2 iS; varying vec3 vP; varying vec4 vC; varying vec4 vI; varying vec2 vS;
      void main(){ vC = iC; vI = iP; vS = iS; vec3 w = vec3(iC.x, iP.w, iC.y) + position * vec3(iC.z * 1.3, 1.0, iC.z * 1.3); vP = w; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
    fragmentShader: `uniform float time, nightK, fogK; uniform vec3 sunCol, skyCol, fogCol, camPos; varying vec3 vP; varying vec4 vC; varying vec4 vI; varying vec2 vS; ${NOISE} ${FOG}
      void main(){
        vec2 q = (vP.xz - vC.xy) / vC.z; float r = length(q); if (r > 1.3) discard;
        float k = vI.x, sl = vS.x, sand = vS.y;
        vec2 u = vP.xz * mix(.05, .09, sand) + vec2(time * mix(.006, .03, sand), 0.0) + vC.w;
        float n = fbm(u + sl * .37) * .75 + fbm(u * 3.1 - sl * .7) * .35;
        float lo = fbm(q * 1.7 + vC.w * 3.1) - .5; float shape = 1.0 - smoothstep(.2, 1.2, r + lo * 1.25 + (n - .55) * .55);
        float th = mix(.40, .26, k) + abs(sl - 3.0) * .045;
        float d = smoothstep(th, th + .24, shape * (.55 + n * .7));
        if (d < .01) discard;
        float lit = clamp(.6 + (n - .5) * .9 + (sl - 3.0) * .07, .25, 1.1);
        float above = smoothstep(-.3, .6, camPos.y - vI.w); vec3 cl = mix(vec3(.93, .94, .96), mix(vec3(.30, .32, .36), vec3(.70, .72, .76), above), k);
        cl = mix(cl, vec3(.86, .56, .30), sand);
        vec3 base = cl * (skyCol * .85 + sunCol * .38) * lit;
        base *= 1.0 - nightK * .55;
        base += vec3(.75, .82, 1.0) * vI.z * clamp(1.2 - r, 0.0, 1.0) * (.25 + n * .9) * .8;
        float dist = length(vP - camPos);
        float a = d * mix(.5 + .4 * k, .55, sand) * vI.y * smoothstep(.4, 5.0, dist); a *= mix(.03, 1.0, smoothstep(10.0, 70.0, dist)); float nearC = 1.0 - smoothstep(4.0, 16.0, dist); a *= 1.0 - nearC * (1.0 - smoothstep(.3, 2.2, abs(camPos.y - vP.y))) * .85;
        gl_FragColor = vec4(mix(base, fogCol, fogF(dist) * .8), a);
      }`});
  CLM = {mesh: new THREE.Mesh(g, m), A, g}; CLM.mesh.frustumCulled = false; CLM.mesh.renderOrder = 11; X.scene.add(CLM.mesh);
  // rain veils (far): open cylinders under the cloud with falling streaks
  const cg = new THREE.CylinderGeometry(1, 1, 1, 28, 1, true); cg.translate(0, .5, 0);
  const v = instGeo(cg, NC + 1, [['iC', 4], ['iP', 4]]);
  const vm = new THREE.ShaderMaterial({transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: {time: X.U.time, fogCol: X.U.fogCol, fogK: X.U.fogK, nightK: X.U.nightK, skyCol: X.U.skyCol, camPos: X.U.camPos},
    vertexShader: `attribute vec4 iC; attribute vec4 iP; varying vec3 vP; varying vec2 vU; varying vec4 vI; varying vec3 vCn; void main(){ vI = iP; vCn = iC.xyz; vU = vec2(atan(position.z, position.x), position.y);
      vec3 w = vec3(iC.x, 0.0, iC.y) + position * vec3(iC.z, iP.w, iC.z); w.x += position.y * iP.w * .12; vP = w; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
    fragmentShader: `uniform float time, fogK, nightK; uniform vec3 fogCol, skyCol, camPos; varying vec3 vP; varying vec2 vU; varying vec4 vI; varying vec3 vCn; ${NOISE} ${FOG}
      void main(){ float s = vn(vec2(vU.x * 60.0, vU.y * 3.0 + time * 1.6)) * .6 + vn(vec2(vU.x * 170.0, vU.y * 9.0 + time * 3.1)) * .4;
        float a = smoothstep(.25, .8, s) * vI.y * smoothstep(0.0, .15, vU.y) * smoothstep(1.0, .7, vU.y);
        float dist = length(vP - camPos); a *= smoothstep(1.0, 12.0, dist) * (vI.x > .5 ? .0 : 1.0) * mix(.15, 1.0, smoothstep(vCn.z * .7, vCn.z * 1.4, length(camPos.xz - vCn.xy)));
        vec3 c = mix(vec3(.62, .66, .72), vec3(.82, .58, .36), vI.x) * (skyCol * 1.2 + .25) * (1.0 - nightK * .6);
        gl_FragColor = vec4(mix(c, fogCol, fogF(dist) * .7), a * .32); }`});
  VEIL = {mesh: new THREE.Mesh(v.g, vm), A: v.A, g: v.g}; VEIL.mesh.frustumCulled = false; VEIL.mesh.renderOrder = 10; X.scene.add(VEIL.mesh);
}
// near-camera precipitation: GPU-animated quads wrapped in a box around the camera (no CPU per particle)
function precip(n, kind){
  const q = new THREE.PlaneGeometry(1, 1); const g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
  const o = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) o[i] = Math.random(); g.setAttribute('iO', new THREE.InstancedBufferAttribute(o, 4)); g.instanceCount = n;
  const u = {time: X.U.time, box: {value: new THREE.Vector4(0, 0, 0, 1)}, k: {value: 0}, wind: {value: new THREE.Vector2(0, 0)}, skyCol: X.U.skyCol, sunCol: X.U.sunCol, nightK: X.U.nightK, flash: {value: 0}};
  const P = {rain: ['vec3(0.0, -fract(o.y + time * .55 * (1.0 + o.w * .4)), 0.0)', 'vec2(.0011, .024)', 'vec3(.78, .82, .9)', '.24'],
    snow: ['vec3(sin(time * .6 + o.w * 9.0) * .04, -fract(o.y + time * .045 * (1.0 + o.w * .5)), cos(time * .5 + o.w * 7.0) * .04)', 'vec2(.0058, .0058)', 'vec3(1.0, 1.0, 1.0)', '.9'],
    sand: ['vec3(fract(o.x + time * .5 * (1.0 + o.w)) - o.x, sin(time * 2.0 + o.w * 20.0) * .02, 0.0)', 'vec2(.03, .0035)', 'vec3(.86, .62, .38)', '.35'],
    leaf: ['vec3(fract(o.x + time * .22 * (1.0 + o.w)) - o.x, sin(time * 3.0 + o.w * 30.0) * .03 - fract(time * .03 + o.z) * .2, sin(time * 2.0 + o.w * 11.0) * .05)', 'vec2(.006, .004)', 'mix(vec3(.45, .55, .18), vec3(.8, .55, .16), o.w)', '.85']}[kind];
  const m = new THREE.ShaderMaterial({transparent: true, depthWrite: false, uniforms: u,
    vertexShader: `uniform float time; uniform vec4 box; uniform vec2 wind; attribute vec4 iO; varying vec2 vU; varying vec4 vO;
      void main(){ vec4 o = iO; vO = o; vU = uv; vec3 m = ${P[0]}; vec3 p = fract(o.xyz + m) - .5; p.xz += wind * (p.y + .5) * .3;
        vec3 w = box.xyz + p * box.w; vec4 mv = viewMatrix * vec4(w, 1.0);
        vec2 sz = ${P[1]} * box.w * (.7 + o.w * .6); ${kind === 'rain' ? 'vec4 m2 = viewMatrix * vec4(w + vec3(wind.x * .3, 1.0, wind.y * .3) * sz.y, 1.0); vec2 dir = normalize((m2.xy - mv.xy) + 1e-5); vec2 side = vec2(dir.y, -dir.x); mv.xy += side * position.x * sz.x + dir * position.y * sz.y;' : 'mv.xy += position.xy * sz;'}
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float k, nightK, flash; uniform vec3 skyCol, sunCol; varying vec2 vU; varying vec4 vO;
      void main(){ vec4 o = vO; ${kind === 'rain' ? 'float a = (1.0 - abs(vU.x - .5) * 2.0) * smoothstep(0.0, .4, vU.y);' : 'float a = pow(max(0.0, 1.0 - length(vU - .5) * 2.0), 1.3);'}
        vec3 c = ${P[2]} * (skyCol * .9 + sunCol * .3 + .15) * (1.0 - nightK * .5) + flash * .6;
        gl_FragColor = vec4(c, a * k * ${P[3]}); }`});
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 12; mesh.visible = false; X.scene.add(mesh); return {mesh, u};
}
// lightning bolts: jagged ribbons (camera-facing), additive, short-lived
const bolts = [];
function strike(c){
  const a = Math.random() * 6.283, r = Math.random() * c.r * .6, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r, y0 = Math.max(0, Hm(x, z)), y1 = 6.8;
  const pts = []; let px = x, pz = z; const N = 14; for (let i = 0; i <= N; i++){ const t = i / N; pts.push([px, y1 + (y0 - y1) * t, pz]); px += rnd(-.5, .5); pz += rnd(-.5, .5); }
  const br = []; const bi = 4 + ((Math.random() * 5) | 0); let bx = pts[bi][0], bz = pts[bi][2]; for (let i = bi; i < Math.min(N, bi + 6); i++){ br.push([bx, pts[i][1] - (i - bi) * .15, bz]); bx += rnd(-.7, .7); bz += rnd(-.7, .7); }
  bolts.push({pts, br, t: 0, x, z}); if (bolts.length > 4) bolts.shift();
  c.bolts = (c.bolts || 0) + 1;
}
function boltGeo(){
  const pos = [], al = []; const cp = X.camera.position;
  const add = (P, w, a0) => { for (let i = 0; i < P.length - 1; i++){ const A = P[i], B = P[i + 1]; const d = new THREE.Vector3(B[0] - A[0], B[1] - A[1], B[2] - A[2]); const v = new THREE.Vector3(A[0] - cp.x, A[1] - cp.y, A[2] - cp.z); const s = new THREE.Vector3().crossVectors(d, v).normalize().multiplyScalar(w * (1 + v.length() * .004));
      pos.push(A[0] - s.x, A[1] - s.y, A[2] - s.z, A[0] + s.x, A[1] + s.y, A[2] + s.z, B[0] + s.x, B[1] + s.y, B[2] + s.z, A[0] - s.x, A[1] - s.y, A[2] - s.z, B[0] + s.x, B[1] + s.y, B[2] + s.z, B[0] - s.x, B[1] - s.y, B[2] - s.z); for (let k = 0; k < 6; k++) al.push(a0); } };
  for (const b of bolts){ if (b.t > .7) continue; const e = b.t, f = e < .08 ? 1 : e < .16 ? .3 : e < .26 ? .9 : Math.max(0, .9 - (e - .26) * 2.2); if (f <= 0) continue; add(b.pts, .05, f); add(b.br, .03, f * .7); }
  const g = BOLT.mesh.geometry; g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('al', new THREE.Float32BufferAttribute(al, 1)); g.computeBoundingSphere(); BOLT.mesh.visible = pos.length > 0;
}
function buildBolt(){
  const m = new THREE.ShaderMaterial({transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'attribute float al; varying float vA; void main(){ vA = al; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(vec3(.8, .86, 1.0) * vA * 1.6, 1.0); }'});
  BOLT = {mesh: new THREE.Mesh(new THREE.BufferGeometry(), m)}; BOLT.mesh.frustumCulled = false; BOLT.mesh.renderOrder = 13; BOLT.mesh.visible = false; X.scene.add(BOLT.mesh);
}
// tornado funnel (tier 5)
function buildTornado(){
  const pts = []; for (let i = 0; i <= 24; i++){ const t = i / 24; pts.push(new THREE.Vector2(.2 + Math.pow(t, 2.2) * 2.4 + Math.sin(t * 9) * .03, t * 6.6)); }
  const g = new THREE.LatheGeometry(pts, 40);
  const m = new THREE.ShaderMaterial({transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: {time: X.U.time, a: {value: 0}, skyCol: X.U.skyCol, sunCol: X.U.sunCol, nightK: X.U.nightK, fogCol: X.U.fogCol, fogK: X.U.fogK, camPos: X.U.camPos, ph: {value: 0}},
    vertexShader: `uniform float time, ph; varying vec2 vU; varying vec3 vP, vN; void main(){ vU = uv; vec3 p = position; vN = normalize(mat3(modelMatrix) * normal); float t = p.y / 6.6; p.x += sin(t * 3.0 + time * .7 + ph) * .55 * t + sin(time * 1.3 + ph) * .15; p.z += cos(t * 2.5 + time * .6 + ph) * .4 * t;
      vec4 w = modelMatrix * vec4(p, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float time, a, nightK, fogK; uniform vec3 skyCol, sunCol, fogCol, camPos; varying vec2 vU; varying vec3 vP, vN; ${NOISE} ${FOG}
      void main(){ float s = fbm(vec2(vU.x * 9.0 - time * 1.6 + vU.y * 5.0, vU.y * 6.0 - time * .3)); vec3 Vd = normalize(camPos - vP); float face = abs(dot(normalize(vN), Vd)); float farZ = smoothstep(22.0, 70.0, length(camPos.xz - vP.xz));
        float al = (.42 + .58 * smoothstep(.25, .72, s)) * smoothstep(.0, .45, face) * a * smoothstep(0.0, .06, vU.y) * (1.0 - smoothstep(mix(.72, .60, farZ), mix(1.0, .80, farZ), vU.y)) * (.55 + .45 * (1.0 - vU.y));
        vec3 c = mix(vec3(.24, .22, .2), vec3(.46, .47, .5), smoothstep(0.0, .9, vU.y)) * (.75 + .5 * s) * (skyCol + sunCol * .3) * (1.0 - nightK * .5);
        float dist = length(vP - camPos); gl_FragColor = vec4(mix(c, fogCol, fogF(dist) * .35), min(1.0, al * .95)); }`});
  TORN = {mesh: new THREE.Mesh(g, m)}; TORN.mesh.frustumCulled = false; TORN.mesh.renderOrder = 13;
  // debris + dust skirt at the foot (GPU-animated, child of the funnel so they follow it)
  const ND = 420, sd = new Float32Array(ND * 4); for (let i = 0; i < ND * 4; i++) sd[i] = Math.random();
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ND * 3), 3)); dg.setAttribute('sd', new THREE.BufferAttribute(sd, 4));
  const dm = new THREE.ShaderMaterial({transparent: true, depthWrite: false, uniforms: {time: X.U.time, a: m.uniforms.a, skyCol: X.U.skyCol, sunCol: X.U.sunCol, nightK: X.U.nightK, px: {value: 600}},
    vertexShader: `uniform float time, px; attribute vec4 sd; varying vec4 vS; void main(){ vS = sd;
      float big = step(.72, sd.w), ph = fract(sd.x + time * (.05 + sd.y * .06));
      float r = mix(.25, 1.6, sqrt(sd.z)) * (big > .5 ? 1.15 : 1.0), an = sd.x * 6.283 + time * (1.6 / (r + .3)) + ph * 2.0;
      float y = big > .5 ? ph * mix(.3, 1.6, sd.y) : ph * ph * .55 * (1.0 + sd.y);
      vec3 p = vec3(cos(an) * r * (1.0 - ph * .35 * big), y, sin(an) * r * (1.0 - ph * .35 * big));
      vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
      gl_PointSize = clamp(px * (big > .5 ? .025 : .16) / -mv.z, 1.0, big > .5 ? 7.0 : 90.0); }`,
    fragmentShader: `uniform float a, nightK; uniform vec3 skyCol, sunCol; varying vec4 vS; void main(){ vec2 q = gl_PointCoord - .5; float big = step(.72, vS.w);
      float d = length(q); if (d > .5) discard; float al = big > .5 ? .9 : (1.0 - smoothstep(.1, .5, d)) * .28;
      vec3 c = big > .5 ? vec3(.12, .09, .06) : vec3(.42, .36, .28) * (skyCol + sunCol * .35);
      gl_FragColor = vec4(c * (1.0 - nightK * .5), al * a); }`});
  TORN.deb = new THREE.Points(dg, dm); TORN.deb.frustumCulled = false; TORN.deb.renderOrder = 14; TORN.mesh.add(TORN.deb); TORN.dm = dm; TORN.mesh.visible = false; X.scene.add(TORN.mesh);
}

// ------------------------------------------------------------ seasons: tint injected into the terrain shaders (one-time recompile), safe no-op if the anchor is missing
const ANCHOR = 'col = atmo(col, vP, camPos);';
const SEASON_GLSL = `
  { vec3 dx = dFdx(vP), dy = dFdy(vP); vec3 nn = normalize(cross(dy, dx)); float flat_ = smoothstep(.55, .9, abs(nn.y));
    float gr = clamp((col.g - max(col.r, col.b) * .92) * 6.0, 0.0, 1.0) * step(.03, vP.y);
    vec3 aut = vec3(dot(col, vec3(.5, .45, .05))) * vec3(1.32, .98, .5);
    col = mix(col, aut, gr * seasonV.x * .55);
    vec3 win = mix(vec3(dot(col, vec3(.33))), col, .5) * vec3(.95, .97, 1.02);
    col = mix(col, win, gr * seasonV.y * .5);
    col = mix(col, col * vec3(.92, 1.08, .9), gr * seasonV.z * .6);
    float north = smoothstep(330.0, 60.0, vP.z) * step(vP.x, 1400.0) * step(-200.0, vP.x);
    float hi = smoothstep(4.2, 8.5, vP.y);
    float sn = clamp(max(north * .85 * step(.06, vP.y), hi), 0.0, 1.0) * seasonV.y * flat_ * (1.0 - step(1650.0, vP.z));
    sn *= smoothstep(.35, .6, fract(sin(dot(floor(vP.xz * 3.0), vec2(12.9898, 78.233))) * 43758.5453) * .3 + sn * .9);
    col = mix(col, vec3(.86, .89, .94) * (skyCol * .6 + sunCol * .32 + .1), clamp(sn, 0.0, .92) * seasonV.w); }
  `;
// t200 x5: trees follow the seasons (cheap: one uniform, per-tree hash)
// k = leaf mask, h = per-tree hash, up = how much the surface faces up, wp = world pos, lv = local noise coord
const VEG_FN = `
vec3 vegSeason(vec3 col, float up, vec3 wp, float h){
  float gr = clamp((col.g - max(col.r, col.b) * .8) * 5.0, 0.0, 1.0);
  vec3 dry = vec3(dot(col, vec3(.3, .55, .15))) * mix(vec3(1.22, .88, .32), vec3(.78, .52, .22), h);
  col = mix(col, dry, gr * seasonV.x * .9);
  vec3 pale = mix(vec3(dot(col, vec3(.33))), col, .3) * vec3(.92, .95, .98);
  col = mix(col, pale, gr * seasonV.y * .85);
  col = mix(col, col * vec3(.95, 1.08, .9), gr * seasonV.z * .45);
  float north = smoothstep(330.0, 60.0, wp.z) * step(wp.x, 1400.0) * step(-200.0, wp.x) + smoothstep(4.2, 8.0, wp.y);
  float sn = seasonV.y * smoothstep(.15, .8, up) * (.35 + .65 * clamp(north, 0.0, 1.0)) * (.55 + .45 * h) * (1.0 - step(1650.0, wp.z));
  return mix(col, vec3(.9, .93, .97), clamp(sn, 0.0, .85) * seasonV.w);
}`;
const TREE_FN = `
vec3 treeSeason(vec3 col, float k, float h, float up, vec3 wp, vec2 lv, inout float cut){
  float dec = step(.28, h) * clamp((col.g - col.b) * 4.0 + .65, 0.0, 1.0);     // deciduous-looking canopies only (conifers keep their needles)
  float l = dot(col, vec3(.3, .59, .11));
  vec3 a1 = vec3(1.0, .52, .12), a2 = vec3(.86, .22, .08), a3 = vec3(.95, .78, .2);
  float hh = fract(h * 7.13);
  vec3 aut = max(l, .08) * 2.9 * (hh < .4 ? a1 : hh < .7 ? a3 : a2);
  col = mix(col, aut, k * dec * clamp(seasonV.x * 1.1, 0.0, 1.0) * .92);
  vec3 bare = vec3(l * .9) * vec3(1.02, .95, .86);
  col = mix(col, bare, k * dec * seasonV.y * .7);
  col = mix(col, col * vec3(.96, 1.1, .88) + vec3(.01, .02, 0.0), k * seasonV.z * .5);
  float nh = fract(sin(dot(floor(lv), vec2(12.9898, 78.233))) * 43758.5453);
  cut = k * dec * seasonV.y * step(nh, .5);
  float north = smoothstep(330.0, 60.0, wp.z) * step(wp.x, 1400.0) * step(-200.0, wp.x) + smoothstep(4.2, 8.0, wp.y);
  float sn = seasonV.y * smoothstep(.25, .8, up) * (.35 + .65 * clamp(north, 0.0, 1.0)) * (.55 + .45 * nh) * (1.0 - step(1650.0, wp.z));
  return mix(col, vec3(.9, .93, .97) * max(l * 2.2, .55), clamp(sn, 0.0, .85) * seasonV.w);
}`;
function injectTrees(){
  let n = 0;
  X.scene.traverse((o) => { const m = o.material; if (!m || m.userData.x5s) return;
    if (m.isShaderMaterial && m.uniforms && m.uniforms.impC && typeof m.fragmentShader === 'string' && m.fragmentShader.indexOf('seasonV') < 0){
      const A = 'col = atmo(col, vP, camPos);';
      if (m.fragmentShader.indexOf(A) < 0) return;
      m.userData.x5s = 1;
      m.fragmentShader = m.fragmentShader.replace('void main(){', 'uniform vec4 seasonV;\n' + TREE_FN + '\nvoid main(){').replace(A,
        '{ float cut = 0.0; vec2 cl = fract(vUv * vec2(8.0, 4.0)); col = treeSeason(col, lm, vR, mix(smoothstep(.45, .85, cl.y), 1.0, vView), vP, vUv * vec2(260.0, 130.0), cut); if (cut > .5) discard; }\n        ' + A);
      m.uniforms.seasonV = SEA.u; m.needsUpdate = true; n++; return; }
    if ((o.isMesh || o.isInstancedMesh) && m.isMeshLambertMaterial && m.map && m.side === THREE.DoubleSide && m.alphaTest >= .4){
      m.userData.x5s = 1; const prev = m.onBeforeCompile, pk = m.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : () => '';
      m.onBeforeCompile = (sh, r) => { if (prev) prev.call(m, sh, r); sh.uniforms.seasonV = SEA.u;
        sh.vertexShader = 'varying vec3 vTW; varying float vUpN, vTH;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n #ifdef USE_INSTANCING\n mat4 x5M = modelMatrix * instanceMatrix;\n #else\n mat4 x5M = modelMatrix;\n #endif\n vTW = (x5M * vec4(transformed, 1.0)).xyz; vUpN = normalize(mat3(x5M) * objectNormal).y; vTH = fract(sin(dot(floor(x5M[3].xz * 7.0 + transformed.xz * 1.3), vec2(12.9898, 78.233))) * 43758.5453);');
        sh.fragmentShader = 'uniform vec4 seasonV; varying vec3 vTW; varying float vUpN, vTH;\n' + TREE_FN + '\n' + sh.fragmentShader.replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\n { float cut = 0.0; diffuseColor.rgb = treeSeason(diffuseColor.rgb, 1.0, vTH, abs(vUpN) * .6 + .25, vTW, vTW.xz * 60.0 + vTW.y * 37.0, cut); if (cut > .5) discard; }'); };
      m.customProgramCacheKey = () => pk() + '|x5season'; m.needsUpdate = true; n++; return; }
    if ((o.isMesh || o.isInstancedMesh) && m.isMeshLambertMaterial && m.map && (m.onBeforeCompile + '').indexOf('vegR') >= 0){
      m.userData.x5s = 1; const prev = m.onBeforeCompile, pk = m.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : () => '';
      m.onBeforeCompile = (sh, r) => { if (prev) prev.call(m, sh, r); sh.uniforms.seasonV = SEA.u;
        sh.vertexShader = 'varying vec3 vTW; varying float vUpN, vTH;\n' + sh.vertexShader.replace('#include <project_vertex>',
          '#include <project_vertex>\n { mat4 x5M = modelMatrix * instanceMatrix; vTW = (x5M * vec4(transformed, 1.0)).xyz; vUpN = normalize(mat3(x5M) * objectNormal).y; vTH = fract(sin(dot(x5M[3].xz, vec2(12.9898, 78.233))) * 43758.5453); }');
        sh.fragmentShader = 'uniform vec4 seasonV; varying vec3 vTW; varying float vUpN, vTH;\n' + VEG_FN + '\n' + sh.fragmentShader.replace('#include <color_fragment>',
          '#include <color_fragment>\n { diffuseColor.rgb = vegSeason(diffuseColor.rgb, abs(vUpN), vTW, vTH); }'); };
      m.customProgramCacheKey = () => pk() + '|x5veg'; m.needsUpdate = true; n++; } });
  return n;
}
function injectSeason(){
  let n = 0; const done = new Set();
  X.scene.traverse((o) => { const m = o.material; if (!m || !m.isShaderMaterial || done.has(m)) return; done.add(m); if (m.uniforms && m.uniforms.impC) return;
    if (typeof m.fragmentShader !== 'string' || m.fragmentShader.indexOf(ANCHOR) < 0 || m.fragmentShader.indexOf('seasonV') >= 0) return;
    if (!/uniform\s+vec3[^;]*\bskyCol\b/.test(m.fragmentShader) && !/\bskyCol\b/.test(m.fragmentShader)) return;
    m.fragmentShader = 'uniform vec4 seasonV;\n' + m.fragmentShader.replace(ANCHOR, SEASON_GLSL + ANCHOR);
    if (!m.uniforms.skyCol) m.uniforms.skyCol = X.U.skyCol; if (!m.uniforms.sunCol) m.uniforms.sunCol = X.U.sunCol;
    m.uniforms.seasonV = SEA.u; m.needsUpdate = true; n++; });
  return n;
}
function seasonStep(dt){
  const on = WX_ON; SEA.p = (SEA.p + dt / (SEASON_LEN * 4)) % 1;
  // 0 spring, .25 summer, .5 autumn, .75 winter (smooth blends)
  const p = SEA.p * 4, w = (c) => { let d = Math.abs(p - c); d = Math.min(d, 4 - d); return clamp(1.25 - d * 1.15, 0, 1); };
  const tgt = on ? [w(2), w(3), w(0)] : [0, 0, 0];
  const v = SEA.u.value; v.x += (tgt[0] - v.x) * Math.min(1, dt * .5); v.y += (tgt[1] - v.y) * Math.min(1, dt * .5); v.z += (tgt[2] - v.z) * Math.min(1, dt * .5); v.w = 1;
}
const SEASON_TR = ['İlkbahar', 'Yaz', 'Sonbahar', 'Kış'];

// ------------------------------------------------------------ toolbar button (like the 2D map's "Mevsim ve hava")
function buildButton(){
  const bar = X.root && X.root.querySelector('.m3d-btns'); if (!bar || bar.querySelector('.m3d-wx')) return;
  const st = document.createElement('style'); st.textContent = '.m3d-btns .m3d-wx{padding:0;width:38px;display:grid;place-items:center}.m3d-wx svg{width:19px;height:19px}.m3d-wx .off{opacity:0}.m3d-wx.is-off .off{opacity:1}.m3d-wx.is-off{opacity:.75}'; document.head.appendChild(st);
  const b = document.createElement('button'); b.type = 'button'; b.className = 'm3d-wx';
  b.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="8" cy="8" r="3" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 2.5v1.2M2.5 8h1.2M4.1 4.1l.9.9M11.9 4.1l-.9.9" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M9 16h8.5a3.2 3.2 0 00.3-6.4 4.6 4.6 0 00-8.6 1.4A2.6 2.6 0 009 16z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M10.5 18.5l-.8 2M14 18.5l-.8 2M17.5 18.5l-.8 2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path class="off" d="M4 4l16 16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  const sync = () => { b.classList.toggle('is-off', !WX_ON); b.setAttribute('aria-pressed', WX_ON ? 'true' : 'false'); b.title = (WX_ON ? 'Mevsim ve havayı kapat' : 'Mevsim ve havayı aç') + ' · ' + SEASON_TR[Math.floor(SEA.p * 4) % 4]; };
  b.addEventListener('click', () => { WX_ON = !WX_ON; try { localStorage.setItem('ulv-m3d-wx', WX_ON ? '1' : '0'); } catch (e) {} sync(); });
  b.addEventListener('pointerenter', sync);
  const cld = bar.querySelector('.m3d-cld'); if (cld && cld.nextSibling) bar.insertBefore(b, cld.nextSibling); else bar.appendChild(b); sync();
}

// ------------------------------------------------------------ per frame
const PROBE = {storm: 0, snow: 0, desert: 0};
function snowAt(x, z){ const h = Math.max(0, Hm(x, z)) / (X.EX || 3); const buz = x > 1028 && x < 1344 && z > -64 && z < 198 ? 1 : 0; const north = x > 0 && x < 1024 && z < 140 ? sst(140, 40, z) : 0;
  return Math.max(buz, sst(3.2, 4.6, h), north * (.35 + .65 * SEA.u.value.y)); }
function tick(dt){
  T += dt; const cam = X.cam, fp = X.FP && X.FP.on, cp = X.camera.position;
  V.x = fp ? cp.x : cam.x; V.z = fp ? cp.z : cam.z; V.d = fp ? 2 : cam.d;
  stepCells(dt); seasonStep(dt); if (!SEA.inj || (T > SEA.inj && SEA.n === 0 && T < 30)){ SEA.n = injectSeason(); SEA.inj = T + 2; }
  if (T > (SEA.ti || 0) && T < 40){ SEA.tn = (SEA.tn || 0) + injectTrees(); SEA.ti = T + 6; }
  for (const b of bolts) b.t += dt;
  const on = active();
  // clouds + veils
  const A = CLM.A; let ni = 0, nv = 0; const VA = VEIL.A;
  const putCell = (x, z, r, seed, dark, a, fl, y0, sandK) => { for (let s = 0; s < SLICES; s++){ const i = ni++; A.iC.array.set([x, z, r * (1 - Math.abs(s - 3) * .06), seed], i * 4); A.iP.array.set([dark, a, fl, y0 + s * (sandK ? .28 : .42)], i * 4); A.iS.array.set([s, sandK], i * 2); } };
  for (const c of cells){ if (!alive(c) || c.a <= .01) continue; if (Math.hypot(c.x - V.x, c.z - V.z) > 1600) continue;
    putCell(c.x, c.z, c.r, c.seed, c.dark, c.a * (c.tier === 1 ? .8 : 1), c.fl, c.tier >= 4 ? 6.0 : 6.8, 0);
    const i = nv++; VA.iC.array.set([c.x + c.r * .05, c.z, c.r * .55, c.seed], i * 4); VA.iP.array.set([0, c.a * c.rain, 0, c.tier >= 4 ? 6.2 : 6.9], i * 4); }
  if (sand.a > .01){ if (!sand.y0 || Math.abs(sand.yx - sand.x) > 4){ let m = 0; for (let a = 0; a < 6.28; a += .5) for (const q of [.3, .65, 1]) m = Math.max(m, Hm(sand.x + Math.cos(a) * sand.r * q, sand.z + Math.sin(a) * sand.r * q)); sand.y0 = Math.max(0, m) + .15; sand.yx = sand.x; } putCell(sand.x, sand.z, sand.r, 3.7, 0, sand.a * .9, 0, sand.y0, 1); const i = nv++; VA.iC.array.set([sand.x, sand.z, sand.r * .7, 1], i * 4); VA.iP.array.set([1, 0, 0, 2.2], i * 4); }
  for (const [AT, g, n] of [[A, CLM.g, ni], [VA, VEIL.g, nv]]){ g.instanceCount = n; for (const k in AT){ AT[k].clearUpdateRanges(); AT[k].addUpdateRange(0, Math.max(1, n) * AT[k].itemSize); AT[k].needsUpdate = true; } }
  CLM.mesh.visible = ni > 0; VEIL.mesh.visible = nv > 0;
  // tornado
  const tc = cells.find((c) => alive(c) && c.tier === 5 && c.a > .02);
  if (tc){ const t = TORN.mesh; t.visible = true; const tx = tc.x + tc.torn.ox * tc.r + Math.sin(T * .05 + tc.torn.ph) * 4, tz = tc.z + tc.torn.oz * tc.r + Math.cos(T * .04) * 4; t.position.set(tx, Math.max(0, Hm(tx, tz)) - .05, tz); t.material.uniforms.a.value = sst(.25, .8, tc.a); t.material.uniforms.ph.value = tc.torn.ph; t.rotation.y = -T * .9; t.scale.set(1, 1 - sst(25, 80, V.d) * .16, 1); TORN.dm.uniforms.px.value = X.renderer.domElement.height * .9;
    if (!tc.tornPos) tc.tornPos = [tx, tz]; tc.tornPos[0] = tx; tc.tornPos[1] = tz; } else TORN.mesh.visible = false;
  if (bolts.length) boltGeo(); else BOLT.mesh.visible = false;
  // local conditions at the view centre
  let rainK = 0, stormK = 0, darkK = 0, flash = 0;
  for (const c of cells){ if (!alive(c)) continue; const d = Math.hypot(c.x - V.x, c.z - V.z), inside = 1 - sst(c.r * .55, c.r * 1.05, d);
    rainK = Math.max(rainK, inside * c.rain * c.a); darkK = Math.max(darkK, inside * (.25 + .75 * c.dark) * c.a); flash = Math.max(flash, c.fl * (1 - sst(c.r, c.r * 3, d)));
    if (c.tier >= 4) stormK = Math.max(stormK, c.a * (1 - Math.min(1, d / (c.r * 2.2)))); }
  const sandK = sand.a > .01 ? sand.a * (1 - sst(sand.r * .6, sand.r * 1.3, Math.hypot(sand.x - V.x, sand.z - V.z))) : 0;
  const snowK = on ? snowAt(V.x, V.z) * (.55 + .45 * Math.sin(T * .02 + 1.3) * .5 + .225) : 0;
  const kard = Math.hypot(V.x - KARD.x, V.z - KARD.z) < KARD.r ? gust.a : 0;
  // near-camera particles: only when low enough to be "in" the weather
  const low = fp || V.d < 45, B = fp ? 1.2 : clamp(V.d * .55, .8, 9), cy = fp ? cp.y : Math.min(cp.y, Math.max(0, Hm(V.x, V.z)) + B * .5);
  const setP = (P, k, wind) => { P.mesh.visible = low && k > .02; if (!P.mesh.visible) return; P.u.k.value = k; P.u.box.value.set(fp ? cp.x : cp.x * .5 + V.x * .5, cy, fp ? cp.z : cp.z * .5 + V.z * .5, B); P.u.wind.value.set(wind[0], wind[1]); P.u.flash.value = flash; };
  setP(RAINP, rainK * (1 - snowK) * (fp ? 1 : 1 - sst(9, 16, V.d)), [.3, .1]); setP(SNOWP, snowK, [.15, .05]); setP(SANDP, sandK, [1, 0]); setP(LEAFP, kard, [1, gust.dir]);
  // atmosphere: darker/greyer under storms, orange haze in sandstorms (updateDayNight recomputes these every frame)
  const dim = darkK * .55 + sandK * .3;
  if (dim > .01 || flash > .01){ X.sunLight.intensity *= 1 - dim * .7; X.hemi.intensity *= 1 - dim * .35; X.hemi.intensity += flash * .9;
    const fc = X.U.fogCol.value; fc.lerp(new THREE.Color(.42, .44, .48), darkK * .45); fc.lerp(new THREE.Color(.78, .52, .3), sandK * .6); X.scene.fog.color.copy(fc); X.scene.background.copy(fc);
    X.scene.fog.density *= 1 + darkK * .45 * (1 - sst(12, 40, V.d) * .7) + sandK * 1.6; X.U.fogK.value = X.scene.fog.density; }
  PROBE.storm = Math.min(1, stormK * .85 + rainK * .25); PROBE.snow = snowK * (low ? 1 : .5); PROBE.desert = sandK;
}
export function init(ctx){
  X = ctx; SEA.u = {value: SEA.v};
  buildClouds(); buildBolt(); buildTornado();
  RAINP = precip(5000, 'rain'); SNOWP = precip(3500, 'snow'); SANDP = precip(2500, 'sand'); LEAFP = precip(900, 'leaf');
  buildButton(); SEA.p = .2 + Math.random() * .05;   // start in late spring / summer
  const api = {torn: () => { const c = cells.find((q) => alive(q) && q.tier === 5); return c && c.tornPos; }, stats: () => ({on: active(), cells: cells.filter(alive).map((c) => ({t: c.tier, x: Math.round(c.x), z: Math.round(c.z), r: Math.round(c.r), a: +c.a.toFixed(2)})), sand: +sand.a.toFixed(2), season: SEASON_TR[Math.floor(SEA.p * 4) % 4], sv: SEA.u.value.toArray().map((v) => +v.toFixed(2)), inj: SEA.n, injT: SEA.tn, bolts: bolts.length, probe: PROBE, nextT5: Math.round(nextT5)}),
    force: (tier, x, z) => { const c = cells.find((q) => !alive(q)) || cells[0]; const ok = spawn(c, tier); if (ok && x != null){ c.x = x; c.z = z; } c.age = 15; return ok; },   // test hook (console only)
    sand: (x, z) => { Object.assign(sand, {x, z, r: 70, age: 20, life: 100, a: 1, vx: .6, vz: 0}); }, season: (p) => { SEA.p = p; SEA.u.value.set(0, 0, 0, 1); for (let i = 0; i < 40; i++) seasonStep(.5); return api.stats().sv; }};
  return {tick, probe: () => ({...PROBE}), api};
}
