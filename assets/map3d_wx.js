// t200/t204 — 3D harita: HAVA DURUMU + MEVSİMLER. Ayrı modül; map3d.js yalnızca init/tick/probe çağırır.
// t204: bölgesel hava hücreleri (en çok 12, rüzgârla sürüklenir), her birinin kendi türü ve ŞİDDETİ var:
//   kapalı/bulutlu, çisenti, yağmur, gök gürültülü fırtına (şimşek), dolu fırtınası, hortumlu süper hücre (nadir), kar, tipi (kuzey/dağlar),
//   deniz fırtınası (dev dalgalar + köpük, okyanus gölgelendiricisine eklenir), sis kümeleri (vadiler, şafak), kum fırtınası (Güney Toprakları),
//   sıcak pusu (güneyde açık gündüz), kuzey ışıkları (kuzeyde, bazı geceler).
// Kamera bir hücreye girince ışık kararır, sis kalınlaşır, renkler griye/beyaza/turuncuya kayar, yağış yoğunlaşır, şimşek sahneyi aydınlatır.
// Sesler: kendi küçük WebAudio grafiği (hafif/şiddetli yağmur katmanları, mesafe gecikmeli gök gürültüsü, fırtına/tipi rüzgârı, kum hışırtısı, dolu),
//   harita ses düğmesi + ses seviyesine uyar, küre görünümünde ve hava kapalıyken susar; yumuşak geçişler (sert kesme yok).
import * as THREE from './vendor/three/three.module.min.js';
let X;
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sst = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const Hm = (x, z) => X.yMesh(x, z);
const SOUTH = (x, z) => x > 400 && x < 1090 && z > 1690 && z < 2040;          // Güney Toprakları
const KARD = {x: 546, z: 425, r: 42};                                        // Karduwh Ormanları
const SEASON_LEN = 480;                                                      // 2 gün-gece döngüsü = 1 mevsim (yıl 32 dk)
let WX_ON = (() => { try { return localStorage.getItem('ulv-m3d-wx') !== '0'; } catch (e){ return true; } })();
const active = () => WX_ON && X.clouds();
// weather kinds (values at intensity 1; each cell gets its own intensity I in .3..1 that scales radius, darkness, rain, wind and lightning rate)
const K = {
  over:  {n: 'Kapalı',          r: [36, 64], life: [80, 150], dark: .42, rain: 0,   snow: 0,   cloud: .7, bolt: 0,  wind: .15, y: 6.9},
  driz:  {n: 'Çisenti',         r: [24, 40], life: [50, 100], dark: .26, rain: .34, snow: 0,   cloud: .5, bolt: 0,  wind: .1,  y: 6.8},
  rain:  {n: 'Yağmur',          r: [28, 46], life: [60, 115], dark: .62, rain: .74, snow: 0,   cloud: .8, bolt: 0,  wind: .3,  y: 6.6},
  storm: {n: 'Fırtına',         r: [32, 54], life: [65, 120], dark: 1,   rain: 1,   snow: 0,   cloud: 1,  bolt: 1,  wind: .75, y: 6.0, tower: 1},
  hail:  {n: 'Dolu fırtınası',  r: [26, 42], life: [50, 95],  dark: 1,   rain: .9,  snow: 0,   cloud: 1,  bolt: .8, wind: .65, y: 6.0, tower: 1, hail: 1},
  super: {n: 'Hortumlu fırtına', r: [40, 52], life: [85, 118], dark: 1,  rain: 1,   snow: 0,   cloud: 1,  bolt: 1,  wind: .95, y: 6.0, tower: 1},
  snow:  {n: 'Kar',             r: [30, 52], life: [70, 130], dark: .42, rain: 0,   snow: .8,  cloud: .7, bolt: 0,  wind: .25, y: 6.7},
  blizz: {n: 'Tipi',            r: [36, 60], life: [70, 125], dark: .72, rain: 0,   snow: 1,   cloud: .9, bolt: 0,  wind: 1,   y: 6.3},
  sea:   {n: 'Deniz fırtınası', r: [38, 66], life: [75, 135], dark: 1,   rain: 1,   snow: 0,   cloud: 1,  bolt: .9, wind: 1,   y: 6.0, tower: 1, waves: 1},
  fog:   {n: 'Sis',             r: [16, 32], life: [60, 120], dark: 0,   rain: 0,   snow: 0,   cloud: 0,  bolt: 0,  wind: 0,   y: 0, fog: 1}};
const TIER = {fog: 0, over: 1, driz: 1, rain: 2, snow: 2, blizz: 3, storm: 4, hail: 4, sea: 4, super: 5};
const NC = 12, cells = Array.from({length: NC}, () => ({x: -1e4, z: -1e4, r: 30, a: 0, fl: 0, life: 0, age: 0, vx: 0, vz: 0, next: 0, f2: 0, tier: 0, kind: null, I: 0, dark: 0, rain: 0, snow: 0, wind: 0, seed: Math.random() * 100}));
let T = 0, clockOn = 0, cap = 4 + ((Math.random() * 3) | 0), nextCap = rnd(90, 200), nextSpawn = rnd(2, 6), nextT5 = rnd(300, 480), seeded = false;
const WIND = {a: rnd(-.6, .6), ta: 0, next: 60};                              // prevailing wind (radians, ~west -> east), drifts slowly
const sand = {x: 0, z: 0, r: 60, a: 0, life: 0, age: 0, vx: 0, vz: 0, I: 1, next: rnd(30, 90)};
const gust = {a: 0, t: 0, next: rnd(8, 25), dir: 0};
const AUR = {s: 0, night: false, k: 0};
const V = {x: 0, z: 0, d: 1000};
const SEA = {v: new THREE.Vector4(0, 0, 0, 0), u: null, p: 0, k: 0};
const SHD = {value: Array.from({length: 8}, () => new THREE.Vector4())};      // t204: cloud shadow on the ground under each cell (x, z, r, strength)   // x: autumn, y: winter, z: spring, w: on

function rr(a){ return a[0] + Math.random() * (a[1] - a[0]); }
const alive = (c) => c.age < c.life;
const nTier = (lo) => cells.filter((c) => alive(c) && c.tier >= lo).length;
const nBolt = () => cells.filter((c) => alive(c) && c.kind && K[c.kind].bolt).length;
function landPt(cx, cz, R){ for (let i = 0; i < 40; i++){ const a = rnd(0, 6.283), r = Math.sqrt(Math.random()) * R, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; if (Hm(x, z) > .05 || Hm(x + 20, z) > .05) return [x, z]; } return null; }
function seaPt(cx, cz, R){ for (let i = 0; i < 40; i++){ const a = rnd(0, 6.283), r = Math.sqrt(Math.random()) * R, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; if (Hm(x, z) < -.08 && Hm(x + 25, z) < -.02 && Hm(x - 25, z + 15) < -.02) return [x, z]; } return null; }
function coldAt(x, z){ return snowAt(x, z) > .45 || (SEA.u.value.y > .55 && z < 520 && x > -100 && x < 1100); }
function pickKind(x, z, sea){
  const u = Math.random();
  if (sea) return u < .6 ? 'sea' : u < .8 ? 'rain' : 'over';
  if (coldAt(x, z)) return u < .42 ? 'snow' : u < .68 ? 'blizz' : u < .88 ? 'over' : 'fog';
  const p = X.DNC ? X.DNC.p : .3, dawn = p < .12 || p > .88 ? 1 : 0, lowL = Hm(x, z) < 1.6;
  const W = [['over', .2], ['driz', .19], ['rain', .22], ['storm', clockOn < 40 ? 0 : .14], ['hail', clockOn < 40 ? 0 : .05], ['fog', lowL ? (dawn ? .26 : .07) : 0]];
  let s = 0; for (const w of W) s += w[1]; let q = Math.random() * s; for (const w of W){ if ((q -= w[1]) <= 0) return w[0]; } return 'rain';
}
function setKind(c, kind, I){
  const P = K[kind]; c.kind = kind; c.I = I; c.tier = TIER[kind];
  c.dark = P.dark * (.55 + .45 * I); c.rain = P.rain * (.45 + .55 * I); c.snow = P.snow * (.5 + .5 * I); c.wind = P.wind * (.4 + .6 * I);
}
function spawn(c, kind, opt = {}){
  let ok = false, x = 0, z = 0; const wantSea = kind === 'sea' || (!kind && Math.random() < .2);
  for (let i = 0; i < 30 && !ok; i++){
    const near = Math.random() < .7 && V.d < 900, R = clamp(V.d * 1.6, 120, 420), p = wantSea ? seaPt(near ? V.x : 900, near ? V.z : 900, near ? R * 1.3 : 1200) : (near ? landPt(V.x - 60, V.z, R) : landPt(1000, 900, 1100)); if (!p) continue; [x, z] = p;
    const k = kind || pickKind(x, z, wantSea);
    if (!K[k].fog && (SOUTH(x, z) || SOUTH(x + 60, z + 20))) continue;
    if (cells.some((o) => o !== c && alive(o) && Math.hypot(o.x - x, o.z - z) < o.r + K[k].r[0] + 20)) continue;
    if (!opt.atView && Math.hypot(x - V.x, z - V.z) < K[k].r[1] * 1.1 && T < 40) continue;   // not right on top of the viewer at load
    kind = k; ok = true;
  }
  if (!ok) return false;
  const P = K[kind], I = opt.I != null ? opt.I : clamp(Math.pow(Math.random(), .8) * .75 + .3, .3, 1);
  setKind(c, kind, I);
  const r = rr(P.r) * (.78 + .32 * I), spd = P.fog ? rnd(.03, .08) : rnd(.22, .5) * (.7 + .5 * c.wind), wa = WIND.a + rnd(-.35, .35);
  Object.assign(c, {x, z, r, age: 0, life: Math.min(160, rr(P.life)), a: 0, fl: 0, vx: Math.cos(wa) * spd, vz: Math.sin(wa) * spd, next: T + rnd(4, 9), seed: Math.random() * 100, bolts: 0, fy: 0, tornPos: null,
    torn: kind === 'super' ? {ox: rnd(-.3, .3), oz: rnd(-.3, .3), ph: rnd(0, 6)} : null});
  if (P.fog){ let m = 0; for (let a = 0; a < 6.28; a += .8) for (const q of [0, .5, .9]) m = Math.max(m, Hm(x + Math.cos(a) * r * q, z + Math.sin(a) * r * q)); c.fy = Math.max(0, Math.min(m, Hm(x, z) + .8)) + .06; }
  return true;
}
function stepCells(dt){
  const on = active(); if (on) clockOn += dt;
  WIND.next -= dt; if (WIND.next <= 0){ WIND.ta = clamp(WIND.a + rnd(-.5, .5), -.9, .9); WIND.next = rnd(60, 160); } WIND.a += (WIND.ta - WIND.a) * Math.min(1, dt * .01);
  if (on){
    if (!seeded && T > 1.5){ seeded = true;    // a lived-in sky from the first minute: a few mature cells around the view (never right on top of it)
      for (let i = 0; i < 4; i++){ const f = cells.find((c) => !alive(c)); if (f && spawn(f, null)){ f.age = rnd(15, 40); f.life = Math.max(f.life, f.age + 60); } } }
    nextCap -= dt; if (nextCap <= 0){ const u = Math.random(); cap = u < .08 ? 2 : u < .3 ? 4 : u < .6 ? 6 : u < .85 ? 8 : 10; nextCap = rnd(90, 200); }
    nextT5 -= dt; if (nextT5 <= 0){ const f = nTier(5) < 1 && nBolt() < 3 ? cells.find((c) => !alive(c)) : null; if (f && spawn(f, 'super')) nextT5 = 1e9; else nextT5 = 20; }
    nextSpawn -= dt; if (nextSpawn <= 0){ nextSpawn = rnd(5, 18); if (cells.filter(alive).length < cap){ const f = cells.find((c) => !alive(c)); if (f){ const ok = spawn(f, null); if (ok && K[f.kind].bolt && nBolt() > 3) f.life = 0; } } }
  }
  for (const c of cells){
    if (!alive(c)){ if (c.tier || c.kind){ if (c.kind === 'super') nextT5 = rnd(480, 900); c.tier = 0; c.kind = null; c.a = 0; c.x = -1e4; } continue; }
    if (!on) c.life = Math.min(c.life, c.age + 5);
    c.age += dt; c.x += c.vx * dt; c.z += c.vz * dt;
    const P = K[c.kind];
    if (!P.fog && SOUTH(c.x + c.r * .5, c.z)) c.life = Math.min(c.life, c.age + 10);
    if (c.kind === 'sea' && Hm(c.x, c.z) > .3) c.life = Math.min(c.life, c.age + 15);      // sea storms weaken over land
    const fin = P.bolt ? 14 : P.fog ? 18 : 10; c.a = clamp(Math.min(c.age / fin, (c.life - c.age) / fin), 0, 1);
    // intensity breathes a little (storm pulses), never the same storm twice
    c.Ib = c.I * (.88 + .12 * Math.sin(T * .07 + c.seed));
    if (P.bolt && c.a > .3){
      const gap = lerp(16, 2.6, c.I) / P.bolt;
      if (T > c.next && bolts.filter((b) => b.t < .7).length < 3){ c.f2 = T; c.next = T + gap * rnd(.4, 1.4); strike(c); }
      const e = T - c.f2; c.fl = (e < 0 || e > .7 ? 0 : e < .08 ? 1 : e < .16 ? .25 : e < .24 ? .8 : Math.max(0, .8 - (e - .24) * 2)) * (.55 + .45 * c.I); } else c.fl = 0;
  }
  // sandstorm over the Southern Lands
  if (!on){ sand.a = Math.max(0, sand.a - dt / 5); if (sand.a <= 0) sand.age = sand.life; }
  else if (sand.age >= sand.life){ sand.a = 0; sand.next -= dt; if (sand.next <= 0){ for (let k = 0; k < 30; k++){ const x = rnd(480, 1000), z = rnd(1760, 1990); if (Hm(x, z) > .05){ Object.assign(sand, {x: x - 40, z, r: rnd(50, 90), age: 0, life: rnd(70, 125), vx: rnd(.5, .9), vz: rnd(-.15, .15), I: rnd(.4, 1)}); break; } } sand.next = rnd(110, 260); } }
  else { sand.age += dt; sand.x += sand.vx * dt; sand.z += sand.vz * dt; sand.a = clamp(Math.min(sand.age / 18, (sand.life - sand.age) / 20), 0, 1); }
  // Karduwh wind gusts
  gust.next -= dt; if (gust.next <= 0 && on){ gust.t = rnd(5, 9); gust.next = rnd(18, 40); gust.dir = rnd(-.6, .6); }
  gust.t = Math.max(0, gust.t - dt); gust.a += ((gust.t > 0 ? 1 : 0) - gust.a) * Math.min(1, dt * 1.5);
  // aurora: decided once per night (some nights none, some faint, some strong; stronger in winter)
  const night = X.U.nightK.value > .5;
  if (night && !AUR.night){ AUR.s = Math.random() < .3 ? 0 : rnd(.35, 1) * (.7 + .3 * SEA.u.value.y); } AUR.night = night;
  AUR.k += ((on ? AUR.s * sst(.4, .9, X.U.nightK.value) : 0) - AUR.k) * Math.min(1, dt * .25);
}

