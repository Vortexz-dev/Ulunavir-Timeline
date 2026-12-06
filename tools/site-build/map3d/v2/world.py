"""v4 Phase B - other continents bake (Elf kıtası + buz adaları, Ivar'ın Adaları, Güney Toprakları, Bilinmeyen Kıta).
Reference = CompleteMap_Test.png (only used for land shape + rough biome hints; terrain/colours are generated).
World km: x=(X-472)*KMPP, z=(Y-608)*KMPP (CompleteMap px), Horaghfus = 0..1024 x 0..768.
Stage 1 (terrain): per continent heights (0.5 km), biomes, streams; cached npz in /workspace/map3d_work/wcache."""
import json, os, math, sys, time, re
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
 # v4b (Phoenix): Ivar half size + slightly west; Güney slightly east; Unknown very slightly east + a little north.
 # 'src' = authoring box on CompleteMap (all hand-placed coords below are in this frame), 'bb' = final world box
 'ivar':  dict(name="Ivar'ın Adaları", src=(388, 944, 932, 1398), bb=(509, 1057.5, 781, 1284.5)),
 'guney': dict(name='Güney Toprakları', src=(398, 1712, 1058, 2022), bb=(413, 1712, 1073, 2022)),
 'unk':   dict(name='Bilinmeyen Kıta', src=(1552, 1402, 2186, 1886), bb=(1560, 1382, 2194, 1866)),
}
def SRCB(k): return CONT[k].get('src', CONT[k]['bb'])
def SCL(k): s_ = SRCB(k); return (CONT[k]['bb'][2] - CONT[k]['bb'][0]) / (s_[2] - s_[0])
def T(k, x, z):
    s_, b = SRCB(k), CONT[k]['bb']; f = SCL(k); return (b[0] + (x - s_[0]) * f, b[1] + (z - s_[1]) * f)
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
def ridgedmf(x, z, sc, o=5, nz=None):      # v4c: ridged multifractal (same family as Horaghfus terrain.py)
    nz = nz or NZ; s_ = np.zeros_like(x); w = np.ones_like(x); a = 1; t = 0
    for i in range(o):
        n = nz.at(x + 11.7 * i, z + 53.9 * i, sc / 2.05 ** i) * 2 - 1; r = (1 - np.abs(n)) ** 2; r *= w; w = np.clip(r * 1.6, 0, 1); s_ += a * r; t += a; a *= .52
    return s_ / t
def ridgedR(x, z, sc, o=5, nz=None):     # D2: ridged multifractal with a rotated domain per octave (value-noise lattice no longer shows as axis-aligned creases)
    nz = nz or NZ; s_ = np.zeros_like(x); w = np.ones_like(x); a = 1; t = 0
    for i in range(o):
        an = .61 + i * 1.13; c_, s2 = math.cos(an), math.sin(an); xr = x * c_ - z * s2; zr = x * s2 + z * c_
        q = sc / 2.05 ** i; wx = (nz.at(xr * .7 + 5.3 * i, zr * .7, q * 1.3) - .5) * q * .6; wz = (nz.at(xr * .7, zr * .7 - 7.1 * i, q * 1.3) - .5) * q * .6
        n = nz.at(xr + wx + 11.7 * i, zr + wz + 53.9 * i, q) * 2 - 1; r = (1 - np.abs(n)) ** 2; r *= w; w = np.clip(r * 1.6, 0, 1); s_ += a * r; t += a; a *= .52
    return s_ / t
