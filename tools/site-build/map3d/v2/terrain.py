"""t141 v2 — Horaghfus terrain bake (heights, normals, masks, factions).
Grid: 4096x3072 (0.25 km). Mesh heights exported at 2048x1536 (0.5 km).
Outputs to /workspace/map3d_work/v2cache (npy) + assets/map3d (png/webp)."""
import json, os, math, heapq, time
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd
Image.MAX_IMAGE_PIXELS = None
T0 = time.time()
def log(*a): print('[%5.1fs]' % (time.time() - T0), *a, flush=True)
SRC = '/workspace/map3d_src/OnlyHoraghfus_Test/Horaghfus-Main_'
OUT = '/workspace/Ulunavir-Timeline/assets/map3d'
HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = '/workspace/map3d_work/v2cache'; os.makedirs(CACHE, exist_ok=True)
KPP = 0.125
G = 4096, 3072            # W, H (0.25 km)
GW, GH = G; R = 0.25
rng = np.random.default_rng(1411)
P = json.load(open(f'{HERE}/../places3d_src.json'))
EDIT = json.load(open(f'{HERE}/edits.json'))

def load(n): return np.asarray(Image.open(SRC + n + '.png').convert('RGBA'))
T = load('Color_Transparent'); O = load('Color_WithObjects')
aT = T[..., 3]
obj = np.abs(T.astype(np.int16) - O.astype(np.int16)).sum(2)
log('loaded')
# ---- land: only fully opaque paint counts (the painted coastal ripple lines are semi transparent)
land8 = aT >= 250
land8 = nd.binary_opening(land8, iterations=2)
mtn8 = (obj > 60) & land8
ice8 = (obj > 60) & (aT < 128)
def down2(a): a = a.astype(np.float32); return a.reshape(a.shape[0] // 2, 2, a.shape[1] // 2, 2).mean((1, 3))
landf = down2(land8); mtn = down2(mtn8); ice = down2(ice8)
del obj
land = landf >= 0.5
lab, n = nd.label(land); sz = np.bincount(lab.ravel()); keep = sz >= 24; keep[0] = False; land = keep[lab]
log('land comps kept', int(keep.sum()))
yy, xx = np.mgrid[0:GH, 0:GW].astype(np.float32)
WX = (xx + .5) * R; WZ = (yy + .5) * R          # km
def disc(cx, cz, r): return np.hypot(WX - cx, WZ - cz) <= r
def gauss_blob(cx, cz, r): return np.exp(-((WX - cx) ** 2 + (WZ - cz) ** 2) / (r * r))
# ---- hand edits: volcano island grown so the cone fits; Balahnur bay unchanged
V = EDIT['volcano']; VX, VZ = V['x'], V['z']
land |= disc(VX, VZ, V['island_r'])
# Valdoran river (wider; flows through Balahnur)
rivpts = EDIT['valdoran']
rimg = Image.new('L', (GW, GH), 0); dr = ImageDraw.Draw(rimg)
pts = [(x / R, z / R) for x, z in rivpts]
dr.line(pts, fill=255, width=int(EDIT['valdoran_w'] / R), joint='curve')
for p in pts: r_ = EDIT['valdoran_w'] / R / 2; dr.ellipse((p[0] - r_, p[1] - r_, p[0] + r_, p[1] + r_), fill=255)
riv = np.asarray(rimg) > 127
land &= ~riv
water = ~land
dl = nd.distance_transform_edt(land) * R
dw = nd.distance_transform_edt(water) * R
log('distances')
# ---------------- noise
class Noise:
    def __init__(s, seed, n=512): r = np.random.default_rng(seed); s.g = r.random((n, n)).astype(np.float32); s.n = n
    def at(s, x, z, scale):   # x,z km arrays, scale = feature size km
        return nd.map_coordinates(s.g, [(z / scale) % s.n, (x / scale) % s.n], order=3, mode='grid-wrap').astype(np.float32)
NZ = [Noise(1000 + i) for i in range(12)]
def fbm(x, z, scale, oct, k=0, gain=.5, lac=2.0):
    s = 0; a = 1; t = 0
    for i in range(oct): s = s + a * NZ[(k + i) % 12].at(x + 37.1 * i, z - 19.3 * i, scale / lac ** i); t += a; a *= gain
    return s / t
def ridgedmf(x, z, scale, oct, k=0):
    s = np.zeros_like(x); w = np.ones_like(x); a = 1; t = 0
    for i in range(oct):
        n = NZ[(k + i) % 12].at(x + 11.7 * i, z + 53.9 * i, scale / 2.05 ** i) * 2 - 1
        r = (1 - np.abs(n)) ** 2
        r *= w; w = np.clip(r * 1.6, 0, 1)
        s += a * r; t += a; a *= .52
    return s / t
log('noise ready')
# ---------------- base terrain
wx = WX + 18 * (fbm(WX, WZ, 140, 3, 0) - .5); wz = WZ + 18 * (fbm(WX + 500, WZ, 140, 3, 1) - .5)    # domain warp (large)
cont = np.clip(dl / 70, 0, 1) ** .75
uplift = fbm(wx, wz, 260, 3, 2)
h = 0.03 + 0.26 * cont * (0.55 + 0.9 * uplift)
# hilliness map: rolling hills nearly everywhere, stronger near ranges and captioned hill country
mtn_near = nd.gaussian_filter(mtn, 40 / R); mtn_near /= mtn_near.max()
hill = 0.5 + 0.7 * np.clip((fbm(wx, wz, 160, 2, 3) - .32) * 2.2, 0, 1) + 0.6 * np.clip((fbm(wx, wz, 70, 3, 11) - .5) * 3, 0, 1)   # v3: hill country patches
hill = np.maximum(hill, np.clip(mtn_near * 2.2, 0, 1))
for p in P['places']:
    x, z = p['px'] * KPP, p['py'] * KPP
    if p['kind'] == 'hills': hill = np.maximum(hill, 1.25 * gauss_blob(x, z, 45))
    if p['kind'] in ('plains',): hill *= 1 - .75 * gauss_blob(x, z, 55)
    if p['kind'] == 'swamp': hill *= 1 - .9 * gauss_blob(x, z, 30)
wx2 = WX + 4 * (fbm(WX, WZ, 30, 3, 4) - .5); wz2 = WZ + 4 * (fbm(WX, WZ + 300, 30, 3, 5) - .5)
rolling = fbm(wx2, wz2, 34, 5, 6, gain=.48)
rolling2 = fbm(wx2 * 1.0 + 70, wz2, 11, 4, 2, gain=.5)
h += hill * (0.05 + 0.5 * np.clip(rolling - .22, 0, 1) ** 1.3 + 0.07 * rolling2) * np.clip(dl / 4, 0, 1)
log('hills')
# ---------------- v3: dwarf lands = one massif (mountains + valleys inside, hills toward the borders)
fac2 = np.load(f'{HERE}/../fac.npy'); kn = fac2 > 0
_, (iy_, ix_) = nd.distance_transform_edt(~kn, return_indices=True); fac2 = np.where(kn, fac2, fac2[iy_, ix_])
dwarf = nd.zoom((fac2 == 2).astype(np.float32), 2, order=1) > .5
dwarf &= land
Ddw = nd.distance_transform_edt(dwarf) * R
dwk = np.clip((Ddw - 3) / 40, 0, 1); dwk = dwk * dwk * (3 - 2 * dwk)          # 0 at the border -> 1 deep inside
hill = np.maximum(hill, np.clip(Ddw / 10, 0, 1) * 1.5)                         # dwarf border belt: many hills, no abrupt edge
h += np.clip(Ddw / 10, 0, 1) * (1 - dwk * .5) * 0.5 * np.clip(rolling - .12, 0, 1) ** 1.1
log('dwarf massif')
# ---------------- mountains: varied ranges, ridged multifractional, warped
# t168 B: dwarf massif — fewer bigger mountains; N steep; W/E/S gradual foothills→ridges; centre highest (Strömbah)
E = nd.gaussian_filter(mtn, 4.5 / R); E = np.clip(E / np.percentile(E[mtn > .5], 55), 0, 1); E = E * E * (3 - 2 * E)
Eb = nd.gaussian_filter(mtn, 14 / R); Eb /= max(float(Eb.max()), 1e-6)
rl, rn = nd.label(nd.gaussian_filter(mtn, 6 / R) > .1)
amp = np.zeros(rn + 1, np.float32)
rr = np.random.default_rng(77)
rsz = np.bincount(rl.ravel()); rsz[0] = 0
for i in range(1, rn + 1):
    # t168: prefer fewer big ranges — small painted blobs get lower amp
    amp[i] = (0.55 + 0.55 * rr.random()) * (0.65 + 0.35 * np.clip(np.sqrt(rsz[i] * R * R) / 18, 0, 1))
A = amp[rl]
A = nd.gaussian_filter(A, 8 / R)
A = np.maximum(A, dwk * 1.15)   # dwarf interior always mountainous
A *= 0.72 + 0.55 * fbm(WX, WZ, 90, 3, 7)   # slower height variation = fewer competing peaks
# envelope: painted ranges + dwarf interior as ONE massif (not dozens of cones)
mtnC = nd.binary_closing(mtn > .25, iterations=int(1.5 / R)) & land
core = np.clip(nd.distance_transform_edt(mtnC) * R / 5.5, 0, 1) ** .75
Env = np.maximum(np.maximum(E, core), dwk * (0.75 + 0.35 * fbm(WX, WZ, 55, 3, 3)))
Env = np.clip(nd.gaussian_filter(Env, 2.2 / R), 0, 1)
E = Env
# Directional profile around dwarf centroid (Strömbah-ish): N steep, S/W/E gradual
_w = dwarf.astype(np.float64)
cy = float(np.average(WZ, weights=_w)) if dwarf.any() else 200.0
cx = float(np.average(WX, weights=_w)) if dwarf.any() else 650.0
# z grows southward → bearing 0 = north, +pi/2 = east
bearing = np.arctan2(WX - cx, cy - WZ)
# north_k high on north face; south/east/west get soft skirts
north_k = np.clip(np.cos(bearing), 0, 1) ** 1.1
south_k = np.clip(-np.cos(bearing), 0, 1) ** .9
east_k = np.clip(np.sin(bearing), 0, 1) ** .9
west_k = np.clip(-np.sin(bearing), 0, 1) ** .9
# gradual sides: wide foothills; north: steeper, less foot
side_grad = np.clip(south_k + east_k * .85 + west_k * .85, 0, 1)
# larger-scale primary ridges (fewer mountains), softer secondary
mwx = WX + 11 * (fbm(WX, WZ, 50, 3, 8) - .5); mwz = WZ + 11 * (fbm(WX + 90, WZ, 50, 3, 9) - .5)
RG = ridgedmf(mwx, mwz, 62, 6, 10)          # larger wavelength
RG2 = ridgedmf(mwx * 1.0 + 300, mwz, 28, 5, 4)
RG3 = ridgedmf(mwx + 77, mwz - 40, 12, 3, 2)  # less high-freq spike
ridgemix = 0.18 + 0.72 * RG ** 1.15 + 0.38 * RG2 ** 1.1 + 0.10 * RG3
# peak amp: stronger in centre (dwk) and on north face; softer on gradual sides
peak_k = (0.55 + 0.55 * dwk) * (0.75 + 0.55 * north_k) * (1.0 - 0.28 * side_grad)
mount = A * 2.35 * peak_k * (E ** 1.05) * ridgemix * (0.75 + 0.25 * np.maximum(Eb, dwk))
# wide foothills on S/W/E; narrower on N
foot_w = np.clip(Ddw / 22, 0, 1) * (0.35 + 0.9 * side_grad) + np.clip(Ddw / 12, 0, 1) * 0.25 * north_k
foot_w = np.maximum(foot_w, nd.gaussian_filter(mtn.astype(np.float32), 12 / R) * (0.5 + 0.8 * side_grad))
foot = A * 0.85 * foot_w * (0.3 + 0.7 * RG ** 1.05) * (1 - E * 0.25)
h += mount + foot
# extra broad piedmont on south/west/east approaches
h += side_grad * np.clip(Ddw / 28, 0, 1) * (1 - dwk) * 0.55 * (0.35 + 0.65 * RG ** 1.05)
for z in EDIT.get('peak_boost', []):
    h += z['h'] * gauss_blob(z['x'], z['z'], z['r']) * np.clip(E * 1.5, 0, 1)
# Strömbah: city inside the highest central massif (not a lone cone — broad rise)
SM = EDIT.get('strombah_mtn')
if SM:
    dsm = np.hypot(WX - SM['x'], WZ - SM['z'])
    # broad pedestal + ridge crest so centre is the high massif, not an open plain
    pedestal = np.exp(-(dsm / (SM['r'] * 2.8)) ** 1.4)
    crest = np.exp(-(dsm / SM['r']) ** 2)
    h += SM['h'] * (0.55 * pedestal + 0.7 * crest) * (0.7 + 0.3 * RG)
    # ensure surrounding dwarf heart stays high (no flat crater around the city)
    h += dwk * pedestal * 0.45 * (0.4 + 0.6 * RG2)
# t168 B: northern escarpment — steep high wall on the north face of the massif
_esc = dwarf.astype(np.float32) * np.clip(np.cos(bearing), 0, 1) ** 1.3
_esc *= np.clip((Ddw - 1.5) / 10, 0, 1)   # not on the waterline lip
_esc = nd.gaussian_filter(_esc, 1.5 / R)
h += _esc * (0.55 + 0.9 * RG ** 1.1) * (0.35 + 0.65 * dwk)
# soft ceiling (height texture range)
h = np.where(h > 4.8, 4.8 + (h - 4.8) * .45, h)
# islands: bigger islands get their own small mountains / hills
labI, nI = nd.label(land); szI = np.bincount(labI.ravel()); szI[0] = 0; mainI = szI.argmax()
areaI = szI * R * R
ampI = np.clip(np.sqrt(areaI) / 14, 0, 1.1); ampI[mainI] = 0; ampI[areaI < 30] = 0
vlab = labI[int(VZ / R), int(VX / R)]; ampI[vlab] = 0
radI = np.sqrt(areaI / 3.14)
AI = ampI[labI]; RI = np.maximum(radI[labI], 1)
RGi = ridgedmf(WX + 900, WZ, 9, 5, 6)
h += AI * np.clip(dl / (0.45 * RI), 0, 1) ** 1.3 * (0.3 + 0.7 * RGi)
log('islands', int((ampI > 0).sum()))
log('mountains', float(h.max()))
# ---------------- erosion: drainage carving (priority flood + D8 flow accumulation) on 1 km and 0.5 km grids
def drainage(hh, lnd):
    H, W = hh.shape; N = H * W
    f = hh.ravel().astype(np.float64).copy(); L = lnd.ravel()
    done = np.zeros(N, bool); pq = []
    edge = np.zeros((H, W), bool); edge[0, :] = edge[-1, :] = edge[:, 0] = edge[:, -1] = True
    seeds = np.nonzero((~L) | edge.ravel())[0]
    for i in seeds: done[i] = True
    # seed only water cells adjacent to land (others never matter)
    wb = nd.binary_dilation(lnd, iterations=1).ravel() & ~L
    for i in np.nonzero(wb)[0]: heapq.heappush(pq, (f[i], i))
    off = [-W - 1, -W, -W + 1, -1, 1, W - 1, W, W + 1]
    while pq:
        v, i = heapq.heappop(pq); y, x = divmod(i, W)
        for o in off:
            j = i + o
            if j < 0 or j >= N: continue
            jy, jx = divmod(j, W)
            if abs(jx - x) > 1 or done[j]: continue
            done[j] = True
            if f[j] <= v: f[j] = v + 1e-5
            heapq.heappush(pq, (f[j], j))
    F = f.reshape(H, W)
    # D8 receivers on filled surface
    best = np.zeros((H, W), np.int64) - 1; bd = np.zeros((H, W))
    Fp = np.pad(F, 1, mode='edge')
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            if not dy and not dx: continue
            nb = Fp[1 + dy:H + 1 + dy, 1 + dx:W + 1 + dx]; s = (F - nb) / math.hypot(dx, dy)
            m = s > bd; bd[m] = s[m]
            idx = (np.clip(np.arange(H)[:, None] + dy, 0, H - 1) * W + np.clip(np.arange(W)[None, :] + dx, 0, W - 1))
            best[m] = idx[m]
    rec = best.ravel(); order = np.argsort(-F.ravel(), kind='stable')
    acc = np.ones(N, np.float64); acc[~L] = 0
    rl_ = rec.tolist(); al = acc.tolist(); Ll = L.tolist()
    for i in order.tolist():
        r_ = rl_[i]
        if r_ >= 0 and Ll[i]: al[r_] += al[i]
    return F, np.array(al).reshape(H, W), rec.reshape(H, W)
def down(a, f): a = a.astype(np.float32); return a.reshape(a.shape[0] // f, f, a.shape[1] // f, f).mean((1, 3))
def up(a, f): return nd.zoom(a, f, order=1)
mtnk = np.clip(E * 1.3 + 0.25 * hill, 0, 1.2)
# pass 1: 1 km
h1 = down(h, 4) + 0.04 * down(fbm(WX, WZ, 6, 3, 2), 4); l1 = down(land, 4) > .5
F1, acc1, _ = drainage(h1, l1)
log('drainage 1km')
k1 = down(mtnk, 4)
dep1 = nd.gaussian_filter(((F1 - h1) > 0.004).astype(np.float32), 1.5)
dep1 *= 1 - down(dwk, 4)            # v3: dwarf basins get carved into real valleys too
carve1 = np.clip((np.sqrt(acc1) - 2.5) * (0.010 + 0.045 * k1), 0, 0.22 + 0.75 * k1) * l1 * np.clip(1 - dep1 * 1.5, 0, 1)
carve1 = nd.gaussian_filter(carve1, 1.4)
c1 = up(carve1, 4)
h = h - c1 * np.clip(dl / 3, 0, 1)
# pass 2: 0.5 km (gullies, stream beds)
h2 = down(h, 2) + 0.02 * down(fbm(WX, WZ, 3, 3, 6), 2); l2 = down(land, 2) > .5
F2, acc2, rec2 = drainage(h2, l2)
log('drainage 0.5km')
k2 = down(mtnk, 2)
dep2 = nd.gaussian_filter(((F2 - h2) > 0.003).astype(np.float32), 1.5)
dep2 *= 1 - down(dwk, 2)
carve2 = np.clip((np.sqrt(acc2) - 3) * (0.003 + 0.02 * k2), 0, 0.08 + 0.35 * k2) * l2 * np.clip(1 - dep2 * 1.5, 0, 1)
carve2 = nd.gaussian_filter(carve2, 1.1)
h = h - up(carve2, 2) * np.clip(dl / 2, 0, 1)
# t168 B: slope-soften on dwarf S/W/E faces (keep N craggier)
if dwarf.any():
    hs = nd.gaussian_filter(h, 2.0 / R)
    dx = np.abs(np.gradient(h, axis=1)) + np.abs(np.gradient(h, axis=0))
    _w = dwarf.astype(np.float64)
    cy = float(np.average(WZ, weights=_w)); cx = float(np.average(WX, weights=_w))
    bearing = np.arctan2(WX - cx, cy - WZ)
    side = np.clip(-np.cos(bearing), 0, 1) ** .8 + np.clip(np.abs(np.sin(bearing)), 0, 1) ** .9
    side = np.clip(side, 0, 1) * dwarf
    soft = np.clip((dx - .015) / (.08 - .015), 0, 1) * side * np.clip(Ddw / 8, 0, 1)
    h = np.where(soft > 0, h * (1 - soft * .5) + hs * soft * .5, h)

# stream beds (in km^2 of catchment: cell .25 km2)
strm = (acc2 * .25 > 55) & l2 & (dep2 < .3)
strm_w = np.clip(np.log10(np.maximum(acc2 * .25, 1)) - 1.6, 0, 2) * strm
strm4 = up(nd.gaussian_filter(strm_w.astype(np.float32), .6), 2)
lakes_and_riv = nd.binary_dilation(water, iterations=4)
strm4 *= ~lakes_and_riv
h -= np.clip(strm4, 0, 1) * 0.035
log('streams', int(strm.sum()))
# ---------------- flats: swamp, plains already; coast blend
h = np.where(land, h, 0)
coast = np.clip(dl / 1.2, 0, 1) ** .7
h = h * coast + 0.006 * (1 - coast)
# ---------------- swamp (Dornensumpf): flat wet ground with murky pools
pool = np.zeros(land.shape, bool)
for p in P['places']:
    if p['kind'] != 'swamp': continue
    sx_, sz_ = p['px'] * KPP, p['py'] * KPP
    ds = np.hypot(WX - sx_, WZ - sz_) / 22 + (fbm(WX, WZ, 9, 3, 2) - .5) * .7
    sw = np.clip((1.0 - ds) / .35, 0, 1) * land
    h = h * (1 - .85 * sw) + (0.035 + 0.04 * fbm(WX, WZ, 4, 3, 5)) * .85 * sw
    pool |= (fbm(WX, WZ, 1.6, 4, 7) + .25 * (1 - ds) > .74) & (sw > .3)
h = np.where(pool, h - 0.012, h)
log('swamp pools', int(pool.sum()))
# ---------------- volcano (Deathwing'in İni) on the red island
dv = np.hypot(WX - VX, WZ - VZ)
cone = V['h'] * np.clip(1 - dv / V['r'], 0, 1) ** 1.45 * (1 + .08 * (fbm(WX, WZ, 1.5, 3, 3) - .5))
crater = np.clip(1 - dv / V['crater'], 0, 1) ** .6 * V['crater_d']
gul = ridgedmf(WX * 1.0, WZ * 1.0, 3.0, 3, 5) * np.clip(dv / V['r'] * 2, 0, 1) * (dv < V['r']) * 0.12
h = np.where(dv < V['r'] * 1.1, np.maximum(h, cone - crater - gul), h)
# ---------------- Balahnur megacity: gentle ground around the river
B = EDIT['balahnur']
bc, bs = math.cos(B['rot']), math.sin(B['rot'])
u = ((WX - B['x']) * bc + (WZ - B['z']) * bs) / B['a']; v = (-(WX - B['x']) * bs + (WZ - B['z']) * bc) / B['b']
ell = np.sqrt(u * u + v * v)
bm = np.clip((1.25 - ell) / .35, 0, 1) * land
hs = nd.gaussian_filter(h, 5 / R)
h = h * (1 - .8 * bm) + (np.minimum(hs, .35) * .7 + .03) * .8 * bm
log('volcano + balahnur')
# small final smoothing (keeps ridges)
h = np.where(land, nd.gaussian_filter(h, .7), h)
h = np.where(land, np.maximum(h, 0.004), h)
# ---------------- sea floor
sea = -(0.03 + 1.7 * np.clip(dw / 36, 0, 1) ** .8) * (0.75 + 0.5 * fbm(WX, WZ, 60, 3, 4))
h = np.where(land, h, sea)
h = np.where((ice > .3) & water & ~riv, np.maximum(h, -0.01), h)
# rivers/lakes inland: shallow bed
inland = water & (dw < 6) & ~(nd.binary_dilation(~(nd.binary_fill_holes(land | (dw < 6))), iterations=1))
log('height km land p50 %.2f p90 %.2f p99 %.2f max %.2f' % (*np.percentile(h[land], [50, 90, 99]), h.max()))
np.save(f'{CACHE}/h4.npy', h.astype(np.float32)); np.save(f'{CACHE}/land4.npy', land); np.save(f'{CACHE}/riv4.npy', riv)
np.save(f'{CACHE}/strm4.npy', strm4.astype(np.float32)); np.save(f'{CACHE}/dl4.npy', dl.astype(np.float32)); np.save(f'{CACHE}/dw4.npy', dw.astype(np.float32))
np.save(f'{CACHE}/E4.npy', E.astype(np.float32)); np.save(f'{CACHE}/ice4.npy', ice.astype(np.float32)); np.save(f'{CACHE}/hill4.npy', hill.astype(np.float32))
np.save(f'{CACHE}/bm4.npy', bm.astype(np.float32)); np.save(f'{CACHE}/pool4.npy', pool); np.save(f'{CACHE}/dwk4.npy', dwk.astype(np.float32))
log('saved')
