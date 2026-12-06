"""v4 Phase B - other continents bake (Elf kıtası + buz adaları, Ivar'ın Adaları, Güney Toprakları, Bilinmeyen Kıta).
Reference = CompleteMap_Test.png (only used for land shape + rough biome hints; terrain/colours are generated).
World km: x=(X-472)*KMPP, z=(Y-608)*KMPP (CompleteMap px), Horaghfus = 0..1024 x 0..768.
Stage 1 (terrain): per continent heights (0.5 km), biomes, streams; cached npz in /workspace/map3d_work/wcache."""
import json, os, math, sys, time
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as nd
Image.MAX_IMAGE_PIXELS = None
T0 = time.time()
def log(*a): print('[%5.1fs]' % (time.time() - T0), *a, flush=True)
KMPP = .14898688915375446; OX, OY = 472, 608
CACHE = '/workspace/map3d_work/wcache'
OUT = '/workspace/Ulunavir-Timeline/assets/map3d/ext'; os.makedirs(OUT, exist_ok=True)
R = .5
CONT = {
 'elf':   dict(name='Elf Kıtası', bb=(1440, 40, 1936, 640)),
 'buz':   dict(name='Buz Adaları', bb=(1028, -64, 1344, 198)),
 'ivar':  dict(name="Ivar'ın Adaları", bb=(388, 944, 932, 1398)),
 'guney': dict(name='Güney Toprakları', bb=(398, 1712, 1058, 2022)),
 'unk':   dict(name='Bilinmeyen Kıta', bb=(1552, 1402, 2186, 1886)),
}
class Noise:
    def __init__(s, seed, n=512): r = np.random.default_rng(seed); s.g = r.random((n, n)).astype(np.float32); s.n = n
    def at(s, x, z, sc):
        u = x / sc; v = z / sc; i = np.floor(u).astype(np.int64); j = np.floor(v).astype(np.int64); fu = u - i; fv = v - j
        fu = fu * fu * (3 - 2 * fu); fv = fv * fv * (3 - 2 * fv); n = s.n; g = s.g
        a = g[j % n, i % n]; b = g[j % n, (i + 1) % n]; c = g[(j + 1) % n, i % n]; d = g[(j + 1) % n, (i + 1) % n]
        return (a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + d * fu) * fv
    def fbm(s, x, z, sc, o=4):
        t = 0; a = .5; w = 0
        for k in range(o): t = t + a * s.at(x + k * 37.1, z - k * 19.7, sc); w += a; sc /= 2.03; a *= .5
        return t / w
NZ = Noise(77); NZ2 = Noise(78); NZ3 = Noise(79)
def ridged(x, z, sc, o=5):
    t = 0; a = .5; w = 0
    for k in range(o): n = 1 - np.abs(NZ2.at(x + k * 11.3, z + k * 5.1, sc) * 2 - 1); t = t + a * n * n; w += a; sc /= 2.1; a *= .5
    return t / w
