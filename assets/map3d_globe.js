// Step 3: Dünya küresi (tembel yüklenir; düz harita açıkken hiç yüklenmez). three.js r169.
import * as THREE from './vendor/three/three.module.min.js';

const R = 100;                                   // gezegen yarıçapı (sahne birimi)
const D2R = Math.PI / 180;
export function llVec(lon, lat, r = 1, out = new THREE.Vector3()){   // SphereGeometry uv kuralıyla aynı
  const u = (lon + 180) / 360, cl = Math.cos(lat * D2R);
  return out.set(-Math.cos(2 * Math.PI * u) * cl * r, Math.sin(lat * D2R) * r, Math.sin(2 * Math.PI * u) * cl * r);
}
export function vecLL(v){ const n = v.clone().normalize(); const lat = Math.asin(Math.max(-1, Math.min(1, n.y))) / D2R;
  let u = Math.atan2(n.z, -n.x) / (2 * Math.PI); if (u < 0) u += 1; return [u * 360 - 180, lat]; }

const NOISE = `
float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ float a = .5, s = 0.; mat3 m = mat3(.00,.80,.60,-.80,.36,-.48,-.60,-.48,.64); for (int i = 0; i < 5; i++){ s += a * n3(p); p = m * p * 2.03; a *= .5; } return s; }`;