def segd(px, pz, ax, az, bx, bz):
    vx, vz = bx - ax, bz - az; t = np.clip(((px - ax) * vx + (pz - az) * vz) / (vx * vx + vz * vz), 0, 1); return np.hypot(px - ax - t * vx, pz - az - t * vz)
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
    C = CONT[key]; bb = SRCB(key); x0, z0, x1, z1 = bb; RA = R / SCL(key)    # bake in the authoring frame, RA km per cell there
    A = crop(bb, RA); H, W = A.shape[:2]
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
        yy_, xx_ = np.mgrid[0:H, 0:W]; ed = np.minimum(np.minimum(yy_, H - 1 - yy_), np.minimum(xx_, W - 1 - xx_)) * RA
        land &= ed > 3 + NZ.fbm(x0 + xx_ * RA, z0 + yy_ * RA, 12, 3) * 22
    lab, n = nd.label(land); sz = np.bincount(lab.ravel()); keep = sz >= 6; keep[0] = False; land = keep[lab]
    land = nd.binary_closing(land, iterations=1)
    lake = (lakef > .45) & nd.binary_erosion(land | (lakef > .45), iterations=2)
    if key in ('buz', 'elf'): lake &= False
    if key == 'elf':
        yy_, xx_ = np.mgrid[0:H, 0:W]; ex_ = x0 + (xx_ + .5) * R; ez_ = z0 + (yy_ + .5) * R
        lake |= np.hypot(ex_ - 1598, ez_ - 514) < 3.2
        land |= (((ex_ - 1497.2) / 3.8) ** 2 + ((ez_ - 282.6) / 2.9) ** 2 + (NZ.fbm(ex_, ez_, 2.5, 3) - .5) * .6) < 1      # E5: Mital Alari NW waterfront
        land &= np.hypot(ex_ - 1738, ez_ - 392) > 42          # the whirlpool is open sea
        lake &= land
    DRIED = np.zeros((H, W), bool)
    if key == 'guney':      # v4c (Phoenix): NE sea inlet open to the north sea through Gayt'ül Hak; the old river west of it is a dried bed; Kem Afaki = tiny islet
        yy_, xx_ = np.mgrid[0:H, 0:W].astype(np.float32); ex_ = x0 + (xx_ + .5) * RA; ez_ = z0 + (yy_ + .5) * RA
        inlet = lake & (ex_ > 792)
        chan = segd(ex_, ez_, 842, 1782, 842, 1736) < 1.25 + 2.2 * smooth01(1762, 1784, ez_) + (NZ.at(ex_, ez_, 2) - .5) * .5
        land &= ~(inlet | chan); lake &= ~inlet
        DRIED = lake & (ex_ <= 792); lake &= ~DRIED; land |= DRIED
        # C3 (Phoenix): the lagoon drains to the ocean through a broad channel (NW of the lagoon); Gayt'ül Hak spans its mouth
        outl = segd(ex_, ez_, 834, 1768, 870, 1794) < 2.4 + (NZ.at(ex_, ez_, 2.5) - .5) * .8
        land &= ~outl; land &= ~((ex_ > 833) & (ex_ < 841.5) & (ez_ > 1750) & (ez_ < 1777))
        dk = np.hypot(ex_ - 500, ez_ - 1822) + (NZ2.at(ex_, ez_, 1.2) - .5) * 1.2
        land &= ~((ex_ < 505) & (ez_ < 1846) & (dk > 2.6)); land |= dk < 2.2
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); WX0 = x0 + (xx + .5) * RA; WZ0 = z0 + (yy + .5) * RA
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
        east = WX0 > 1702 + (NZ.at(WX0, WZ0, 25) - .5) * 10; B[east & (B != 3)] = 7      # C3: everything east of Boraldmir'in Surları is blighted
    elif key == 'buz':
        B[:] = 3; B[(forest > .2) | ((WX > 1230) & (WZ > 60) & (snow < .6))] = 2      # C3k: no painted rock blobs; rock comes from slope
    elif key == 'ivar':
        B[:] = 0; B[forest > .28] = 2; B[(forest > .28) & (NZ.at(WX, WZ, 9) > .55)] = 1
        # A9: Caribbean — sandy beaches, palms behind beach, thinner coastal forest
        beach = land & (dl < 1.8 + NZ.at(WX, WZ, 3) * .8) & (dw < 2.5)
        B[beach] = 5
        palmband = land & (dl > 1.2) & (dl < 4.5) & ~beach
        B[palmband] = 8
        B[land & (dl < 6) & (B == 2)] = 0   # clear some near-shore forest
    elif key == 'guney':
        B[:] = 6; B[NZ.fbm(WX0, WZ0, 14, 3) > .55] = 5                                          # A4: majority desert
        # far-north thin savanna strip only (mixed sand/green), not lush forest
        nstrip = (WZ0 < 1755 + (NZ2.at(WX0, WZ0, 18) - .5) * 12) & (WZ0 > 1718) & land
        B[nstrip & (NZ.fbm(WX0, WZ0, 9, 3) > .48)] = 11
        B[nstrip & (NZ.fbm(WX0, WZ0, 9, 3) > .72)] = 8
        din = nd.distance_transform_edt(~(~land & (WX0 > 780) & (WX0 < 960) & (WZ0 > 1745) & (WZ0 < 1900))) * R + (NZ.fbm(WX0, WZ0, 8, 3) - .5) * 8
        north_of = WZ0 < 1835 + (NZ2.at(WX0, WZ0, 20) - .5) * 30
        B[(din < 10) & north_of & (WX0 > 790) & (NZ3.at(WX0, WZ0, 4) > .55)] = 11               # A4: much less green around inlet
        B[(din < 5) & ~north_of & (WX0 > 800)] = 11
        kz = np.exp(-(((WX0 - 815) / 60) ** 2 + ((WZ0 - 1905) / 42) ** 2))
        B[(kz > .45) & (NZ3.fbm(WX0, WZ0 - 17, 5, 3) > .7)] = 4                                 # sparse rock only
        B[DRIED] = 5
        TAMGA = ((WX0 - 952) / 27) ** 2 + ((WZ0 - 1930) / 18) ** 2
        mtn = mtn * 0
    elif key == 'unk':
        desert = (sand > .35) & (forest < .25)
        B[:] = 0; B[forest > .25] = 1
        B[desert] = 5
        north = WZ < 1525; B[north & (forest > .2)] = 12
        trop = (WX > 1930) & (WZ > 1690); B[trop] = np.where(forest[trop] > .2, 9, 8)
        sav = (WX > 1955) & (WZ < 1690) & (WZ > 1540); B[sav & (B == 5)] = 11; B[sav & (B == 1)] = 11
        volc = (np.hypot(WX0 - 2006, WZ0 - 1712) < 7 + (NZ.at(WX0, WZ0, 3) - .5) * 3) | (np.hypot(WX0 - 2052, WZ0 - 1738) < 5.5 + (NZ.at(WX0, WZ0, 3) - .5) * 3); B[volc & land] = 10
        crater = (np.hypot(WX0 - 2006, WZ0 - 1712) < 1.3) | (np.hypot(WX0 - 2052, WZ0 - 1738) < 1.0); B[crater] = 14
        mtn *= (1 - north * .7)
        # C3 (reference): central desert between mountains, ringed by orange ranges
        dlab, dn_ = nd.label(desert & land); 
        if dn_:
            szs = np.bincount(dlab.ravel()); szs[0] = 0; core = dlab == np.argmax(szs)
            dout = nd.distance_transform_edt(~core) * RA; din_ = nd.distance_transform_edt(core) * RA
            ring = (np.exp(-((dout - 5) / 4.5) ** 2) * smooth01(0, 1.5, dout) + .55 * np.exp(-((din_ - 2) / 2.5) ** 2) * (din_ > 0)) * (.45 + .75 * NZ2.fbm(WX0, WZ0, 22, 3)) * land
            ring *= (1 - north)
            mtn = np.maximum(mtn, smooth01(.25, .75, ring) * .95); B[(ring > .45) & land & ~volc] = 6
            UNKRING = (ring > .45) & land & ~volc
    if key != 'buz': B[mtn > .5] = np.where(B[mtn > .5] == 3, 3, 4)
    if key == 'unk' and 'UNKRING' in dir(): B[UNKRING] = 6
    Bs = nd.median_filter(B, 5)
    if key == 'unk': Bs[B == 14] = 14; Bs[(B == 10) & (Bs != 14)] = 10
    # B13: softer coastal rise (Horaghfus-like); keep Ivar cliffs as-is
    cliff = {'ivar': 1, 'guney': .35, 'elf': .4, 'buz': .3, 'unk': .2}[key]
    hgt = .02 + .22 * (1 - np.exp(-dl / 18)) + cliff * .09 * smooth01(0, 2.2, dl)
    WX, WZ = WX0, WZ0
    # B13: Horaghfus approach — wide foothills, then rising ridges, peak, descent; erosion-ready
    # gentler rolling base (not flat sheets, not spike cones)
    hamp = .4 + .75 * NZ2.fbm(WX + 300, WZ, 90, 2)
    hills = NZ.fbm(WX, WZ, 32, 5) - .42; hgt += np.maximum(hills, -.15) * .32 * hamp * smooth01(0, 8, dl)
    hgt += (NZ3.fbm(WX, WZ, 8, 3) - .5) * .07 * smooth01(0, 4, dl)
    # domain-warped ridged ranges at 3 scales (softer exponents than before)
    mwx = WX + 10 * (NZ.fbm(WX, WZ, 48, 3) - .5); mwz = WZ + 10 * (NZ2.fbm(WX + 90, WZ, 48, 3) - .5)
    RG = ridgedmf(mwx, mwz, 52, 7); RG2 = ridgedmf(mwx + 300, mwz, 22, 5, NZ2); RG3 = ridgedmf(mwx + 77, mwz - 40, 9, 4, NZ3)
    # broad envelope from painted mountains (wide foothills via large blur)
    E_core = nd.gaussian_filter(mtn, 2.5)
    E_foot = nd.gaussian_filter(mtn, 14.0)   # wide foothill skirt
    pE = np.percentile(E_core[mtn > .5], 55) if (mtn > .5).any() else 1.0
    E = np.clip(E_core / max(pE, 1e-3), 0, 1); E = E * E * (3 - 2 * E)
    Foot = np.clip(E_foot / max(float(E_foot.max()), 1e-3), 0, 1)
    # per-range amplitude variation
    rl, rn = nd.label(nd.gaussian_filter(mtn, 5) > .08)
    amp = .75 + .55 * np.random.default_rng(hash(key) & 0xffffffff).random(rn + 1)
    A = nd.gaussian_filter(amp[rl] * (rl > 0), 7) + .15
    A *= .65 + .55 * NZ3.fbm(WX, WZ, 80, 3)
    # keep Ivar milder; raise elf/unk/guney toward Horaghfus massifs but spread wider
    KM = {'unk': .95, 'guney': .85, 'buz': 1.05, 'elf': .9, 'ivar': .55}[key]
    mt = np.maximum(E, Foot * .55)
    # peak profile: soft ridged mix (less **1.4 spike); foothills dominate the skirt
    ridgemix = .18 + .72 * RG ** 1.15 + .42 * RG2 ** 1.1 + .14 * RG3
    mount = A * 1.85 * KM * E ** 1.05 * ridgemix
    foot = A * .7 * KM * Foot * (.3 + .7 * RG ** 1.05) * (1 - E * .35)
    if key == 'buz': mount *= 0; foot *= 0   # glacial chains below
    if key == 'ivar': mount *= .55; foot *= .7   # B13 skips Ivar remount; keep mild
    hgt += (mount + foot) * smooth01(0, 7, dl)
    # inland highlands (skip guney — has its own A5 central ranges; skip ivar for B)
    Env2 = smooth01(.44, .7, NZ2.fbm(WX + 77, WZ - 33, 120, 3)) * (smooth01(1, 10, dl) if key == 'ivar' else smooth01(5, 35, dl)) * {'elf': .9, 'unk': .85, 'ivar': 0, 'buz': .55, 'guney': 0}[key]
    hgt += Env2 ** 1.2 * 1.7 * (.15 + .7 * RG ** 1.15 + .4 * RG2 ** 1.1 + .12 * RG3) * (.7 + .5 * NZ.fbm(WX, WZ, 55, 2))
    mt = np.maximum(mt, Env2)
    # every island gets its own relief scaled by its size (as on Horaghfus)
    labI, nI = nd.label(land & ~lake); areaI = np.bincount(labI.ravel()) * R * R; areaI[0] = 0
    ampI = np.clip(np.sqrt(areaI) / 16, 0, 1.0) * {'ivar': 1.2, 'guney': 0, 'buz': .25}.get(key, .7); ampI[areaI < 20] = 0
    radI = np.maximum(np.sqrt(areaI / 3.14), 1)
    hgt += ampI[labI] * np.clip(dl / (.45 * radI[labI]), 0, 1) ** 1.3 * (.3 + .7 * ridgedmf(WX + 900, WZ, 9, 5, NZ2)) * (labI > 0)
    if key == 'guney':
        # A5: broader, lower rim + central ranges with dry gullies / dunes on slopes (Horaghfus-style approach)
        wcol = ~land; idx = np.where(wcol, np.arange(H)[:, None], -10 ** 6); last = np.maximum.accumulate(idx, axis=0); dn = (np.arange(H)[:, None] - last) * R
        northk = nd.gaussian_filter(1 - smooth01(10, 48, dn), 10)
        inl = np.exp(-(((WX - 875) / 85) ** 2 + ((WZ - 1820) / 70) ** 2))
        rim = smooth01(1.5, 8.0, dl) * np.exp(-((dl - 18) / 16) ** 2) * (.2 + .8 * northk) * (1 - .9 * inl)
        hgt += rim * 1.55 * (.2 + .85 * RG2 ** 1.15 + .45 * RG3 + .35 * RG) * (.7 + .6 * NZ.fbm(WX, WZ, 30, 2))
        # broad central highlands (not pointy cones): wide ridged pedestal
        cen = np.exp(-(((WX - 820) / 95) ** 2 + ((WZ - 1885) / 55) ** 2)) * land
        hgt += cen * 1.35 * (.15 + .7 * RG ** 1.3 + .45 * RG2 ** 1.2) * smooth01(2, 10, dl)
        # dry stream beds / erosion gullies cutting the slopes
        gul = ridgedmf(WX * .7 + 40, WZ * .7 - 20, 5, 4, NZ3)
        hgt -= cen * gul ** 2.2 * .28 * smooth01(.3, .8, RG2)
        # gentle dune ripples on desert slopes (local; global desert/dune computed later)
        _des = np.isin(B, [5, 6, 11]).astype(np.float32)
        _ang = .6 + (NZ.at(WX, WZ, 80) - .5) * 1.2
        _du = np.abs(np.sin((WX * np.cos(_ang) + WZ * np.sin(_ang)) / 2.6 * 2 * np.pi + NZ2.at(WX, WZ, 7) * 9)) ** 1.6
        hgt += _des * (.018 + .03 * _du) * smooth01(1, 6, dl) * (1 - cen * .5)
        # A8: Ulug'al Tamga — lower peaks, blended into surroundings
        tk = smooth01(0, .9, 1.05 - TAMGA * 1.15 - (NZ.fbm(WX, WZ, 12, 3) - .5) * .35)
        _c, _s = math.cos(.52), math.sin(.52); jx = (WX * _c - WZ * _s) * 1.05 + 10 * NZ.fbm(WX, WZ, 22, 2); jz = (WX * _s + WZ * _c) * 1.05 + 10 * NZ3.fbm(WX, WZ, 22, 2)
        jag = nd.gaussian_filter(ridgedmf(jx, jz, 11, 5, NZ2), 2.0)
        hgt += tk * (.08 + 1.55 * jag ** 1.55 + .3 * RG3 + .25 * RG2)
        hol = nd.gaussian_filter(hgt, 4) - hgt
        vent = (TAMGA < .7) & (hol > .1 + (NZ.fbm(WX, WZ, 3, 2) - .5) * .08) & (tk > .5)
        _lb, _nl = nd.label(vent & (hol > .16))
        if _nl:
            _sz = nd.sum(vent, _lb, range(1, _nl + 1)); _keep = 1 + np.argsort(_sz)[::-1][:6]
            vent = nd.binary_dilation(np.isin(_lb, _keep), iterations=1) & vent    # C3g: only ~6 deepest valley vents
        ash = nd.binary_dilation(vent, iterations=4) & (tk > .3)
        B[ash] = 10; Bs[ash] = 10; B[vent] = 14; Bs[vent] = 14; B[(tk > .45) & ~ash & ~vent] = 4; Bs[(tk > .45) & ~ash & ~vent] = 4
        hgt -= nd.gaussian_filter(vent.astype(np.float32), 1.2) * .08 * tk
        hgt[DRIED] -= .035
        # A7: SE of Gök Budun — flat desert with very gentle dunes, no water dips
        se = ((WX0 - 920) / 70) ** 2 + ((WZ0 - 1975) / 40) ** 2
        se = (se < 1.4) & land
        base_se = nd.gaussian_filter(np.where(se, hgt, 0), 6); cnt_se = nd.gaussian_filter(se.astype(np.float32), 6) + 1e-6
        flat_se = base_se / cnt_se + .02 * _du * se
        hgt = np.where(se, np.maximum(flat_se, .04), hgt)
        lake &= ~se; land |= se
        # A6: building pads — Sibbir ve Tiggir on flat ground; Rud-i Dirahşan gradual shore rise (no steep cones)
        for cx, cz, pr, ph in ((845, 1857, 2.2, .55),):   # Sibbir pad
            pd = np.hypot(WX0 - cx, WZ0 - cz); pad = smooth01(pr, pr * .35, pd)
            tgt = np.percentile(hgt[(pd < pr * .6) & land], 50) if ((pd < pr * .6) & land).any() else .4
            hgt = np.where(land & (pd < pr), hgt * (1 - pad) + tgt * pad, hgt)
        for cx, cz in ((800, 1884),):   # Rud-i Dirahşan: flat shore band then broad rise
            pd = np.hypot(WX0 - cx, WZ0 - cz)
            shore = (pd < 8) & land
            # pull toward a gentle ramp from water
            ramp = .06 + .55 * smooth01(0, 7, dl) * smooth01(0, 6, pd)
            blend = smooth01(8, 2.5, pd)
            hgt = np.where(shore, hgt * (1 - blend * .85) + ramp * blend * .85, hgt)
    if key == 'buz':      # C3i: continuous glaciated ranges (not isolated knobs): warped ridged chains across the interior
        hgt += .25 * smooth01(0, 10, dl)
        rgk = smooth01(1.5, 14, dl) * (.45 + .55 * smooth01(.35, .65, NZ2.fbm(WX - 210, WZ + 60, 60, 3)))
        gx_ = WX + 10 * (NZ.fbm(WX, WZ, 30, 3) - .5); gz_ = WZ + 10 * (NZ3.fbm(WX, WZ, 30, 3) - .5)
        GA = ridgedR(gx_, gz_, 32, 6, NZ2); GB = ridgedR(gx_ + 130, gz_ - 70, 8, 4, NZ3)
        # B13: broader glacial ridges (softer powers, wider warp)
        hgt += rgk * (.12 + 3.2 * GA ** 1.45 + .85 * GB ** 1.25 * GA + .25 * RG3 * GA) * (.75 + .45 * NZ.fbm(WX, WZ, 50, 2))
        mt = np.maximum(mt, rgk * smooth01(.3, .65, GA))
    desert = nd.gaussian_filter(np.isin(Bs, [5, 6, 11]).astype(np.float32), 2)
    ang = .6 + (NZ.at(WX, WZ, 80) - .5) * 1.2
    ph = (WX * np.cos(ang) + WZ * np.sin(ang)) / 2.6 * 2 * np.pi + NZ2.at(WX, WZ, 7) * 9
    dune = np.abs(np.sin(ph)) ** 1.6
    if key == 'unk':     # C3: real dune hills in the central desert (long crescent ridges, not a flat sheet)
        ph2 = (WX * np.cos(ang) + WZ * np.sin(ang)) / 4.2 * 2 * np.pi + NZ2.at(WX, WZ, 9) * 11
        hgt += desert * (1 - mt) * (np.abs(np.sin(ph2)) ** 1.8 * .26 + NZ.fbm(WX, WZ, 12, 3) * .22) * smooth01(0, 5, dl)
    else: hgt += desert * (1 - mt) * (dune * .09 + (NZ3.at(WX, WZ, 1.4) - .5) * .025) * smooth01(0, 3, dl)
    VOLC = {'unk': [(2006, 1712, 1.2, 6.5), (2052, 1738, .8, 5)]}.get(key, [])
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
    # valleys: carve along the drainage (B13: deeper erosion lines / stream beds on slopes)
    mtk = np.clip(mt * 1.35, 0, 1.25)
    ck = 1.35 if key in ('elf', 'unk', 'guney', 'buz') else 1.0
    carve = np.clip((np.sqrt(acc) - 2.0) * (.007 + .042 * mtk) * ck, 0, (.1 + .6 * mtk) * ck) * land * ~lake
    hgt = np.where(land & ~lake, np.maximum(hgt - nd.gaussian_filter(carve, 1.25) * smooth01(0, 3.5, dl), .006), hgt)
    st = nd.gaussian_filter(stream.astype(np.float32), .9)
    hgt = np.where(land & ~lake, np.maximum(hgt - st * .03 * (1 + np.minimum(acc, 2000) / 550), .006), hgt)
    # B13: slope-soften — blur only medium slopes so peaks stay, but facet walls disappear
    if key in ('elf', 'unk', 'guney', 'buz'):
        hs = nd.gaussian_filter(hgt, 1.6)
        dx = np.abs(np.gradient(hgt, axis=1)) + np.abs(np.gradient(hgt, axis=0))
        soft = smooth01(.04, .14, dx) * land * ~lake * smooth01(0, 4, dl)
        hgt = np.where(soft > 0, hgt * (1 - soft * .55) + hs * soft * .55, hgt)
        hgt = np.where(land & ~lake, np.maximum(hgt, .008), hgt)
    if key == 'buz':      # C3h: glacial relief - aretes, U-shaped troughs with ice floors, cirque bowls at valley heads
        mk = smooth01(.2, .65, mt) * land * ~lake
        crest = np.clip(ridgedR(mwx + 41, mwz - 13, 6, 4, NZ2), 0, 1) ** 3
        hgt += mk * crest * .4 * np.clip(hgt / 1.4, 0, 1)
        ice = (acc > 60) & (mk > .25)
        dU = nd.distance_transform_edt(~ice) * R
        wU = .9 + 1.6 * np.clip(nd.gaussian_filter(np.sqrt(acc) * ice, 3) / 6, 0, 1)
        trough = np.clip(1 - (dU / wU) ** 2, 0, 1)
        hgt = np.where(land & ~lake, np.maximum(hgt - trough * .35 * mk * smooth01(0, 3, dl), .02 + .04 * trough), hgt)
        head = (acc > 5) & (acc < 18) & (mk > .5) & (hgt > .9) & (NZ.at(WX, WZ, 3) > .62)
        bowl = nd.gaussian_filter(head.astype(np.float32), 2.0); bowl /= max(float(bowl.max()), 1e-3)
        # D2: cirque bowls removed (they read as craters / rings)
        gl = (trough > .45) & (mk > .15); Bs[gl] = 3
        hgt = np.where(land & ~lake, np.maximum(.6 * nd.gaussian_filter(hgt, 1.1) + .4 * hgt, .02), hgt)     # D2: soften raster stair-steps of carved gullies (no sawtooth trenches)
    log(key, 'size', W, H, 'land km²', int(land.sum() * R * R), 'lake', int(lake.sum()), 'river px', int(river.sum()), 'wadi', int(wadi.sum()), 'maxh', float(hgt.max()))
    np.savez_compressed(f'{CACHE}/{key}.npz', hgt=hgt.astype(np.float32), B=Bs, land=land, lake=lake, dl=dl.astype(np.float32), dw=dw.astype(np.float32),
                        acc=acc.astype(np.float32), river=river, wadi=wadi, forest=forest.astype(np.float32), mt=mt.astype(np.float32), desert=desert.astype(np.float32))