def smooth01(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def crop(bb, step=R):
    x0, z0, x1, z1 = bb; W = int(round((x1 - x0) / step)); H = int(round((z1 - z0) / step))
    box = (x0 / KMPP + OX, z0 / KMPP + OY, x1 / KMPP + OX, z1 / KMPP + OY)
    return np.asarray(SRC.resize((W, H), Image.BOX, box=box)).astype(np.float32) / 255
def hsv(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]; mx = rgb.max(-1); mn = rgb.min(-1); d = mx - mn + 1e-6
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    return h, np.where(mx > 0, d / (mx + 1e-6), 0), mx
def bake(key):
    C = CONT[key]; bb = C['bb']; x0, z0, x1, z1 = bb
    A = crop(bb); H, W = A.shape[:2]
    rgb = A[..., :3]; al = A[..., 3]
    h, s, v = hsv(rgb)
    cyan = (rgb[..., 0] > .64) & (rgb[..., 1] > .84) & (rgb[..., 2] > .84)
    land = (al > .8)
    sm = lambda m, r_: nd.gaussian_filter(m.astype(np.float32), r_)
    if key == 'unk':
        wat = ((h > 150) & (h < 260) & (s > .12)) | ((s < .16) & (v < .55))
        land = ~wat
    lakec = (h > 160) & (h < 225) & (s > .3) & (v > .3)
    if key == 'unk': lakec &= False
    lakef = sm(lakec, 1.2)
    land = sm(land, 1.0) > .5
    if key == 'unk':
        rift = sm((h > 215) & (h < 260) & (s > .3), 3) > .3
        land &= ~rift
    land = nd.binary_fill_holes(land)
    if key == 'unk':
        yy_, xx_ = np.mgrid[0:H, 0:W]; ed = np.minimum(np.minimum(yy_, H - 1 - yy_), np.minimum(xx_, W - 1 - xx_)) * R
        land &= ed > 3 + NZ.fbm(x0 + xx_ * R, z0 + yy_ * R, 12, 3) * 22
    lab, n = nd.label(land); sz = np.bincount(lab.ravel()); keep = sz >= 6; keep[0] = False; land = keep[lab]
    land = nd.binary_closing(land, iterations=1)
    lake = (lakef > .45) & nd.binary_erosion(land | (lakef > .45), iterations=2)
    if key in ('buz', 'elf'): lake &= False
    if key == 'elf':
        yy_, xx_ = np.mgrid[0:H, 0:W]; ex_ = x0 + (xx_ + .5) * R; ez_ = z0 + (yy_ + .5) * R
        lake |= np.hypot(ex_ - 1598, ez_ - 514) < 3.2
        land &= np.hypot(ex_ - 1738, ez_ - 392) > 42          # the whirlpool is open sea
        lake &= land
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); WX0 = x0 + (xx + .5) * R; WZ0 = z0 + (yy + .5) * R
    WX = WX0 + (NZ.fbm(WX0, WZ0, 40, 3) - .5) * 70; WZ = WZ0 + (NZ3.fbm(WX0 + 9, WZ0, 40, 3) - .5) * 70   # warped coords for region rules
    solid = land & ~lake
    dl = nd.distance_transform_edt(solid) * R; dw = nd.distance_transform_edt(~land) * R
    dlk = nd.distance_transform_edt(~lake) * R if lake.any() else np.full_like(dl, 99)
    rock = sm((s < .22) & (v > .1) & (v < .86), 2.5)
    darkr = sm((v < .3) & (s < .25), 3)
    forest = sm((h > 45) & (h < 170) & (v < .5) & (s > .3), 2.0)
    snow = sm(((v > .74) & (s < .25)) | ((h > 185) & (h < 220) & (v > .7)), 2.5)
    sand = sm((h > 15) & (h < 48) & (s > .38) & (v > .3), 2.5)
    lumv = sm((v - sm(v, 2)) ** 2, 2) ** .5
    B = np.zeros((H, W), np.uint8)
    mtn = smooth01(.32, .62, nd.gaussian_filter(rock, 2) + lumv * .5) * (1 - snow * .3)
    if key == 'elf':
        blight = (WX > 1688) & (darkr > .25)
        mtn *= 0.35
        B[:] = 0; B[forest > .3] = 1; B[(snow > .45) & (WZ0 < 262)] = 3; B[blight] = 7
        B[(WX > 1560) & (WX < 1670) & (WZ > 250) & (WZ < 320) & (B <= 1)] = 12
    elif key == 'buz':
        B[:] = 3; B[(forest > .2) | ((WX > 1230) & (WZ > 60) & (snow < .6))] = 2; B[mtn > .45] = 4
    elif key == 'ivar':
        B[:] = 0; B[forest > .25] = 2; B[(forest > .25) & (NZ.at(WX, WZ, 9) > .55)] = 1
    elif key == 'guney':
        B[:] = 6; B[(WX > 800) & (NZ.fbm(WX0, WZ0, 14, 3) > .47)] = 5
        green = sm((h > 50) & (h < 175) & (s > .3) & (v > .25) & ~lakec, 2.5)
        B[(green > .35) & (WX > 780)] = 9; B[(green > .2) & (WX > 780) & (B != 9)] = 8
        B[((WX - 885) ** 2 + (WZ - 1935) ** 2 < 30 ** 2) & (B != 9)] = 6
        lava = (((WX0 - 952) ** 2 / 40 ** 2 + (WZ0 - 1932) ** 2 / 26 ** 2) < 1) & (NZ2.fbm(WX0, WZ0, 6, 3) > .42)
        B[lava] = 10
    elif key == 'unk':
        desert = (sand > .35) & (forest < .25)
        B[:] = 0; B[forest > .25] = 1
        B[desert] = 5
        north = WZ < 1525; B[north & (forest > .2)] = 12
        trop = (WX > 1930) & (WZ > 1690); B[trop] = np.where(forest[trop] > .2, 9, 8)
        sav = (WX > 1955) & (WZ < 1690) & (WZ > 1540); B[sav & (B == 5)] = 11; B[sav & (B == 1)] = 11
        volc = ((WX - 2006) ** 2 + (WZ - 1712) ** 2 < 14 ** 2) | ((WX - 2050) ** 2 + (WZ - 1735) ** 2 < 18 ** 2); B[volc] = 10
        mtn *= (1 - north * .7)
    B[mtn > .5] = np.where(B[mtn > .5] == 3, 3, 4)
    Bs = nd.median_filter(B, 5)
    cliff = {'ivar': 1, 'guney': 1, 'elf': .7, 'buz': .6, 'unk': .25}[key]
    hgt = .02 + .22 * (1 - np.exp(-dl / 16)) + cliff * .11 * smooth01(0, 1.4, dl)
    WX, WZ = WX0, WZ0
    hills = NZ.fbm(WX, WZ, 26, 4) - .45; hgt += np.maximum(hills, -.2) * .35 * smooth01(0, 6, dl)
    hgt += (NZ3.fbm(WX, WZ, 6, 3) - .5) * .08 * smooth01(0, 3, dl)
    mt = nd.gaussian_filter(mtn, 3) ** 1.1
    rd = ridged(WX, WZ, 15) ** 1.4
    hgt += mt * (0.5 + 2.6 * rd) * smooth01(0, 8, dl) * {'unk': 1.0, 'guney': 1.0, 'buz': 1.15, 'elf': .7, 'ivar': .55}[key]
    if key == 'buz': hgt += .25 * smooth01(0, 10, dl)
    desert = nd.gaussian_filter(np.isin(Bs, [5, 6, 11]).astype(np.float32), 2)
    ang = .6 + (NZ.at(WX, WZ, 80) - .5) * 1.2
    ph = (WX * np.cos(ang) + WZ * np.sin(ang)) / 2.6 * 2 * np.pi + NZ2.at(WX, WZ, 7) * 9
    dune = np.abs(np.sin(ph)) ** 1.6
    hgt += desert * (1 - mt) * (dune * .09 + (NZ3.at(WX, WZ, 1.4) - .5) * .025) * smooth01(0, 3, dl)
    VOLC = {'guney': [(952, 1932, 1.7, 22)], 'unk': [(2006, 1712, 1.4, 12), (2052, 1738, .9, 12)]}.get(key, [])
    for vx, vz, vh, vr in VOLC:
        d = np.hypot(WX - vx, WZ - vz); cone = np.exp(-(d / vr) ** 1.6) * vh; crater = np.exp(-(d / (vr * .16)) ** 2) * vh * .35
        hgt += (cone - crater) * smooth01(0, 2, dl)
    hgt = np.where(lake, -.03 - .2 * (1 - np.exp(-dlk / 3)), hgt)
    hgt = np.where(land, hgt, -.05 - 1.8 * (1 - np.exp(-dw / 40)))
    hgt = nd.gaussian_filter(hgt, .7)
    hgt = np.where(land & ~lake, np.maximum(hgt, .008), np.minimum(hgt, -.01))
    # stream beds via D8 flow accumulation
    hs = nd.gaussian_filter(hgt, 2)
    pad = np.pad(hs, 1, constant_values=9); best = np.full((H, W), 9.0, np.float32); rec = np.full((H, W), -1, np.int64)
    iy = yy.astype(int); ix = xx.astype(int)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            if not (dx or dy): continue
            nb = pad[1 + dy:1 + dy + H, 1 + dx:1 + dx + W]; m = nb < best; best = np.where(m, nb, best)
            rec = np.where(m, np.clip(iy + dy, 0, H - 1) * W + np.clip(ix + dx, 0, W - 1), rec)
    rec = np.where(best < hs, rec, -1).ravel()
    order = np.argsort(-hs.ravel()); solr = (land & ~lake).ravel()
    acc = np.ones(H * W, np.float64)
    # process in height order (python loop over land cells only)
    o2 = order[solr[order] & (rec[order] >= 0)]
    rr = rec[o2]
    for i, r_ in zip(o2.tolist(), rr.tolist()): acc[r_] += acc[i]
    acc = acc.reshape(H, W) * R * R
    stream = (acc > 60) & land & ~lake & (dl > .3)
    wadi = stream & (desert > .5)
    river = stream & ~(desert > .5) & (acc > 140)
    st = nd.gaussian_filter(stream.astype(np.float32), .8)
    hgt = np.where(land & ~lake, np.maximum(hgt - st * .025 * (1 + np.minimum(acc, 2000) / 600), .006), hgt)
    log(key, 'size', W, H, 'land km²', int(land.sum() * R * R), 'lake', int(lake.sum()), 'river px', int(river.sum()), 'wadi', int(wadi.sum()), 'maxh', float(hgt.max()))
    np.savez_compressed(f'{CACHE}/{key}.npz', hgt=hgt.astype(np.float32), B=Bs, land=land, lake=lake, dl=dl.astype(np.float32), dw=dw.astype(np.float32),
                        acc=acc.astype(np.float32), river=river, wadi=wadi, forest=forest.astype(np.float32), mt=mt.astype(np.float32), desert=desert.astype(np.float32))