// ------------------------------------------------------------ materials
const NOISE = `float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p){ float s = 0.0, a = .5; for (int i = 0; i < 5; i++){ s += vn(p) * a; p = p * 2.03 + 17.1; a *= .5; } return s; }`;
const FOG = 'float fogF(float d){ return 1.0 - exp(-fogK * fogK * d * d); }';
let CLM, VEIL, BOLT, TORN, RAINP, SNOWP, SANDP, LEAFP, HAILP, FLASH;
const SLICES = 7;
function instGeo(base, n, attrs){ const g = new THREE.InstancedBufferGeometry(); g.index = base.index; for (const k in base.attributes) g.setAttribute(k, base.attributes[k]); const A = {};
  for (const [k, s] of attrs){ A[k] = new THREE.InstancedBufferAttribute(new Float32Array(n * s), s); A[k].setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, A[k]); } g.instanceCount = 0; return {g, A}; }
function buildClouds(){
  const pg = new THREE.PlaneGeometry(2, 2, 1, 1); pg.rotateX(-Math.PI / 2);
  const {g, A} = instGeo(pg, NC * (SLICES + 8) + SLICES + 4, [['iC', 4], ['iP', 4], ['iS', 4]]);
  const m = new THREE.ShaderMaterial({transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: {time: X.U.time, sunCol: X.U.sunCol, skyCol: X.U.skyCol, fogCol: X.U.fogCol, fogK: X.U.fogK, nightK: X.U.nightK, camPos: X.U.camPos},
    vertexShader: `attribute vec4 iC; attribute vec4 iP; attribute vec4 iS; varying vec3 vP; varying vec4 vC; varying vec4 vI; varying vec4 vS; varying vec2 vL; uniform float time;
      void main(){ vC = iC; vI = iP; vS = iS; vL = vec2(position.x, -position.z) * .5;
        vec3 c = vec3(iC.x, iP.w, iC.y); vec3 w;
        if (iS.w > .5 || iS.y > .5){ w = c + position * vec3(iC.z * 1.3, 1.0, iC.z * 1.3); }
        else {  // t224: camera-facing volumetric puff, gently billowing
          vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          float sz = iC.z * 1.3, vs = mix(.62, .42, iS.z);
          c.y += sin(time * .3 + iC.w * 2.0 + iS.x) * .18;
          w = c + right * position.x * sz + up * (-position.z) * sz * vs; }
        vP = w; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
    fragmentShader: `uniform float time, nightK, fogK; uniform vec3 sunCol, skyCol, fogCol, camPos; varying vec3 vP; varying vec4 vC; varying vec4 vI; varying vec4 vS; varying vec2 vL; ${NOISE} ${FOG}
      void main(){
        bool puff = vS.w < .5 && vS.y < .5;
        vec2 q = puff ? vL * 2.0 : (vP.xz - vC.xy) / vC.z; float r = length(q); if (r > 1.3) discard;
        float k = vI.x, sl = vS.x, sand = vS.y, fogB = vS.w, anv = vS.z;
        vec2 u = vP.xz * mix(.05, .09, sand) + vec2(time * mix(.006, .03, sand), 0.0) + vC.w;
        float n = fbm(u + sl * .37) * .75 + fbm(u * 3.1 - sl * .7) * .35;
        float lo = fbm(q * 1.7 + vC.w * 3.1) - .5; float shape = 1.0 - smoothstep(.2, 1.2, r + lo * 1.25 + (n - .55) * .55);
        float th = mix(.40, .26, k) + abs(sl - 3.0) * .045 + fogB * .06 - anv * .04;
        float d = smoothstep(th, th + .24, shape * (.55 + n * .7));
        float lb = .5; if (puff){ float rr = length(vL) * 2.0; lb = fbm(vL * 4.5 + vC.w * 2.3 + sl * .7); d = smoothstep(1.0, .3, rr + (lb - .5) * .6) * smoothstep(.22, .58, lb + .38) * smoothstep(1.0, .82, rr); }
        if (d < .01) discard;
        float lit = clamp(.6 + (n - .5) * .9 + (sl - 3.0) * .07, .25, 1.1);
        float above = smoothstep(-.3, .6, camPos.y - vI.w); vec3 cl = mix(vec3(.93, .94, .96), mix(vec3(.27, .29, .33), vec3(.76, .78, .82), above), k);
        cl = mix(cl, vec3(.86, .56, .30), sand); cl = mix(cl, vec3(.9, .92, .94), fogB);
        if (puff){ float upv = clamp(vL.y * 1.6 + .5, 0.0, 1.0); float hgt = clamp((sl - 1.0) / 5.0, 0.0, 1.0);
          vec3 dk = mix(vec3(.20, .21, .25), vec3(.40, .42, .47), hgt * .6); vec3 lt = mix(vec3(.62, .64, .69), vec3(.90, .91, .94), hgt);
          vec3 pc = mix(dk, lt, smoothstep(.15, .9, upv) * (.55 + .45 * hgt)); pc = mix(pc, mix(lt, vec3(.95), .4), (1.0 - k) * .55);
          lit = clamp(.7 + (n - .5) * .6 + (lb - .5) * .5, .35, 1.15); cl = pc; }
        vec3 base = cl * (skyCol * .85 + sunCol * .38) * lit;
        base *= 1.0 - nightK * .55;
        base += vec3(.75, .82, 1.0) * vI.z * clamp(1.2 - r, 0.0, 1.0) * (.25 + n * .9) * (puff ? 1.25 : .8);
        float dist = length(vP - camPos);
        float a = d * mix(.5 + .4 * k, .55, sand) * vI.y * smoothstep(.4, 5.0, dist); float below = smoothstep(.4, 1.4, vI.w - camPos.y) * (1.0 - fogB); a *= mix(mix(.03, 1.0, smoothstep(10.0, 70.0, dist)), 1.0, max(below, fogB)); a *= mix(1.0, .55 * smoothstep(.15, 3.0, dist), fogB); float nearC = 1.0 - smoothstep(4.0, 16.0, dist); a *= 1.0 - nearC * (1.0 - smoothstep(.3, 2.2, abs(camPos.y - vP.y))) * .85;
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
    hail: ['vec3(sin(o.w * 40.0) * .01, -fract(o.y + time * .95 * (1.0 + o.w * .35)), 0.0)', 'vec2(.0026, .0034)', 'vec3(.93, .96, 1.0)', '.95'],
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
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 12; mesh.visible = false; X.scene.add(mesh); return {mesh, u, n};
}
// lightning bolts: jagged ribbons (camera-facing), additive, short-lived
const bolts = [];
function strike(c){
  const a = Math.random() * 6.283, r = Math.random() * c.r * .6, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r, y0 = Math.max(0, Hm(x, z)), y1 = K[c.kind].y + .7;
  wxThunder(x, z, c.I);
  if (Math.random() < .18){ c.bolts = (c.bolts || 0) + 1; return; }     // fewer in-cloud-only flashes: most strikes show a visible forked bolt     // in-cloud lightning: the cloud flashes, no visible channel
  const pts = []; let px = x, pz = z; const N = 14; for (let i = 0; i <= N; i++){ const t = i / N; pts.push([px, y1 + (y0 - y1) * t, pz]); px += rnd(-.5, .5); pz += rnd(-.5, .5); }
  const br = []; const bi = 4 + ((Math.random() * 5) | 0); let bx = pts[bi][0], bz = pts[bi][2]; for (let i = bi; i < Math.min(N, bi + 6); i++){ br.push([bx, pts[i][1] - (i - bi) * .15, bz]); bx += rnd(-.7, .7); bz += rnd(-.7, .7); }
  bolts.push({pts, br, t: 0, x, z}); if (bolts.length > 6) bolts.shift();
  c.bolts = (c.bolts || 0) + 1;
}
function boltGeo(){
  const pos = [], al = [], kd = [], tn = []; const cp = X.camera.position;
  // kind: 0 = soft glow halo, 1 = bright core ; tint 0 = normal storm (blue-white), 1 = magical vortex (violet / electric white)
  const add = (P, w, a0, kind, tint) => { for (let i = 0; i < P.length - 1; i++){ const A = P[i], B = P[i + 1]; const d = new THREE.Vector3(B[0] - A[0], B[1] - A[1], B[2] - A[2]); const v = new THREE.Vector3(A[0] - cp.x, A[1] - cp.y, A[2] - cp.z);
      const dist = v.length(), boost = 1 + Math.max(0, dist - 25) * .007;          // far bolts get wider so the forks still read
      const s = new THREE.Vector3().crossVectors(d, v).normalize().multiplyScalar(w * boost * (1 + dist * .002));
      pos.push(A[0] - s.x, A[1] - s.y, A[2] - s.z, A[0] + s.x, A[1] + s.y, A[2] + s.z, B[0] + s.x, B[1] + s.y, B[2] + s.z, A[0] - s.x, A[1] - s.y, A[2] - s.z, B[0] + s.x, B[1] + s.y, B[2] + s.z, B[0] - s.x, B[1] - s.y, B[2] - s.z);
      for (let k = 0; k < 6; k++){ al.push(a0); kd.push(kind); tn.push(tint); } } };
  for (const b of bolts){ if (b.t > .7) continue; const e = b.t, f = e < .08 ? 1 : e < .16 ? .3 : e < .26 ? .9 : Math.max(0, .9 - (e - .26) * 2.2); if (f <= 0) continue; const tt = b.magic ? 1 : 0;
    add(b.pts, .2, f * .42, 0, tt); add(b.br, .13, f * .3, 0, tt);          // halo
    add(b.pts, .06, f, 1, tt); add(b.br, .036, f * .75, 1, tt); }             // core
  const g = BOLT.mesh.geometry; g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('al', new THREE.Float32BufferAttribute(al, 1)); g.setAttribute('kd', new THREE.Float32BufferAttribute(kd, 1)); g.setAttribute('tn', new THREE.Float32BufferAttribute(tn, 1)); g.computeBoundingSphere(); BOLT.mesh.visible = pos.length > 0;
}
function buildBolt(){
  const m = new THREE.ShaderMaterial({transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'attribute float al, kd, tn; varying float vA, vK, vT; void main(){ vA = al; vK = kd; vT = tn; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying float vA, vK, vT; void main(){ vec3 storm = mix(vec3(.55, .62, 1.0), vec3(1.0, 1.0, 1.0), vK); vec3 magic = mix(vec3(.30, .34, 1.0), vec3(.78, .86, 1.0), vK);
      vec3 c = mix(storm, magic, vT); gl_FragColor = vec4(c * vA * mix(.9, 2.1, vK), 1.0); }`});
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
  for (int i = 0; i < 8; i++){ vec4 c = wxC[i]; if (c.w <= 0.0) continue; float dd = length(vP.xz - c.xy) / c.z + sin(vP.x * .083 + c.x) * sin(vP.z * .067 - c.y) * .09;
    col *= 1.0 - c.w * (1.0 - smoothstep(.3, 1.0, dd)); }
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
    m.fragmentShader = 'uniform vec4 seasonV; uniform vec4 wxC[8];\n' + m.fragmentShader.replace(ANCHOR, SEASON_GLSL + ANCHOR); m.uniforms.wxC = SHD;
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

// ------------------------------------------------------------ t204: aurora (far north, some nights): additive curtains above the cloud decks
let AURM = null;
function buildAurora(){
  const pg = new THREE.PlaneGeometry(1, 1, 200, 1);
  const {g, A} = instGeo(pg, 4, [['iA', 4]]);
  A.iA.array.set([-80, 720, -28, .13, 330, 1260, -78, .61, 880, 1520, -18, .37, 200, 980, 36, .83]); A.iA.needsUpdate = true; g.instanceCount = 4;
  const m = new THREE.ShaderMaterial({transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: {time: X.U.time, k: {value: 0}},
    vertexShader: `uniform float time; attribute vec4 iA; varying vec2 vU; varying float vS;
      void main(){ float u = position.x + .5, v = position.y + .5; vU = vec2(u, v); vS = iA.w;
        float x = mix(iA.x, iA.y, u), z = iA.z + sin(u * 9.0 + time * .021 + iA.w * 5.0) * 15.0 + sin(u * 23.0 - time * .037 + iA.w * 2.0) * 5.0;
        float y = 8.0 + v * (22.0 + 7.0 * sin(u * 13.0 + iA.w * 3.0 + time * .01));
        gl_Position = projectionMatrix * viewMatrix * vec4(x, y, z, 1.0); }`,
    fragmentShader: `uniform float time, k; varying vec2 vU; varying float vS; ${NOISE}
      void main(){ float u = vU.x, v = vU.y;
        float rays = vn(vec2(u * 520.0 + vS * 40.0, time * .22)) * .65 + vn(vec2(u * 140.0 - time * .06, vS * 9.0)) * .6;
        float fold = .5 + .5 * sin(u * 46.0 + time * .07 + vS * 9.0 + vn(vec2(u * 7.0, time * .015 + vS)) * 7.0);
        float body = smoothstep(0.0, .07, v) * pow(1.0 - v, 1.7) * smoothstep(0.0, .1, u) * smoothstep(1.0, .9, u);
        vec3 c = mix(vec3(.12, 1.0, .5), vec3(.62, .22, .95), smoothstep(.3, .95, v)); c = mix(vec3(.95, .25, .5), c, smoothstep(0.0, .05, v));
        float a = body * (.35 + rays) * (.4 + .6 * fold) * k;
        gl_FragColor = vec4(c * a * .85, 1.0); }`});
  AURM = new THREE.Mesh(g, m); AURM.frustumCulled = false; AURM.renderOrder = 9; AURM.visible = false; X.scene.add(AURM);
}

// ------------------------------------------------------------ t204: storm seas — big wind-driven swell, chop and whitecaps injected into the ocean shader (no extra geometry; ships stay visible)
const OCN = {u: {wxV: {value: new THREE.Vector4(1765.3, 416.7, 30, 0)}, wxS: {value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()]}, wxW: {value: new THREE.Vector2(1, 0)}}, n: 0};
const OCN_FN = `uniform vec4 wxS[3], wxV; uniform vec2 wxW;
float wxSeaK(vec2 p){ float k = 0.0; for (int i = 0; i < 3; i++){ vec4 c = wxS[i]; if (c.w <= 0.0) continue;
  float d = length(p - c.xy) / c.z + (vn(p * .06 + float(i) * 7.0) - .5) * .45; k = max(k, c.w * (1.0 - smoothstep(.4, 1.05, d))); } return k; }`;
function injectOcean(){
  let n = 0;
  X.scene.traverse((o) => { const m = o.material; if (!m || !m.isShaderMaterial || m.userData.wxO || typeof m.fragmentShader !== 'string') return;
    const f = m.fragmentShader; const A1 = 'vec3 n = normalize(nS * wSea', A2 = 'vec3 col = cSea * wSea + cLake * wL + cRiv * wR + cSw * wS;', A3 = 'foam += (1.0 - smoothstep(.0, .035, km)) * .25 * wL;';
    if (f.indexOf('float w0 = waves(vW, t)') < 0 || f.indexOf(A1) < 0 || f.indexOf(A2) < 0 || f.indexOf(A3) < 0) return;
    m.userData.wxO = 1;
    m.fragmentShader = f.replace('void main(){', OCN_FN + '\nvoid main(){').replace(A1, `float wsk = wxSeaK(vW), wxF = 0.0;
  if (wsk > .003){ vec2 wd = wxW, wp = vec2(dot(vW, wd), dot(vW, vec2(-wd.y, wd.x)));
    float sw = wp.x * 1.7 + vn(wp * vec2(.08, .3)) * 4.0 - t * 1.25, sw2 = dot(vW, vec2(.8, .6)) * 3.1 + t * 1.6;
    float ch0 = waves(vW * 2.4, t * 2.6), chx = waves(vW * 2.4 + vec2(e, 0.0), t * 2.6), chz = waves(vW * 2.4 + vec2(0.0, e), t * 2.6);
    vec2 gr = wd * (cos(sw) * 1.15 + cos(sw2) * .25) + vec2(ch0 - chx, ch0 - chz) * 1.9;
    nS = normalize(nS + vec3(gr.x, 0.0, gr.y) * wsk * (.3 + .7 * nearF));
    float pch = smoothstep(.38, .72, vn(vW * .75 + vec2(t * .06, 0.0)) * .6 + vn(vW * 2.3 - t * .1) * .4);
    wxF = wsk * (smoothstep(.55, .98, sin(sw) * .6 + sin(sw2) * .4) * pch * smoothstep(.3, .7, vn(vW * 6.0 + vec2(t * .5, 0.0))) * 1.3 + smoothstep(.64, .86, ch0) * (.35 + .5 * pch)); }
  ` + A1).replace(A2, A2 + '\n  col = mix(col, vec3(.03, .055, .065) + vec3(.015, .02, .02) * vn(vW * .7), wsk * .78 * wSea);').replace(A3, A3 + '\n  foam += wxF * wSea;');
    Object.assign(m.uniforms, OCN.u); m.needsUpdate = true; n++; });
  return n;
}

// ------------------------------------------------------------ t204: weather sound (own small WebAudio graph; lazy; follows the map's sound switch + volume)
const ADIR = new URL('./sfx/wx/', import.meta.url).href;
const AF = {rainL: 'wx-rain-light.mp3', rainH: 'wx-rain-heavy.mp3', wind: 'wx-wind.mp3', t1: 'wx-thunder-1.mp3', t2: 'wx-thunder-2.mp3', t3: 'wx-thunder-3.mp3', t4: 'wx-thunder-4.mp3', t5: 'wx-thunder-5.mp3', t6: 'wx-thunder-6.mp3'};
const WXA = {ctx: null, master: null, L: {}, buf: {}, busy: {}, last: 0, t: 0, ok: false, err: 0, pending: []};
function aLevel(){ const A = window.__ulvMapAudio; if (!A || !A.isOn() || !WX_ON) return 0; if (X.root && X.root.classList.contains('m3d-glb')) return 0; return .5 * A.getVol() / 100; }
function aLoad(k){
  if (WXA.buf[k] || WXA.busy[k] || !WXA.ctx) return; WXA.busy[k] = 1;
  fetch(ADIR + AF[k]).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
    .then((ab) => new Promise((res, rej) => { const p = WXA.ctx.decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); }))
    .then((b) => { WXA.buf[k] = b; WXA.ok = true; }).catch((e) => { WXA.busy[k] = 0; if (WXA.err++ < 3) console.warn('hava sesi: ' + AF[k], e); });
}
function noiseBuf(sec, fn){ const c = WXA.ctx, n = Math.floor(c.sampleRate * sec), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); fn(d, c.sampleRate); return b; }
function aInit(){
  if (WXA.ctx) return WXA.ctx;
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return null;
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  try { WXA.ctx = new AC(); } catch (e){ return null; }
  const c = WXA.ctx; WXA.master = c.createGain(); WXA.master.gain.value = 0;
  const soft = c.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 6500; soft.Q.value = .5; WXA.master.connect(soft);
  const comp = c.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 3; comp.attack.value = .01; comp.release.value = .4; soft.connect(comp); comp.connect(c.destination);
  // loop layers: gain -> lowpass -> master (file layers start lazily when first needed)
  const mk = (k, type, f, q) => { const g = c.createGain(); g.gain.value = 0; const fl = c.createBiquadFilter(); fl.type = type || 'lowpass'; fl.frequency.value = f || 18000; fl.Q.value = q || .5; g.connect(fl); fl.connect(WXA.master); WXA.L[k] = {g, f: fl, src: null}; };
  mk('rainL'); mk('rainH'); mk('wind', 'lowpass', 1400, .4); mk('howl', 'bandpass', 520, .8); mk('hiss', 'lowpass', 520, .5); mk('hail', 'bandpass', 1500, .6);
  { const hl = WXA.L.hail, lp2 = c.createBiquadFilter(); lp2.type = 'lowpass'; lp2.frequency.value = 2600; hl.f.disconnect(); hl.f.connect(lp2); lp2.connect(WXA.master); }   // hail: no piercing top
  // synthesised beds: fine sand / ice hiss (pinkish noise) and hail (sparse ice-pellet ticks)
  const pink = noiseBuf(4, (d) => { let b = 0; for (let i = 0; i < d.length; i++){ const w = Math.random() * 2 - 1; b = (b + .02 * w) / 1.02; d[i] = b * 3.5; }   // brown noise: deep, soft, no hiss
    const x = 4096; for (let i = 0; i < x; i++){ const t = i / x; d[d.length - x + i] = d[d.length - x + i] * (1 - t) + d[i] * t; }
    let m = 0; for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i])); for (let i = 0; i < d.length; i++) d[i] /= m; });
  const hail = noiseBuf(3, (d, sr) => { for (let n = 0; n < 1300; n++){ const at = Math.floor(Math.random() * (d.length - 400)), amp = Math.pow(Math.random(), 2.2) * .9, len = 60 + Math.random() * 220, fq = 900 + Math.random() * 1500;
    for (let i = 0; i < len; i++) d[at + i] += Math.sin(i / sr * fq * 6.283) * amp * Math.exp(-i / (len * .25)); } });
  for (const [k, b] of [['hiss', pink], ['hail', hail]]){ const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.connect(WXA.L[k].g); s.start(0, Math.random() * 2); WXA.L[k].src = s; }
  // watchdog: the map stops ticking when it is closed or hidden -> fade out instead of hanging on
  setInterval(() => { if (WXA.ctx && performance.now() - WXA.last > 600) WXA.master.gain.setTargetAtTime(0, WXA.ctx.currentTime, .2); }, 400);
  return c;
}
function aStartLoop(k){
  if (!AF[k]){ if (k === 'howl') aStartLoop('wind'); return; }
  const L = WXA.L[k]; if (L.src) return; if (!WXA.buf[k]){ aLoad(k); return; }
  const b = WXA.buf[k], s = WXA.ctx.createBufferSource(); s.buffer = b; s.loop = true; s.loopStart = .06; s.loopEnd = b.duration - .06;
  if (k === 'wind'){ s.playbackRate.value = .92; }
  s.connect(L.g); s.start(0, .06 + Math.random() * (b.duration - 1)); L.src = s;
  if (k === 'wind' && !WXA.L.howl.src){ const h = WXA.ctx.createBufferSource(); h.buffer = b; h.loop = true; h.loopStart = .06; h.loopEnd = b.duration - .06; h.playbackRate.value = 1.27; h.connect(WXA.L.howl.g); h.start(0, Math.random() * (b.duration - 1)); WXA.L.howl.src = h; }
}
// thunder: delayed by distance (scaled for the map), duller and quieter far away, panned to the strike's side
function wxThunder(x, z, I){
  if (!WXA.ctx || !aLevel() || WXA.ctx.state !== 'running') return;
  const cp = X.camera.position, gy = X.FP && X.FP.on ? 0 : Math.min(cp.y, V.d * .5), dist = Math.hypot(x - cp.x, z - cp.z, gy);
  if (dist > 220) return;
  const near = dist < 28, pool = near ? ['t1', 't4', 't5', 't3'] : ['t2', 't6', 't3', 't1'], k = pool[(Math.random() * pool.length) | 0];
  for (const q of ['t1', 't2', 't3', 't4', 't5', 't6']) aLoad(q);
  if (!WXA.buf[k]) return;
  const c = WXA.ctx, when = c.currentTime + clamp(dist * .055, .08, 6) + rnd(0, .25);
  const s = c.createBufferSource(); s.buffer = WXA.buf[k]; s.playbackRate.value = (near ? 1 : .86) * rnd(.92, 1.06);
  const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 240 + 4200 * Math.exp(-dist / 16); f.Q.value = .4;
  const g = c.createGain(); g.gain.value = clamp((.35 + .65 * I) * (1 - sst(6, 220, dist) * .92), 0, 1) * .8;
  const v = new THREE.Vector3(x, 3, z).applyMatrix4(X.camera.matrixWorldInverse); let out = g;
  if (c.createStereoPanner){ const pn = c.createStereoPanner(); pn.pan.value = clamp(v.x / (Math.abs(v.z) + Math.abs(v.x) + 1e-3), -1, 1) * .75; g.connect(pn); out = pn; }
  s.connect(f); f.connect(g); out.connect(WXA.master); s.start(when);
}
function aTick(S){
  WXA.last = performance.now();
  const lv = aLevel(); if (!lv && !WXA.ctx) return;
  const c = aInit(); if (!c) return;
  if (c.state === 'suspended' && lv) c.resume().catch(() => {});
  if (WXA.last - WXA.t < 120) return; WXA.t = WXA.last;
  const t = c.currentTime; WXA.master.gain.setTargetAtTime(lv, t, .35);
  const near = S.near, tg = {
    rainL: clamp(S.rain * 2.1, 0, 1) * (1 - .55 * sst(.55, 1, S.rain)) * near * .7,
    rainH: sst(.32, 1, S.rain) * near * .75,
    wind: clamp(Math.max(S.wind * .75, S.bliz * 1.0, S.sand * .6, S.sea * .9, S.storm * .35), 0, 1) * (.3 + .7 * near) * .62,
    howl: (S.bliz * .8 + S.wind * .2 * S.storm) * near * (.8 + .2 * Math.sin(T * .37) * Math.sin(T * .13 + 1)) * .28,
    hiss: S.sand * near * .16 * (.8 + .2 * Math.sin(T * .23)),   // sandstorm: only a faint warm low rumble (was a 4 kHz hiss)
    hail: S.hail * near * .3};
  for (const k in tg){ const L = WXA.L[k]; const v = lv ? tg[k] : 0; if (v > .002 && !L.src) aStartLoop(k); L.g.gain.setTargetAtTime(v, t, k === 'howl' ? .6 : 1.1); }
  WXA.L.rainL.f.frequency.setTargetAtTime(1200 + 4800 * near * near, t, .8); WXA.L.rainH.f.frequency.setTargetAtTime(900 + 5200 * near * near, t, .8);
  WXA.L.wind.f.frequency.setTargetAtTime(S.sand > .05 && S.bliz < .05 ? 420 + 260 * S.sand : 450 + 1500 * clamp(S.bliz + S.wind * .6, 0, 1), t, .8);   // desert: warm, low
  WXA.L.howl.f.frequency.setTargetAtTime(420 + 220 * (.5 + .5 * Math.sin(T * .21)), t, .9);
}

// ------------------------------------------------------------ t218: permanent giant black vortex storm over the Elf continent's enclosed bay (2D map whirlpool at 4503,1380 -> 3D 1765,417)
const VTX = {x: 1765.3, z: 416.7, R: 46, cloud: null, sea: null, flash: 0, next: 6, t0: -1};

// ------------------------------------------------------------ t225: unified 3D volumetric fair-weather cumulus (replaces the flat deck planes)
let FAIR = null, OLDDECK = null;
function buildFair(){
  const P = [], rr = (a, b) => a + Math.random() * (b - a);
  const NC_ = 150;
  for (let c = 0; c < NC_; c++){
    const cx = rr(-60, 2290), cz = rr(-80, 2290), low = Math.random() < .4, y = low ? rr(11, 14) : rr(27, 34), R0 = rr(7, 16), n = 7 + ((Math.random() * 7) | 0), seed = Math.random() * 10;
    for (let i = 0; i < n; i++){ const a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * R0, top = 1 - d / R0;
      P.push([cx + Math.cos(a) * d, cz + Math.sin(a) * d * .7, y + top * R0 * .38 + rr(-.4, .4), rr(3.2, 6.2) * (low ? .8 : 1) * (.7 + .5 * top), seed + i * .37, top]); }
  }
  const N = P.length, q = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
  const A = new Float32Array(N * 4), B = new Float32Array(N * 4);
  P.forEach((p, i) => { A.set(p.slice(0, 4), i * 4); B.set([p[4], p[5], 0, 0], i * 4); });
  g.setAttribute('iA', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(B, 4)); g.instanceCount = N;
  const m = new THREE.ShaderMaterial({transparent: true, depthWrite: false,
    uniforms: {time: X.U.time, sunCol: X.U.sunCol, skyCol: X.U.skyCol, fogCol: X.U.fogCol, fogK: X.U.fogK, nightK: X.U.nightK, camPos: X.U.camPos, sunDir: X.U.sun || {value: new THREE.Vector3(0, 1, 0)}},
    vertexShader: `attribute vec4 iA; attribute vec4 iB; uniform float time; varying vec2 vU; varying vec4 vA; varying vec4 vB; varying vec3 vP;
      void main(){ vU = uv; vA = iA; vB = iB;
        float dx = mod(iA.x + time * .35 + 80.0, 2380.0) - 80.0, dz = iA.y + sin(time * .02 + iB.x) * 1.5;
        vec3 c = vec3(dx, iA.z + sin(time * .25 + iB.x * 1.3) * .15, dz);
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        float sz = iA.w * (1.0 + .05 * sin(time * .12 + iB.x * 2.0));
        vec3 w = c + right * position.x * sz + up * position.y * sz * .72; vP = w;
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
    fragmentShader: `uniform float time, nightK, fogK; uniform vec3 sunCol, skyCol, fogCol, camPos, sunDir; varying vec2 vU; varying vec4 vA; varying vec4 vB; varying vec3 vP; ${NOISE} ${FOG}
      void main(){ vec2 u = vU - .5; float r = length(u) * 2.0; if (r > 1.0) discard;
        float n = fbm(u * 3.4 + vB.x * 2.7 + vec2(time * .006, time * .003)) * .68 + fbm(u * 8.5 - vB.x) * .32;
        float d = smoothstep(1.0, .28, r + (n - .5) * .62) * smoothstep(.24, .56, n + .36) * smoothstep(1.0, .8, r);
        if (d < .01) discard;
        float up = clamp(u.y * 1.8 + .5, 0.0, 1.0), top = vB.y;
        float sunH = clamp(sunDir.y, -1.0, 1.0); float dusk = (1.0 - smoothstep(.0, .35, abs(sunH))) * (1.0 - nightK);
        // lit warm tops, cool shadowed bases, soft dome shading
        vec3 litC = vec3(.98, .98, 1.0) * (skyCol * .55 + sunCol * .62 + .18);
        vec3 shdC = vec3(.62, .67, .78) * (skyCol * .75 + .12);
        float dome = clamp(up * .7 + top * .35 + (n - .5) * .5, 0.0, 1.0);
        vec3 c = mix(shdC, litC, smoothstep(.15, .85, dome));
        c = mix(c, c * vec3(1.12, .86, .66) + vec3(.18, .08, .02), dusk * smoothstep(.3, 1.0, up) * .8);   // golden sunrise / sunset scattering
        float rim = smoothstep(.55, .95, r) * smoothstep(.4, 1.0, up); c += sunCol * rim * .12;
        c *= 1.0 - nightK * .62;
        float dist = length(vP - camPos);
        float a = d * .82 * smoothstep(.6, 7.0, dist) * (1.0 - smoothstep(900.0, 2400.0, dist));
        gl_FragColor = vec4(mix(c, fogCol, fogF(dist) * .7), a); }`});
  FAIR = new THREE.Mesh(g, m); FAIR.frustumCulled = false; FAIR.renderOrder = 9.5; X.scene.add(FAIR);
}
function hideOldDeck(){
  if (OLDDECK) return; const L = [];
  X.scene.traverse((o) => { if (o.isMesh && o.geometry && o.geometry.type === 'PlaneGeometry' && o.userData && o.userData.y !== undefined && o.material && o.material.uniforms && o.material.uniforms.cT) L.push(o);
    if (o.isMesh && o.renderOrder === 9 && o.material && o.material.uniforms && o.material.uniforms.nightK && o.geometry && o.geometry.parameters && o.geometry.parameters.width === 5600) L.push(o); });
  if (L.length){ OLDDECK = L; }
}
function buildVortex(){
  // t223: genuinely 3D volumetric vortex: hundreds of soft billowing cloud puffs in stacked tiers
  // (churning base over the maelstrom, spiralling eyewall funnel, wide upper anvil canopy, soft outer bands)
  const R = VTX.R, P = [], rr = (a, b) => a + Math.random() * (b - a);
  const add = (tier, rad, y, size, hgt, spin) => P.push([Math.random() * 6.2832, rad, y, size, Math.random() * 10, tier, hgt, spin]);
  // 1) base: dark churning cloud hugging the sea maelstrom + low mist ring
  for (let i = 0; i < 70; i++){ const rad = R * rr(.10, .62); add(0, rad, rr(.25, 1.9), R * rr(.19, .30), .55, .30); }
  for (let i = 0; i < 36; i++){ add(0, R * rr(.55, .8), rr(.1, .9), R * rr(.18, .28), .32, .22); }
  // 2) eyewall funnel: dense stacked rings, radius widens with height, no gaps
  for (let k = 0; k < 6; k++){ const y = 2.2 + k * 1.9, rad0 = R * (.2 + k * .045), n = 16 + k * 3;
    for (let i = 0; i < n; i++){ add(1, rad0 * rr(.85, 1.15), y + rr(-.6, .6), R * rr(.20, .29), .85, .24 - k * .012); } }
  // inner funnel wall fill
  for (let i = 0; i < 40; i++){ const y = rr(2.5, 12); add(1, R * (.2 + y * .01) * rr(.6, 1.0), y, R * rr(.18, .26), .8, .26); }
  // 3) upper anvil canopy: wide, towering, spreading
  for (let k = 0; k < 3; k++){ const y = 13.2 + k * 1.7;
    for (let i = 0; i < 64; i++){ const rad = R * Math.sqrt(Math.random()) * (1.15 + k * .12); add(2, rad, y + rr(-.7, .7) + (1 - rad / (R * 1.3)) * 1.2, R * rr(.24, .36), .5, .11 - k * .015); } }
  // 4) outer swirling bands fading into the surrounding sky
  for (let i = 0; i < 70; i++){ add(3, R * rr(1.2, 1.75), rr(11.5, 15.5), R * rr(.24, .38), .4, .07); }
  const N = P.length, q = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
  const A = new Float32Array(N * 4), B = new Float32Array(N * 4);
  P.forEach((p, i) => { A.set(p.slice(0, 4), i * 4); B.set(p.slice(4), i * 4); });
  g.setAttribute('iA', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(B, 4)); g.instanceCount = N;
  const m = new THREE.ShaderMaterial({transparent: true, depthWrite: false,
    uniforms: {time: X.U.time, sunCol: X.U.sunCol, skyCol: X.U.skyCol, fogCol: X.U.fogCol, fogK: X.U.fogK, nightK: X.U.nightK, camPos: X.U.camPos, fl: {value: 0}, R: {value: R}},
    vertexShader: `attribute vec4 iA; attribute vec4 iB; uniform float time, R; varying vec2 vU; varying vec4 vA; varying vec4 vB; varying vec3 vP; varying float vRad;
      void main(){ vU = uv; vA = iA; vB = iB; float tier = iB.y;
        float ang = iA.x - time * iB.w;                                   // differential rotation: inner eyewall spins faster
        float rad = iA.y * (1.0 + .03 * sin(time * .23 + iB.x));
        float y = iA.z + sin(time * .35 + iB.x * 1.7) * .45 + sin(time * .6 + iA.x * 3.0) * .2;   // gentle vertical billowing
        vec3 c = vec3(${VTX.x.toFixed(1)} + cos(ang) * rad, y, ${VTX.z.toFixed(1)} + sin(ang) * rad);
        float sx = iA.w * (1.0 + .06 * sin(time * .4 + iB.x)), sy = sx * iB.z * 1.25;
        // camera-facing billboard
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 w = c + right * position.x * sx + up * position.y * sy; vP = w; vRad = rad / R;
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
    fragmentShader: `uniform float time, nightK, fogK, fl, R; uniform vec3 sunCol, skyCol, fogCol, camPos; varying vec2 vU; varying vec4 vA; varying vec4 vB; varying vec3 vP; varying float vRad; ${NOISE} ${FOG}
      void main(){ vec2 u = vU - .5; float r = length(u) * 2.0; if (r > 1.0) discard; float tier = vB.y;
        // rotate the puff texture slowly so each billow churns
        float ra = time * .05 + vB.x; vec2 ur = mat2(cos(ra), -sin(ra), sin(ra), cos(ra)) * u;
        float n = fbm(ur * 3.2 + vB.x * 3.1 + vec2(time * .02, 0.0)) * .7 + fbm(ur * 8.0 - vA.x) * .3;
        float d = smoothstep(1.0, .25, r + (n - .5) * .55) * smoothstep(.25, .6, n + .35);
        if (d < .01) discard;
        // volumetric shading: pseudo-normal from the puff dome, lit upper ridges, dark shadowed undersides
        vec3 pn = normalize(vec3(u.x * 2.0, u.y * 2.0 + .35, sqrt(max(.05, 1.0 - min(1.0, r * r)))));
        float up = clamp(pn.y * .5 + .5, 0.0, 1.0);
        float tierK = tier < .5 ? 0.0 : tier < 1.5 ? .35 : tier < 2.5 ? .8 : 1.0;   // higher tiers catch more light
        vec3 dark = mix(vec3(.018, .019, .026), vec3(.07, .075, .10), up * (.45 + .55 * tierK) + (n - .5) * .25);
        vec3 ridge = vec3(.30, .33, .42) * (skyCol * .9 + sunCol * .35 + .2);          // cool indigo / silver lit ridges
        vec3 c = dark * (skyCol * .8 + sunCol * .3 + .35) * 2.2;
        c = mix(c, ridge, smoothstep(.55, .95, up) * (.25 + .45 * tierK) * smoothstep(.35, .75, n));
        c *= 1.0 - (1.0 - up) * .35;                                                  // shadowed underside
        c *= 1.0 - nightK * .5;
        // internal volumetric lightning: deep electric blue-violet glow from within, stronger toward the core
        float core = 1.0 - smoothstep(.1, 1.3, vRad); float inner = smoothstep(.0, .9, 1.0 - r) * (.5 + .5 * n);
        c += vec3(.16, .20, .85) * fl * (.35 + .65 * core) * (.45 + .55 * inner) + vec3(.35, .45, 1.0) * fl * inner * core * .35;
        float edge = tier > 2.5 ? 1.0 - smoothstep(1.25, 1.75, vRad) : 1.0;             // outer bands fade into the sky
        float base = tier < .5 ? .92 : 1.0;
        float dist = length(vP - camPos);
        float a = d * edge * base * mix(.62, .8, tierK * .5) * smoothstep(.5, 6.0, dist);
        gl_FragColor = vec4(mix(c, fogCol, fogF(dist) * .3), a); }`});
  VTX.cloud = new THREE.Mesh(g, m); VTX.cloud.frustumCulled = false; VTX.cloud.renderOrder = 11; X.scene.add(VTX.cloud);
  // sea maelstrom: dark spiral whirl on the water surface
  const sg = new THREE.PlaneGeometry(2, 2, 1, 1); sg.rotateX(-Math.PI / 2);
  const sm = new THREE.ShaderMaterial({transparent: true, depthWrite: false, uniforms: {time: X.U.time, nightK: X.U.nightK, fogCol: X.U.fogCol, fogK: X.U.fogK, camPos: X.U.camPos, fl: m.uniforms.fl},
    vertexShader: `varying vec3 vP; varying vec2 vQ; void main(){ vQ = position.xz; vec3 w = vec3(${VTX.x.toFixed(1)}, .045, ${VTX.z.toFixed(1)}) + position * ${(VTX.R * 1.2).toFixed(1)}; vP = w; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
    fragmentShader: `uniform float time, nightK, fogK, fl; uniform vec3 fogCol, camPos; varying vec3 vP; varying vec2 vQ; ${NOISE} ${FOG}
      void main(){ vec2 q = vQ; float r = length(q); if (r > 1.0) discard; float an = atan(q.y, q.x);
        float sw = an * 2.0 + 5.5 * log(r + .04) - time * .55;
        float bands = .5 + .5 * sin(sw * 3.0 + fbm(q * 3.0) * 2.5);
        float n = fbm(vec2(cos(sw), sin(sw)) * 1.8 + r * 4.0);
        float m = (1.0 - smoothstep(.5, 1.0, r));
        vec3 c = mix(vec3(.012, .02, .03), vec3(.07, .11, .14), bands * .6 + n * .4);
        float foam = smoothstep(.62, .95, bands) * smoothstep(.08, .3, r) * (.4 + .6 * n);
        c = mix(c, vec3(.55, .62, .66) * (1.0 - nightK * .6), foam * .38 * (1.0 - smoothstep(.5, .95, r)));
        float spray = smoothstep(.3, .62, r) * (1.0 - smoothstep(.7, .98, r)) * (.45 + .55 * n); c = mix(c, vec3(.42, .46, .52) * (1.0 - nightK * .55), spray * .45);   // base mist / spray ring linking water to the funnel
        c = mix(c, vec3(.004, .006, .01), 1.0 - smoothstep(.0, .13, r));     // black funnel core
        c += vec3(.5, .55, .8) * fl * .5;
        float dist = length(vP - camPos);
        gl_FragColor = vec4(mix(c, fogCol, fogF(dist) * .25), m * .9); }`});
  VTX.sea = new THREE.Mesh(sg, sm); VTX.sea.frustumCulled = false; VTX.sea.renderOrder = 3; X.scene.add(VTX.sea);
}
// magical forked bolt inside / around the vortex: cloud-to-sea or cloud-to-cloud arc, violet-white (tint flag)
function magicBolt(){
  const a = rnd(0, 6.283), r = VTX.R * rnd(.12, .95), x = VTX.x + Math.cos(a) * r, z = VTX.z + Math.sin(a) * r;
  const horiz = Math.random() < .4, y1 = 7.6 + rnd(-.6, 1.2), y0 = horiz ? y1 + rnd(-1.2, 1.2) : .1;
  const ex = horiz ? x + Math.cos(a + 1.3) * rnd(8, 20) : x + rnd(-2, 2), ez = horiz ? z + Math.sin(a + 1.3) * rnd(8, 20) : z + rnd(-2, 2);
  const pts = [], N = 16; for (let i = 0; i <= N; i++){ const t = i / N, j = i === 0 || i === N ? 0 : 1; pts.push([x + (ex - x) * t + rnd(-.9, .9) * j, y1 + (y0 - y1) * t + (horiz ? rnd(-.5, .5) * j : 0), z + (ez - z) * t + rnd(-.9, .9) * j]); }
  const br = [], bi = 4 + ((Math.random() * 6) | 0); let bx = pts[bi][0], by = pts[bi][1], bz = pts[bi][2]; const M = 4 + ((Math.random() * 4) | 0);
  for (let i = 0; i <= M; i++){ br.push([bx, by, bz]); bx += rnd(-1.1, 1.1) + (ex - x) * .08; bz += rnd(-1.1, 1.1) + (ez - z) * .08; by -= horiz ? rnd(-.4, .6) : rnd(.25, .6); }
  const br2 = [], bj = Math.min(N - 2, bi + 3); let cx = pts[bj][0], cy = pts[bj][1], cz = pts[bj][2];
  bolts.push({pts, br, t: 0, x, z, magic: true}); if (bolts.length > 6) bolts.shift();
  for (let i = 0; i < 3; i++){ br2.push([cx, cy, cz]); cx += rnd(-1, 1); cz += rnd(-1, 1); cy -= horiz ? rnd(-.5, .5) : rnd(.2, .5); }
  bolts.push({pts: br2, br: [], t: 0, x, z, magic: true}); if (bolts.length > 6) bolts.shift();
  if (Math.hypot(VTX.x - V.x, VTX.z - V.z) < 260) wxThunder(x, z, .8);
}
function tickVortex(dt){
  if (!VTX.cloud) return;
  VTX.next -= dt;
  if (VTX.next <= 0){ VTX.t0 = T; VTX.next = rnd(4, 11); }
  const e = T - VTX.t0; VTX.flash = VTX.t0 < 0 || e > .6 ? 0 : e < .07 ? 1 : e < .14 ? .2 : e < .22 ? .75 : Math.max(0, .75 - (e - .22) * 2);
  if (VTX.t0 >= 0 && VTX.struck !== VTX.t0){ VTX.struck = VTX.t0; magicBolt(); }
  VTX.cloud.material.uniforms.fl.value = VTX.flash;
  const far = Math.hypot(VTX.x - V.x, VTX.z - V.z) > 2400; VTX.cloud.visible = !far; VTX.sea.visible = !far;
}

// ------------------------------------------------------------ t218: sandstorm upgrade — layered blowing dust walls + swirling sand veils (a few large quads, cheap)
let SANDW = null;
function buildSandWalls(){
  const NW = 7, pg = new THREE.PlaneGeometry(1, 1, 1, 1);
  const g = new THREE.InstancedBufferGeometry(); g.index = pg.index; g.setAttribute('position', pg.attributes.position); g.setAttribute('uv', pg.attributes.uv);
  const ia = new THREE.InstancedBufferAttribute(new Float32Array(NW * 4), 4); for (let i = 0; i < NW; i++) ia.array.set([i / NW, Math.random(), Math.random(), Math.random()], i * 4);
  g.setAttribute('iW', ia); g.instanceCount = NW;
  const m = new THREE.ShaderMaterial({transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: {time: X.U.time, a: {value: 0}, cx: {value: 0}, cz: {value: 0}, cr: {value: 60}, gy: {value: 0}, dir: {value: 0}, sunCol: X.U.sunCol, skyCol: X.U.skyCol, fogCol: X.U.fogCol, fogK: X.U.fogK, nightK: X.U.nightK, camPos: X.U.camPos},
    vertexShader: `attribute vec4 iW; uniform float cx, cz, cr, gy, dir, time; varying vec2 vU; varying vec4 vW; varying vec3 vP;
      void main(){ vU = uv; vW = iW; float lay = iW.x;
        float ang = dir + (iW.y - .5) * 1.1; vec2 fw = vec2(cos(ang), sin(ang)); vec2 side = vec2(-fw.y, fw.x);
        float along = mix(-.75, .55, lay) * cr + sin(time * .2 + iW.z * 6.28) * cr * .05;
        float hgt = cr * mix(.26, .5, iW.w) * (1.0 - lay * .35);
        vec3 c = vec3(cx + fw.x * along, gy + hgt * .5, cz + fw.y * along);
        vec3 w = c + vec3(side.x, 0.0, side.y) * position.x * cr * 2.1 + vec3(0.0, position.y * hgt, 0.0);
        vP = w; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
    fragmentShader: `uniform float time, a, nightK, fogK; uniform vec3 sunCol, skyCol, fogCol, camPos; varying vec2 vU; varying vec4 vW; varying vec3 vP; ${NOISE} ${FOG}
      void main(){ float lay = vW.x; vec2 uv = vU;
        float flow = time * (.05 + lay * .02);
        vec2 q = vec2(uv.x * 3.2 - flow * 2.2, uv.y * 2.0);
        float n = fbm(q + vW.z * 9.0) * .65 + fbm(q * 2.7 - vec2(flow * 3.0, 0.0) + vW.w * 5.0) * .35;
        float swirl = fbm(vec2(uv.x * 5.0 - flow * 3.0, uv.y * 3.0 + sin(uv.x * 9.0 + time * .7 + vW.z * 6.0) * .25));
        float body = smoothstep(.0, .22, uv.y) * (1.0 - smoothstep(.45, 1.0, uv.y + (n - .5) * .5)) * smoothstep(0.0, .12, uv.x) * smoothstep(1.0, .88, uv.x);
        float d = body * smoothstep(.28, .7, n * .6 + swirl * .5);
        float top = smoothstep(.0, .8, uv.y);
        vec3 dust = mix(vec3(.50, .31, .14), vec3(.84, .62, .34), top * .7 + n * .3) * (.8 + .35 * swirl);
        vec3 c = dust * (skyCol * .8 + sunCol * .42 + .12) * (1.0 - nightK * .55);
        float dist = length(vP - camPos);
        gl_FragColor = vec4(mix(c, fogCol, fogF(dist) * .35), d * a * (.7 + .3 * (1.0 - lay))); }`});
  SANDW = {mesh: new THREE.Mesh(g, m), m}; SANDW.mesh.frustumCulled = false; SANDW.mesh.renderOrder = 10; SANDW.mesh.visible = false; X.scene.add(SANDW.mesh);
}
function tickSandWalls(){
  if (!SANDW) return; const on = sand.a > .01 && Math.hypot(sand.x - V.x, sand.z - V.z) < 1400;
  SANDW.mesh.visible = on; if (!on) return;
  const u = SANDW.m.uniforms; u.a.value = sand.a * (.55 + .45 * sand.I); u.cx.value = sand.x; u.cz.value = sand.z; u.cr.value = sand.r; u.gy.value = sand.y0 || 0; u.dir.value = Math.atan2(sand.vz, sand.vx);
}
// ------------------------------------------------------------ per frame
const PROBE = {storm: 0, snow: 0, desert: 0};
function snowAt(x, z){ const h = Math.max(0, Hm(x, z)) / (X.EX || 3); const buz = x > 1028 && x < 1344 && z > -64 && z < 198 ? 1 : 0; const north = x > 0 && x < 1024 && z < 140 ? sst(140, 40, z) : 0;
  return Math.max(buz, sst(3.2, 4.6, h), north * (.35 + .65 * SEA.u.value.y)); }
const _c1 = new THREE.Color(), _c2 = new THREE.Color(), LOC = {}, GR = {g: 0, sig: ''};
function tick(dt){
  T += dt; const cam = X.cam, fp = X.FP && X.FP.on, cp = X.camera.position;
  V.x = fp ? cp.x : cam.x; V.z = fp ? cp.z : cam.z; V.d = fp ? 2 : cam.d;
  stepCells(dt); seasonStep(dt); if (!SEA.inj || (T > SEA.inj && SEA.n === 0 && T < 30)){ SEA.n = injectSeason(); SEA.inj = T + 2; }
  if (T > (SEA.ti || 0) && T < 40){ SEA.tn = (SEA.tn || 0) + injectTrees(); SEA.ti = T + 6; }
  if (!OCN.n && T > (OCN.t || 0) && T < 40){ OCN.n = injectOcean(); OCN.t = T + 3; }
  for (const b of bolts) b.t += dt;
  const on = active();
  tickVortex(dt); tickSandWalls();
  hideOldDeck(); if (OLDDECK) for (const o of OLDDECK) o.visible = false; if (FAIR) FAIR.visible = !!X.clouds();
  // clouds + veils: every cell is a stack of noise slices; storms grow a tower and a wide anvil, fog banks hug the ground
  const A = CLM.A; let ni = 0, nv = 0; const VA = VEIL.A, MAXI = NC * (SLICES + 8) + SLICES + 4;
  const putCell = (x, z, r, seed, dark, a, fl, y0, sandK, n = SLICES, dy = .42, shr = .06, anv = 0, fogB = 0) => { for (let s = 0; s < n && ni < MAXI; s++){ const i = ni++; const sl = n === SLICES ? s : 3 + (s - (n - 1) / 2) * (anv ? .9 : 1.4);
    A.iC.array.set([x, z, r * (1 - Math.abs(s - (n - 1) / 2) * shr), seed], i * 4); A.iP.array.set([dark, a, fl, y0 + s * dy], i * 4); A.iS.array.set([sl, sandK, anv, fogB], i * 4); } };
  for (const c of cells){ if (!alive(c) || c.a <= .01) continue; if (Math.hypot(c.x - V.x, c.z - V.z) > 1700) continue;
    const P = K[c.kind], Ib = c.Ib || c.I;
    if (P.fog){ putCell(c.x, c.z, c.r, c.seed, 0, c.a * (.6 + .4 * Ib), 0, c.fy, 0, 5, .1, .05, 0, 1); continue; }
    putCell(c.x, c.z, c.r, c.seed, c.dark, c.a * (.55 + .45 * P.cloud) * (.8 + .2 * Ib), c.fl, P.y, 0);
    if (P.tower && Ib > .4){ const wx = Math.cos(WIND.a), wz = Math.sin(WIND.a), tw = sst(.4, .8, Ib);
      putCell(c.x + wx * c.r * .06, c.z + wz * c.r * .06, c.r * .58, c.seed + 3.1, c.dark * .85, c.a * tw, c.fl, P.y + 2.9, 0, 4, .48, .05);
      putCell(c.x + wx * c.r * .3, c.z + wz * c.r * .3, c.r * (1.15 + .35 * Ib), c.seed + 7.3, c.dark * .42, c.a * tw * .85, c.fl * .6, P.y + 4.9, 0, 3, .2, .02, 1); }
    if (c.kind === 'over' || c.kind === 'snow' || c.kind === 'blizz') putCell(c.x - c.r * .2, c.z + c.r * .15, c.r * 1.25, c.seed + 1.7, c.dark * .8, c.a * .55, 0, P.y + .9, 0, 3, .3, .03);   // broad stratus sheet
    if (c.rain > .2 || c.snow > .2){ const i = nv++; VA.iC.array.set([c.x + c.r * .05, c.z, c.r * .55, c.seed], i * 4); VA.iP.array.set([0, c.a * Math.max(c.rain, c.snow * .55), 0, P.y + .2], i * 4); } }
  if (sand.a > .01){ if (!sand.y0 || Math.abs(sand.yx - sand.x) > 4){ let m = 0; for (let a = 0; a < 6.28; a += .5) for (const q of [.3, .65, 1]) m = Math.max(m, Hm(sand.x + Math.cos(a) * sand.r * q, sand.z + Math.sin(a) * sand.r * q)); sand.y0 = Math.max(0, m) + .15; sand.yx = sand.x; } putCell(sand.x, sand.z, sand.r, 3.7, 0, sand.a * (.6 + .35 * sand.I), 0, sand.y0, 1); const i = nv++; VA.iC.array.set([sand.x, sand.z, sand.r * .7, 1], i * 4); VA.iP.array.set([1, 0, 0, 2.2], i * 4); }
  for (const [AT, g, n] of [[A, CLM.g, ni], [VA, VEIL.g, nv]]){ g.instanceCount = n; for (const k in AT){ AT[k].clearUpdateRanges(); AT[k].addUpdateRange(0, Math.max(1, n) * AT[k].itemSize); AT[k].needsUpdate = true; } }
  CLM.mesh.visible = ni > 0; VEIL.mesh.visible = nv > 0;
  { let j = 0; for (const c of cells){ if (j >= 8) break; if (!alive(c) || c.a <= .01 || K[c.kind].fog) continue; SHD.value[j++].set(c.x, c.z, c.r * 1.02, on ? c.a * (.1 + .34 * c.dark) * (1 - X.U.nightK.value * .6) : 0); }
    if (sand.a > .01 && j < 8) SHD.value[j++].set(sand.x, sand.z, sand.r, sand.a * .18 * sand.I); for (; j < 8; j++) SHD.value[j].w = 0; }
  // tornado
  const tc = cells.find((c) => alive(c) && c.kind === 'super' && c.a > .02);
  if (tc){ const t = TORN.mesh; t.visible = true; const tx = tc.x + tc.torn.ox * tc.r + Math.sin(T * .05 + tc.torn.ph) * 4, tz = tc.z + tc.torn.oz * tc.r + Math.cos(T * .04) * 4; t.position.set(tx, Math.max(0, Hm(tx, tz)) - .05, tz); t.material.uniforms.a.value = sst(.25, .8, tc.a); t.material.uniforms.ph.value = tc.torn.ph; t.rotation.y = -T * .9; t.scale.set(1, 1 - sst(25, 80, V.d) * .16, 1); TORN.dm.uniforms.px.value = X.renderer.domElement.height * .9;
    if (!tc.tornPos) tc.tornPos = [tx, tz]; tc.tornPos[0] = tx; tc.tornPos[1] = tz; } else TORN.mesh.visible = false;
  if (bolts.length) boltGeo(); else BOLT.mesh.visible = false;
  // storm seas -> ocean shader (strongest 3 wet cells near the view; harmless over land)
  { const S = OCN.u.wxS.value; let j = 0; const wl = cells.filter((c) => alive(c) && c.a > .02 && (c.kind === 'sea' || K[c.kind].bolt || c.kind === 'rain' || c.kind === 'blizz'))
      .map((c) => [c, (c.kind === 'sea' ? 1 : K[c.kind].bolt ? .62 : c.kind === 'blizz' ? .45 : .3) * c.a * (.5 + .5 * (c.Ib || c.I))]).sort((p, q) => q[1] - p[1]);
    for (; j < 3; j++){ const e = wl[j]; if (e) S[j].set(e[0].x, e[0].z, e[0].r * 1.05, on ? e[1] : 0); else S[j].set(0, 0, 1, 0); }
    OCN.u.wxW.value.set(Math.cos(WIND.a), Math.sin(WIND.a)); }
  // local conditions at the view centre
  let rainK = 0, stormK = 0, darkK = 0, flash = 0, snowC = 0, blizK = 0, fogC = 0, hailK = 0, seaK = 0, windK = 0;
  for (const c of cells){ if (!alive(c)) continue; const P = K[c.kind], d = Math.hypot(c.x - V.x, c.z - V.z), inside = (1 - sst(c.r * .5, c.r * 1.05, d)) * c.a, Ib = c.Ib || c.I;
    rainK = Math.max(rainK, inside * c.rain); snowC = Math.max(snowC, inside * c.snow); windK = Math.max(windK, inside * c.wind);
    if (!P.fog) darkK = Math.max(darkK, inside * (.15 + .85 * c.dark)); else fogC = Math.max(fogC, inside * (.55 + .45 * Ib));
    if (c.kind === 'blizz') blizK = Math.max(blizK, inside * (.5 + .5 * Ib)); if (P.hail) hailK = Math.max(hailK, inside * Ib); if (P.waves && Hm(V.x, V.z) < 0) seaK = Math.max(seaK, inside * Ib);
    flash = Math.max(flash, c.fl * (1 - sst(c.r, c.r * 3, d)));
    if (P.bolt) stormK = Math.max(stormK, c.a * (1 - Math.min(1, d / (c.r * 2.2)))); }
  const sandK = sand.a > .01 ? sand.a * (.5 + .5 * sand.I) * (1 - sst(sand.r * .6, sand.r * 1.3, Math.hypot(sand.x - V.x, sand.z - V.z))) : 0;
  const locSnow = on ? snowAt(V.x, V.z) * (.55 + .45 * Math.sin(T * .02 + 1.3) * .5 + .225) : 0, snowK = Math.max(locSnow, snowC);
  const nightK = X.U.nightK.value, dayK = 1 - nightK;
  const heatK = on && SOUTH(V.x, V.z) ? dayK * (1 - sandK) * (.55 + .45 * Math.max(0, 1 - SEA.u.value.y - SEA.u.value.z * .3)) * (1 - darkK) : 0;
  const kard = Math.hypot(V.x - KARD.x, V.z - KARD.z) < KARD.r ? gust.a : 0;
  Object.assign(LOC, {rain: rainK, storm: stormK, dark: darkK, snow: snowK, bliz: blizK, fog: fogC, hail: hailK, sea: seaK, wind: windK, sand: sandK, heat: heatK, flash});
  // near-camera particles: only when low enough to be "in" the weather; density follows intensity
  const low = fp || V.d < 45, B = fp ? 1.2 + blizK * .4 : clamp(V.d * .55, .8, 9), cy = fp ? cp.y : Math.min(cp.y, Math.max(0, Hm(V.x, V.z)) + B * .5);
  const wx = Math.cos(WIND.a), wz = Math.sin(WIND.a);
  const setP = (P, k, wind, n) => { P.mesh.visible = low && k > .02; if (!P.mesh.visible) return; P.u.k.value = Math.min(1.25, k); P.u.box.value.set(fp ? cp.x : cp.x * .5 + V.x * .5, cy, fp ? cp.z : cp.z * .5 + V.z * .5, B); P.u.wind.value.set(wind[0], wind[1]); P.u.flash.value = flash;
    P.mesh.geometry.instanceCount = Math.max(50, Math.round(P.n * clamp(.3 + .8 * k, .3, 1))); };
  const rw = .2 + windK * 1.1;
  setP(RAINP, rainK * (1 - snowK) * (fp ? 1 : 1 - sst(9, 16, V.d)) * (1 + hailK * .2), [wx * rw, wz * rw]);
  setP(SNOWP, snowK * (1 + blizK * .6), [wx * (.15 + blizK * 2.6), wz * (.05 + blizK * 1.2)]); setP(SANDP, sandK, [1 + sandK, 0]); setP(LEAFP, Math.max(kard, windK * .5 * (1 - snowK) * (1 - sst(.3, .8, rainK))), [1, gust.dir]);
  setP(HAILP, hailK * (fp ? 1 : 1 - sst(9, 16, V.d)), [wx * rw * .5, wz * rw * .5]);
  // atmosphere / colour grading: under a storm the light really drops, fog thickens, colours go grey; blizzards and fog banks white out;
  // sandstorms orange; heat haze warm and milky; lightning lights up the whole scene. Strongest near the ground, gentle from high up.
  const lowK = fp ? 1 : 1 - sst(30, 240, V.d), U = X.U;
  const dim = clamp(darkK * .74 + sandK * .3 + blizK * .28 + fogC * .18 + snowC * .1, 0, .88) * (.3 + .7 * lowK);
  if (dim > .004 || flash > .01 || heatK > .01 || fogC > .01 || AUR.k > .01){
    X.sunLight.intensity *= 1 - dim * .85; X.hemi.intensity *= 1 - dim * .55; X.hemi.intensity += flash * 1.15 * (.4 + .6 * lowK);
    const sc = U.sunCol.value, l = (sc.r + sc.g + sc.b) / 3; sc.lerp(_c1.setRGB(l, l, l * 1.04), dim * .6).multiplyScalar(1 - dim * .65);
    sc.lerp(_c1.setRGB(sc.r * 1.08, sc.g * .98, sc.b * .86), heatK * .5);
    U.skyCol.value.lerp(_c1.setRGB(.2, .215, .25).multiplyScalar(1 - nightK * .72), dim * .82); U.skyCol.value.r += flash * .55; U.skyCol.value.g += flash * .6; U.skyCol.value.b += flash * .8;
    if (U.skyZen) U.skyZen.value.lerp(_c1.setRGB(.17, .19, .23).multiplyScalar(1 - nightK * .8), dim * .9);
    if (U.gndCol) U.gndCol.value.multiplyScalar(1 - dim * .45);
    const fc = U.fogCol.value; const st = darkK * (.5 + .5 * lowK);
    fc.lerp(_c1.setRGB(.17, .185, .215).multiplyScalar(1 - nightK * .7), st * .86);
    fc.lerp(_c1.setRGB(.80, .84, .89).multiplyScalar(1 - nightK * .75), Math.max(blizK * .85, fogC * .9, snowC * .3) * (.4 + .6 * lowK));
    fc.lerp(_c1.setRGB(.78, .52, .3).multiplyScalar(1 - nightK * .6), sandK * .65); fc.lerp(_c1.setRGB(.9, .84, .72), heatK * .4);
    fc.r += flash * .16; fc.g += flash * .18; fc.b += flash * .26;
    X.scene.fog.color.copy(fc); X.scene.background.copy(fc);
    // visibility: extra fog density ~ 1 / visibility (km), but never thicker than the viewing distance allows (keeps the view readable from above)
    const reach = fp ? 0 : V.d * 2.4, vis = (s, km) => s / Math.max(km, reach);
    const add = vis(fogC, 3.2) + vis(blizK, 2.6) + vis(snowC * .5, 9) + vis(rainK * darkK * .8, 8) + vis(rainK * .4, 22) + vis(sandK, 5) + vis(seaK, 6) + vis(heatK * .25, 40);
    X.scene.fog.density = X.scene.fog.density * (1 + darkK * .35 + sandK * 1.2) + add * .62; U.fogK.value = X.scene.fog.density; }
  // t204b: storm grading — a smoothed 'darkness' grade on the canvas itself (covers baked terrain light, impostors, water, everything).
  // Scales with intensity and proximity (light drizzle ~ -10 %, full storm / sea storm / blizzard ~ -55 %), eased at cell edges; lightning punches through it.
  { const glb = X.root && X.root.classList.contains('m3d-glb');
    const tg = on && !glb ? clamp((darkK + .6 * Math.max(0, blizK - darkK) + .35 * seaK) * (.35 + .65 * lowK) + sandK * .12, 0, 1) : 0;
    GR.g += (tg - GR.g) * Math.min(1, dt * (tg > GR.g ? .9 : .6));
    const g = GR.g * (1 - nightK * .35), fl = flash * (.5 + .5 * lowK), br = clamp(1 - .56 * g + fl * 1.25, .3, 2.2), sa = 1 - .32 * GR.g, ct = 1 + .16 * g;
    const sig = br.toFixed(2) + sa.toFixed(2) + ct.toFixed(2);
    if (sig !== GR.sig){ GR.sig = sig; const cv = X.renderer.domElement; cv.style.filter = (GR.g > .012 || fl > .01) ? 'brightness(' + br.toFixed(3) + ') saturate(' + sa.toFixed(3) + ') contrast(' + ct.toFixed(3) + ')' : ''; } }
  // aurora
  AURM.visible = AUR.k > .01; if (AURM.visible) AURM.material.uniforms.k.value = AUR.k * (1 - dim * .8);
  // sound + probe for the map soundscape (it keeps its own location beds; when the weather sound engine runs, the old generic storm loop stays quiet)
  const near = fp ? 1 : 1 - sst(14, 210, V.d);
  aTick({near, rain: Math.max(rainK, hailK * .8), storm: stormK, wind: windK, bliz: blizK, sand: sandK, sea: seaK, hail: hailK});
  PROBE.storm = WXA.ok ? 0 : Math.min(1, stormK * .85 + rainK * .25); PROBE.snow = snowK * (low ? 1 : .5); PROBE.desert = sandK;
}
export function init(ctx){
  X = ctx; SEA.u = {value: SEA.v};
  buildClouds(); buildFair(); buildBolt(); buildTornado(); buildAurora(); buildVortex(); buildSandWalls();
  RAINP = precip(5000, 'rain'); SNOWP = precip(4200, 'snow'); SANDP = precip(2500, 'sand'); LEAFP = precip(900, 'leaf'); HAILP = precip(1800, 'hail');
  setInterval(() => { if (X.root && X.root.classList.contains('m3d-glb') && (GR.g > 0 || X.renderer.domElement.style.filter)){ GR.g = 0; GR.sig = ''; X.renderer.domElement.style.filter = ''; } }, 250);   // globe view pauses tick(): never leave the storm grade on the planet
  buildButton(); SEA.p = .2 + Math.random() * .05;   // start in late spring / summer
  const api = {torn: () => { const c = cells.find((q) => alive(q) && q.kind === 'super'); return c && c.tornPos; }, stats: () => ({on: active(), cells: cells.filter(alive).map((c) => ({k: c.kind, t: c.tier, I: +c.I.toFixed(2), x: Math.round(c.x), z: Math.round(c.z), r: Math.round(c.r), a: +c.a.toFixed(2)})), sand: +sand.a.toFixed(2), season: SEASON_TR[Math.floor(SEA.p * 4) % 4], sv: SEA.u.value.toArray().map((v) => +v.toFixed(2)), inj: SEA.n, injT: SEA.tn, ocean: OCN.n, bolts: bolts.length, probe: PROBE, nextT5: Math.round(nextT5), aur: +AUR.k.toFixed(2),
      loc: Object.fromEntries(Object.entries(LOC).map(([k, v]) => [k, +v.toFixed(2)])), snd: WXA.ctx ? {st: WXA.ctx.state, ok: WXA.ok, m: +WXA.master.gain.value.toFixed(3), L: Object.fromEntries(Object.entries(WXA.L).map(([k, l]) => [k, [+l.g.gain.value.toFixed(3), !!l.src]])), buf: Object.keys(WXA.buf)} : null}),
    // test hooks (console only): force(kind|tier, x, z, I) puts a mature cell there
    force: (kind, x, z, I) => { if (typeof kind === 'number') kind = ['driz', 'driz', 'rain', 'rain', 'storm', 'super'][kind] || 'rain'; const c = cells.find((q) => !alive(q)) || cells[0];
      const ok = spawn(c, kind, {atView: true, I: I != null ? I : .9}); if (ok && x != null){ c.x = x; c.z = z; if (K[kind].fog){ c.fy = Math.max(0, Hm(x, z)) + .06; } } if (ok){ c.age = 15; c.life = Math.max(c.life, 120); } return ok; },
    clear: () => { for (const c of cells) c.life = 0; sand.age = sand.life; }, wind: (a) => { WIND.a = WIND.ta = a; }, aurora: (s) => { AUR.s = s; AUR.night = true; AUR.k = s; },
    sand: (x, z, I) => { Object.assign(sand, {x, z, r: 70, age: 20, life: 100, a: 1, vx: .6, vz: 0, I: I != null ? I : 1}); }, season: (p) => { SEA.p = p; SEA.u.value.set(0, 0, 0, 1); for (let i = 0; i < 40; i++) seasonStep(.5); return api.stats().sv; }};
  return {tick, probe: () => ({...PROBE}), api};
}