# ---------------------------------------------------------------- stage 2: albedo + veg + export
PAL = np.array([[.36, .45, .20], [.20, .31, .12], [.17, .26, .15], [.90, .92, .95], [.46, .43, .39], [.80, .68, .50], [.64, .41, .27],
                [.21, .20, .21], [.45, .56, .22], [.14, .32, .12], [.19, .17, .16], [.63, .57, .33], [.33, .47, .22], [.2, .2, .2], [.08, .065, .06]], np.float32)
def albedo(key, D):
    hgt, B, land, lake, dl = D['hgt'], D['B'], D['land'], D['lake'], D['dl']
    H, W = hgt.shape; x0, z0 = CONT[key]['bb'][:2]
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); WX = x0 + (xx + .5) * R; WZ = z0 + (yy + .5) * R
    col = np.zeros((H, W, 3), np.float32)
    pal = PAL.copy()
    if key == 'buz': pal[3] = [.80, .84, .90]     # C3k: slightly blue-grey snow so relief reads
    if key == 'guney': pal[6] = [.74, .47, .27]; pal[5] = [.83, .65, .41]; pal[4] = [.52, .41, .33]; pal[11] = [.66, .55, .31]; pal[8] = [.44, .52, .22]
    for c in range(3): col[..., c] = nd.gaussian_filter(pal[B][..., c], 1.6)
    if key == 'guney':       # continuous sand tones (orange / yellowish red), no biome camo patches
        sandk = np.isin(B, [5, 6]).astype(np.float32); sandk = nd.gaussian_filter(sandk, 1.5)[..., None]
        tmix = smooth01(.3, .7, NZ.fbm(WX, WZ, 60, 3) * .7 + NZ2.fbm(WX, WZ, 9, 3) * .3)[..., None]
        sc_ = pal[6][None, None, :] * (1 - tmix) + pal[5][None, None, :] * tmix
        col = col * (1 - sandk) + sc_ * sandk
    n1 = NZ.fbm(WX, WZ, 3, 3)[..., None]; n2 = NZ3.at(WX, WZ, 18)[..., None]
    col *= .86 + .28 * n1; col *= .93 + .14 * n2
    gy, gx = np.gradient(hgt * 3, R); slope = np.hypot(gx, gy)
    rockc = np.array([.44, .41, .37], np.float32) if key != 'guney' else np.array([.52, .36, .26], np.float32)
    # v4c: rock with varied tones - darker low / paler high, strata bands, patchy lichen/scree
    rk = rockc[None, None, :] * (.78 + .38 * NZ.at(WX, WZ, 4)[..., None]) * (.9 + .25 * smooth01(.3, 2.4, hgt)[..., None])
    rk = rk * (1 + .03 * np.sin(hgt * 38 + NZ2.at(WX, WZ, 6) * 6)[..., None]) * (1 - .12 * smooth01(.55, .75, NZ3.fbm(WX, WZ, 2.5, 3))[..., None])
    if key == 'unk':
        o6 = nd.gaussian_filter((B == 6).astype(np.float32), 2)[..., None]; rk = rk * (1 - o6) + rk * np.array([1.3, .92, .66]) * o6
    if key == 'guney':
        o4 = nd.gaussian_filter(np.isin(B, [4, 10, 14]).astype(np.float32), 2.5)[..., None]; rk = rk * (1 - o4) + rk * np.array([.62, .55, .52]) * o4
        col = col * (1 - o4 * .6) + rk * o4 * .6
    k = smooth01(.45, 1.0, slope)[..., None] * (B != 3)[..., None]
    if key == 'buz': k = np.maximum(k, smooth01(.4, 1.1, slope)[..., None] * land[..., None])     # C3i: bare rock on steep glacial walls / aretes
    col = col * (1 - k) + rk * k
    snowk = smooth01(2.0, 2.6, hgt + (NZ.at(WX, WZ, 5) - .5) * .5)[..., None] * (1 - smooth01(1.0, 1.6, slope))[..., None]
    if key in ('guney',): snowk *= .0
    if key == 'unk': snowk *= smooth01(3.6, 4.2, hgt)[..., None]
    col = col * (1 - snowk) + np.array([.92, .94, .97]) * snowk
    beachc = np.array([.84, .77, .58]) if key not in ('guney',) else np.array([.80, .56, .38])
    cl = {'ivar': .55, 'guney': .3}.get(key, 1)   # A9: wider sandy beach band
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
INST = []; PLACES = []; ROADS = []; NODES = {}; VENTS = []; CAMPS = []; AIRSHIPS = []; LIGHTS = []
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
    for m, dx, dz, sc, *rt in (big or []): put(C, m, 'i', x + dx, z + dz, rt[0] if rt else (seed % 7) * .4, sc, 4, force=True)