# ---------------------------------------------------------------- stage 2: albedo + veg + export
PAL = np.array([[.36, .45, .20], [.20, .31, .12], [.17, .26, .15], [.90, .92, .95], [.46, .43, .39], [.80, .68, .50], [.64, .41, .27],
                [.21, .20, .21], [.45, .56, .22], [.14, .32, .12], [.17, .14, .13], [.63, .57, .33], [.33, .47, .22]], np.float32)
def albedo(key, D):
    hgt, B, land, lake, dl = D['hgt'], D['B'], D['land'], D['lake'], D['dl']
    H, W = hgt.shape; x0, z0 = CONT[key]['bb'][:2]
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); WX = x0 + (xx + .5) * R; WZ = z0 + (yy + .5) * R
    col = np.zeros((H, W, 3), np.float32)
    for c in range(3): col[..., c] = nd.gaussian_filter(PAL[B][..., c], 2.2)
    n1 = NZ.fbm(WX, WZ, 3, 3)[..., None]; n2 = NZ3.at(WX, WZ, 18)[..., None]
    col *= .86 + .28 * n1; col *= .93 + .14 * n2
    gy, gx = np.gradient(hgt * 3, R); slope = np.hypot(gx, gy)
    rockc = np.array([.44, .41, .37], np.float32) if key != 'guney' else np.array([.52, .36, .26], np.float32)
    k = smooth01(.55, 1.1, slope)[..., None] * (B != 3)[..., None]
    col = col * (1 - k) + rockc * k
    snowk = smooth01(2.0, 2.6, hgt + (NZ.at(WX, WZ, 5) - .5) * .5)[..., None] * (1 - smooth01(1.0, 1.6, slope))[..., None]
    if key in ('guney',): snowk *= .0
    col = col * (1 - snowk) + np.array([.92, .94, .97]) * snowk
    beachc = np.array([.84, .77, .58]) if key not in ('guney',) else np.array([.80, .56, .38])
    cl = {'ivar': .25, 'guney': .3}.get(key, 1)
    bk = (smooth01(1.4, .3, dl) * smooth01(.12, .04, hgt) * cl)[..., None] * land[..., None]
    if key == 'buz': bk *= .3
    col = col * (1 - bk) + beachc * bk
    wd = nd.gaussian_filter(D['wadi'].astype(np.float32), .9)[..., None]
    col = col * (1 - wd * .55) + np.array([.88, .79, .62]) * wd * .55
    rv = nd.gaussian_filter(D['river'].astype(np.float32), 1.5)[..., None]
    col = col * (1 - rv * .35) + np.array([.16, .27, .11]) * rv * .35
    under = ~land | lake
    seaf = np.array([.55, .52, .42]) if key != 'guney' else np.array([.6, .48, .36])
    col[under] = (seaf * (.8 + .2 * n1[under]))
    return np.clip(col, 0, 1)
def preview(key):
    D = dict(np.load(f'{CACHE}/{key}.npz')); col = albedo(key, D); hgt = D['hgt']
    gy, gx = np.gradient(hgt * 3, R); nrm = np.dstack([-gx, np.ones_like(gx), -gy]); nrm /= np.linalg.norm(nrm, axis=2, keepdims=True)
    L = np.array([-.6, .6, -.5]); L /= np.linalg.norm(L); sh = np.clip((nrm * L).sum(2), 0, 1)[..., None]
    img = col * (.35 + .8 * sh); img[(hgt < 0)] = img[(hgt < 0)] * .4 + np.array([.1, .3, .45]) * .6
    Image.fromarray((np.clip(img, 0, 1) ** (1 / 1.0) * 255).astype(np.uint8)).save(f'/workspace/map3d_work/wcache/prev_{key}.jpg', quality=85)