// t204: bulut haritası bir kez GPU'da pişirilir (iklim kuşakları: ekvator yağmur kuşağı, kuru dönenceler, orta enlem fırtına kuşakları,
// sarmal siklonlar ve gözlü tropik fırtınalar), sonra iki kabukta döndürülerek kullanılır: alçak kümülüs + yüksek sirrus; yere gölge düşer, gece tarafında şimşek çakar.
// t218: bulutlar artık doku değil, gerçek zamanlı prosedürel (alan bükmeli çok oktavlı gürültü): enlem rüzgârları farklı hızlarda sürükler,
// desen yavaşça şekil değiştirir/birleşir; iki kabuk + görüş yönünde paralaks = hacim hissi; yere yumuşak gölge; alacakaranlıkta sıcak saçılma.
const CLOUD_FN = `
uniform float cTime;
vec3 rotY(vec3 p, float a){ float ca = cos(a), sa = sin(a); return vec3(ca * p.x - sa * p.z, p.y, sa * p.x + ca * p.z); }
float fbm6(vec3 p){ float a = .5, s = 0.; mat3 m = mat3(.00,.80,.60,-.80,.36,-.48,-.60,-.48,.64); for (int i = 0; i < 6; i++){ s += a * n3(p); p = m * p * 2.07; a *= .5; } return s; }
// returns (low cloud, cirrus, storm cores)
vec4 clP(vec3 p, float t){
  float lat = p.y, al = abs(lat);
  // zonal winds: trade winds westward near the equator, westerlies in mid-latitudes (differential rotation + shear)
  float zw = mix(-.010, .016, smoothstep(.12, .55, al)) - .004 * smoothstep(.7, .95, al);
  vec3 q = rotY(p, t * zw * 3.0);
  float clim = .5 * exp(-pow(lat / .13, 2.)) + .55 * exp(-pow((al - .72) / .15, 2.)) + .2 * smoothstep(.86, .98, al) - .4 * exp(-pow((al - .40) / .11, 2.));
  // slow morph: domain warp that itself drifts
  vec3 w = vec3(fbm(q * 2.1 + vec3(t * .013, 0., t * .007)), fbm(q * 2.1 + vec3(4.2, t * .009, 1.3)), fbm(q * 2.1 + vec3(8.1, 2.7, -t * .011))) - .5;
  vec3 w2 = vec3(fbm(q * 5.3 + w * 2. + t * .02), fbm(q * 5.3 + w * 2. + 5.2 - t * .017), fbm(q * 5.3 - w * 2. + 9.1)) - .5;
  // cyclones / tropical storms: a few analytic spirals drifting with the winds
  float cyc = 0.;
  for (int i = 0; i < 7; i++){ float fi = float(i); bool trop = i > 4; float lo = h3(vec3(fi, 1.3, 3.1)) * 6.2831853 + t * .006 * (trop ? -1. : 1.), la = h3(vec3(fi, 2.7, 3.1)) * 2. - 1.;
    la = sign(la) * (trop ? mix(.18, .3, abs(la)) : mix(.5, .84, abs(la)));
    float cla = sqrt(1. - la * la); vec3 c = vec3(-cos(lo) * cla, la, sin(lo) * cla);
    float dd = acos(clamp(dot(q, c), -1., 1.)), rad = (trop ? .1 : .24) * (.7 + .6 * h3(vec3(fi, 3.9, 3.1)));
    if (dd < rad * 1.7){ vec3 t1 = normalize(cross(c, vec3(0., 1., 0.))), t2 = cross(c, t1); float ang = atan(dot(q, t2), dot(q, t1));
      float arm = .5 + .5 * sin(ang * 2. - log(dd / rad + .03) * 5.5 * sign(la) + fbm6(q * 12.) * 2.6 + t * .05); arm = smoothstep(.1, .95, arm * .65 + fbm(q * 15. + fi) * .55);
      float m = smoothstep(rad * 1.7, rad * .15, dd), eye = trop ? smoothstep(rad * .05, rad * .14, dd) : 1.;
      cyc = max(cyc, m * mix(arm, 1., trop ? .5 : .38) * eye * (trop ? 1.15 : .85)); } }
  float n = fbm6(q * vec3(2.6, 5.0, 2.6) + w * 2.4), det = fbm6(q * 11. + w2 * 2.2 + w * 1.5), fine = n3(q * 34. + w2 * 3.);
  float v = n * .9 + clim * .5 + cyc * .62 + (det - .5) * .42 + (fine - .5) * .12;
  float low = smoothstep(.56, .84, v) * (.72 + .28 * smoothstep(.3, .7, det));
  float ci = fbm6(vec3(q.x * 3.2, q.y * 7., q.z * 3.2) + w * 1.6 + vec3(11., t * .01, 0.)); float cir = smoothstep(.55, .8, ci + clim * .14 + cyc * .1) * .75;
  float storm = smoothstep(.8, .98, v + cyc * .1) * smoothstep(-.1, .25, clim + cyc);
  return vec4(low, cir, storm, 1.);
}
vec4 clS(vec3 p){ return clP(p, cTime); }`;
export async function createGlobe(ctx){
  const {renderer, cv, labelsEl, url} = ctx;
  const G = {on: false, disposed: false};
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x000000);
  const camera = new THREE.PerspectiveCamera(36, 1, .5, 40000);
  const disp = [];                                  // her şey dispose() ile serbest
  const track = (o) => { disp.push(o); return o; };
  const ld = new THREE.TextureLoader();
  const loadT = (f) => new Promise((res, rej) => ld.load(url(f), res, undefined, rej));
  const [J, tC, tN] = await Promise.all([fetch(url('globe/globe.json')).then((r) => r.json()), loadT('globe/g_c.webp'), loadT('globe/g_n.webp')]);
  for (const t of [tC, tN]){ t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.wrapS = THREE.RepeatWrapping; track(t); }
  tC.colorSpace = THREE.SRGBColorSpace;
  const SUN = (() => { const s = llVec(J.conts[0].ll[0] + 62, 12); return s.normalize(); })();   // güneş: ilk bakışta Horaghfus gündüz, sağda alacakaranlık
  const U = {sun: {value: SUN}, time: {value: 0}, cTime: {value: 0}, cRot: {value: 0}, cOn: {value: 1}};
  const spin = new THREE.Group(); scene.add(spin);         // gezegen + bulut + gemiler yavaşça döner (gece/gündüz kayar)

  // ---------- uzay gökyüzü (prosedürel yıldızlar + soluk galaksi bandı)
  const sky = new THREE.Mesh(track(new THREE.SphereGeometry(30000, 32, 16)), track(new THREE.ShaderMaterial({side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position.z = gl_Position.w * .99999; }',
    fragmentShader: NOISE + `varying vec3 vD;
      vec3 star(vec3 d, float sc){ vec3 p = d * sc, i = floor(p), f = fract(p) - .5; float h = h3(i), h2 = h3(i + 7.1);
        vec3 o = vec3(h, h2, h3(i + 3.7)) - .5; float r = length(f - o * .7); float b = step(.93, h) * smoothstep(.07 + .05 * h2, 0., r) * (.4 + h2);
        return b * mix(vec3(1., .82, .65), vec3(.7, .82, 1.), h2); }
      void main(){ vec3 d = normalize(vD); vec3 c = star(d, 140.) + star(d, 320.) * .6 + star(d, 700.) * .35;
        float band = exp(-pow(dot(d, normalize(vec3(.3, .9, -.3))) * 3.2, 2.)); float neb = fbm(d * 4.) * fbm(d * 9. + 3.);
        c += band * (vec3(.05, .045, .08) + vec3(.10, .06, .14) * neb * 1.6) + vec3(.004, .006, .014);
        gl_FragColor = vec4(c, 1.); }`})));
  sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);

  // ---------- gezegen yüzeyi (gündüz albedo, gece şehir ışıkları + soluk yollar, okyanus parlaması, atmosfer pusu)
  const pm = track(new THREE.ShaderMaterial({uniforms: {...U, tC: {value: tC}, tN: {value: tN}, camP: {value: new THREE.Vector3()}},
    vertexShader: 'uniform vec3 sun; varying vec2 vUv; varying vec3 vN, vW, vO, vSO; void main(){ vUv = uv; vO = normalize(position); vSO = sun * mat3(modelMatrix); vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: NOISE + CLOUD_FN + `uniform sampler2D tC, tN; uniform vec3 sun, camP; uniform float time, cRot, cOn; varying vec2 vUv; varying vec3 vN, vW, vO, vSO;
      void main(){ vec3 n = normalize(vN), v = normalize(camP - vW); vec3 al = texture2D(tC, vUv).rgb; vec4 nt = texture2D(tN, vUv);
        float land = nt.b, nd = dot(n, sun), day = smoothstep(-.12, .22, nd);
        vec3 diff = al * (max(nd, 0.) * vec3(1.05, 1., .94) * 1.25 + .035);
        // bulut gölgesi: bulut haritası güneş yönünde kaydırılarak (gölge bulutun altından biraz yana düşer)
        vec3 cp = rotY(vO, cRot), so = rotY(normalize(vSO), cRot), sl = normalize(so - cp * dot(so, cp) + 1e-5);
        float cd = clS(normalize(cp + sl * .014)).r * cOn, cdh = clS(cp).r * cOn;
        diff *= 1. - cd * .55 * day;
        // okyanusta güneş parıltısı (geniş + keskin), alacakaranlıkta turuncuya döner, bulut altında söner
        vec3 hv = normalize(sun + v); float fz = .02 + .98 * pow(1. - max(dot(n, v), 0.), 5.);
        float sp = (pow(max(dot(n, hv), 0.), 420.) * 1.3 + pow(max(dot(n, hv), 0.), 60.) * .07) * (1. - land) * smoothstep(-.02, .1, nd) * (1. - cdh * .85) * (.6 + fz);
        diff += mix(vec3(1., .5, .22), vec3(1., .94, .84), smoothstep(.0, .3, nd)) * sp;
        float night = 1. - smoothstep(-.18, .08, nd);
        float city = nt.r * nt.r * 3.2 + nt.r * .7, road = nt.g * .22;
        float fl = .85 + .15 * n3(vO * 300. + time * .6);
        vec3 glow = (vec3(1., .66, .32) * city * fl + vec3(1., .72, .4) * road) * night * (1. - cdh * .7);
        float fr = pow(1. - max(dot(n, v), 0.), 3.);
        vec3 haze = vec3(.32, .55, 1.) * fr * (.25 + .75 * day) * smoothstep(-.3, .3, nd) * .3;
        vec3 term = vec3(1., .45, .2) * fr * exp(-pow(nd * 6., 2.)) * .2;
        vec3 c = diff + glow + haze + term;
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`}));
  const planet = new THREE.Mesh(track(new THREE.SphereGeometry(R, 192, 96)), pm); spin.add(planet);

  // ---------- bulutlar: iki kabuk, güneşe doğru kendi gölgesi (hacimli görünüm)
  const cloudMat = (k) => track(new THREE.ShaderMaterial({uniforms: {...U, camP: pm.uniforms.camP, k: {value: k}}, transparent: true, depthWrite: false,
    vertexShader: 'uniform vec3 sun; varying vec3 vO, vN, vW, vSO; void main(){ vO = normalize(position); vSO = sun * mat3(modelMatrix); vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: NOISE + CLOUD_FN + `uniform vec3 sun, camP; uniform float time, cRot, k; varying vec3 vO, vN, vW, vSO;
      void main(){ float ra = cRot * (k > .5 ? 1.55 : 1.); vec3 p = rotY(vO, ra); vec4 C = clS(p);
        vec3 n0 = normalize(vN), vv = normalize(camP - vW); float mu = max(dot(n0, vv), .12);
        vec3 vt = normalize(vv - n0 * dot(vv, n0) + 1e-5);
        vec3 pp = normalize(p + rotY(vt, ra) * (k > .5 ? .010 : .006) / max(mu, .35) * .35);   // parallax: the shell is a slab, view ray shifts the sample
        C = clS(pp);
        float d = (k > .5 ? C.g : C.r) * (.78 + .3 * n3(pp * 9. + time * .006 + k * 5.) + .16 * n3(pp * 27. - time * .004)); if (d < .012) discard;
        d = smoothstep(.02, .9, d);
        vec3 n = normalize(vN), v = normalize(camP - vW); float nd = dot(n, sun), day = smoothstep(-.16, .22, nd);
        vec3 so = rotY(normalize(vSO), ra), sl = normalize(so - p * dot(so, p) + 1e-5);
        float sh = k > .5 ? 0. : clS(normalize(pp + sl * .011)).r - d;
        float top = k > .5 ? 0. : clS(normalize(pp + sl * .004)).r;           // güneşe bakan yüz parlak, arka kenar ve kalın çekirdek koyu
        float lit = clamp(.9 - sh * 2.1 - C.b * .22 - max(0., top - d) * .5, .3, 1.15);
        vec3 tint = mix(vec3(1., .46, .2), vec3(1., .985, .96), smoothstep(-.06, .32, nd)); tint = mix(tint, vec3(1., .62, .38), exp(-pow(nd * 7., 2.)) * .45);
        vec3 col = mix(vec3(.022, .026, .04) + vec3(.02, .022, .03) * d, tint * lit * (.92 + .08 * d), day);
        col = mix(col, col * vec3(.82, .88, 1.), (1. - lit) * day * .6);       // gölgede kalan taraf hafif mavi (gökyüzü ışığı)
        // gece: fırtına çekirdeklerinde şimşek
        vec3 cc = floor(p * 46.); float fk = step(.994, h3(cc + floor(time * 4.3) * 1.37)) * C.b * (1. - day) * (1. - k);
        col += vec3(.75, .8, 1.) * fk * 1.6 * smoothstep(.55, .0, length(fract(p * 46.) - .5));
        float rim = pow(1. - max(dot(n, v), 0.), 2.);
        gl_FragColor = vec4(col, clamp(d * mix(1.05, .5, k), 0., .97) * (1. - rim * .45)); }`}));
  const cl1 = new THREE.Mesh(track(new THREE.SphereGeometry(R * 1.008, 160, 80)), cloudMat(0)); cl1.renderOrder = 2;
  const cl2 = new THREE.Mesh(track(new THREE.SphereGeometry(R * 1.016, 160, 80)), cloudMat(1)); cl2.renderOrder = 3;
  spin.add(cl1, cl2);

  // ---------- atmosfer saçılması (kenar halkası; gündüz mavi, alacakaranlıkta turuncu)
  const atm = new THREE.Mesh(track(new THREE.SphereGeometry(R * 1.045, 128, 64)), track(new THREE.ShaderMaterial({uniforms: {...U, camP: pm.uniforms.camP}, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec3 vN, vW; void main(){ vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform vec3 sun, camP; varying vec3 vN, vW;
      const float R0 = ${R.toFixed(1)}, RA = ${(R * 1.045).toFixed(2)}, HR = ${(R * .0098).toFixed(3)}, HM = ${(R * .0032).toFixed(3)};
      const vec3 BR = vec3(.058, .135, .331) / HR * .62; const float BM = .021 / HM;
      vec2 rs(vec3 o, vec3 d, float r){ float b = dot(o, d), c = dot(o, o) - r * r, h = b * b - c; if (h < 0.) return vec2(1e9, -1e9); h = sqrt(h); return vec2(-b - h, -b + h); }
      float chH(float X, float h, float mu){ float c = sqrt(X + h); return c / (c * max(mu, 0.) + 1.) * exp(-h); }   // Schüler'in Chapman yaklaşımı (yarım küre ışık yolu)
      void main(){ vec3 d = normalize(vW - camP), o = camP; vec2 a = rs(o, d, RA); if (a.x > a.y || a.y < 0.) discard;
        vec2 g = rs(o, d, R0); float t0 = max(a.x, 0.), t1 = a.y; if (g.x < g.y && g.x > 0.) t1 = g.x;
        float seg = (t1 - t0) / 12.; vec3 sR = vec3(0.), sM = vec3(0.); float oR = 0., oM = 0.;
        for (int i = 0; i < 12; i++){ vec3 x = o + d * (t0 + seg * (float(i) + .5)); float r = length(x), h = max(r - R0, 0.);
          float dR = exp(-h / HR) * seg, dM = exp(-h / HM) * seg; oR += dR; oM += dM;
          vec3 nx = x / r; float mu = dot(nx, sun);
          float lR = HR * chH(R0 / HR, h / HR, mu), lM = HM * chH(R0 / HM, h / HM, mu);
          float tc = dot(x, sun); float dm = length(x - sun * tc); float lit = tc > 0. ? 1. : smoothstep(R0 - .6, R0 + 1.8, dm);   // gezegen gölgesi (yumuşak)
          vec3 att = exp(-(BR * (oR + lR) + BM * 1.1 * (oM + lM))) * lit; sR += att * dR; sM += att * dM; }
        float mu = dot(d, sun), pR = .0596831 * (1. + mu * mu), gg = .76, pM = .1193662 * ((1. - gg * gg) * (1. + mu * mu)) / ((2. + gg * gg) * pow(1. + gg * gg - 2. * gg * mu, 1.5));
        vec3 col = (sR * BR * pR + sM * BM * pM) * 25.;
        col = 1. - exp(-col * 1.15);
        gl_FragColor = vec4(col, 1.); }`})));
  atm.renderOrder = 4; scene.add(atm);


  // ---------- t218: kutup ışıkları (kuzey + güney kutup ovali), yalnızca gece tarafında; ince ışınlı perdeler, yeşil/turkuaz, üstte mor
  // t226: tall wavy vertical aurora curtains standing above the 65–75° auroral ovals (north + south)
  const aurM = track(new THREE.ShaderMaterial({uniforms: {...U, camP: pm.uniforms.camP}, transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'attribute float aH; attribute float aLon; attribute float aSg; uniform float time; uniform vec3 sun; varying float vH, vLon, vSg; varying vec3 vO, vW, vSO; void main(){ vH = aH; vLon = aLon; vSg = aSg; vec3 p = position; float lat = asin(clamp(normalize(position).y * aSg, -1., 1.)); float wave = sin(aLon * 3. + time * .25 + aSg) * .012 + sin(aLon * 7. - time * .4) * .006; p = normalize(p) * length(p); vec3 n = normalize(p); float la2 = asin(clamp(n.y, -1., 1.)) + wave * aSg * (0.3 + aH); float lo2 = atan(n.z, -n.x); float cl = cos(la2); p = vec3(-cos(lo2) * cl, sin(la2), sin(lo2) * cl) * length(position); vO = normalize(p); vSO = sun * mat3(modelMatrix); vec4 w = modelMatrix * vec4(p, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: NOISE + `uniform vec3 sun, camP; uniform float time; varying float vH, vLon, vSg; varying vec3 vO, vW, vSO;
      void main(){ vec3 p = normalize(vO); vec3 sO = sun; float night = 1. - smoothstep(-.3, .05, dot(p, normalize(vSO)));
        float lon = vLon;
        float rays = .5 + .5 * n3(vec3(lon * 42., vH * 1.5 - time * .15, vSg * 3.)); rays *= .65 + .35 * sin(lon * 110. + n3(vec3(lon * 11., time * .1, vSg)) * 7.);
        float folds = .6 + .4 * sin(lon * 9. + sin(lon * 4. + time * .2) * 2. + time * .3);
        float shimmer = .78 + .22 * sin(time * 1.4 + lon * 8. + vH * 5.);
        float vert = smoothstep(0., .12, vH) * (1. - smoothstep(.45, 1., vH));
        vec3 c = mix(vec3(.25, .9, .55), vec3(.12, 1., .45), smoothstep(0., .25, vH)); c = mix(c, vec3(.2, .85, .8), smoothstep(.3, .6, vH) * .6); c = mix(c, vec3(.6, .28, .95), smoothstep(.6, 1., vH));
        float A = rays * folds * shimmer * vert * night;
        if (A < .003) discard;
        gl_FragColor = vec4(c * A * 1.15, 1.); }`}));
  const aur = new THREE.Group(); aur.renderOrder = 5;
  const SEG = 220, ROWS = 10;
  for (const sg of [1, -1]){
    const pos = [], hs = [], lons = [], sgs = [], idx = [];
    for (let j = 0; j <= ROWS; j++){ const h = j / ROWS;
      for (let i = 0; i <= SEG; i++){ const lon = i / SEG * Math.PI * 2;
        const latD = 69.5 + 2.2 * Math.sin(lon * 2. + sg) + 1.0 * Math.sin(lon * 5. - sg * 2.);
        const lat = latD * Math.PI / 180 * sg; const rad = R * (1.006 + h * .085);
        const cl = Math.cos(lat); pos.push(-Math.cos(lon) * cl * rad, Math.sin(lat) * rad, Math.sin(lon) * cl * rad); hs.push(h); lons.push(lon); sgs.push(sg); } }
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < SEG; i++){ const a = j * (SEG + 1) + i, b = a + SEG + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = track(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aH', new THREE.Float32BufferAttribute(hs, 1)); g.setAttribute('aLon', new THREE.Float32BufferAttribute(lons, 1)); g.setAttribute('aSg', new THREE.Float32BufferAttribute(sgs, 1)); g.setIndex(idx);
    const m = new THREE.Mesh(g, aurM); m.renderOrder = 5; m.frustumCulled = false; aur.add(m);
  }
  spin.add(aur);

  // ---------- gemi ışıkları (deniz yollarında hareket eden noktalar; gece belirgin)
  const L = J.lanes, NS = L.length * 2;
  const aA = new Float32Array(NS * 3), aB = new Float32Array(NS * 3), aP = new Float32Array(NS * 2), _a = new THREE.Vector3(), _b = new THREE.Vector3();
  for (let i = 0; i < NS; i++){ const l = L[i % L.length], rev = i >= L.length; llVec(...(rev ? l[1] : l[0]), 1, _a); llVec(...(rev ? l[0] : l[1]), 1, _b);
    aA.set([_a.x, _a.y, _a.z], i * 3); aB.set([_b.x, _b.y, _b.z], i * 3); aP.set([Math.random(), .006 + Math.random() * .01], i * 2); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(aA.slice(), 3)); sg.setAttribute('a', new THREE.BufferAttribute(aA, 3));
  sg.setAttribute('b', new THREE.BufferAttribute(aB, 3)); sg.setAttribute('ph', new THREE.BufferAttribute(aP, 2)); track(sg);
  const ships = new THREE.Points(sg, track(new THREE.ShaderMaterial({uniforms: {...U, camP: pm.uniforms.camP, px: {value: 1}}, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 a, b; attribute vec2 ph; uniform float time, px; uniform vec3 sun, camP; varying float vA;
      void main(){ float t = fract(ph.x + time * ph.y * .05); float om = acos(clamp(dot(a, b), -1., 1.)); float s = max(sin(om), 1e-4);
        vec3 p = normalize((sin((1. - t) * om) * a + sin(t * om) * b) / s); vec4 w = modelMatrix * vec4(p * ${(R * 1.002).toFixed(2)}, 1.);
        vec3 n = normalize(w.xyz); float night = 1. - smoothstep(-.15, .1, dot(n, sun)); float face = smoothstep(.0, .25, dot(n, normalize(camP - w.xyz)));
        vA = (.12 + .88 * night) * face * smoothstep(0., .06, t) * smoothstep(1., .94, t);
        vec4 mv = viewMatrix * w; gl_Position = projectionMatrix * mv; gl_PointSize = clamp(px * 1.1 / -mv.z, 1.5, 4.); }`,
    fragmentShader: 'varying float vA; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vec3(1., .85, .55) * vA * smoothstep(.5, .1, r), 1.); }'})));
  ships.frustumCulled = false; ships.renderOrder = 1; spin.add(ships);

  // ---------- gök cisimleri: Thysuun (güneş), Algurd (kızıl, yakın, büyük), Ailremar (koyu, uzak), Goturg (camgöbeği gaz devi)
  const bodyMat = (c1, c2, bands) => track(new THREE.ShaderMaterial({uniforms: {...U, c1: {value: new THREE.Color(...c1)}, c2: {value: new THREE.Color(...c2)}},
    vertexShader: 'varying vec3 vO, vN; void main(){ vO = normalize(position); vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: NOISE + `uniform vec3 sun, c1, c2; uniform float time; varying vec3 vO, vN;
      void main(){ float nd = dot(normalize(vN), sun); float t;
        ${bands ? 't = .5 + .5 * sin(vO.y * 18. + fbm(vO * 3. + vec3(time * .01, 0., 0.)) * 5.) * .8 + .2 * fbm(vO * 12.);' : 't = fbm(vO * 5.) * .7 + smoothstep(.62, .7, n3(vO * 9.)) * .35;'}
        vec3 c = mix(c1, c2, clamp(t, 0., 1.)) * (max(nd, 0.) * 1.15 + .025);
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`}));
  const mkBody = (r, c1, c2, bands) => new THREE.Mesh(track(new THREE.SphereGeometry(r, 64, 32)), bodyMat(c1, c2, bands));
  const algurd = mkBody(15, [.55, .12, .07], [.85, .32, .18], false), ailremar = mkBody(8, [.16, .17, .2], [.38, .38, .42], false);
  const goturg = mkBody(380, [.18, .62, .70], [.55, .92, .95], true);
  goturg.position.set(-4200, 700, -5200); goturg.rotation.z = .3;
  const ring = new THREE.Mesh(track(new THREE.RingGeometry(480, 760, 128)), track(new THREE.ShaderMaterial({side: THREE.DoubleSide, transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec2 vP; void main(){ float r = length(vP); float b = .5 + .5 * sin(r * .14) * sin(r * .045); gl_FragColor = vec4(vec3(.55, .85, .9) * b, .35 * b * smoothstep(480., 510., r) * smoothstep(760., 730., r)); }'})));
  ring.rotation.x = Math.PI / 2 - .35; goturg.add(ring);
  scene.add(algurd, ailremar, goturg);
  const sunP = SUN.clone().multiplyScalar(14000);
  const sunSp = new THREE.Mesh(track(new THREE.PlaneGeometry(1, 1)), track(new THREE.ShaderMaterial({transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vU; void main(){ vU = uv - .5; vec4 mv = modelViewMatrix * vec4(0., 0., 0., 1.); mv.xy += position.xy * 2600.; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'varying vec2 vU; void main(){ float r = length(vU) * 2.; float c = (smoothstep(.09, .07, r) * 3. + exp(-r * 9.) * 1.3 + exp(-r * 3.) * .25) * smoothstep(1., .6, r); gl_FragColor = vec4(vec3(1., .95, .78) * c, 1.); }'})));  // t168: lighter Thysuun
  sunSp.position.copy(sunP); sunSp.frustumCulled = false; scene.add(sunSp);

  // ---------- etiketler (konum noktalarıyla aynı stil)
  const labs = [];
  const mkL = (name, cls, col, getP, opt = {}) => { const e = document.createElement('button'); e.type = 'button'; e.className = 'm3l ' + cls + ' m3d-gl';
    e.innerHTML = (cls.includes('m3l-dot') ? '<b class="m3l-d"' + (col ? ' style="background:' + col + ';box-shadow:0 0 0 2px #000a,0 0 10px ' + col + '"' : '') + '></b><span>' : '<span>') + name.replace(/[&<>"]/g, '') + '</span>';
    labelsEl.appendChild(e); const l = {e, getP, ...opt}; labs.push(l); return l; };
  const bodyP = (m, r) => () => ({p: m.position, r});
  mkL('Thysuun', 'm3l-city m3l-dot', '#ffd77a', () => ({p: sunP, r: 0, far: true}));
  mkL('Algurd', 'm3l-city m3l-dot', '#e0533a', bodyP(algurd, 15));
  mkL('Ailremar', 'm3l-city m3l-dot', '#8d93a3', bodyP(ailremar, 8));
  mkL('Goturg', 'm3l-city m3l-dot', '#5fe3ee', bodyP(goturg, 380));
  const surf = (ll, lift) => { const v = llVec(ll[0], ll[1], R * lift); return () => ({p: v.clone().applyMatrix4(spin.matrixWorld), r: 0, surf: true}); };
  for (const c of J.conts) mkL(c.name, 'm3l-cont', null, surf(c.ll, 1.02), {cont: c, maxD: 900});
  for (const c of J.cities) mkL(c.name, 'm3l-vil m3l-dot', null, surf(c.ll, 1.004), {maxD: 330});

  // ---------- kamera (yörünge), giriş ve ölçek
  const ORB = {lon: J.conts[0].ll[0], lat: J.conts[0].ll[1], d: 430, gd: 430, glon: 0, glat: 0, v: 0, vy: 0};
  ORB.glon = ORB.lon; ORB.glat = ORB.lat;
  let clock = 0, drag = null;
  const _v = new THREE.Vector3(), _w = new THREE.Vector3();
  function placeCam(){ llVec(ORB.lon, ORB.lat, ORB.d + R, camera.position).applyAxisAngle(_w.set(0, 1, 0), spin.rotation.y); camera.up.set(0, 1, 0); camera.lookAt(0, 0, 0); }
  function centreLL(){ _v.copy(camera.position).applyAxisAngle(_w.set(0, 1, 0), -spin.rotation.y); return vecLL(_v); }
  // ekran merkezindeki noktanın düz haritadaki karşılığı (en yakın kıtanın kendi yerel izdüşümü)
  function flatAt(ll){
    let best = null, bd = 1e9; const P = llVec(ll[0], ll[1]);
    for (const k in J.pos){ const C = llVec(J.pos[k][0], J.pos[k][1]); const a = Math.acos(Math.max(-1, Math.min(1, P.dot(C)))); if (a < bd){ bd = a; best = k; } }
    const [lo0, la0] = J.pos[best].map((x) => x * D2R), lo = ll[0] * D2R, la = ll[1] * D2R;
    const c = Math.sin(la0) * Math.sin(la) + Math.cos(la0) * Math.cos(la) * Math.cos(lo - lo0), th = Math.acos(Math.max(-1, Math.min(1, c)));
    const k_ = th < 1e-6 ? 1 : th / Math.sin(th);
    const E = k_ * Math.cos(la) * Math.sin(lo - lo0) * J.rp, N = k_ * (Math.cos(la0) * Math.sin(la) - Math.sin(la0) * Math.cos(la) * Math.cos(lo - lo0)) * J.rp;
    const b = J.box[best]; const x = Math.min(Math.max((b[0] + b[2]) / 2 + E, b[0]), b[2]), z = Math.min(Math.max((b[1] + b[3]) / 2 - N, b[1]), b[3]);
    return {k: best, x, z, d: best === 'horaghfus' ? 1000 : 520};
  }
  G.flatAt = flatAt; G.centreLL = centreLL;
  G.setSpin = (m) => { G.spinMul = Math.min(8, Math.max(1, +m || 1)); };
  G.lookDir = (v, d) => { const q = new THREE.Vector3(...v).applyAxisAngle(_w.set(0, 1, 0), -spin.rotation.y); G.lookAt(vecLL(q), d); };
  G.lookAt = (ll, d) => { ORB.glon = ORB.lon = ll[0]; ORB.glat = ORB.lat = ll[1]; if (d) ORB.d = ORB.gd = d; };

  // giriş: sürükle = döndür, tekerlek = yakınlaş/uzaklaş; yüzeye çok yaklaşınca düz haritaya geçiş
  const onDown = (e) => { if (!G.on) return; cv.setPointerCapture(e.pointerId); drag = {x: e.clientX, y: e.clientY, m: 0}; };
  const onMove = (e) => { if (!G.on || !drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.m += Math.abs(dx) + Math.abs(dy);
    const k = (ORB.d / 900) * .12 + .012; ORB.glon -= dx * k * 1.2; ORB.glat = Math.min(80, Math.max(-80, ORB.glat + dy * k)); };
  const onUp = () => { drag = null; };
  const onWheel = (e) => { if (!G.on) return; e.preventDefault(); const f = Math.exp(Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY), 120) * .0022);
    ORB.gd = Math.min(Math.max(ORB.gd * f, 26), 2400);
    if (ORB.gd <= 26.5 && e.deltaY < 0 && ctx.onDive && !G.diving){ G.diving = true; ctx.onDive(flatAt(centreLL())); } };
  const onClick = (e) => { const t = e.target.closest('.m3d-gl'); if (!t || !G.on) return; const l = labs.find((q) => q.e === t); if (!l) return;
    if (l.cont && ctx.onDive && !G.diving){ G.diving = true; ctx.onDive(flatAt(l.cont.ll)); } };
  cv.addEventListener('pointerdown', onDown); cv.addEventListener('pointermove', onMove); cv.addEventListener('pointerup', onUp); cv.addEventListener('pointercancel', onUp);
  cv.addEventListener('wheel', onWheel, {passive: false}); labelsEl.addEventListener('click', onClick);

  function updLabels(){
    const w = cv.clientWidth, h = cv.clientHeight, cp = camera.position, placed = [];
    for (const l of labs){
      const g = l.getP(); let vis = !(l.maxD && ORB.d > l.maxD);
      if (vis && g.surf){ _v.copy(g.p).normalize(); vis = _v.dot(_w.copy(cp).sub(g.p).normalize()) > .08; }
      if (vis){ _v.copy(g.p).sub(cp); const dist = _v.length(); _v.normalize();     // gezegen arkasında mı?
        const b = cp.dot(_v), c = cp.lengthSq() - R * R * 1.0, disc = b * b - c; if (!g.surf && disc > 0 && -b - Math.sqrt(disc) > 0 && -b - Math.sqrt(disc) < dist) vis = false; }
      if (vis){ _v.copy(g.p); if (g.r) _v.y += g.r * 1.05; _v.project(camera); vis = _v.z < 1 && Math.abs(_v.x) < 1.05 && Math.abs(_v.y) < 1.05; }
      if (vis){ const x = (_v.x * .5 + .5) * w, y = (-_v.y * .5 + .5) * h; const bw = l.bw || (l.bw = l.e.offsetWidth || 80), bh = 18;
        const cx = l.e.classList.contains('m3l-dot') ? x - 8 : x - bw / 2, cy = y - bh;
        if (placed.some((p) => cx < p[2] && cx + bw > p[0] && cy < p[3] && cy + bh > p[1])) vis = false;
        else { placed.push([cx, cy, cx + bw, cy + bh]); l.e.style.transform = `translate(${cx.toFixed(1)}px,${cy.toFixed(1)}px)`; } }
      l.e.classList.toggle('on', vis);
    }
  }
  G.frame = (dt) => {
    clock += dt; U.time.value = clock; U.cTime.value = clock; U.cRot.value = clock * .006;
    spin.rotation.y = clock * .008 * (G.spinMul || 1);   // t168: 1x–8x slider                 // gezegen kendi ekseninde yavaşça (t163: 2x)
    const r = 1 - Math.exp(-dt * 6); ORB.lon += (ORB.glon - ORB.lon) * r; ORB.lat += (ORB.glat - ORB.lat) * r; ORB.d = Math.exp(Math.log(ORB.d) + (Math.log(ORB.gd) - Math.log(ORB.d)) * r);
    const a1 = clock * .02 + 1.2, a2 = clock * .009 + 4.0;
    algurd.position.set(Math.cos(a1) * 520, Math.sin(a1) * 90, Math.sin(a1) * 520); algurd.rotation.y = clock * .02;
    ailremar.position.set(Math.cos(a2) * 980, Math.sin(a2 + 1) * 160, Math.sin(a2) * 980); goturg.rotation.y = clock * .01;
    placeCam(); camera.near = Math.max(.3, ORB.d * .02); camera.updateProjectionMatrix();
    pm.uniforms.camP.value.copy(camera.position); ships.material.uniforms.px.value = cv.clientHeight * renderer.getPixelRatio() * 2.2;
    renderer.render(scene, camera); updLabels();
  };
  G.resize = (w, h) => { camera.aspect = w / h; camera.updateProjectionMatrix(); labs.forEach((l) => { l.bw = 0; }); };
  G.show = (v) => { G.on = v; G.diving = false; labs.forEach((l) => { l.e.hidden = !v; if (!v) l.e.classList.remove('on'); }); };
  G.stats = () => ({calls: renderer.info.render.calls, tris: renderer.info.render.triangles, d: +ORB.d.toFixed(1), ll: centreLL().map((x) => +x.toFixed(1)), labs: labs.filter((l) => l.e.classList.contains('on')).map((l) => l.e.textContent)});
  G.orb = ORB;
  G.setClouds = (v) => { cl1.visible = cl2.visible = !!v; U.cOn.value = v ? 1 : 0; };   // t163: bulutlar + bulut gölgeleri
  G.dispose = () => {
    if (G.disposed) return; G.disposed = true; G.on = false;
    cv.removeEventListener('pointerdown', onDown); cv.removeEventListener('pointermove', onMove); cv.removeEventListener('pointerup', onUp); cv.removeEventListener('pointercancel', onUp);
    cv.removeEventListener('wheel', onWheel); labelsEl.removeEventListener('click', onClick);
    labs.forEach((l) => l.e.remove()); disp.forEach((o) => o.dispose && o.dispose()); renderer.renderLists.dispose();
  };
  // t226: compile globe shaders asynchronously (KHR_parallel_shader_compile) during load, so the first Space frame doesn't stall the main thread
  try { if (renderer.compileAsync) await renderer.compileAsync(scene, camera); } catch (e) {}
  // t226: compile globe shaders asynchronously (KHR_parallel_shader_compile) while the globe loads, so the first Space frame doesn't stall the main thread
  try { if (renderer.compileAsync) await renderer.compileAsync(scene, camera); } catch (e) {}
  return G;
}
