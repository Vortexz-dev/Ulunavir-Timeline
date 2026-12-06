# Step 3 globe bake: equirect albedo + night (lights/roads/land) maps. Continents are re-laid on the sphere
# (azimuthal-equidistant around chosen centres), not 1:1 with the flat world.
import json, math, numpy as np
from PIL import Image, ImageDraw, ImageFilter
A = '/workspace/Ulunavir-Timeline/assets/map3d/'; OUT = A + 'globe/'
GW, GH = 4096, 2048; RP = 1900.0          # planet radius km (circumference ~11900 km)
W = json.load(open(A + 'ext/world.json')); P3 = json.load(open(A + 'places3d.json'))
WX0, WZ0, WS = W['world']; WS = int(WS)
ew = np.array(Image.open(A + 'ext/extw.png')).astype(np.float32) / 255.0
land = ew[..., 2]
hp = np.array(Image.open(A + 'height.png').convert('RGB')).astype(np.float32); hh = (hp[..., 0] * 256 + hp[..., 1]) / 65535 * 8.5 - 2.5
hl = np.array(Image.fromarray(((hh > 0) * 255).astype(np.uint8)).resize((1024, 768), Image.BILINEAR)).astype(np.float32) / 255
land[int(-WZ0):int(-WZ0) + 768, int(-WX0):int(-WX0) + 1024] = np.maximum(land[int(-WZ0):int(-WZ0) + 768, int(-WX0):int(-WX0) + 1024], hl)
sh = np.array(Image.fromarray((land * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(14))).astype(np.float32) / 255
dep = np.clip(1 - sh * 4, 0, 1)
# composite colour at 1 km / px in world frame
C = np.zeros((WS, WS, 3), np.float32)
def paste(img, x0, z0, kmpp):
    im = Image.open(img).convert('RGB'); w, h = im.size; nw, nh = int(round(w * kmpp)), int(round(h * kmpp))
    a = np.array(im.resize((nw, nh), Image.LANCZOS)).astype(np.float32) / 255.0
    ox, oz = int(round(x0 - WX0)), int(round(z0 - WZ0))
    xs, zs = max(0, ox), max(0, oz); xe, ze = min(WS, ox + nw), min(WS, oz + nh)
    C[zs:ze, xs:xe] = a[zs - oz:ze - oz, xs - ox:xe - ox]
paste(A + 'color_lo.webp', 0, 0, .5)
for c in W['conts']: paste(A + f"ext/{c['k']}_c.webp", c['x0'], c['z0'], c['R'])
# ocean colour from distance-to-coast
d = dep[..., None]
ocean = np.array([.09, .26, .36]) * (1 - np.sqrt(d)) + np.array([.02, .07, .16]) * np.sqrt(d)
C = C * land[..., None] + ocean * (1 - land[..., None])
# night lights (R) and roads (G) in world frame
Lm = Image.new('L', (WS, WS)); Rd = Image.new('L', (WS, WS)); dl = ImageDraw.Draw(Lm); dr = ImageDraw.Draw(Rd)
def blob(x, z, r, v):
    px, pz = x - WX0, z - WZ0; r = max(3.0, r * 2.2)
    for k in range(4):
        rr = r * (1 - k * .22); dl.ellipse([px - rr, pz - rr, px + rr, pz + rr], fill=int(v * (60 + 60 * k)))
KW = {'capital': (6, 1), 'city': (3.5, .8), 'floating': (2.5, .7), 'fortline': (2, .5), 'district': (2.5, .7), 'village': (1.2, .45), 'landmark': (1, .3), 'ruin': (0, 0), 'region': (0, 0)}
for p in P3['places'] + W['places']:
    r, v = KW.get(p['kind'], (0, 0))
    if p.get('id') == 'balahnur': r, v = 13, 1
    if r: blob(p['x'], p['z'], r, v)
for x, z, w in W['lights']: blob(x, z, 1 + w * .5, .55)
for r in list(P3['roads']) + list(W['roads']):
    pts = [(x - WX0, z - WZ0) for x, z in r['p'][::3]]
    if len(pts) > 1: dr.line(pts, fill=200 if r.get('t') in ('trade', 'road') else 120, width=1)
Lm = np.array(Lm.filter(ImageFilter.GaussianBlur(1.6))).astype(np.float32) / 255; Rd = np.array(Rd.filter(ImageFilter.GaussianBlur(.7))).astype(np.float32) / 255
Lm = np.clip(Lm * 3.0, 0, 1); Rd = np.clip(Rd * 1.8, 0, 1)
# continent boxes (world km) -> centres on the sphere (lon, lat in degrees)
BOX = {'horaghfus': (0, 0, 1024, 768)}
for c in W['conts']: BOX[c['k']] = (c['x0'], c['z0'], c['x0'] + c['W'] * c['R'], c['z0'] + c['H'] * c['R'])
POS = {'horaghfus': (-12, 24), 'elf': (40, 31), 'buz': (14, 63), 'ivar': (-40, -4), 'guney': (-8, -34), 'unk': (78, -16)}
lon = (np.arange(GW) + .5) / GW * 2 * np.pi - np.pi; lat = np.pi / 2 - (np.arange(GH) + .5) / GH * np.pi
LO, LA = np.meshgrid(lon, lat)
Pv = np.stack([np.cos(LA) * np.sin(LO), np.sin(LA), np.cos(LA) * np.cos(LO)], -1)
alb = np.zeros((GH, GW, 3), np.float32); ngt = np.zeros((GH, GW, 3), np.float32); hit = np.zeros((GH, GW), bool)
for k, (x0, z0, x1, z1) in BOX.items():
    lo0, la0 = map(math.radians, POS[k]); c = np.array([math.cos(la0) * math.sin(lo0), math.sin(la0), math.cos(la0) * math.cos(lo0)])
    e = np.array([math.cos(lo0), 0, -math.sin(lo0)]); n = np.cross(c, e)       # local east / north
    th = np.arccos(np.clip(Pv @ c, -1, 1)); pe = Pv @ e; pn = Pv @ n; s = np.hypot(pe, pn) + 1e-9
    E = th * RP * pe / s; N = th * RP * pn / s
    wx = (x0 + x1) / 2 + E; wz = (z0 + z1) / 2 - N
    m = (wx >= x0) & (wx < x1) & (wz >= z0) & (wz < z1) & (th < 1.2)
    ix = np.clip((wx - WX0).astype(int), 0, WS - 1); iz = np.clip((wz - WZ0).astype(int), 0, WS - 1)
    lm = land[iz, ix] * m
    alb[m] = C[iz[m], ix[m]]; ngt[m, 0] = Lm[iz[m], ix[m]] * lm[m]; ngt[m, 1] = Rd[iz[m], ix[m]] * lm[m]; ngt[m, 2] = lm[m]
    hit |= m & (lm > .5)
    print(k, 'texels', int(m.sum()))
# open ocean elsewhere (with gentle depth noise), polar ice
rng = np.random.default_rng(7); nz = np.array(Image.fromarray((rng.random((64, 128)) * 255).astype(np.uint8)).resize((GW, GH), Image.BICUBIC)).astype(np.float32) / 255
deep = np.array([.02, .07, .16]) * (.85 + .3 * nz[..., None])
emp = alb.sum(-1) == 0; alb[emp] = deep[emp]
ice = (np.abs(LA) > np.radians(80) - (nz - .5) * .08)
alb[ice] = np.array([.86, .9, .95]) * (.92 + .08 * nz[ice, None]); ngt[ice, 2] = 1
Image.fromarray((np.clip(alb, 0, 1) ** (1 / 1.0) * 255).astype(np.uint8)).save(OUT + 'g_c.webp', quality=88, method=6)
Image.fromarray((np.clip(ngt, 0, 1) * 255).astype(np.uint8)).save(OUT + 'g_n.webp', quality=92, method=6)
# label anchors (lon, lat): continents + capitals/cities, and coastal cities for ship lanes
def ll(k, x, z):
    x0, z0, x1, z1 = BOX[k]; lo0, la0 = map(math.radians, POS[k]); E = x - (x0 + x1) / 2; N = -(z - (z0 + z1) / 2)
    th = math.hypot(E, N) / RP; b = math.atan2(E, N)
    la = math.asin(math.sin(la0) * math.cos(th) + math.cos(la0) * math.sin(th) * math.cos(b))
    lo = lo0 + math.atan2(math.sin(b) * math.sin(th) * math.cos(la0), math.cos(th) - math.sin(la0) * math.sin(la))
    return [round(math.degrees(lo), 3), round(math.degrees(la), 3)]
def cont_of(x, z):
    for k, (x0, z0, x1, z1) in BOX.items():
        if x0 <= x < x1 and z0 <= z < z1: return k
NAMES = {'horaghfus': 'Horaghfus'}; NAMES.update({c['k']: c['name'] for c in W['conts']})
out = {'conts': [{'name': NAMES[k], 'll': ll(k, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2)} for k, b in BOX.items()], 'cities': [], 'ports': []}
for p in P3['places'] + W['places']:
    k = cont_of(p['x'], p['z'])
    if not k or p['kind'] not in ('capital', 'city'): continue
    out['cities'].append({'name': p['name'], 'kind': p['kind'], 'll': ll(k, p['x'], p['z'])})
    ix, iz = int(p['x'] - WX0), int(p['z'] - WZ0); win = land[max(0, iz - 25):iz + 25, max(0, ix - 25):ix + 25]
    if win.size and win.min() < .5: out['ports'].append(out['cities'][-1]['ll'])
json.dump(out, open(OUT + 'globe.json', 'w'), ensure_ascii=False)
print('cities', len(out['cities']), 'ports', len(out['ports']))
# ship lanes (sea only): port<->port where the arc stays on water, plus random coastal sea arcs
LND = ngt[..., 2] > .3
def v3(l): lo, la = map(math.radians, l); return np.array([math.cos(la) * math.sin(lo), math.sin(la), math.cos(la) * math.cos(lo)])
def tol(v): return [round(math.degrees(math.atan2(v[0], v[2])), 3), round(math.degrees(math.asin(max(-1, min(1, v[1])))), 3)]
def sea_frac(a, b, n=60):
    A_, B_ = v3(a), v3(b); om = math.acos(max(-1, min(1, A_ @ B_))); bad = 0
    for i in range(3, n - 3):
        t = i / n; v = (math.sin((1 - t) * om) * A_ + math.sin(t * om) * B_) / max(math.sin(om), 1e-6); lo, la = tol(v)
        x = int((lo + 180) / 360 * GW) % GW; y = min(GH - 1, int((90 - la) / 180 * GH)); bad += LND[y, x]
    return bad
lanes = []; R_ = np.random.default_rng(11); ports = out['ports']
for i in range(len(ports)):
    for j in range(i + 1, len(ports)):
        if sea_frac(ports[i], ports[j]) <= 2: lanes.append([ports[i], ports[j]])
tries = 0
while len(lanes) < 70 and tries < 4000:
    tries += 1; k = list(POS)[R_.integers(len(POS))]; lo0, la0 = POS[k]
    a = [lo0 + R_.normal(0, 14), la0 + R_.normal(0, 10)]; b = [a[0] + R_.normal(0, 18), a[1] + R_.normal(0, 10)]
    a[1] = max(-70, min(70, a[1])); b[1] = max(-70, min(70, b[1]))
    xa = int((a[0] + 180) / 360 * GW) % GW; ya = int((90 - a[1]) / 180 * GH); xb = int((b[0] + 180) / 360 * GW) % GW; yb = int((90 - b[1]) / 180 * GH)
    if LND[ya, xa] or LND[yb, xb] or sea_frac(a, b) > 0: continue
    lanes.append([[round(a[0], 3), round(a[1], 3)], [round(b[0], 3), round(b[1], 3)]])
out['lanes'] = lanes; out['box'] = BOX; out['pos'] = POS; out['rp'] = RP
json.dump(out, open(OUT + 'globe.json', 'w'), ensure_ascii=False)
print('lanes', len(lanes))