# ---------------------------------------------------------------- stage 3: settlements, ruins, camps, roads, plants -> export
import struct
from skimage.graph import MCP_Geometric
MJ = json.load(open('/workspace/Ulunavir-Timeline/assets/map3d/models.json'))['models']
MID = {n: i for i, n in enumerate(MJ.keys())}
VI = {'red': 0, 'blue': 1, 'yellow': 2, 'n': 3, 'a': 4, 'b': 5, 'c': 6, 'd': 7, 'e': 8, 'f': 9, 'g': 10, 'h': 11, 'i': 12}
OLDP = {p['id']: p for p in json.load(open('/workspace/Ulunavir-Timeline/assets/map/places.json'))['places']}
class Cont:
    def __init__(s, key):
        s.k = key; s.D = dict(np.load(f'{CACHE}/{key}.npz')); s.x0, s.z0 = CONT[key]['bb'][:2]; s.h = s.D['hgt']; s.Hh, s.Ww = s.h.shape
        gy, gx = np.gradient(s.h * 3, R); s.slope = np.hypot(gx, gy); s.claimed = np.zeros((s.Hh * 4, s.Ww * 4), bool)   # 0.125 km occupancy
    def ij(s, x, z): return int((z - s.z0) / R), int((x - s.x0) / R)
    def inside(s, x, z): i, j = s.ij(x, z); return 0 <= i < s.Hh and 0 <= j < s.Ww
    def H(s, x, z):
        fx = (x - s.x0) / R - .5; fz = (z - s.z0) / R - .5; ix = int(np.clip(fx, 0, s.Ww - 2)); iz = int(np.clip(fz, 0, s.Hh - 2)); tx = np.clip(fx - ix, 0, 1); tz = np.clip(fz - iz, 0, 1)
        a = s.h[iz, ix]; b = s.h[iz, ix + 1]; c = s.h[iz + 1, ix]; d = s.h[iz + 1, ix + 1]
        return float((a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz)
    def land(s, x, z):
        if not s.inside(x, z): return False
        i, j = s.ij(x, z); return bool(s.D['land'][i, j] and not s.D['lake'][i, j] and s.h[i, j] > .004)
    def sl(s, x, z): i, j = s.ij(x, z); return float(s.slope[min(max(i, 0), s.Hh - 1), min(max(j, 0), s.Ww - 1)])
    def dl(s, x, z): i, j = s.ij(x, z); return float(s.D['dl'][min(max(i, 0), s.Hh - 1), min(max(j, 0), s.Ww - 1)])
    def free(s, x, z, r):
        ci = int((z - s.z0) * 8); cj = int((x - s.x0) * 8); k = max(1, int(r * 8))
        a = s.claimed[max(ci - k, 0):ci + k + 1, max(cj - k, 0):cj + k + 1]; return not a.any()
    def claim(s, x, z, r):
        ci = int((z - s.z0) * 8); cj = int((x - s.x0) * 8); k = max(0, int(r * 8)); s.claimed[max(ci - k, 0):ci + k + 1, max(cj - k, 0):cj + k + 1] = True
INST = []; PLACES = []; ROADS = []; NODES = {}; CAMPS = []; AIRSHIPS = []; LIGHTS = []
def put(C, m, var, x, z, rot, sc, flags=0, pal=0, r=None, force=False):
    bb = MJ[m]['bb']; rad = r if r is not None else max(bb[3] - bb[0], bb[5] - bb[2]) * sc * .5
    if not force and (not C.land(x, z) or not C.free(x, z, rad * .8)): return False
    INST.append((MID[m], VI[var], pal, x, z, rot, sc, flags)); C.claim(x, z, rad * .8); return True
def scatter_bld(C, cx, cz, Rr, n, table, var_t, s=.2, seed=1, smax=.7, face=True, flags_fn=None):
    rr = np.random.default_rng(seed); placed = 0; tries = 0
    while placed < n and tries < n * 25:
        tries += 1; a = rr.random() * 6.283; d = Rr * math.sqrt(rr.random()) ** 1.2
        x = cx + math.cos(a) * d; z = cz + math.sin(a) * d
        if not C.land(x, z) or C.sl(x, z) > smax: continue
        m = table[rr.choice(len(table), p=[w for _, w in table] / np.sum([w for _, w in table]))][0] if isinstance(table[0], tuple) else table[rr.integers(len(table))]
        var = var_t[rr.integers(len(var_t))]
        rot = (-math.atan2(cz - z, cx - x) + math.pi / 2 + (rr.random() - .5) * .3) if face else rr.random() * 6.283
        sc = s * (.85 + rr.random() * .3)
        if put(C, m, var, x, z, rot, sc, flags_fn(m, rr) if flags_fn else 0): placed += 1
    return placed
def place(pid, name, kind, x, z, fac='none', tag=None, note=None, style=None, cont=None):
    o = dict(id=pid, name=name, kind=kind, fac=fac, x=round(x, 2), z=round(z, 2), cont=cont)
    if tag: o['tag'] = tag
    if note: o['note'] = note
    if style: o['style'] = style
    p0 = OLDP.get(pid)
    if p0:
        o['pid'] = pid; o['sub'] = p0.get('sub', ''); o['desc'] = p0.get('desc', [])[:2]; o['ph'] = p0.get('ph', [])[:6]; o['links'] = p0.get('links', [])[:8]; o['facts'] = p0.get('facts', [])[:4]
        o.setdefault('tag', p0.get('tag'))
    PLACES.append(o); return o
HOUSES_ELF = [('elf_house', 40), ('elf_hall', 12), ('elf_tower', 10), ('elf_shrine', 4), ('ph_hip', 6), ('ph_cottage', 6)]
HOUSES_HUM = [('ph_cottage', 30), ('ph_long', 14), ('ph_two', 12), ('ph_L', 10), ('ph_hip', 10), ('ph_barn', 6), ('ph_town', 8), ('home_A', 6)]
HOUSES_PIR = [('ph_cottage', 30), ('ph_long', 18), ('ph_barn', 8), ('home_B', 8), ('log_stack', 4), ('tent_small', 4)]
SMK = lambda m, rr: 1 if (m.startswith('ph_') and rr.random() < .25) else 0
def harbour(C, x, z, n=2, var='a', seed=0):
    """piers pointing out to sea from the nearest coast"""
    rr = np.random.default_rng(seed); best = None
    for a in np.linspace(0, 6.283, 48, endpoint=False):
        for d in np.arange(.2, 8, .25):
            px, pz = x + math.cos(a) * d, z + math.sin(a) * d
            if not C.land(px, pz):
                if best is None or d < best[0]: best = (d, a)
                break
    if not best: return
    d, a = best
    for k in range(n):
        o = (k - (n - 1) / 2) * .45; px = x + math.cos(a) * (d + .3) - math.sin(a) * o; pz = z + math.sin(a) * (d + .3) + math.cos(a) * o
        INST.append((MID['pier'], VI[var], 0, px, pz, -a, .35, 4)); C.claim(px, pz, .2)
    INST.append((MID['dock'], VI[var], 0, x + math.cos(a) * (d - .1), z + math.sin(a) * (d - .1), -a, .3, 4))
    return (x + math.cos(a) * (d + 1.6), z + math.sin(a) * (d + 1.6))
def wall_poly(C, pts, s=.24, tower_every=1.6, var='n', pal=1):
    seg = 2 * s; acc = 0
    for i in range(len(pts) - 1):
        (ax, az), (bx, bz) = pts[i], pts[i + 1]; L_ = math.hypot(bx - ax, bz - az); n = max(1, int(L_ / seg + .5)); rot = -math.atan2(bz - az, bx - ax)
        for k in range(n):
            t = (k + .5) / n; x = ax + (bx - ax) * t; z = az + (bz - az) * t; acc += L_ / n
            if not C.land(x, z): continue
            INST.append((MID['wall_straight'], VI[var], pal, x, z, rot, s * (L_ / n) / seg, 4)); C.claim(x, z, seg * .45)
            if acc >= tower_every: acc = 0; INST.append((MID['tower_A'], VI['blue'], pal, x, z, rot, s * 1.25, 4))
def camp(C, x, z, seed, kind='raider'):
    rr = np.random.default_rng(seed)
    if not C.land(x, z): return False
    put(C, 'campfire', 'n', x, z, 0, .25, 1, force=True)
    for k in range(int(3 + rr.integers(4))):
        a = rr.random() * 6.283; d = .25 + rr.random() * .35
        put(C, 'tent_big' if rr.random() < .45 else 'tent_small', 'n', x + math.cos(a) * d, z + math.sin(a) * d, -a + math.pi / 2, .32 + rr.random() * .08)
    for k in range(2): put(C, ['crate_A_big', 'barrel', 'log_stack'][rr.integers(3)], 'red', x + rr.normal() * .3, z + rr.normal() * .3, rr.random() * 6.283, .22)
    if kind in ('sailor', 'raider'):
        hb = harbour(C, x, z, 1, 'b', seed)
        put(C, 'canoe', 'n', x + rr.normal() * .2, z + rr.normal() * .2, rr.random() * 6.283, .5)
    CAMPS.append((x, z)); LIGHTS.append((round(x, 2), round(z, 2), 2)); return True
def coast_spots(C, n, mind, seed, dlr=(.4, 2.2), smax=.5, inland=False):
    rr = np.random.default_rng(seed); out = []; tries = 0
    D = C.D; cand = np.argwhere((D['dl'] > dlr[0]) & (D['dl'] < dlr[1]) & D['land'] & ~D['lake'] & (C.slope < smax))
    while len(out) < n and tries < n * 200 and len(cand):
        tries += 1; i, j = cand[rr.integers(len(cand))]; x = C.x0 + (j + .5) * R; z = C.z0 + (i + .5) * R
        if any(math.hypot(x - a, z - b) < mind for a, b in out) or not C.free(x, z, .6): continue
        out.append((x, z))
    return out
def town(C, pid, name, kind, x, z, Rr, n, table, var_t, s=.2, seed=0, fac='none', tag=None, note=None, piers=0, pier_var='a', node=True, cont=None, lights=1):
    q = place(pid, name, kind, x, z, fac, tag, note, cont=cont or C.k)
    k = scatter_bld(C, x, z, Rr, n, table, var_t, s, seed, flags_fn=SMK)
    if piers: harbour(C, x, z, piers, pier_var, seed)
    if node: NODES.setdefault(C.k, []).append((x, z, kind))
    if lights: LIGHTS.append((round(x, 2), round(z, 2), {'city': 6, 'town': 3, 'village': 2}.get(kind, 2) if kind != 'ruin' else 0))
    return q
def unnamed(C, kind, x, z, Rr, n, table, var_t, seed, piers=0, pier_var='a', s=.2):
    scatter_bld(C, x, z, Rr, n, table, var_t, s, seed, flags_fn=SMK)
    if piers: harbour(C, x, z, piers, pier_var, seed)
    NODES.setdefault(C.k, []).append((x, z, kind)); LIGHTS.append((round(x, 2), round(z, 2), {'city': 6, 'town': 3}.get(kind, 2)))
def ruins(C, x, z, Rr, n, seed, big=None, s=.3):
    tab = [('ruin_house', 40), ('ruin_block', 14), ('ruin_col', 14), ('ruin_col2', 8), ('ruin_obelisk', 3), ('rk_large_c', 4), ('ph_stone', 4)]
    scatter_bld(C, x, z, Rr, n, tab, ['i'], s, seed, face=False)
    for m, dx, dz, sc in (big or []): put(C, m, 'i', x + dx, z + dz, (seed % 7) * .4, sc, 4, force=True)

def content():
    global CS
    CS = {k: Cont(k) for k in CONT}
    # ---------- Elf kıtası
    E = CS['elf']
    q = town(E, 'mital-alari', 'Mital Alari', 'city', 1508, 292, 4.6, 460, HOUSES_ELF + [('ph_two', 14), ('ph_town', 10), ('ph_L', 8)], ['g', 'h', 'g', 'a', 'b'], .22, 11, 'elf', 'Mital Alari',
             'Elflerin eski kıyı şehri; Balahnur tahliyesinden sonra insanlar ve elfler birlikte yaşıyor. Şehri Gideon, Efa Li Nelrim ve Thorimen El Fahrin birlikte yönetiyor.', piers=6, pier_var='c')
    for m, dx, dz, sc in (('elf_spire', 0, 0, .75), ('elf_spire', .9, .5, .6), ('elf_spire', -.8, .6, .62), ('castle', .1, -1.1, .55), ('elf_hall', 1.4, -.6, .5), ('elf_tower', -1.5, -.4, .55)):
        put(E, m, 'h' if m != 'castle' else 'blue', 1508 + dx, 292 + dz, .3, sc, 4, pal=1, force=True)
    for k in range(5): AIRSHIPS.append(dict(cx=1508, cz=292, r=6 + k * 2.2, y=2.2 + k * .5, sp=.05 + .02 * k, ph=k * 1.3, s=.28 + .06 * (k % 2)))
    AIRSHIPS.append(dict(cx=1508, cz=292, r=28, y=3.5, sp=.012, ph=2.0, s=.36))
    # unnamed elven cities / towns / villages (positions read from the reference map)
    unnamed(E, 'city', 1630, 364, 5.5, 300, HOUSES_ELF, ['g', 'h'], 21)
    ring = [(1630 + math.cos(a) * 6.4, 364 + math.sin(a) * 5.2) for a in np.linspace(0, 6.283, 40)]
    wall_poly(E, ring, .2, 1.4, pal=1)
    for m, dx, dz, sc in (('elf_spire', 0, 0, .8), ('elf_hall', .8, .6, .55), ('elf_hall', -.8, -.5, .55), ('elf_spire', 1.6, -.8, .5)): put(E, m, 'g', 1630 + dx, 364 + dz, 0, sc, 4, force=True)
    for (x, z, n, k) in ((1655, 232, 120, 'town'), (1662, 500, 140, 'town'), (1620, 460, 90, 'town'), (1520, 428, 70, 'village'), (1555, 560, 40, 'village'), (1590, 410, 40, 'village'),
                         (1500, 360, 50, 'village'), (1580, 520, 45, 'village'), (1640, 300, 40, 'village'), (1560, 245, 45, 'village'), (1515, 480, 35, 'village'), (1605, 590, 30, 'village')):
        unnamed(E, k, x, z, 2.2 if k == 'village' else 3.6, n, HOUSES_ELF, ['g', 'h'], int(x + z), piers=1 if E.dl(x, z) < 6 else 0, pier_var='c')
    for (x, z) in ((1637, 195), (1516, 478), (1677, 411), (1645, 550), (1480, 268), (1478, 330)): put(E, 'elf_tower', 'g', x, z, 0, .45, 4)
    put(E, 'windmill', 'blue', 1559, 460, 0, .3, 0)
    # Boraldmir'in Surları: green walls along the east coast facing the blighted islands
    place('boraldmirin-k', "Boraldmir'in Surları", 'fortline', 1694, 270, 'elf', "Boraldmir'in Surları", cont='elf')
    place('boraldmirin-g', "Boraldmir'in Surları", 'fortline', 1697, 525, 'elf', "Boraldmir'in Surları", cont='elf')
    wall_poly(E, [(1693, 198), (1697, 225), (1696, 255), (1694, 290), (1690, 320), (1688, 346)], .3, 1.3, pal=1)
    wall_poly(E, [(1696, 486), (1699, 505), (1700, 530), (1698, 552), (1696, 568)], .3, 1.3, pal=1)
    # blight-island elven spire outposts
    for i, (x, z) in enumerate(((1780, 93), (1809, 89), (1870, 118), (1863, 211), (1881, 253), (1830, 303), (1902, 311), (1888, 368), (1877, 404), (1845, 436), (1748, 486), (1716, 543),
                                (1830, 507), (1859, 514), (1866, 568), (1791, 575), (1906, 578))):
        best = None
        for d in np.arange(0, 6, .5):
            for a in np.linspace(0, 6.283, 12, endpoint=False):
                if E.land(x + math.cos(a) * d, z + math.sin(a) * d): best = (x + math.cos(a) * d, z + math.sin(a) * d); break
            if best: break
        if not best: continue
        x, z = best
        for m, dx, dz, sc in (('elf_spire', 0, 0, .55), ('elf_tower', .5, .3, .45), ('elf_tower', -.45, .35, .4), ('elf_hall', .1, -.55, .4), ('elf_spire', -.3, -.4, .42)):
            put(E, m, 'g', x + dx, z + dz, 0, sc, 4, force=True)
        LIGHTS.append((round(x, 2), round(z, 2), 2))
    # ---------- Güney Toprakları (ruins + camps only)
    G = CS['guney']
    G_ = lambda pid, name, x, z, n, Rr, big, note=None, style=None: (place(pid, name, 'city' if n > 60 else 'ruin', x, z, 'none', None, note, style, 'guney'), ruins(G, x, z, Rr, n, int(x * 3 + z), big), NODES.setdefault('guney', []).append((x, z, 'ruin')))
    G_('kem-afaki', 'Kem Afaki', 462, 1777, 12, 1.2, [('ruin_tower', 0, 0, .7)], 'Kayalık bir adacıkta yükselen kadim kule.')
    G_('ak-budun', 'Ak Budun', 520, 1890, 30, 2.0, [('ruin_tower', 0, 0, 1.0), ('ruin_obelisk', 1.0, .4, .8)], 'Kızıl kayalıkların üstünde ak bir kule: budunlardan biri.')
    G_('kara-budun', 'Kara Budun', 690, 1843, 25, 1.6, [('arch_gate', 0, 0, .6), ('ruin_col2', .9, .3, .5), ('ruin_col2', -.9, .3, .5)], 'Dağın içine açılan kara buzlu mağara-şehir.')
    G_('kizil-budun', 'Kızıl Budun', 742, 1910, 260, 5.0, [('pyramid_st', 0, 0, .9), ('temple_gr', 1.6, -.8, .7), ('ruin_tower', -2.2, 1.0, .6), ('ruin_tower', 2.4, 1.6, .6)], 'Kadim sarayıyla kızıl kumlara gömülmüş büyük şehir kalıntısı.')
    G_('gok-budun', 'Gök Budun', 885, 1938, 180, 4.0, [('ruin_tower', 0, 0, .8), ('ruin_obelisk', 1.2, -.6, 1.0), ('temple_gr', -1.5, .9, .55)], 'Kızıl kumların ortasında kadim, yıkık bir şehir.')
    G_('sibbir-tiggir', 'Sibbir ve Tiggir', 845, 1857, 20, 1.4, [('pyramid_st', 0, 0, 1.4)], 'Basamaklı tapınak; Ivar’ın kuvvetleri buradan geçti.')
    G_('rud-i-dirahsan', 'Rud-i Dirahsan', 800, 1884, 18, 1.5, [('ruin_obelisk', 0, 0, 1.1), ('dock', .8, .3, .3)], 'Işıltılı nehir boyunca kadim iskele ve dikilitaşlar.')
    G_('ilgen', 'İlgen Tapınağı', 905, 1775, 10, 1.0, [('temple_gr', 0, 0, 1.1)], 'Kızıl çöl düzlüğünde sütunlu tapınak.')
    G_('gaytul-hak', 'Gayt’ül Hak', 840, 1768, 16, 1.2, [('arch_gate', 0, 0, 1.2), ('ruin_obelisk', 1.6, .3, .8)], 'Dev bekçi heykelleriyle kadim kapı.')
    place('ulugal-tamga', 'Ulug’al Tamga', 'landmark', 952, 1932, 'none', None, 'Kadim Kızıl’ın pençesiyle açıldığı söylenen volkanik yarık.', 'volcano', 'guney')
    place('guney', 'Güney Toprakları', 'region', 720, 1880, 'none', None, cont='guney')
    for i, (x, z) in enumerate(coast_spots(G, 16, 28, 5)): camp(G, x, z, 100 + i, ['raider', 'sailor', 'explorer'][i % 3])
    for i, (x, z) in enumerate(coast_spots(G, 4, 40, 6, dlr=(8, 60))): camp(G, x, z, 200 + i, 'explorer')
    # ---------- Ivar'ın Adaları: pirate + sailor coast villages
    I = CS['ivar']
    place('ivar', "Ivar'ın Adaları", 'islands', 650, 1170, 'none', None, cont='ivar')
    unnamed(I, 'town', 735, 1017, 2.6, 70, HOUSES_PIR, ['a', 'b', 'd'], 5, piers=3, pier_var='b')
    for i, (x, z) in enumerate(coast_spots(I, 16, 22, 7, dlr=(.4, 1.6))):
        unnamed(I, 'village', x, z, 1.4, 18 + (i * 7) % 16, HOUSES_PIR, ['a', 'b', 'c', 'd'], 300 + i, piers=2, pier_var='b')
        if i % 4 == 0: put(I, 'watch_big', 'b', x + .8, z + .6, 0, .4, 4)
    # ---------- Bilinmeyen Kıta (no names)
    U_ = CS['unk']
    for (x, z, k, n) in ((1755, 1603, 'town', 80), (1746, 1620, 'village', 30), (1850, 1571, 'village', 25), (1733, 1705, 'village', 30), (1700, 1721, 'village', 25), (1678, 1734, 'town', 70),
                         (1856, 1746, 'village', 28), (1960, 1697, 'village', 25), (1672, 1823, 'village', 35), (1593, 1743, 'village', 15), (1908, 1651, 'village', 12), (1871, 1804, 'village', 15),
                         (1899, 1856, 'village', 15), (1890, 1470, 'village', 20), (1790, 1490, 'village', 25)):
        unnamed(U_, k, x, z, 2.0 if k == 'village' else 3.0, n, HOUSES_HUM, ['b', 'c', 'a'], int(x * 7 + z), piers=2 if U_.dl(x, z) < 4 else 0, pier_var='b')
    for (x, z) in ((1890, 1470), (1593, 1743)): put(U_, 'lighthouse', 'b', x + .9, z, 0, .45, 4)
    for i, (x, z) in enumerate(((1994, 1590), (1997, 1608), (2027, 1620), (1984, 1627), (1820, 1655), (1790, 1690), (2040, 1580))): camp(U_, x, z, 500 + i, 'explorer')
    for i, (x, z) in enumerate(coast_spots(U_, 8, 30, 9, dlr=(.4, 1.5))):
        if x > 1930 and z > 1690: unnamed(U_, 'village', x, z, 1.2, 12, [('ph_hip', 10), ('ph_cottage', 10), ('tent_small', 4)], ['b', 'c'], 600 + i, piers=1, pier_var='b')
        else: camp(U_, x, z, 700 + i, 'sailor')
    # ---------- plants & rocks
    rr = np.random.default_rng(42)
    for k, C in CS.items():
        B = C.D['B']; cand = np.argwhere(C.D['land'] & ~C.D['lake'])
        sel = cand[rr.random(len(cand)) < .35]
        for i, j in sel:
            b = B[i, j]; x = C.x0 + (j + rr.random()) * R; z = C.z0 + (i + rr.random()) * R; s_ = C.slope[i, j]
            if b in (5, 6) and rr.random() < .045 and s_ < .5: put(C, 'cactus_t' if rr.random() < .5 else 'cactus_s', 'n', x, z, rr.random() * 6.283, .35 + rr.random() * .3)
            elif s_ > .7 and rr.random() < .06: put(C, ['rk_tall_b', 'rk_tall_e', 'rk_large_c', 'rk_large_e', 'st_large_d'][rr.integers(5)], 'n', x, z, rr.random() * 6.283, .6 + rr.random() * .9, r=.2)
            elif b in (4, 10) and rr.random() < .02: put(C, ['rk_large_c', 'st_tall_d', 'rk_tall_h'][rr.integers(3)], 'n', x, z, rr.random() * 6.283, .5 + rr.random() * .6, r=.2)
    log('content', len(INST), 'places', len(PLACES), 'camps', len(CAMPS))
def roads():
    for k, C in CS.items():
        nd_ = NODES.get(k, [])
        if len(nd_) < 2: continue
        cost = 1 + 40 * np.minimum(C.slope, 3) ** 2
        cost = np.where(C.D['land'] & ~C.D['lake'] & (C.h > .004), cost, 1e6).astype(np.float64)
        P = np.array([[x, z] for x, z, _ in nd_]); n = len(P)
        Dm = np.hypot(P[:, None, 0] - P[None, :, 0], P[:, None, 1] - P[None, :, 1])
        # MST + 2 nearest neighbours under 70 km
        inT = {0}; E = set()
        while len(inT) < n:
            best = None
            for a in inT:
                for b in range(n):
                    if b not in inT and (best is None or Dm[a, b] < best[0]): best = (Dm[a, b], a, b)
            E.add(tuple(sorted(best[1:]))); inT.add(best[2])
        for a in range(n):
            for b in np.argsort(Dm[a])[1:3]:
                if Dm[a, b] < 70: E.add(tuple(sorted((a, int(b)))))
        mcp = None
        for a, b in E:
            if Dm[a, b] > 160: continue
            ia = C.ij(*P[a]); ib = C.ij(*P[b])
            if not (0 <= ia[0] < C.Hh and 0 <= ia[1] < C.Ww and 0 <= ib[0] < C.Hh and 0 <= ib[1] < C.Ww): continue
            m = MCP_Geometric(cost); cum, _ = m.find_costs([ia], [ib])
            if cum[ib] >= 1e6: continue
            path = np.array(m.traceback(ib))[::3]
            pts = np.c_[C.x0 + (path[:, 1] + .5) * R, C.z0 + (path[:, 0] + .5) * R]
            if len(pts) < 2: continue
            pts = np.vstack([P[a], pts[1:-1], P[b]]) if len(pts) > 2 else np.vstack([P[a], P[b]])
            # smooth
            for _ in range(2): pts[1:-1] = (pts[:-2] + 2 * pts[1:-1] + pts[2:]) / 4
            pts = switchback(C, pts)
            big = nd_[a][2] in ('city', 'town') and nd_[b][2] in ('city', 'town')
            ROADS.append({'t': 'road' if big else 'path', 'p': [[round(float(x), 2), round(float(z), 2)] for x, z in pts]})
    log('roads', len(ROADS))
def switchback(C, P, g0=.11, wmax=.42):
    out = [P[0]]; zz = 1
    for i in range(1, len(P)):
        a_, b_ = P[i - 1], P[i]; l = float(np.hypot(*(b_ - a_)))
        if l < 1e-3: continue
        dh = abs(C.H(*b_) - C.H(*a_)) * 3
        if dh / l <= g0: out.append(b_); continue
        m = max(2, int(math.ceil(l / .13))); need = dh / g0; w = min(wmax, math.sqrt(max((need / m) ** 2 - (l / m) ** 2, 0)))
        ux, uz = (b_ - a_) / l; px, pz = -uz, ux
        for j in range(1, m): zz = -zz; t = j / m; out.append(np.array([a_[0] + (b_[0] - a_[0]) * t + px * w * .5 * zz, a_[1] + (b_[1] - a_[1]) * t + pz * w * .5 * zz]))
        out.append(b_)
    return np.array(out)

HMIN, HMAX = -2.5, 6.0
DENS = {0: .03, 1: .22, 2: .24, 3: 0, 4: .006, 5: .001, 6: .0005, 7: .05, 8: .05, 9: .28, 10: 0, 11: .025, 12: .16}
WX0, WZ0, WN = -72.0, -92.0, 2304
def export():
    conts = []; tot = 0
    W1 = np.zeros((WN, WN), np.float32); T1 = np.zeros((WN, WN), np.uint8); L1 = np.zeros((WN, WN), bool)
    for k, C in CS.items():
        D = C.D; h = D['hgt']; Hh, Ww = h.shape
        q = np.clip((h - HMIN) / (HMAX - HMIN), 0, 1) * 65535; q = q.astype(np.uint32)
        Image.fromarray(np.dstack([(q >> 8).astype(np.uint8), (q & 255).astype(np.uint8), (D['B'] * 20).astype(np.uint8)])).save(f'{OUT}/{k}_h.png', optimize=True)
        col = albedo(k, D); Image.fromarray((col * 255).astype(np.uint8)).save(f'{OUT}/{k}_c.webp', quality=86, method=6)
        dens = np.vectorize(DENS.get)(D['B']).astype(np.float32)
        if k == 'buz': dens = np.where(D['B'] == 2, .14, dens)
        dens *= (1 - smooth01(.9, 1.5, C.slope)) * (D['land'] & ~D['lake']) * smooth01(.2, 1.0, D['dl'])
        occ = C.claimed.reshape(Hh, 4, Ww, 4).any((1, 3)); occ = nd.binary_dilation(occ, iterations=2); dens[occ] *= .05
        dens *= .7 + .6 * NZ.fbm(np.arange(Ww)[None, :] * R + C.x0, np.arange(Hh)[:, None] * R + C.z0, 5, 3)
        tot += float(dens.sum() * 24)
        cls = D['B'].copy()
        Image.fromarray(np.dstack([np.clip(dens * 255, 0, 255).astype(np.uint8), (cls * 20).astype(np.uint8), np.zeros_like(cls)])).save(f'{OUT}/{k}_v.png', optimize=True)
        conts.append(dict(k=k, name=CONT[k]['name'], x0=C.x0, z0=C.z0, W=Ww, H=Hh, R=R))
        # world water map (1 km)
        x0, z0 = C.x0, C.z0
        sub_land = D['land'] & ~D['lake']; lake = D['lake']
        for arr, val in ((sub_land, None),):
            pass
        h2 = Hh // 2 * 2; w2 = Ww // 2 * 2
        ld = sub_land[:h2, :w2].reshape(h2 // 2, 2, w2 // 2, 2).mean((1, 3)) > .5
        lk = lake[:h2, :w2].reshape(h2 // 2, 2, w2 // 2, 2).mean((1, 3)) > .5
        oi = int(round(z0 - WZ0)); oj = int(round(x0 - WX0))
        L1[oi:oi + ld.shape[0], oj:oj + ld.shape[1]] |= ld; T1[oi:oi + lk.shape[0], oj:oj + lk.shape[1]][lk] = 1
    dwk = nd.distance_transform_edt(~L1).astype(np.float32)
    Image.fromarray(np.dstack([(np.sqrt(np.clip(dwk / 40, 0, 1)) * 255).astype(np.uint8), (T1 * 64).astype(np.uint8), (L1 * 255).astype(np.uint8)])).save(f'{OUT}/extw.png', optimize=True)
    buf = bytearray()
    for (m, v, p, x, z, r, s, f) in INST: buf += struct.pack('<BBBBffee', m, v, p, f, x, z, r, s)
    open(f'{OUT}/ext_bld.bin', 'wb').write(bytes(buf))
    LAB = [dict(name='HORAGHFUS', x=500, z=380), dict(name='ELF KITASI', x=1600, z=380), dict(name='BUZ ADALARI', x=1180, z=60), dict(name="IVAR'IN ADALARI", x=650, z=1170),
           dict(name='GÜNEY TOPRAKLARI', x=730, z=1870), dict(name='BİLİNMEYEN KITA', x=1860, z=1640)]
    json.dump(dict(v=1, hmin=HMIN, hmax=HMAX, world=[WX0, WZ0, WN], conts=conts, places=PLACES, roads=ROADS, airships=AIRSHIPS, lights=LIGHTS, labels=LAB, buildings=len(INST)),
              open(f'{OUT}/world.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    log('export: buildings', len(INST), 'est trees', int(tot))
if __name__ == '__main__':
    SRC = Image.open('/workspace/map3d_src2/3D_Map/CompleteMap_Test.png')
    if sys.argv[1:2] == ['export']: content(); roads(); export()
    else:
        for k in (sys.argv[1:] or CONT): bake(k)