def content():
    global CS
    CS = {k: Cont(k) for k in CONT}
    # ---------- Elf kıtası
    E = CS['elf']
    # t184 (Phoenix): Mital Alari moved to the west-coast bay (SW of the old site) as a palm-beach resort city
    MX, MZ = 1479.6, 345.0
    _yy, _xx = np.mgrid[0:E.Hh, 0:E.Ww]; _ex = E.x0 + (_xx + .5) * R; _ez = E.z0 + (_yy + .5) * R
    _rz = (((_ex - (MX - 5)) / 9.0) ** 2 + ((_ez - MZ) / 13.0) ** 2) < 1          # resort shore only (city + a little around it)
    _sol = E.D['land'] & ~E.D['lake']; _dl = E.D['dl']
    E.beach = _rz & _sol & (_dl < 1.1 + NZ.at(_ex, _ez, 2.5) * .5)
    E.palms = _rz & _sol & ~E.beach & (_dl < 3.6)
    _i0 = len(INST)
    q = town(E, 'mital-alari', 'Mital Alari', 'city', MX, MZ, 4.4, 430, HOUSES_ELF + [('ph_two', 14), ('ph_town', 10), ('ph_L', 8)], ['g', 'h', 'g', 'a', 'b'], .22, 11, 'elf', 'Mital Alari',
             'Elflerin eski kıyı şehri; Balahnur tahliyesinden sonra insanlar ve elfler birlikte yaşıyor. Şehri Gideon, Efa Li Nelrim ve Thorimen El Fahrin birlikte yönetiyor.', piers=0)
    for m, dx, dz, sc in (('elf_spire', 0, 0, .75), ('elf_spire', .9, .5, .6), ('elf_spire', -.8, .6, .62), ('castle', 1.2, -1.0, .55), ('elf_hall', 1.6, .9, .5), ('elf_tower', -.9, -.9, .55)):
        put(E, m, 'h' if m != 'castle' else 'blue', MX + dx, MZ + dz, .3, sc, 4, pal=1, force=True)
    # houses stay off the sand: the beach strip is open (promenade)
    INST[_i0:] = [it for it in INST[_i0:] if (it[7] & 4) or E.dl(it[3], it[4]) > 1.15]
    _cp = []
    for _a in np.linspace(2.0, 4.3, 30):          # waterfront: coast found by marching west from the centre
        for _d in np.arange(.5, 9, .2):
            _x, _z = MX + math.cos(_a) * _d, MZ + math.sin(_a) * _d
            if not E.land(_x, _z): _cp.append((_x - math.cos(_a) * .35, _z - math.sin(_a) * .35, _a)); break
    for _i, (_x, _z, _a) in enumerate(_cp):
        if _i % 5 == 0: INST.append((MID['pier'], VI['c'], 0, _x + math.cos(_a) * .3, _z + math.sin(_a) * .3, -_a, .35, 4))       # jetties / breakwaters
        elif _i % 5 == 2: put(E, 'tent_small', 'a', _x - math.cos(_a) * .2, _z - math.sin(_a) * .2, _a, .16, 4, force=True)        # beach pavilions
    if _cp:
        _x, _z, _a = _cp[0]; put(E, 'lighthouse', 'a', _x + math.cos(_a) * .1, _z + math.sin(_a) * .1, 0, .3, 4, force=True)
        _x, _z, _a = _cp[len(_cp) // 2]
        for _k in range(3): INST.append((MID['dock'], VI['c'], 0, _x + math.cos(_a) * .1 - math.sin(_a) * (_k - 1) * .5, _z + math.sin(_a) * .1 + math.cos(_a) * (_k - 1) * .5, -_a, .32, 4))
    log('mital waterfront coast pts', len(_cp), 'beach cells', int(E.beach.sum()), 'palm cells', int(E.palms.sum()))
    for k in range(5): AIRSHIPS.append(dict(cx=MX, cz=MZ, r=6 + k * 2.2, y=2.2 + k * .5, sp=.05 + .02 * k, ph=k * 1.3, s=.28 + .06 * (k % 2)))
    AIRSHIPS.append(dict(cx=MX, cz=MZ, r=28, y=3.5, sp=.012, ph=2.0, s=.36))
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
    G_ = lambda pid, name, x, z, n, Rr, big, note=None, style=None: (lambda x, z: (place(pid, name, 'city' if n > 60 else 'ruin', x, z, 'none', None, note, style, 'guney'), ruins(G, x, z, Rr, n, int(x * 3 + z), big), NODES.setdefault('guney', []).append((x, z, 'ruin'))))(*T('guney', x, z))
    G_('kem-afaki', 'Kem Afaki', 500, 1822, 12, 1.2, [('ruin_tower', 0, 0, .7)], 'Kayalık bir adacıkta yükselen kadim kule.')
    G_('ak-budun', 'Ak Budun', 520, 1890, 30, 2.0, [('ruin_tower', 0, 0, 1.0), ('ruin_obelisk', 1.0, .4, .8)], 'Kızıl kayalıkların üstünde ak bir kule: budunlardan biri.')
    G_('kara-budun', 'Kara Budun', 690, 1843, 25, 1.6, [('arch_gate', 0, 0, .6), ('ruin_col2', .9, .3, .5), ('ruin_col2', -.9, .3, .5)], 'Dağın içine açılan kara buzlu mağara-şehir.')
    G_('kizil-budun', 'Kızıl Budun', 742, 1910, 260, 5.0, [('pyramid_st', 0, 0, .9), ('temple_gr', 1.6, -.8, .7), ('ruin_tower', -2.2, 1.0, .6), ('ruin_tower', 2.4, 1.6, .6)], 'Kadim sarayıyla kızıl kumlara gömülmüş büyük şehir kalıntısı.')
    G_('gok-budun', 'Gök Budun', 885, 1938, 180, 4.0, [('ruin_tower', 0, 0, .8), ('ruin_obelisk', 1.2, -.6, 1.0), ('temple_gr', -1.5, .9, .55)], 'Kızıl kumların ortasında kadim, yıkık bir şehir.')
    G_('sibbir-tiggir', 'Sibbir ve Tiggir', 845, 1857, 20, 1.4, [('pyramid_st', 0, 0, 1.4)], 'Basamaklı tapınak; Ivar’ın kuvvetleri buradan geçti.')
    G_('rud-i-dirahsan', 'Rud-i Dirahsan', 800, 1884, 18, 1.5, [('ruin_obelisk', 0, 0, 1.1), ('dock', .8, .3, .3)], 'Işıltılı nehir boyunca kadim iskele ve dikilitaşlar.')
    G_('ilgen', 'İlgen Tapınağı', 905, 1775, 10, 1.0, [('temple_gr', 0, 0, 1.1)], 'Kızıl çöl düzlüğünde sütunlu tapınak.')
    # C3: Gayt'ül Hak = giant gate spanning the lagoon outlet mouth (one pillar on each bank), found from the carved channel
    gb = None; ax_, az_, bx_, bz_ = T('guney', 834, 1768) + T('guney', 870, 1794); dl_ = math.hypot(bx_ - ax_, bz_ - az_); ux, uz = (bx_ - ax_) / dl_, (bz_ - az_) / dl_
    for t_ in np.linspace(0, .7, 50):
        cx_, cz_ = ax_ + ux * dl_ * t_, az_ + uz * dl_ * t_; hit = []
        for sg in (1, -1):
            for dd in np.arange(.5, 7, .25):
                if G.land(cx_ - uz * sg * dd, cz_ + ux * sg * dd): hit.append(dd); break
        if len(hit) == 2 and (gb is None or hit[0] + hit[1] < gb[0]): gb = (hit[0] + hit[1], cx_ - uz * (hit[0] - hit[1]) / 2, cz_ + ux * (hit[0] - hit[1]) / 2)
    gw, gx_, gz_ = gb if gb else (4.0, *T('guney', 842, 1770))
    gsc = min(max(gw / 3.0 * 1.12, 1.1), 2.1); grot = math.atan2(-ux, -uz)
    place('gaytul-hak', 'Gayt’ül Hak', 'ruin', gx_, gz_, 'none', None, 'Lagünün okyanusa döküldüğü boğazın ağzında, iki yakaya basan dev kadim kapı.', None, 'guney'); NODES.setdefault('guney', []).append((gx_, gz_, 'ruin'))
    put(G, 'arch_gate', 'i', gx_, gz_, grot, gsc, 4, force=True)
    for sg in (1, -1): put(G, 'ruin_obelisk', 'i', gx_ - uz * sg * (gw / 2 + .9), gz_ + ux * sg * (gw / 2 + .9), 0, 1.1, 4, force=True)
    log('gayt gate width', round(gw, 2), 'scale', round(gsc, 2), 'at', round(gx_, 1), round(gz_, 1))
    # lava vents of Ulug'al Tamga (fire + smoke columns in the viewer)
    VENTS.clear()
    for _C, _cap in ((G, 16), (CS['unk'], 4)):
        _lab, _n = nd.label(_C.D['B'] == 14); _k = 0
        for _i, (_cz, _cx) in enumerate(nd.center_of_mass(np.ones_like(_lab), _lab, range(1, _n + 1))):
            if (_lab == _i + 1).sum() >= 2 and _k < _cap: VENTS.append((round(float(_C.x0 + (_cx + .5) * R), 2), round(float(_C.z0 + (_cz + .5) * R), 2))); _k += 1
    place('ulugal-tamga', 'Ulug’al Tamga', 'landmark', *T('guney', 952, 1932), 'none', None, 'Kadim Kızıl’ın pençesiyle açıldığı söylenen volkanik yarık.', 'volcano', 'guney')
    place('guney', 'Güney Toprakları', 'region', *T('guney', 720, 1880), 'none', None, cont='guney')
    for i, (x, z) in enumerate(coast_spots(G, 16, 28, 5)): camp(G, x, z, 100 + i, ['raider', 'sailor', 'explorer'][i % 3])
    for i, (x, z) in enumerate(coast_spots(G, 4, 40, 6, dlr=(8, 60))): camp(G, x, z, 200 + i, 'explorer')
    # ---------- Ivar'ın Adaları: pirate + sailor coast villages
    I = CS['ivar']
    place('ivar', "Ivar'ın Adaları", 'islands', *T('ivar', 650, 1170), 'none', None, cont='ivar')
    unnamed(I, 'town', *T('ivar', 735, 1017), 2.6, 70, HOUSES_PIR, ['a', 'b', 'd'], 5, piers=3, pier_var='b')
    for i, (x, z) in enumerate(coast_spots(I, 16, 22, 7, dlr=(.4, 1.6))):
        unnamed(I, 'village', x, z, 1.4, 18 + (i * 7) % 16, HOUSES_PIR, ['a', 'b', 'c', 'd'], 300 + i, piers=2, pier_var='b')
        if i % 4 == 0: put(I, 'watch_big', 'b', x + .8, z + .6, 0, .4, 4)
    # ---------- Bilinmeyen Kıta (no names)
    U_ = CS['unk']
    for (x, z, k, n) in ((1755, 1603, 'town', 80), (1746, 1620, 'village', 30), (1850, 1571, 'village', 25), (1733, 1705, 'village', 30), (1700, 1721, 'village', 25), (1678, 1734, 'town', 70),
                         (1856, 1746, 'village', 28), (1960, 1697, 'village', 25), (1672, 1823, 'village', 35), (1593, 1743, 'village', 15), (1908, 1651, 'village', 12), (1871, 1804, 'village', 15),
                         (1899, 1856, 'village', 15), (1890, 1470, 'village', 20), (1790, 1490, 'village', 25)):
        x, z = T('unk', x, z); unnamed(U_, k, x, z, 2.0 if k == 'village' else 3.0, n, HOUSES_HUM, ['b', 'c', 'a'], int(x * 7 + z), piers=2 if U_.dl(x, z) < 4 else 0, pier_var='b')
    for (x, z) in (T('unk', 1890, 1470), T('unk', 1593, 1743)): put(U_, 'lighthouse', 'b', x + .9, z, 0, .45, 4)
    for i, (x, z) in enumerate(((1994, 1590), (1997, 1608), (2027, 1620), (1984, 1627), (1820, 1655), (1790, 1690), (2040, 1580))): camp(U_, *T('unk', x, z), 500 + i, 'explorer')
    for i, (x, z) in enumerate(coast_spots(U_, 8, 30, 9, dlr=(.4, 1.5))):
        if x > T('unk', 1930, 1690)[0] and z > T('unk', 1930, 1690)[1]: unnamed(U_, 'village', x, z, 1.2, 12, [('ph_hip', 10), ('ph_cottage', 10), ('tent_small', 4)], ['b', 'c'], 600 + i, piers=1, pier_var='b')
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
    E.D['B'] = E.D['B'].copy(); E.D['B'][E.beach] = 5; E.D['B'][E.palms] = 8      # t184: after the plant pass (keeps its RNG stream identical elsewhere)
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
        mcp = None; used = np.zeros(cost.shape, bool)   # v4b: later roads reuse earlier ones (junctions instead of parallel overlaps)
        for a, b in sorted(E, key=lambda e: -(nd_[e[0]][2] in ('city', 'town')) - (nd_[e[1]][2] in ('city', 'town'))):
            if Dm[a, b] > 160: continue
            ia = C.ij(*P[a]); ib = C.ij(*P[b])
            if not (0 <= ia[0] < C.Hh and 0 <= ia[1] < C.Ww and 0 <= ib[0] < C.Hh and 0 <= ib[1] < C.Ww): continue
            m = MCP_Geometric(np.where(used, cost * .3, cost)); cum, _ = m.find_costs([ia], [ib])
            if cum[ib] >= 1e6: continue
            pfull = np.array(m.traceback(ib)); used[pfull[:, 0], pfull[:, 1]] = True; path = pfull[::3]
            pts = np.c_[C.x0 + (path[:, 1] + .5) * R, C.z0 + (path[:, 0] + .5) * R]
            if len(pts) < 2: continue
            pts = np.vstack([P[a], pts[1:-1], P[b]]) if len(pts) > 2 else np.vstack([P[a], P[b]])
            # smooth
            for _ in range(2): pts[1:-1] = (pts[:-2] + 2 * pts[1:-1] + pts[2:]) / 4
            if len(pts) > 4: pts = np.vstack([pts[0], pts[2:-2:2], pts[-1]])     # C3m: drop grid stair-steps
            for _ in range(3):      # C3m: Chaikin corner cutting -> clean flowing curves
                q_ = .75 * pts[:-1] + .25 * pts[1:]; r_ = .25 * pts[:-1] + .75 * pts[1:]
                pts = np.vstack([pts[0], np.column_stack([q_, r_]).reshape(-1, 2), pts[-1]])
            if k != 'guney': pts = switchback(C, pts, g0=.16)      # Güney: no zig-zag switchbacks (they read as jitter)
            big = nd_[a][2] in ('city', 'town') and nd_[b][2] in ('city', 'town')
            ROADS.append({'t': 'road' if big else 'path', 'p': [[round(float(x), 2), round(float(z), 2)] for x, z in pts]})
    # v4b: nothing stands on a road (houses/cacti/rocks removed when their footprint touches the road)
    from scipy.spatial import cKDTree
    pts = []; hw = []
    for r in ROADS:
        P = np.asarray(r['p'], np.float64)
        for i in range(1, len(P)):
            l = float(np.hypot(*(P[i] - P[i - 1]))); m_ = max(1, int(l / .04)); t = (np.arange(m_) / m_)[:, None]; seg = P[i - 1] + (P[i] - P[i - 1]) * t
            pts.append(seg); hw.append(np.full(len(seg), .12 if r['t'] == 'road' else .075))
    if pts:
        pts = np.concatenate(pts); hw = np.concatenate(hw); T_ = cKDTree(pts); MBL = list(MJ.values()); keep_re = re.compile(r'^(wall|tower|pier|dock|ship|boat|flag|airship|elf_bridge|lighthouse|arch_gate|pyramid|temple)')
        names = list(MJ.keys()); out = []; nrm = 0
        for it in INST:
            if keep_re.match(names[it[0]]) or (it[7] & 4): out.append(it); continue
            bb = MBL[it[0]]['bb']; fr = max(bb[3] - bb[0], bb[5] - bb[2]) * it[6] * .45
            d_, i_ = T_.query((it[3], it[4]))
            if d_ < hw[i_] + fr + .015: nrm += 1; continue
            out.append(it)
        INST[:] = out
        for C in CS.values():      # thin the client-side forest along roads
            m_ = np.zeros(C.h.shape, bool); ii = ((pts[:, 1] - C.z0) / R).astype(int); jj = ((pts[:, 0] - C.x0) / R).astype(int); ok = (ii >= 0) & (jj >= 0) & (ii < C.Hh) & (jj < C.Ww); m_[ii[ok], jj[ok]] = True; C.roadc = m_
        log('roads', len(ROADS), 'removed from roads', nrm)
    else: log('roads', len(ROADS))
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
DENS = {0: .03, 1: .22, 2: .24, 3: 0, 4: .006, 5: .001, 6: .0005, 7: .016, 8: .05, 9: .28, 10: 0, 11: .025, 12: .16, 13: 0, 14: 0}   # A10: blight dens /3
WX0, WZ0, WN = -72.0, -92.0, 2304
def export():
    conts = []; tot = 0
    W1 = np.zeros((WN, WN), np.float32); T1 = np.zeros((WN, WN), np.uint8); L1 = np.zeros((WN, WN), bool)
    for k, C in CS.items():
        D = C.D; h = D['hgt']; Hh, Ww = h.shape
        q = np.clip((h - HMIN) / (HMAX - HMIN), 0, 1) * 65535; q = q.astype(np.uint32)
        Image.fromarray(np.dstack([(q >> 8).astype(np.uint8), (q & 255).astype(np.uint8), np.where(D['B'] == 14, 252, np.minimum(D['B'], 12) * 20).astype(np.uint8)])).save(f'{OUT}/{k}_h.png', optimize=True)
        col = albedo(k, D); Image.fromarray((col * 255).astype(np.uint8)).save(f'{OUT}/{k}_c.webp', quality=86, method=6)
        dens = np.vectorize(DENS.get)(D['B']).astype(np.float32)
        if k == 'buz': dens = np.where(D['B'] == 2, .14, dens)
        if k == 'ivar': dens = np.where(D['B'] == 8, .22, dens); dens = np.where(D['B'] == 5, .002, dens)   # A9: palms behind beach
        if k == 'elf' and getattr(C, 'palms', None) is not None: dens = np.where(C.palms, .2, dens); dens = np.where(C.beach, .004, dens)   # t184: Mital palm beach
        dens *= (1 - smooth01(.9, 1.5, C.slope)) * (D['land'] & ~D['lake']) * smooth01(.2, 1.0, D['dl'])
        occ = C.claimed.reshape(Hh, 4, Ww, 4).any((1, 3)); occ = nd.binary_dilation(occ, iterations=2); dens[occ] *= .05
        if getattr(C, 'roadc', None) is not None: dens[C.roadc] *= .15
        dens *= .7 + .6 * NZ.fbm(np.arange(Ww)[None, :] * R + C.x0, np.arange(Hh)[:, None] * R + C.z0, 5, 3)
        tot += float(dens.sum() * 24)
        cls = np.where(D['B'] > 12, 10, D['B'])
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
    json.dump(dict(v=1, hmin=HMIN, hmax=HMAX, world=[WX0, WZ0, WN], conts=conts, places=PLACES, roads=ROADS, airships=AIRSHIPS, lights=LIGHTS, vents=VENTS, labels=LAB, buildings=len(INST), mnames=list(MJ.keys())),
              open(f'{OUT}/world.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    log('export: buildings', len(INST), 'est trees', int(tot))
if __name__ == '__main__':
    SRC = Image.open('/workspace/map3d_src2/3D_Map/CompleteMap_Test.png')
    if sys.argv[1:2] == ['export']: content(); roads(); export()
    else:
        for k in (sys.argv[1:] or CONT): bake(k)
