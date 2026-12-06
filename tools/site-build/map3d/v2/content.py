"""t141 v2 — places, roads, masks, settlements (buildings), trees, exports.
Needs terrain.py cache. Writes assets/map3d/*. Run: python3 content.py"""
import json, os, math, struct, time, re, unicodedata
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd
from skimage.graph import route_through_array, MCP_Geometric
Image.MAX_IMAGE_PIXELS = None
T0 = time.time()
def log(*a): print('[%5.1fs]' % (time.time() - T0), *a, flush=True)
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = '/workspace/Ulunavir-Timeline/assets/map3d'
C = '/workspace/map3d_work/v2cache/'
KPP = 0.125; R4 = 0.25; R2 = 0.5
EX = 3.0
HMIN, HMAX = -2.5, 6.0
rng = np.random.default_rng(14102)
EDIT = json.load(open(f'{HERE}/edits.json'))
SRCP = json.load(open(f'{HERE}/../places3d_src.json'))
h4 = np.load(C + 'h4.npy'); land4 = np.load(C + 'land4.npy'); riv4 = np.load(C + 'riv4.npy'); strm4 = np.load(C + 'strm4.npy')
dl4 = np.load(C + 'dl4.npy'); dw4 = np.load(C + 'dw4.npy'); E4 = np.load(C + 'E4.npy'); ice4 = np.load(C + 'ice4.npy'); bm4 = np.load(C + 'bm4.npy'); riv4f = riv4.astype(np.float32); pool4 = np.load(C + 'pool4.npy'); pool4f = pool4.astype(np.float32); dwk4 = np.load(C + 'dwk4.npy')
GH, GW = h4.shape
def down(a, f): a = a.astype(np.float32); return a.reshape(a.shape[0] // f, f, a.shape[1] // f, f).mean((1, 3))
def samp(a, x, z, res):     # bilinear sample of grid a at km coords
    fx = np.clip(np.asarray(x) / res - .5, 0, a.shape[1] - 1.001); fz = np.clip(np.asarray(z) / res - .5, 0, a.shape[0] - 1.001)
    ix = fx.astype(int); iz = fz.astype(int); tx = fx - ix; tz = fz - iz
    return (a[iz, ix] * (1 - tx) + a[iz, ix + 1] * tx) * (1 - tz) + (a[iz + 1, ix] * (1 - tx) + a[iz + 1, ix + 1] * tx) * tz
def H(x, z): return samp(h4, x, z, R4)
gy4, gx4 = np.gradient(h4, R4); slope4 = np.hypot(gx4, gy4)        # dh/dx (km/km), unexaggerated
def S(x, z): return samp(slope4, x, z, R4)
land4f = land4.astype(np.float32)
def L(x, z): return samp(land4f, x, z, R4) > .5
def slug(s):
    s = s.replace('ı', 'i').replace('İ', 'i'); s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-')
log('loaded')
def gnoise(scale, seed):     # smooth value noise on the 4096 grid, feature size `scale` km
    r = np.random.default_rng(seed); gh, gw = int(GH * R4 / scale) + 4, int(GW * R4 / scale) + 4
    g = r.random((gh, gw)).astype(np.float32)
    z = nd.zoom(g, (GH / (gh - 3), GW / (gw - 3)), order=3)[:GH, :GW]
    return np.clip((z - .5) * 1.6 + .5, 0, 1)
# ---------------- factions (2048 grid, from the v1 border bake)
fac2 = np.load(f'{HERE}/../fac.npy')
land2 = down(land4, 2) > .5
known = fac2 > 0
_, (iy, ix) = nd.distance_transform_edt(~known, return_indices=True)
fac2 = np.where(land2, np.where(known, fac2, fac2[iy, ix]), 0).astype(np.uint8)
VX, VZ = EDIT['volcano']['x'], EDIT['volcano']['z']
yy2, xx2 = np.mgrid[0:1536, 0:2048]
fac2[np.hypot((xx2 + .5) * R2 - VX, (yy2 + .5) * R2 - VZ) < 14] = 0
def FACat(x, z): return int(fac2[min(max(int(z / R2), 0), 1535), min(max(int(x / R2), 0), 2047)])
FK = {1: 'human', 2: 'dwarf', 3: 'elf', 4: 'halldor'}
# ---------------- places: source + editable overrides (yerler.json) + moves + snapping
YF = f'{OUT}/yerler.json'
Y = json.load(open(YF)) if os.path.exists(YF) else {}
places = []
for p in SRCP['places']:
    q = dict(p); q['id'] = slug(p['name'].replace(' Köyü', '')); q['x'] = p['px'] * KPP; q['z'] = p['py'] * KPP
    places.append(q)
MOVES = {   # km. Balahnur becomes one megacity on the Valdoran near the harbour; its quarters move inside it.
    'balahnur': (268.5, 291.0), 'balahnur-kuzey-sanayi-bolgesi': (277.0, 268.5), 'balahnur-liman-bolgesi': (246.5, 318.5),
    'balahnur-sehir-kapisi': (299.0, 272.5), 'askar-universitesi': (243.0, 283.5), 'deathwing-in-ini': (VX, VZ),
}
KIND_FIX = {'askar-universitesi': 'district', 'karasirt-kuleleri': 'fortline'}
for q in places:
    if q['id'] in MOVES: q['x'], q['z'] = MOVES[q['id']]; q['fixed'] = True
    if q['id'] in KIND_FIX: q['kind'] = KIND_FIX[q['id']]
    if q['id'].startswith('balahnur-') or q['id'] == 'askar-universitesi': q['parent'] = 'balahnur'
SETTLE = ('capital', 'city', 'village', 'district', 'landmark', 'fortline')
def snap(q, rad, maxh):
    best = None
    for r in np.arange(0, rad + .01, .5):
        n = max(1, int(r * 6))
        for k in range(n):
            a = k / n * 6.283 + r; x = q['x'] + math.cos(a) * r; z = q['z'] + math.sin(a) * r
            if not L(x, z) or samp(dl4, x, z, R4) < 1.0 or samp(riv4f, x, z, R4) > .1: continue
            hh = float(H(x, z)); s = float(S(x, z)); s2 = float(np.mean([S(x + dx, z + dz) for dx, dz in ((1.5, 0), (-1.5, 0), (0, 1.5), (0, -1.5))]))
            if hh > maxh: continue
            c = s * 4 + s2 * 3 + r * .05
            if best is None or c < best[0]: best = (c, x, z)
        if best and r > 2 and best[0] < .4: break
    return best
for q in places:
    if q['kind'] not in SETTLE or q.get('fixed') or q['kind'] == 'fortline': continue
    maxh = 3.2 if q['fac'] == 'dwarf' else 1.4
    b = snap(q, 14 if q['fac'] == 'dwarf' else 9, maxh)
    if b: q['x'], q['z'] = round(b[1], 2), round(b[2], 2)
    else: log('WARN no snap for', q['name'])
log('places snapped')
_, (wiy, wix) = nd.distance_transform_edt(land4, return_indices=True)
def cross_river(q):
    i, j = int(q['z'] / R4), int(q['x'] / R4); wx_, wz_ = (wix[i, j] + .5) * R4, (wiy[i, j] + .5) * R4
    dx, dz = wx_ - q['x'], wz_ - q['z']; L_ = math.hypot(dx, dz) or 1; ux, uz = dx / L_, dz / L_
    t = 0
    while t < 12 and not (L(wx_ + ux * t, wz_ + uz * t) and samp(dl4, wx_ + ux * t, wz_ + uz * t, R4) > .6): t += .25
    q['x'], q['z'] = round(wx_ + ux * (t + 1.6), 2), round(wz_ + uz * (t + 1.6), 2); q['fixed'] = True
    log('crossed river', q['name'], q['x'], q['z'])
for q in places:
    if q['id'] == 'thalenvyr': cross_river(q)
SM = EDIT['strombah_mtn']
_sq = [q for q in places if q['id'] == 'strombah'][0]
# t169: Strömbah on the southern slope where three roads meet (entrance into the mountain), NOT the summit
_STROM = (689.0, 249.0)   # Kharadûm–Strömbah / Strömbah–Dempur fork on south face
_sq['x'], _sq['z'] = _STROM; _sq['fixed'] = True
# Gate faces downslope (south) as mountain entrance
SUX, SUZ = 0.05, 1.0; _L = math.hypot(SUX, SUZ); SUX, SUZ = SUX / _L, SUZ / _L
SGATE = (_STROM[0] - SUX * 1.8, _STROM[1] - SUZ * 1.8)  # slightly upslope of city toward massif
_hc = float(H(SM['x'], SM['z']))
log('strombah seat', _STROM, 'gate', SGATE, 'peak h', _hc)
byid = {q['id']: q for q in places}
# ---------------- settlement pads (flatten ground) before roads
yy4, xx4 = np.mgrid[0:GH, 0:GW].astype(np.float32); WX = (xx4 + .5) * R4; WZ = (yy4 + .5) * R4
PADR = {'capital': 5.5, 'city': 4.0, 'village': 1.6, 'district': 2.5, 'landmark': 1.5}
pad_w = np.zeros_like(h4); pad_t = np.zeros_like(h4)
for q in places:
    if q['kind'] not in PADR or q.get('parent') or q['id'] == 'balahnur' or q.get('style') == 'volcano': continue
    r = PADR[q['kind']] * (1.4 if q['fac'] == 'dwarf' else 1)
    if q['id'] == 'strombah': r = 2.0
    x0, x1 = int((q['x'] - 3 * r) / R4), int((q['x'] + 3 * r) / R4); z0, z1 = int((q['z'] - 3 * r) / R4), int((q['z'] + 3 * r) / R4)
    x0, z0 = max(x0, 0), max(z0, 0)
    d = np.hypot(WX[z0:z1, x0:x1] - q['x'], WZ[z0:z1, x0:x1] - q['z'])
    w = np.clip((2.2 * r - d) / (1.2 * r), 0, 1) ** 1.5 * .85
    hc = float(np.median(h4[z0:z1, x0:x1][d < r]))
    sl = (slice(z0, z1), slice(x0, x1))
    pad_t[sl] = np.where(w > pad_w[sl], hc, pad_t[sl]); pad_w[sl] = np.maximum(pad_w[sl], w)
h4 = np.where(land4, h4 * (1 - pad_w) + pad_t * pad_w, h4)
log('pads')
# ---------------- roads: slope-cost pathfinding on the 0.5 km grid, hierarchical with reuse
h2 = down(h4, 2); riv2 = down(riv4, 2) > .3
gy2, gx2 = np.gradient(h2, R2); sl2 = np.hypot(gx2, gy2)
base_cost = 1 + 8 * sl2 + 420 * sl2 ** 2 + np.where(h2 > 2.0, (h2 - 2.0) * 8, 0)
water2 = ~land2
narrow = water2 & (nd.distance_transform_edt(water2) <= 2.2) & (riv2 | (down(dw4, 2) < 1.2) & nd.binary_closing(land2, iterations=3))
meander = down(gnoise(2.5, 31), 2) * .6 + down(gnoise(9, 32), 2) * .4
cost = np.where(land2, base_cost * (.75 + .55 * meander), 1e5); cost = np.where(narrow, 45.0, cost)
# v4: no crossing of the big strait between Kuzey Haliç and Güney Haliç (impossible); watchtowers guard it instead
_sy0, _sy1, _sx0, _sx1 = int(310 / R2), int(378 / R2), int(140 / R2), int(268 / R2)
_blk = np.zeros_like(water2); _blk[_sy0:_sy1, _sx0:_sx1] = True
cost = np.where(_blk & water2, 1e6, cost)
def pathfind(a, b, c, margin=None):
    s = (min(int(a[1] / R2), 1535), min(int(a[0] / R2), 2047)); e = (min(int(b[1] / R2), 1535), min(int(b[0] / R2), 2047))
    if margin is None: margin = int(max(30, .45 * math.hypot(s[0] - e[0], s[1] - e[1])))
    y0, y1 = max(min(s[0], e[0]) - margin, 0), min(max(s[0], e[0]) + margin + 1, c.shape[0]); x0, x1 = max(min(s[1], e[1]) - margin, 0), min(max(s[1], e[1]) + margin + 1, c.shape[1])
    pts, tot = route_through_array(c[y0:y1, x0:x1], (s[0] - y0, s[1] - x0), (e[0] - y0, e[1] - x0), fully_connected=True, geometric=True)
    return np.array(pts) + [y0, x0]
def smooth_path(pts):
    P = (pts[:, ::-1].astype(np.float32) + .5) * R2
    if len(P) > 8: P = nd.gaussian_filter1d(P, 2.0, axis=0, mode='nearest')
    out = [P[0]]; acc = 0
    for i in range(1, len(P)):
        acc += float(np.hypot(*(P[i] - P[i - 1])))
        if acc >= .4: out.append(P[i]); acc = 0
    if np.hypot(*(out[-1] - P[-1])) > .05: out.append(P[-1])
    return np.array(out)
def D(a, b): return math.hypot(a['x'] - b['x'], a['z'] - b['z'])
_zz = [1]
def switchback(P, g0=.11, wmax=.42):
    """v4: steep stretches become serpentines (alternating legs across the slope) instead of straight climbs"""
    out = [P[0]]
    for i in range(1, len(P)):
        a_, b_ = P[i - 1], P[i]; l = float(np.hypot(*(b_ - a_)))
        if l < 1e-3: continue
        dh = abs(float(H(b_[0], b_[1]) - H(a_[0], a_[1])))
        if dh / l <= g0: out.append(b_); continue
        m = max(2, int(math.ceil(l / .13))); need = dh / g0
        w = min(wmax, math.sqrt(max((need / m) ** 2 - (l / m) ** 2, 0)))
        ux, uz = (b_ - a_) / l; px, pz = -uz, ux
        for j in range(1, m):
            _zz[0] = -_zz[0]; t = j / m
            out.append(np.array([a_[0] + (b_[0] - a_[0]) * t + px * w * .5 * _zz[0], a_[1] + (b_[1] - a_[1]) * t + pz * w * .5 * _zz[0]]))
        out.append(b_)
    return np.array(out)
nodes = [q for q in places if q['kind'] in ('capital', 'city', 'village', 'district', 'landmark', 'fortline') and q.get('style') != 'volcano']
byname = {q['name']: q for q in nodes}
# v4: every road to Strömbah goes through Khara dûm (the gate of the dwarf mountains); humans + elves have main roads to Khara dûm
TRADE = [('Balahnur Şehir Kapısı', 'Narnia'), ('Balahnur', 'Blavinken Şehri'), ('Balahnur', 'Halldor'), ('Balahnur Şehir Kapısı', 'Kharadûm'), ('Kharadûm', 'Strömbah'), ('Strömbah', 'Dempur'),
         ('Kharadûm', 'Koumtagar'), ('Koumtagar', 'Gimbatul'), ('Gimbatul', 'Kharadûm'), ('Balahnur Şehir Kapısı', 'Gimbatul'), ('Gimbatul', 'Singulken'), ('Gimbatul', 'Arowhul'), ('Singulken', 'Arowhul'),
         ('Karasırt Kuleleri', 'Kharadûm'), ('Narnia', 'Karasırt Kuleleri'), ('Balahnur Liman Bölgesi', 'Balahnur')]
VIA = {('Balahnur Şehir Kapısı', 'Narnia'): [(335, 285), (378, 280), (422, 271), (456, 252), (484, 230), (515, 205), (545, 177), (555, 146), (556, 115)]}   # Phoenix's red line: the green valley between the two massifs
STROM_OK = {byid[i]['name'] for i in ('kharadum', 'dempur', 'varkhun') if i in byid}
edges = []
seen = set(tuple(sorted(t)) for t in TRADE)
for p in nodes:
    if p.get('parent'): continue
    others = sorted([q for q in nodes if q is not p and not q.get('parent') and (q['fac'] == p['fac'] or q['kind'] in ('capital', 'city'))], key=lambda q: D(p, q))
    k = 3 if p['kind'] in ('capital', 'city') else 3
    if p['id'] == 'strombah': continue
    others = [q for q in others if q['id'] != 'strombah' or p['name'] in STROM_OK]
    if p['kind'] == 'village': k = 4
    for q in others[:k]:
        t = tuple(sorted((p['name'], q['name'])))
        if t not in seen and D(p, q) < (170 if p['kind'] in ('capital', 'city') else 90): seen.add(t); edges.append((t[0], t[1], 'road' if p['kind'] in ('capital', 'city') and q['kind'] in ('capital', 'city') else 'path'))
roads = []; used = np.zeros_like(cost, bool); bridges = []
for kind_list in (('trade', [(a, b, 'trade') for a, b in TRADE]), ('road', [e for e in edges if e[2] == 'road']), ('path', [e for e in edges if e[2] == 'path'])):
    for a, b, t in kind_list[1]:
        A, B = byname[a], byname[b]
        c = np.where(used, cost * (.3 if t != 'trade' else .45), cost)
        wps = [(A['x'], A['z'])] + VIA.get((a, b), []) + [(B['x'], B['z'])]
        pts = np.concatenate([pathfind(wps[i], wps[i + 1], c if (a, b) not in VIA else cost)[(1 if i else 0):] for i in range(len(wps) - 1)])
        if (cost[pts[:, 0], pts[:, 1]] >= 1e6).any(): continue    # would cross the strait
        used[pts[:, 0], pts[:, 1]] = True
        # bridges: runs over water
        wat = water2[pts[:, 0], pts[:, 1]]
        if wat.any():
            lab_, n_ = nd.label(wat)
            for k in range(1, n_ + 1):
                ii = np.nonzero(lab_ == k)[0]; i0, i1 = max(ii[0] - 1, 0), min(ii[-1] + 1, len(pts) - 1)
                p0 = (pts[i0][::-1] + .5) * R2; p1 = (pts[i1][::-1] + .5) * R2
                bridges.append([round(float((p0[0] + p1[0]) / 2), 2), round(float((p0[1] + p1[1]) / 2), 2), round(float(math.atan2(p1[1] - p0[1], p1[0] - p0[0])), 3), round(float(np.hypot(*(p1 - p0))) + .3, 2)])
        sp = switchback(smooth_path(pts))
        roads.append({'a': a, 'b': b, 't': t, 'p': [[round(float(x), 2), round(float(z), 2)] for x, z in sp]})
log('roads', len(roads), 'bridges', len(bridges))
# sea lanes
wcost = np.where(land2, 1e5, 1 + 3 * np.exp(-nd.distance_transform_edt(water2) / 4))
SEA = [((255, 322), (538, 678)), ((255, 322), (125, 175)), ((538, 678), (800, 650)), ((800, 650), (862, 312)), ((255, 322), (560, 30))]
for a, b in SEA:
    pts = pathfind(a, b, wcost); sp = smooth_path(pts)
    roads.append({'a': '', 'b': '', 't': 'sea', 'p': [[round(float(x), 2), round(float(z), 2)] for x, z in sp[::3]]})
# ---------------- city layouts
INST = []        # (model, var, pal, x, z, rot, scale, flags)
SHIPS = []; SMOKE = []; STREETS = []; URBAN = []   # urban: (x,z,r) discs ; streets: polylines (paved)
MID = {n: i for i, n in enumerate(json.load(open(f'{OUT}/models.json'))['models'].keys())}
MB = json.load(open(f'{OUT}/models.json'))['models']
VAR = {'human': 0, 'dwarf': 1, 'elf': 2, 'halldor': 1, 'none': 0}
PAL = {'human': 0, 'dwarf': 0, 'elf': 1, 'halldor': 2, 'blav': 3, 'none': 0}
occ = {}     # spatial hash of occupied discs (cell 1 km)
def free(x, z, r):
    for i in range(int(x - r) - 1, int(x + r) + 2):
        for j in range(int(z - r) - 1, int(z + r) + 2):
            for (ox, oz, orr) in occ.get((i, j), ()):
                if (ox - x) ** 2 + (oz - z) ** 2 < (orr + r) ** 2: return False
    return True
def claim(x, z, r): occ.setdefault((int(x), int(z)), []).append((x, z, r))
def foot(m, s): bb = MB[m]['bb']; return max(bb[3] - bb[0], bb[5] - bb[2]) * s * .5
def ok_ground(x, z, maxs=.32):
    return L(x, z) and samp(dl4, x, z, R4) > .35 and S(x, z) < maxs and samp(riv4f, x, z, R4) < .05
VLET = 'abcdefgh'
HOUSES = {'human': [('ph_cottage', 22), ('ph_long', 12), ('ph_two', 16), ('ph_L', 10), ('ph_town', 8), ('ph_hip', 9), ('ph_towerhouse', 4), ('home_A', 10), ('home_B', 9)],
          'rural': [('ph_cottage', 30), ('ph_long', 18), ('ph_barn', 12), ('ph_L', 12), ('ph_hip', 10), ('home_A', 10), ('home_B', 8)],
          'dwarf': [('ph_stone', 34), ('ph_hip', 16), ('ph_cottage', 14), ('ph_long', 10), ('home_B', 14), ('home_A', 12)],
          'elf': [('elf_house', 30), ('elf_hall', 14), ('elf_tower', 12), ('ph_hip', 8), ('ph_cottage', 8), ('home_A', 14), ('home_B', 8)]}
HVAR = {'human': 'abcd', 'halldor': 'bcdc', 'blav': 'ccdd', 'dwarf': 'eeef', 'elf': 'gh'}
def pick_house(rr, fac, rural=False, pal=None):
    key = 'dwarf' if fac == 'dwarf' else 'elf' if fac == 'elf' else ('rural' if rural else 'human')
    L_ = HOUSES[key]; nm = [a for a, _ in L_]; w = np.array([b for _, b in L_], float); m = nm[rr.choice(len(nm), p=w / w.sum())]
    if not m.startswith(('ph_', 'elf_')): return m, None
    vs = HVAR['blav' if pal == 'blav' else fac if fac in HVAR else 'human']
    return m, 4 + VLET.index(vs[int(rr.integers(0, len(vs)))])
def place(m, x, z, rot, s, fac, pal=None, flags=0, force=False, pad=1.0, var=None):
    r = foot(m, s) * pad
    if not force and (not free(x, z, r) or not ok_ground(x, z)): return False
    claim(x, z, r)
    if var is not None:
        INST.append((MID[m], var, PAL[pal or fac], x, z, rot % 6.2832, s, flags)); return True
    INST.append((MID[m], VAR[fac] if m in ('home_A', 'home_B', 'church', 'castle', 'tower_A', 'tower_B', 'tower_base', 'tower_catapult', 'market', 'tavern', 'blacksmith', 'barracks', 'lumbermill', 'windmill', 'watermill', 'well', 'mine', 'archeryrange') else 3,
                 PAL[pal or fac], x, z, rot % 6.2832, s, flags))
    return True
def wall_line(pts, fac, pal=None, s=.2, towers_every=2.5, tower='tower_base', ts=None, gate_at=(), gap_at=(), gap_r=0):
    """walls along polyline pts (km) using wall_straight (2 units long)"""
    seg = 2 * s; acc = towers_every
    for i in range(len(pts) - 1):
        (ax, az), (bx, bz) = pts[i], pts[i + 1]; Lh = math.hypot(bx - ax, bz - az); n = max(1, int(Lh / seg + .5)); rot = -math.atan2(bz - az, bx - ax)
        for k in range(n):
            t = (k + .5) / n; x = ax + (bx - ax) * t; z = az + (bz - az) * t
            if not L(x, z) or samp(riv4f, x, z, R4) > .05: acc += Lh / n; continue
            if any(math.hypot(x - gx, z - gz) < gap_r for gx, gz in gap_at): acc += Lh / n; continue
            gate = any(math.hypot(x - gx, z - gz) < seg * .6 for gx, gz in gate_at)
            INST.append((MID['wall_straight_gate' if gate else 'wall_straight'], 3, PAL[pal or fac], x, z, rot, s * (Lh / n) / seg if not gate else s, 0)); claim(x, z, seg * .45)
            acc += Lh / n
            if acc >= towers_every: acc = 0; INST.append((MID[tower], VAR[fac], PAL[pal or fac], x, z, rot, ts or s * 1.3, 0)); claim(x, z, seg * .6)
def ring(cx, cz, r, n=None, wob=.08, seed=0):
    n = n or max(12, int(r * 6.283 / .45)); rr = np.random.default_rng(seed)
    ph = rr.random(3) * 6.283
    return [(cx + math.cos(a) * r * (1 + wob * math.sin(3 * a + ph[0]) + wob * .6 * math.sin(5 * a + ph[1])), cz + math.sin(a) * r * (1 + wob * math.sin(3 * a + ph[0]) + wob * .6 * math.sin(5 * a + ph[1]))) for a in np.linspace(0, 6.283, n + 1)]
def street_angle(x, z, cx, cz, spokes):
    a = math.atan2(z - cz, x - cx)
    # nearest spoke angle -> align to spoke (radial) or to ring (tangent)
    da = min(spokes, key=lambda s: abs(math.remainder(a - s, 6.283)))
    near_spoke = abs(math.remainder(a - da, 6.283)) * math.hypot(x - cx, z - cz) < .5
    return (-da if near_spoke else -(a + 1.5708))
def city(q, R, style, dens=1.0, walls=(), core=None, seed=1, landmarks=(), spacing=(.27, .62), house_s=.2, mix=None, treesok=False):
    cx, cz = q['x'], q['z']; fac = q['fac'] if q['fac'] != 'none' else 'human'; pal = 'blav' if style == 'blav' else None
    rr = np.random.default_rng(seed)
    spokes = list(rr.random() * 6.283 + np.arange(rr.integers(5, 9)) * 6.283 / rr.integers(5, 9))
    for s_ in spokes:
        STREETS.append([[round(cx + math.cos(s_) * t, 2), round(cz + math.sin(s_) * t, 2)] for t in np.linspace(.2, R * 1.05, max(3, int(R * 1.5)))])
    for rf in (.35, .7):
        STREETS.append([[round(x, 2), round(z, 2)] for x, z in ring(cx, cz, R * rf, max(16, int(R * 8)), .05, seed + 3)])
    URBAN.append((cx, cz, R))
    for (m, dx, dz, rot, s, fl) in landmarks:
        place(m, cx + dx, cz + dz, rot, s, fac, pal, fl, force=True)
    for wr in walls:
        wall_line(ring(cx, cz, R * wr, None, .06, seed + 7), fac, pal, s=.2, towers_every=1.6 if wr < .6 else 2.4, tower='tower_A' if style in ('elf',) else 'tower_base', ts=.26)
    mix = mix or [('home_A', 40), ('home_B', 34), ('tavern', 4), ('blacksmith', 4), ('well', 3), ('market', 3), ('church', 2), ('barracks', 1.5), ('lumbermill', 1), ('scaffolding', .8)]
    names = [m for m, _ in mix]; w = np.array([v for _, v in mix], float); w /= w.sum()
    s0, s1 = spacing
    gx = np.arange(cx - R, cx + R, s0)
    n_ok = 0
    for x in gx:
        for z in np.arange(cz - R, cz + R, s0):
            d = math.hypot(x - cx, z - cz) / R
            if d > 1: continue
            sp = s0 + (s1 - s0) * d ** 1.6
            if rr.random() > (s0 / sp) ** 2 * dens: continue
            jx, jz = x + (rr.random() - .5) * s0 * .7, z + (rr.random() - .5) * s0 * .7
            m = names[rr.choice(len(names), p=w)]; hv = None
            if m in ('home_A', 'home_B', 'tower_A') and (m != 'tower_A' or style == 'elf') and rr.random() < .85: m, hv = pick_house(rr, fac, d > .7, pal)
            if d > .75 and rr.random() < .04: m = rr.choice(['windmill', 'grain', 'lumbermill']); hv = None
            s = house_s * (.9 + rr.random() * .25)
            rot = street_angle(jx, jz, cx, cz, spokes) + (rr.random() - .5) * .25 + (math.pi if rr.random() < .5 else 0)
            fl = 1 if (m in ('blacksmith',) or (m.startswith('home') and rr.random() < .14)) else 0
            if place(m, jx, jz, rot, s * (1.0 if hv is None else .92), fac, pal, fl, var=hv): n_ok += 1
    return n_ok
def village(q, n, seed, R=1.4):
    fac = q['fac']; rr = np.random.default_rng(seed); cx, cz = q['x'], q['z']
    mixes = {'human': [('home_A', 40), ('home_B', 30), ('well', 4), ('tavern', 4), ('windmill', 4), ('lumbermill', 3), ('blacksmith', 3), ('church', 2)],
             'halldor': [('home_A', 40), ('home_B', 30), ('well', 4), ('tavern', 4), ('tower_base', 4), ('blacksmith', 4)],
             'dwarf': [('home_B', 40), ('home_A', 25), ('mine', 8), ('blacksmith', 10), ('tower_base', 4), ('well', 3)],
             'elf': [('home_A', 40), ('home_B', 20), ('tower_A', 10), ('well', 4), ('market', 3), ('church', 2)]}
    mix = mixes.get(fac, mixes['human']); names = [m for m, _ in mix]; w = np.array([v for _, v in mix], float); w /= w.sum()
    URBAN.append((cx, cz, R * .8))
    place('church' if fac != 'dwarf' else 'mine', cx, cz, rr.random() * 6.28, .21, fac, force=True)
    k = 0; tries = 0
    while k < n and tries < n * 12:
        tries += 1; a = rr.random() * 6.283; r = .3 + R * math.sqrt(rr.random())
        x, z = cx + math.cos(a) * r, cz + math.sin(a) * r; m = names[rr.choice(len(names), p=w)]; hv = None
        fl_ = 1 if (m == 'blacksmith' or (m.startswith('home') and rr.random() < .2)) else 0
        if m in ('home_A', 'home_B') and rr.random() < .85: m, hv = pick_house(rr, fac if fac != 'none' else 'human', True)
        s = .19 * (.9 + rr.random() * .2) * (1.0 if m != 'tower_A' else 1.1)
        if place(m, x, z, -(a + 1.57) + (rr.random() - .5) * .5, s, fac, None, fl_, var=hv): k += 1
    # fields ring marker
    q['fields'] = True
log('city gen start')
LM = []
# ---- Balahnur megacity
B = EDIT['balahnur']; bq = byid['balahnur']
bc_, bs_ = math.cos(B['rot']), math.sin(B['rot'])
def ellv(x, z): u = ((x - B['x']) * bc_ + (z - B['z']) * bs_) / B['a']; v = (-(x - B['x']) * bs_ + (z - B['z']) * bc_) / B['b']; return math.sqrt(u * u + v * v)
rr = np.random.default_rng(7); AVEN = []
# avenues: along the river both banks + cross avenues to districts
for did in ('balahnur-kuzey-sanayi-bolgesi', 'balahnur-liman-bolgesi', 'balahnur-sehir-kapisi', 'askar-universitesi'):
    # v4b: avenues follow the ground (gentle curves, cross the Valdoran on a bridge) and branch into side streets; houses are cleared off them later
    d_ = byid[did]; pts = pathfind((bq['x'], bq['z']), (d_['x'], d_['z']), cost)
    wat = water2[pts[:, 0], pts[:, 1]]
    if wat.any():
        lab_, n_ = nd.label(wat)
        for k in range(1, n_ + 1):
            ii = np.nonzero(lab_ == k)[0]; i0, i1 = max(ii[0] - 1, 0), min(ii[-1] + 1, len(pts) - 1)
            p0 = (pts[i0][::-1] + .5) * R2; p1 = (pts[i1][::-1] + .5) * R2
            bridges.append([round(float((p0[0] + p1[0]) / 2), 2), round(float((p0[1] + p1[1]) / 2), 2), round(float(math.atan2(p1[1] - p0[1], p1[0] - p0[0])), 3), round(float(np.hypot(*(p1 - p0))) + .3, 2)])
    P = smooth_path(pts); P = nd.gaussian_filter1d(P, 1.2, axis=0, mode='nearest') if len(P) > 4 else P
    AVEN.append(([[round(float(x), 2), round(float(z), 2)] for x, z in P], .1)); STREETS.append(AVEN[-1][0])
    for i in range(2, len(P) - 2, 3):
        t_ = P[i + 1] - P[i - 1]; t_ = t_ / max(np.hypot(*t_), 1e-6); n_v = np.array([-t_[1], t_[0]]) * (1 if (i // 3) % 2 else -1)
        L_ = .5 + rr.random() * .7; bend = (rr.random() - .5) * .5
        br = [P[i], P[i] + n_v * L_ * .5 + t_ * bend * .3, P[i] + n_v * L_ + t_ * bend]
        if all(L(*q) for q in br) and ellv(*br[-1]) < .97:
            AVEN.append(([[round(float(x), 2), round(float(z), 2)] for x, z in br], .06)); STREETS.append(AVEN[-1][0])
# outer and inner walls (ellipse)
def ell_pts(f, n=400):
    return [(B['x'] + (math.cos(a) * B['a'] * f) * bc_ - (math.sin(a) * B['b'] * f) * bs_ * (1 + .04 * math.sin(5 * a)),
             B['z'] + (math.cos(a) * B['a'] * f) * bs_ + (math.sin(a) * B['b'] * f) * bc_ * (1 + .04 * math.sin(5 * a))) for a in np.linspace(0, 6.283, n + 1)]
gate_pt = (byid['balahnur-sehir-kapisi']['x'], byid['balahnur-sehir-kapisi']['z'])
# landmarks: palace (castle huge) + cathedral + towers in the old town
bx, bz = bq['x'], bq['z']
LMK = [('castle', 0, 0, .5, .95, 0), ('tower_B', 1.5, .9, 0, .55, 0), ('tower_B', -1.3, 1.1, 0, .55, 0), ('tower_B', 1.2, -1.4, 0, .55, 0), ('tower_B', -1.4, -1.2, 0, .55, 0),
       ('church', 3.2, 2.2, .3, .7, 0), ('market', -2.8, 2.6, .2, .45, 0), ('market', 2.6, -3.0, 1.2, .45, 0), ('barracks', -3.4, -2.4, .7, .45, 0)]
for (m, dx, dz, rot, s, fl) in LMK: place(m, bx + dx, bz + dz, rot, s, 'human', None, fl, force=True)
# university campus (Askar)
uq = byid['askar-universitesi']
for (m, dx, dz, rot, s) in [('castle', 0, 0, 1.0, .55), ('church', 1.6, .8, 1.0, .5), ('church', -1.6, -.6, 1.0, .5), ('tower_B', 1.0, -1.4, 0, .42), ('tower_B', -.9, 1.5, 0, .42), ('tower_A', 2.3, -.6, 0, .36), ('well', 0, 1.9, 0, .3)]:
    place(m, uq['x'] + dx, uq['z'] + dz, rot, s, 'human', force=True)
claim(uq['x'], uq['z'], 3.0)
# gate: monumental gate on the outer wall
gq = byid['balahnur-sehir-kapisi']
_ow = np.array(ell_pts(1.0, 520)); _gi = int(np.argmin(np.hypot(_ow[:, 0] - gq['x'], _ow[:, 1] - gq['z'])))
GX, GZ = _ow[_gi]; _tg = _ow[min(_gi + 2, len(_ow) - 1)] - _ow[max(_gi - 2, 0)]; _tg = _tg / np.linalg.norm(_tg); ga = -math.atan2(_tg[1], _tg[0])
_nx, _nz = -_tg[1], _tg[0]
if math.hypot(GX + _nx - B['x'], GZ + _nz - B['z']) < math.hypot(GX - B['x'], GZ - B['z']): _nx, _nz = -_nx, -_nz     # outward normal
GATE_GAP = (float(GX), float(GZ))
INST.append((MID['wall_straight_gate'], 3, 0, GX, GZ, ga, 1.05, 4)); claim(GX, GZ, 1.4)
for sgn in (-1, 1):
    INST.append((MID['tower_B'], 0, 0, GX + sgn * _tg[0] * 1.25, GZ + sgn * _tg[1] * 1.25, ga, .85, 4)); claim(GX + sgn * _tg[0] * 1.25, GZ + sgn * _tg[1] * 1.25, .6)
    INST.append((MID['tower_A'], 0, 0, GX + sgn * _tg[0] * 2.1 - _nx * .25, GZ + sgn * _tg[1] * 2.1 - _nz * .25, ga, .6, 4))
    INST.append((MID['tower_base'], 0, 0, GX + sgn * _tg[0] * .9 + _nx * 1.1, GZ + sgn * _tg[1] * .9 + _nz * 1.1, ga, .5, 4))       # barbican
    INST.append((MID['wall_straight'], 3, 0, GX + sgn * _tg[0] * 1.65, GZ + sgn * _tg[1] * 1.65, ga, .32, 0))
    for fx_ in (.6, 1.9): INST.append((MID['flag_red'], 3, 0, GX + sgn * _tg[0] * fx_ + _nx * .3, GZ + sgn * _tg[1] * fx_ + _nz * .3, ga, .5, 0))
gq['x'], gq['z'] = round(float(GX - _nx * 1.2), 2), round(float(GZ - _nz * 1.2), 2)
# harbour: warehouses + market along the bay shore, ships in the bay
hq = byid['balahnur-liman-bolgesi']
for k in range(400):
    a = rr.random() * 6.283; r = rr.random() * 7; x, z = hq['x'] + math.cos(a) * r, hq['z'] + math.sin(a) * r
    if L(x, z) and samp(dl4, x, z, R4) < 1.4:
        m = rr.choice(['barracks', 'market', 'lumbermill', 'tavern', 'home_B'], p=[.3, .25, .15, .15, .15])
        place(m, x, z, rr.random() * 6.28, .24, 'human', None, 0)
for k in range(2000):
    if len([s for s in SHIPS if s[4] == 1]) >= 34: break
    a = rr.random() * 6.283; r = 1 + rr.random() * 12; x, z = hq['x'] - 6 + math.cos(a) * r, hq['z'] + math.sin(a) * r * .8
    if not L(x, z) and .25 < samp(dw4, x, z, R4) < 3.5 and samp(riv4f, x, z, R4) < .5:
        if all(math.hypot(x - s[0], z - s[1]) > .7 for s in SHIPS): SHIPS.append((round(x, 2), round(z, 2), round(rr.random() * 6.28, 2), round(.8 + rr.random() * .7, 2), 1))
# industry: forges and workshops with smoke
iq = byid['balahnur-kuzey-sanayi-bolgesi']
for k in range(900):
    a = rr.random() * 6.283; r = math.sqrt(rr.random()) * 6.5; x, z = iq['x'] + math.cos(a) * r, iq['z'] + math.sin(a) * r
    m = rr.choice(['blacksmith', 'lumbermill', 'barracks', 'scaffolding', 'home_B'], p=[.42, .2, .14, .08, .16])
    place(m, x, z, rr.random() * 6.28, .23, 'human', None, 1 if m == 'blacksmith' or rr.random() < .3 else 0)
wall_line(ell_pts(1.0, 520), 'human', s=.24, towers_every=2.2, tower='tower_base', ts=.34, gap_at=[GATE_GAP], gap_r=2.0)
wall_line(ell_pts(.34, 200), 'human', s=.22, towers_every=1.4, tower='tower_A', ts=.3)
# rest of the city: houses + shops, density falls off to the walls
mixB = [('home_A', 40), ('home_B', 36), ('tavern', 4), ('blacksmith', 3), ('well', 3), ('market', 3), ('church', 1.6), ('barracks', 1), ('lumbermill', .8), ('scaffolding', .6)]
names = [m for m, _ in mixB]; wB = np.array([v for _, v in mixB], float); wB /= wB.sum()
spB = [s_ for s_ in np.linspace(0, 6.283, 9)[:-1]]
nB = 0
for x in np.arange(B['x'] - 45, B['x'] + 45, .27):
    for z in np.arange(B['z'] - 40, B['z'] + 40, .27):
        e = ellv(x, z)
        if e > .985: continue
        sp = .27 + .5 * max(e - .25, 0) ** 1.4
        if rr.random() > (.27 / sp) ** 2: continue
        jx, jz = x + (rr.random() - .5) * .18, z + (rr.random() - .5) * .18
        m = names[rr.choice(len(names), p=wB)]; hv = None
        fl_ = 1 if (m == 'blacksmith' or (m.startswith('home') and rr.random() < .08)) else 0
        if m in ('home_A', 'home_B') and rr.random() < .8: m, hv = pick_house(rr, 'human', e > .8)
        if e > .8 and rr.random() < .03: m = rr.choice(['windmill', 'grain']); hv = None
        rot = B['rot'] * -1 + (math.pi / 2 if rr.random() < .5 else 0) + (rr.random() - .5) * .2
        if place(m, jx, jz, rot, .19 * (.92 + rr.random() * .2), 'human', None, fl_, var=hv): nB += 1
URBAN.append(('ell', B['x'], B['z'], B['a'], B['b'], B['rot']))
vp = np.array(EDIT['valdoran']); acc_b = 0
for i in range(len(vp) - 1):
    (ax, az), (bx_, bz_) = vp[i], vp[i + 1]; Ls = math.hypot(bx_ - ax, bz_ - az)
    for t in np.arange(0, Ls, .5):
        x, z = ax + (bx_ - ax) * t / Ls, az + (bz_ - az) * t / Ls; acc_b += .5
        if ellv(x, z) < .93 and acc_b > 4.5:
            acc_b = 0; bridges.append([round(x, 2), round(z, 2), round(math.atan2(bz_ - az, bx_ - ax) + 1.5708, 3), EDIT['valdoran_w'] + .5])
log('balahnur buildings', nB, 'total inst', len(INST))
# ---- other cities
seed = 100
for q in places:
    seed += 1
    if q.get('parent') or q['id'] == 'balahnur': continue
    k, f, st = q['kind'], q['fac'], q.get('style')
    if k == 'capital' and f == 'halldor':
        LMk = [('castle', 0, 0, 0, .8, 0), ('tower_B', 1.1, 1.1, 0, .5, 0), ('tower_B', -1.1, 1.1, 0, .5, 0), ('tower_B', 1.1, -1.1, 0, .5, 0), ('tower_B', -1.1, -1.1, 0, .5, 0), ('barracks', 2.2, 0, 1.57, .35, 0), ('barracks', -2.2, 0, 1.57, .35, 0)]
        city(q, 6.5, 'halldor', 1.0, walls=(.42, .95), seed=seed, landmarks=LMk, mix=[('home_A', 35), ('home_B', 35), ('barracks', 6), ('blacksmith', 6), ('tower_base', 3), ('tavern', 3), ('well', 3), ('archeryrange', 1)])
    elif k == 'capital' and f == 'dwarf':     # Strömbah: the city is inside the mountain; giant gate in the south face + forecourt
        gx_, gz_ = SGATE; grot = -math.atan2(SUZ, SUX) + 1.5708; px_, pz_ = -SUZ, SUX
        INST.append((MID['wall_straight_gate'], 3, 0, gx_, gz_, grot, 3.4, 4)); claim(gx_, gz_, 3.6)
        for sgn in (-1, 1):
            INST.append((MID['tower_B'], 1, 0, gx_ + sgn * px_ * 4.0, gz_ + sgn * pz_ * 4.0, grot, 2.2, 4))
            INST.append((MID['tower_base'], 1, 0, gx_ + sgn * px_ * 6.2 - SUX * .9, gz_ + sgn * pz_ * 6.2 - SUZ * .9, grot, 1.5, 4))
            for kk in range(1, 4): INST.append((MID['wall_straight'], 3, 0, gx_ + sgn * px_ * (4.0 + kk * 1.9) - SUX * .4 * kk, gz_ + sgn * pz_ * (4.0 + kk * 1.9) - SUZ * .4 * kk, grot, 1.0, 0))
        q['gate'] = [round(gx_, 2), round(gz_, 2), round(grot, 3)]
        cx0, cz0 = gx_ + SUX * 3.2, gz_ + SUZ * 3.2
        for (m, a_, r_, s_) in [('barracks', -1.0, 1.4, .4), ('barracks', 1.0, 1.4, .4), ('market', 0, 2.4, .36), ('blacksmith', -1.9, 2.2, .3), ('blacksmith', 1.9, 2.4, .3), ('tavern', -.5, 3.4, .28), ('well', .4, 1.2, .22),
                                ('tower_base', -2.8, 1.0, .4), ('tower_base', 2.8, 1.0, .4), ('home_B', -1.2, 3.6, .22), ('home_B', 1.4, 3.6, .22), ('home_A', 2.4, 3.2, .22), ('home_A', -2.6, 3.0, .22), ('scaffolding', 0, 4.4, .3)]:
            place(m, gx_ + px_ * a_ * 1.3 + SUX * (r_ + 1.2), gz_ + pz_ * a_ * 1.3 + SUZ * (r_ + 1.2), grot + (math.pi if r_ > 2.9 else 0), s_, 'dwarf', None, 1 if m == 'blacksmith' else 0, force=True)
        STREETS.append([[round(gx_ + SUX * t, 2), round(gz_ + SUZ * t, 2)] for t in np.linspace(.6, 5.5, 8)])
        URBAN.append((cx0, cz0, 2.6))
        # mine adits + watchtowers on the mountain flanks
        kk = 0
        for _try in range(200):
            if kk >= 10: break
            a = rng.random() * 6.283; r_ = 5 + rng.random() * 8; x, z = SM['x'] + math.cos(a) * r_, SM['z'] + math.sin(a) * r_
            if S(x, z) > .3: continue
            kk += 1
            place('mine' if kk % 3 else 'tower_A', x, z, -a, .32 if kk % 3 else .38, 'dwarf', None, 1 if kk % 3 else 0, force=True)
    elif k == 'capital' and f == 'elf':       # Arowhul: white spires among trees
        LMk = [('castle', 0, 0, 0, .75, 0), ('tower_A', 1.0, .4, 0, .55, 0), ('tower_A', -.8, .9, 0, .62, 0), ('tower_A', .3, -1.1, 0, .66, 0), ('tower_B', -1.6, -.8, 0, .5, 0), ('church', 2.4, 1.4, .5, .5, 0), ('market', -2.2, 2.2, .1, .4, 0)]
        city(q, 6.5, 'elf', .7, walls=(.9,), seed=seed, landmarks=LMk, mix=[('home_A', 30), ('home_B', 18), ('tower_A', 16), ('tower_B', 6), ('market', 3), ('church', 2), ('well', 3)], spacing=(.32, .8), treesok=True)
    elif k == 'city' and st == 'blavinken':
        LMk = [('church', 0, 0, .4, .95, 0), ('castle', 1.8, -1.0, .2, .6, 0), ('tower_A', -1.2, 1.0, 0, .6, 0), ('tower_A', 1.2, 1.4, 0, .66, 0), ('tower_A', -1.6, -1.0, 0, .58, 0), ('tower_B', 2.6, 1.2, 0, .45, 0)]
        city(q, 5.0, 'blav', 1.1, walls=(.5, .92), seed=seed, landmarks=LMk, mix=[('home_B', 38), ('home_A', 30), ('tower_A', 6), ('church', 3), ('tavern', 4), ('blacksmith', 4), ('well', 3)])
    elif k == 'city' and f == 'human':        # Narnia
        LMk = [('castle', 0, 0, 0, .6, 0), ('church', 1.6, 1.0, .5, .5, 0), ('market', -1.4, 1.4, 0, .4, 0), ('tower_B', 1.2, -1.3, 0, .45, 0)]
        city(q, 4.5, 'human', 1.0, walls=(.55,), seed=seed, landmarks=LMk)
    elif k == 'city' and f == 'dwarf' and q['id'] == 'kharadum':
        pass   # built below (gate + town)
    elif k == 'city' and f == 'dwarf':
        mine_heavy = q['id'] == 'dempur'
        LMk = [('castle', 0, 0, .2, .7, 0), ('mine', 1.6, -1.0, .4, .55, 1), ('blacksmith', -1.4, .8, 0, .32, 1), ('tower_B', 1.1, 1.3, 0, .45, 0)]
        if mine_heavy: LMk += [('mine', -1.8, -1.6, 2.0, .55, 1), ('mine', 2.6, .9, 1.0, .5, 1), ('scaffolding', -.4, -2.2, 0, .35, 0)]
        city(q, 3.8, 'dwarf', .85, walls=(.6,), seed=seed, landmarks=LMk, mix=[('home_B', 35), ('home_A', 20), ('blacksmith', 14), ('mine', 8 if mine_heavy else 4), ('tower_base', 5), ('tavern', 3), ('well', 2)], spacing=(.3, .7))
    elif k == 'city' and f == 'elf':
        LMk = [('tower_A', 0, 0, 0, .6, 0), ('tower_A', .9, .6, 0, .5, 0), ('tower_A', -.8, .7, 0, .52, 0), ('church', 1.6, -1.0, .2, .45, 0), ('market', -1.5, -1.2, .4, .36, 0)]
        city(q, 4.0, 'elf', .65, walls=(), seed=seed, landmarks=LMk, mix=[('home_A', 30), ('home_B', 15), ('tower_A', 14), ('market', 3), ('well', 3), ('church', 1.5)], spacing=(.34, .85), treesok=True)
    elif k == 'village':
        village(q, int(rng.integers(16, 34)), seed)
    elif k == 'landmark' and st == 'outpost':
        for (m, dx, dz, s) in [('tower_B', 0, 0, .45), ('barracks', .7, .3, .25), ('archeryrange', -.6, .6, .25), ('tent', .4, -.7, .3), ('tent', -.5, -.6, .3)]: place(m, q['x'] + dx, q['z'] + dz, rng.random() * 6.28, s, 'human', force=True)
        wall_line(ring(q['x'], q['z'], 1.3, 18, .05, seed), 'human', s=.14, towers_every=1.2, tower='tower_base', ts=.18)
# ---- Kharadûm: giant gate into the dwarf mountains (toward Strömbah) + town before it
kq = byid['kharadum']; sq = byid['strombah']
dx, dz = sq['x'] - kq['x'], sq['z'] - kq['z']; Ld = math.hypot(dx, dz); ux, uz = dx / Ld, dz / Ld
# t169: sit the monumental gate ON the main road into the mountains (first gate), slightly lower-right of prior seat
_road = None
for _r in roads:
    if {_r.get('a'), _r.get('b')} == {'Kharadûm', 'Strömbah'} or (_r.get('a') == 'Kharadûm' and 'Strömbah' in str(_r.get('b'))) or (_r.get('b') == 'Kharadûm' and 'Strömbah' in str(_r.get('a'))):
        _road = _r.get('p') or []; break
if not _road:
    for _r in roads:
        pts = _r.get('p') or []
        if any(math.hypot(px - kq['x'], pz - kq['z']) < 8 for px, pz in pts) and any(math.hypot(px - sq['x'], pz - sq['z']) < 25 for px, pz in pts):
            _road = pts; break
if _road:
    # pick a point ~8–14 km along the road from Kharadûm toward Strömbah
    best, bestd = None, 1e9
    for px, pz in _road:
        d0 = math.hypot(px - kq['x'], pz - kq['z'])
        if 7.5 <= d0 <= 16 and d0 < bestd:
            # prefer slightly lower-right (higher x, higher z) relative to the old axial seat
            best, bestd = (px, pz), d0
    if best is None:
        # fallback: nearest road point ~10 km out
        for px, pz in _road:
            d0 = math.hypot(px - kq['x'], pz - kq['z'])
            if abs(d0 - 11) < bestd: best, bestd = (px, pz), abs(d0 - 11)
    gx_, gz_ = best if best else (kq['x'] + ux * 10, kq['z'] + uz * 10)
    # nudge lower-right onto the carriageway centre
    gx_ += 1.2; gz_ += 0.8
else:
    gx_, gz_ = kq['x'] + ux * 10 + 1.2, kq['z'] + uz * 10 + 0.8
grot = -math.atan2(uz, ux) + 1.5708
INST.append((MID['wall_straight_gate'], 3, 0, gx_, gz_, grot, 1.25, 4)); claim(gx_, gz_, 1.6)     # flag 4: "monumental" (no LOD drop)
px_, pz_ = -uz, ux
for sgn in (-1, 1):
    INST.append((MID['tower_B'], 1, 0, gx_ + sgn * px_ * 1.9, gz_ + sgn * pz_ * 1.9, 0, 1.0, 4))
    for k in range(1, 6): INST.append((MID['wall_straight'], 3, 0, gx_ + sgn * px_ * (1.9 + k * 1.0), gz_ + sgn * pz_ * (1.9 + k * 1.0), grot, .55, 0))
kq['gate'] = [round(gx_, 2), round(gz_, 2), round(grot, 3)]
city(kq, 2.8, 'dwarf', .8, walls=(), seed=901, landmarks=[('barracks', 0, 0, grot, .35, 0), ('blacksmith', 1.0, .6, 0, .3, 1), ('market', -1.0, .5, 0, .3, 0)], mix=[('home_B', 35), ('home_A', 25), ('blacksmith', 10), ('tavern', 4), ('well', 3), ('scaffolding', 3)], spacing=(.3, .7))
# ---- Karasırt Kuleleri: line of dwarf tower-forts + walls along the human/dwarf border, south -> north
krq = byid['karasirt-kuleleri']
bh = (fac2 == 2) & nd.binary_dilation(fac2 == 1, iterations=2)
ys, xs = np.nonzero(bh); bx2 = (xs + .5) * R2; bz2 = (ys + .5) * R2
sel = (np.abs(bx2 - krq['x']) < 70) & (np.abs(bz2 - krq['z']) < 75)
bx2, bz2 = bx2[sel], bz2[sel]
order = np.argsort(bz2); bx2, bz2 = bx2[order], bz2[order]
line = []
for zc in np.arange(bz2.min(), bz2.max(), 3.0):
    m = (bz2 >= zc) & (bz2 < zc + 3)
    if m.sum(): line.append((float(np.median(bx2[m])) + 3.5, zc + 1.5))
line = line[::-1]    # south -> north
sm = nd.gaussian_filter1d(np.array(line), 1.5, axis=0, mode='nearest')
line = [(float(x), float(z)) for x, z in sm]
wall_line(line, 'dwarf', s=.38, towers_every=1.8, tower='tower_base', ts=.6)
forts = []
acc_ = 0
for i in range(len(line)):
    if i == 0 or acc_ >= 9:
        x, z = line[i]; acc_ = 0
        for (m, dx_, dz_, s, fl) in [('tower_B', 0, 0, .95, 4), ('tower_catapult', 1.2, .7, .6, 0), ('barracks', -1.1, .8, .34, 0), ('tower_A', .5, -1.2, .8, 4), ('tower_base', -.6, -1.0, .6, 0)]:
            place(m, x + dx_, z + dz_, 0, s, 'dwarf', None, fl, force=True)
        forts.append([round(x, 2), round(z, 2)])
    else: acc_ += math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])
krq['line'] = [[round(x, 2), round(z, 2)] for x, z in line]; krq['forts'] = forts
mid = line[len(line) // 2]; krq['x'], krq['z'] = round(mid[0], 2), round(mid[1], 2)
log('karasirt line pts', len(line), 'forts', len(forts))
# ---- Deathwing'in İni: neutral volcano; a small dwarf visitors' camp at the foot (south-west shore)
dq = byid['deathwing-in-ini']; dq['x'], dq['z'] = VX, VZ
for k in range(60):
    a = 3.6 + (rng.random() - .5) * 1.2; r = 6.0 + rng.random() * 1.6; x, z = VX + math.cos(a) * r, VZ + math.sin(a) * r
    place(rng.choice(['tent', 'tent', 'crate_A_big', 'barrel', 'resource_stone']), x, z, rng.random() * 6.28, .22, 'none', None, 0)
SMOKE.append((VX, VZ, 2, 3))   # (x, z, kind 2 = volcano, size)
# ---- Tidehaven Adacıkları: tiny elf fishing settlements on the islets
tq = byid['tidehaven-adaciklari']
lab4, n4 = nd.label(land4)
ys, xs = np.nonzero(land4[int((tq['z'] - 60) / R4):int((tq['z'] + 60) / R4), int((tq['x'] - 90) / R4):int((tq['x'] + 90) / R4)])
comps = set(lab4[int((tq['z'] - 60) / R4) + ys, int((tq['x'] - 90) / R4) + xs].tolist())
tide = 0
for cid in comps:
    cy, cx = nd.center_of_mass(lab4 == cid) if False else (None, None)
for cid in list(comps)[:40]:
    m = lab4 == cid; area = m.sum() * R4 * R4
    if area > 900: continue
    zz, xx = np.nonzero(m); cx, cz = (xx.mean() + .5) * R4, (zz.mean() + .5) * R4
    nh = int(min(14, 4 + area / 8)); k = 0
    for t in range(nh * 10):
        i = rng.integers(len(xx)); x, z = (xx[i] + .5) * R4, (zz[i] + .5) * R4
        if place(rng.choice(['home_A', 'home_A', 'home_B', 'well']), x, z, rng.random() * 6.28, .17, 'elf', None, 0): k += 1
        if k >= nh: break
    for t in range(200):
        a = rng.random() * 6.283; r = math.sqrt(area / 3.14) + .5 + rng.random() * 1.5; x, z = cx + math.cos(a) * r, cz + math.sin(a) * r
        if not L(x, z) and samp(dw4, x, z, R4) > .2:
            SHIPS.append((round(x, 2), round(z, 2), round(rng.random() * 6.28, 2), .45, 0)); tide += 1
            if tide % 3 == 0: break
log('tidehaven boats', tide)
# ---- boats near coastal cities
for q in places:
    if q['kind'] in ('city', 'capital', 'village') and not q.get('parent') and q['id'] != 'balahnur' and samp(dl4, q['x'], q['z'], R4) < 9:
        c = 0
        for t in range(300):
            a = rng.random() * 6.283; r = 2 + rng.random() * 8; x, z = q['x'] + math.cos(a) * r, q['z'] + math.sin(a) * r
            if not L(x, z) and .25 < samp(dw4, x, z, R4) < 2.5 and all(math.hypot(x - s[0], z - s[1]) > .8 for s in SHIPS):
                SHIPS.append((round(x, 2), round(z, 2), round(rng.random() * 6.28, 2), .7 if q['kind'] != 'village' else .45, 0)); c += 1
                if c >= (5 if q['kind'] != 'village' else 2): break
log('ships', len(SHIPS), 'instances', len(INST))
# ---------------- v4 harbours: piers + docks at Balahnur's harbour and at coastal / riverside settlements
def shore_dir(x, z):
    """unit vector from land toward the nearest water (via gradient of the land-distance field)"""
    e = .3; gx_ = samp(dl4, x + e, z, R4) - samp(dl4, x - e, z, R4); gz_ = samp(dl4, x, z + e, R4) - samp(dl4, x, z - e, R4); l = math.hypot(gx_, gz_)
    return (-gx_ / l, -gz_ / l) if l > 1e-6 else (None, None)
NPIER = 0
def harbour(cx, cz, R, n, seed, big=False):
    global NPIER
    rr = np.random.default_rng(seed); got = []
    for t in range(n * 500):
        if len(got) >= n: break
        a = rr.random() * 6.283; r = rr.random() * R; x, z = cx + math.cos(a) * r, cz + math.sin(a) * r
        if not L(x, z) or samp(dl4, x, z, R4) > .45: continue
        if any(math.hypot(x - gx, z - gz) < (.9 if big else 1.4) for gx, gz in got): continue
        ux, uz = shore_dir(x, z)
        if ux is None or L(x + ux * .7, z + uz * .7): continue
        sc = (.42 if big else .3) * (.85 + rr.random() * .3)
        INST.append((MID['pier'], 4, 0, x + ux * sc * .95, z + uz * sc * .95, -math.atan2(uz, ux), sc, 0)); got.append((x, z)); NPIER += 1
        if rr.random() < (.5 if big else .3):
            ox, oz = x - ux * .35 + uz * .3, z - uz * .35 - ux * .3
            if free(ox, oz, .25): place(rr.choice(['dock', 'ph_long', 'ph_barn']), ox, oz, -math.atan2(uz, ux), .3 if big else .22, 'human', force=True, var=4 + int(rr.integers(0, 3)))
        if big and rr.random() < .35:
            sx_, sz_ = x + ux * sc * 2.2 + uz * .25, z + uz * sc * 2.2 - ux * .25
            if not L(sx_, sz_): SHIPS.append((round(sx_, 2), round(sz_, 2), round(-math.atan2(uz, ux) + 1.57, 2), round(.7 + rr.random() * .4, 2), 1))
    return len(got)
harbour(hq['x'] - 3, hq['z'], 11, 26, 77, big=True)
for q in places:
    if q['kind'] in ('city', 'capital', 'village') and not q.get('parent') and q['id'] not in ('balahnur', 'strombah'):
        near_w = samp(dl4, q['x'], q['z'], R4) < 5 or samp(riv4f, q['x'], q['z'], R4) > .01
        if near_w: harbour(q['x'], q['z'], 5.5 if q['kind'] != 'village' else 3.5, 4 if q['kind'] != 'village' else 2, sum(map(ord, q['id'])) * 7 % 9999)
log('piers', NPIER)
# ---------------- v4 strait outposts: big Human Empire watchtowers / lighthouses on the strait shores (narrows near the two Haliç villages)
OUTP = []
_cand = []
for zz_ in np.arange(312, 376, .5):
    for xx_ in np.arange(140, 268, .5):
        if L(xx_, zz_) and samp(dl4, xx_, zz_, R4) < .3 and samp(riv4f, xx_, zz_, R4) < .01:
            # headland score: share of water within 2.5 km
            w_ = sum(not L(xx_ + 2.5 * math.cos(a), zz_ + 2.5 * math.sin(a)) for a in np.linspace(0, 6.283, 12, endpoint=False))
            _cand.append((w_, xx_, zz_))
_cand.sort(key=lambda c: -c[0])
for w_, x, z in _cand:
    if len(OUTP) >= 13: break
    if w_ < 5 or any(math.hypot(x - ox, z - oz) < 9 for ox, oz in OUTP): continue
    ux, uz = shore_dir(x, z); ux, uz = (ux or 0), (uz or 1)
    tx_, tz_ = x - ux * .45, z - uz * .45
    INST.append((MID['lighthouse' if len(OUTP) % 3 == 1 else 'watch_big'], 4 + (0 if len(OUTP) % 2 else 2), 0, tx_, tz_, -math.atan2(uz, ux), .55, 4)); claim(tx_, tz_, .7)
    rr_ = np.random.default_rng(len(OUTP) + 50)
    for k_ in range(int(rr_.integers(1, 3))):
        a_ = math.atan2(-uz, -ux) + (rr_.random() - .5) * 2.2; hx, hz = tx_ + math.cos(a_) * .75, tz_ + math.sin(a_) * .75
        if L(hx, hz): place(rr_.choice(['ph_long', 'ph_cottage', 'barracks']), hx, hz, a_, .2, 'human', force=True, var=4 + int(rr_.integers(0, 4)))
    INST.append((MID['flag_red'], 3, 0, tx_ + uz * .3, tz_ - ux * .3, 0, .45, 0))
    OUTP.append((x, z))
log('strait outposts', len(OUTP))
# ---------------- v4 rocks on steep slopes and rocky ground (mountains, coasts), Blavinken cliff coast
ROCKS = ['rk_tall_b', 'rk_tall_e', 'rk_tall_h', 'rk_large_c', 'rk_large_e', 'st_tall_d', 'st_large_d']
rrk = np.random.default_rng(4242); nrk = 0
rk_p = np.clip((slope4 - .2) * 2.5, 0, 1) * land4 * (h4 > .2) * (1 - np.clip(bm4, 0, 1))
ys_, xs_ = np.nonzero(rrk.random(rk_p.shape) < rk_p * .09)
for yi, xi in zip(ys_, xs_):
    x, z = (xi + rrk.random()) * R4, (yi + rrk.random()) * R4
    if not free(x, z, .12): continue
    m = ROCKS[int(rrk.integers(0, len(ROCKS)))]
    INST.append((MID[m], 3, 0, x, z, rrk.random() * 6.28, .45 + rrk.random() * .9, 0)); claim(x, z, .1); nrk += 1
    if nrk > 26000: break
bq_ = byid.get('blavinken-sehri'); ncl = 0
if bq_:
    for zz_ in np.arange(bq_['z'] - 70, bq_['z'] + 70, .6):
        for xx_ in np.arange(bq_['x'] - 80, bq_['x'] + 80, .6):
            if math.hypot(xx_ - bq_['x'], zz_ - bq_['z']) > 75 or not L(xx_, zz_) or samp(dl4, xx_, zz_, R4) > .45: continue
            if rrk.random() > .55: continue
            ux, uz = shore_dir(xx_, zz_)
            if ux is None: continue
            INST.append((MID['rk_cliff' if rrk.random() < .6 else 'rk_cliff2'], 3, 0, xx_ - ux * .1, zz_ - uz * .1, -math.atan2(uz, ux) + 1.5708 + (rrk.random() - .5) * .5, .28 + rrk.random() * .25, 0)); ncl += 1
log('rocks', nrk, 'blavinken cliffs', ncl)
# ---------------- v3 farmsteads: windmill + 1-2 buildings + 5-10 fields; mostly in the warm south, around towns and outside Balahnur's walls
FIELDS = []; FARMS = []
road_near = nd.binary_dilation(used, iterations=1)
lat_of = lambda z: z / 768
def field_ok(x, z, w, l, rot):
    c, s_ = math.cos(rot), math.sin(rot)
    for fx, fz in ((0, 0), (.5, .5), (-.5, .5), (.5, -.5), (-.5, -.5)):
        px = x + c * fx * w - s_ * fz * l; pz = z + s_ * fx * w + c * fz * l
        if not L(px, pz) or S(px, pz) > .16 or samp(dl4, px, pz, R4) < .5 or samp(riv4f, px, pz, R4) > .02 or H(px, pz) > 1.6: return False
        if road_near[min(int(pz / R2), 1535), min(int(px / R2), 2047)]: return False
        if ellv(px, pz) < 1.04 or samp(pool4f, px, pz, R4) > .01: return False
    return free(x, z, math.hypot(w, l) * .42)
def farmstead(x, z, rr, fac='human'):
    if not ok_ground(x, z, .13) or not free(x, z, 1.2) or road_near[min(int(z / R2), 1535), min(int(x / R2), 2047)] or ellv(x, z) < 1.05: return False
    th = rr.random() * 3.1416; c, s_ = math.cos(th), math.sin(th)
    fw, fl_ = .62 + rr.random() * .4, .38 + rr.random() * .26
    cells = [(i, j) for i in range(-2, 3) for j in range(-2, 3) if (i, j) != (0, 0)]; rr.shuffle(cells)
    want = int(rr.integers(5, 11)); got = []
    for (i, j) in cells:
        if len(got) >= want: break
        gx_, gz_ = i * (fw + .05), j * (fl_ + .05)
        px, pz = x + c * gx_ - s_ * gz_, z + s_ * gx_ + c * gz_
        w_, l_ = fw * (.85 + rr.random() * .3), fl_ * (.85 + rr.random() * .3)
        if field_ok(px, pz, w_, l_, th): got.append([round(px, 3), round(pz, 3), round(w_, 3), round(l_, 3), round(th, 3), int(rr.integers(0, 6))])
    if len(got) < 4: return False
    place('windmill', x + c * .12, z + s_ * .12, -th, .2, fac, force=True)
    place('home_A', x - c * .18 + s_ * .12, z - s_ * .18 - c * .12, -th + 1.57, .17, fac, force=True)
    if rr.random() < .6: place(rr.choice(['grain', 'home_B', 'lumbermill']), x + s_ * .2, z - c * .2, -th, .16, fac, force=True)
    for g in got: FIELDS.append(g); claim(g[0], g[1], math.hypot(g[2], g[3]) * .42)
    FARMS.append((x, z)); return True
rrf = np.random.default_rng(808)
for q in places:
    if q['kind'] not in ('village', 'city', 'capital') or q.get('parent') or q['id'] in ('balahnur', 'strombah'): continue
    if q['fac'] == 'dwarf' and q['kind'] != 'village': continue
    north = lat_of(q['z']) < .3
    n_ = {'village': 4, 'city': 9, 'capital': 12}[q['kind']]
    if north: n_ = 1 if rrf.random() < .2 else 0
    if q['fac'] == 'dwarf': n_ = 2
    R0 = {'village': 2.2, 'city': 5.5, 'capital': 7.5}[q['kind']]; k_ = 0
    for t in range(n_ * 25):
        a = rrf.random() * 6.283; r_ = R0 + rrf.random() * 7
        if farmstead(q['x'] + math.cos(a) * r_, q['z'] + math.sin(a) * r_, rrf, q['fac'] if q['fac'] in ('human', 'elf', 'dwarf', 'halldor') else 'human'): k_ += 1
        if k_ >= n_: break
# outside Balahnur's walls: a belt of big farms
for t in range(1400):
    a = rrf.random() * 6.283; e_ = 1.06 + rrf.random() * .5
    x = B['x'] + math.cos(a) * B['a'] * e_ * bc_ - math.sin(a) * B['b'] * e_ * bs_; z = B['z'] + math.cos(a) * B['a'] * e_ * bs_ + math.sin(a) * B['b'] * e_ * bc_
    farmstead(x, z, rrf)
    if len(FARMS) > 260: break
# countryside farms (warm south weighted, few in the cold north)
for t in range(9000):
    x, z = 20 + rrf.random() * 980, 20 + rrf.random() * 730
    fc_ = FACat(x, z)
    if fc_ not in (1, 3, 4): continue
    if rrf.random() > (np.clip((lat_of(z) - .3) * 2.6, 0, 1.0) if lat_of(z) >= .3 else .012): continue
    farmstead(x, z, rrf, {1: 'human', 3: 'elf', 4: 'halldor'}[fc_])
    if len(FARMS) > 700: break
log('farms', len(FARMS), 'fields', len(FIELDS))
# ---------------- v3 minor roads: farm tracks to the nearest road + forest shortcuts (worse quality, meandering)
trk_cost = np.where(land2, (1 + 6 * sl2 + 120 * sl2 ** 2) * (.6 + .8 * meander), 1e5); trk_cost = np.where(narrow, 60.0, trk_cost)
trk_cost = np.where(_blk & water2, 1e6, trk_cost)
uy, ux = np.nonzero(used); from scipy.spatial import cKDTree
rt = cKDTree(np.c_[ux, uy])
ntr = 0
for (x, z) in FARMS:
    d_, i_ = rt.query([x / R2, z / R2])
    if d_ * R2 < .6 or d_ * R2 > 16: continue
    tx_, tz_ = (ux[i_] + .5) * R2, (uy[i_] + .5) * R2
    pts = pathfind((x, z), (tx_, tz_), trk_cost, margin=12)
    if len(pts) < 3 or (trk_cost[pts[:, 0], pts[:, 1]] >= 1e5).any(): continue
    roads.append({'a': '', 'b': '', 't': 'track', 'p': [[round(float(a_), 2), round(float(b_), 2)] for a_, b_ in switchback(smooth_path(pts))]}); ntr += 1
    used[pts[:, 0], pts[:, 1]] = True
    if ntr % 25 == 0: uy, ux = np.nonzero(used); rt = cKDTree(np.c_[ux, uy])
# forest shortcuts between nearby settlements (straight-ish through woods, not along the main roads)
vil = [q for q in nodes if q['kind'] in ('village', 'city') and not q.get('parent')]
for p in vil:
    for q in sorted(vil, key=lambda q: D(p, q))[1:3]:
        if 12 < D(p, q) < 55 and rrf.random() < .7:
            pts = pathfind((p['x'], p['z']), (q['x'], q['z']), trk_cost)
            if (trk_cost[pts[:, 0], pts[:, 1]] >= 1e6).any(): continue
            roads.append({'a': '', 'b': '', 't': 'track', 'p': [[round(float(a_), 2), round(float(b_), 2)] for a_, b_ in smooth_path(pts)]}); ntr += 1
log('tracks', ntr)
# ---------------- v3 icebergs around Ankaltvarg (glacier islands)
BERGS = []
aq = byid.get('ankaltvarg-buzul-adalari')
if aq:
    for t in range(6000):
        x, z = aq['x'] + (rrf.random() - .5) * 110, aq['z'] + (rrf.random() - .5) * 90
        if x < 2 or z < 2: continue
        dw_ = samp(dw4, x, z, R4)
        if L(x, z) or dw_ < .25 or dw_ > 14 or rrf.random() > 1.2 - dw_ / 12: continue
        if all((x - b[0]) ** 2 + (z - b[1]) ** 2 > .5 for b in BERGS[-40:]):
            BERGS.append([round(x, 2), round(z, 2), round(.08 + rrf.random() ** 2.2 * .9, 2), round(rrf.random() * 6.28, 2), int(rrf.integers(0, 3))])
        if len(BERGS) >= 420: break
log('icebergs', len(BERGS))
# ---------------- v4b road post-pass (Phoenix playtest): natural curves, merge overlapping roads into junctions,
# roads end on the city street net instead of running over it, and nothing (houses, trees) stands on a road
def _dense(P, step=.05):
    P = np.asarray(P, np.float64); out = [P[:1]]
    for i in range(1, len(P)):
        l = float(np.hypot(*(P[i] - P[i - 1]))); m = max(1, int(l / step)); t = (np.arange(1, m + 1) / m)[:, None]
        out.append(P[i - 1] + (P[i] - P[i - 1]) * t)
    return np.concatenate(out)
_cn1, _cn2 = gnoise(3.2, 811), gnoise(3.2, 812)
def _curve(P, amp=.22):
    P = _dense(P, .1); n = len(P)
    if n < 6: return P
    T = np.gradient(P, axis=0); T /= np.maximum(np.hypot(T[:, 0], T[:, 1]), 1e-6)[:, None]; Nn = np.c_[-T[:, 1], T[:, 0]]
    sL = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]; ramp = np.clip(np.minimum(sL, sL[-1] - sL) / 1.2, 0, 1)
    out = P.copy()
    for i in range(n):
        x, z = P[i]; dv = np.array([samp(_cn1, x, z, R4) - .5, samp(_cn2, x, z, R4) - .5]) * 2 * amp
        off = float(dv @ Nn[i]) * ramp[i]; q = P[i] + Nn[i] * off
        if abs(off) > .01 and L(q[0], q[1]) and L(*(P[i] + Nn[i] * off * 1.6)) and S(q[0], q[1]) < S(x, z) + .08: out[i] = q
    out = nd.gaussian_filter1d(out, 1.5, axis=0, mode='nearest'); out[0], out[-1] = P[0], P[-1]
    return out[::3] if len(out) > 8 else out
_RANK = {'trade': 0, 'road': 1, 'path': 2, 'track': 3}
_land_r = [r for r in roads if r['t'] != 'sea']; _sea_r = [r for r in roads if r['t'] == 'sea']
_land_r.sort(key=lambda r: _RANK[r['t']])
_net = [_dense(s_, .05) for s_ in STREETS if len(s_) > 1]; _netT = cKDTree(np.concatenate(_net)) if _net else None
_new = []; _nmerge = 0; _pend = []
for r in _land_r:
    P = _curve(r['p']) if r['t'] != 'trade' or (r['a'], r['b']) not in VIA else _dense(r['p'], .4)
    if _pend: _net.extend(_pend); _pend = []; _netT = cKDTree(np.concatenate(_net))
    thr = {'trade': .2, 'road': .26, 'path': .3, 'track': .3}[r['t']]
    if _netT is None: runs = [P]
    else:
        Pd = _dense(P, .05); dd, ii = _netT.query(Pd); NETP = _netT.data
        near = dd < thr; runs = []; i = 0
        while i < len(Pd):
            if near[i]: i += 1; continue
            j = i
            while j < len(Pd) and not near[j]: j += 1
            seg = Pd[i:j]
            if i > 0: seg = np.r_[NETP[ii[i - 1]][None], seg]          # junction onto the existing road / street
            if j < len(Pd): seg = np.r_[seg, NETP[ii[j]][None]]
            if len(seg) >= 3 and float(np.hypot(*(seg[-1] - seg[0]))) > .25: runs.append(seg[::4] if len(seg) > 8 else seg)
            i = j
        if near.any(): _nmerge += 1
    for seg in runs:
        seg = np.asarray(seg); _new.append({'a': r['a'], 'b': r['b'], 't': r['t'], 'p': [[round(float(x), 2), round(float(z), 2)] for x, z in seg]}); _pend.append(_dense(seg, .05))
roads[:] = _new + _sea_r
_RD = []; _RH = []
for r in roads:
    if r['t'] == 'sea': continue
    d_ = _dense(r['p'], .04); _RD.append(d_); _RH.append(np.full(len(d_), {'trade': .17, 'road': .12, 'path': .075, 'track': .05}[r['t']]))
for _p, _w in AVEN: d_ = _dense(_p, .04); _RD.append(d_); _RH.append(np.full(len(d_), _w))
_RD = np.concatenate(_RD); _RH = np.concatenate(_RH); _RT = cKDTree(_RD)
_KEEP_M = {MID[m] for m in MID if re.match(r'^(wall|bridge|pier|dock|ship|boat|flag|fisle|elf_bridge|lighthouse|watch_big|tower_B|tower_base)', m)}
_MBL = list(MB.values())
_nb = 0; _inst2 = []
for it in INST:
    if it[0] not in _KEEP_M and not (it[7] & 4):
        dd, ii = _RT.query((it[3], it[4]))
        bb = _MBL[it[0]]['bb']; fr = max(bb[3] - bb[0], bb[5] - bb[2]) * it[6] * .45
        if dd < _RH[ii] + fr + .015: _nb += 1; continue
    _inst2.append(it)
INST[:] = _inst2
log('road post-pass: roads', len(roads), 'merged', _nmerge, 'buildings removed from roads', _nb)
# ---------------- masks (4096): R dirt roads, G stream beds, B farm fields, A urban ground (streets = 1)
SS = 2
def raster(lines_w, size=(GW, GH), ss=SS):
    im = Image.new('L', (size[0] * ss, size[1] * ss), 0); d = ImageDraw.Draw(im)
    for pts, w, val in lines_w:
        P_ = [(x / R4 * ss, z / R4 * ss) for x, z in pts]
        if len(P_) > 1: d.line(P_, fill=val, width=max(1, int(round(w / R4 * ss))), joint='curve')
    return np.asarray(im.resize(size, Image.BOX)).astype(np.float32) / 255
RW = {'trade': .34, 'road': .24, 'path': .15, 'track': .1}
road_m = raster([(r['p'], RW[r['t']], 255 if r['t'] != 'track' else 170) for r in roads if r['t'] != 'sea'])
road_m = np.clip(nd.gaussian_filter(road_m, .5) * 1.25, 0, 1)
street_m = raster([(s_, .16, 255) for s_ in STREETS])
# terrain cut along roads (roads sit in gentle benches, not on knife edges)
rc = np.clip(nd.gaussian_filter(np.maximum(road_m, street_m * .6), 2.0) * 3, 0, 1)
hs = nd.gaussian_filter(h4, 1.2 / R4)
h4 = np.where(land4, h4 * (1 - .7 * rc) + hs * .7 * rc, h4)
urb = np.zeros_like(h4)
for u in URBAN:
    if u[0] == 'ell':
        _, ex_, ez_, ea, eb, er = u; cc, ss_ = math.cos(er), math.sin(er)
        uu = ((WX - ex_) * cc + (WZ - ez_) * ss_) / ea; vv = (-(WX - ex_) * ss_ + (WZ - ez_) * cc) / eb
        urb = np.maximum(urb, np.clip((1.0 - np.sqrt(uu * uu + vv * vv)) / .12, 0, 1) * .55)
    else:
        cx, cz, r = u; x0, x1 = max(int((cx - r * 1.3) / R4), 0), int((cx + r * 1.3) / R4); z0, z1 = max(int((cz - r * 1.3) / R4), 0), int((cz + r * 1.3) / R4)
        d = np.hypot(WX[z0:z1, x0:x1] - cx, WZ[z0:z1, x0:x1] - cz)
        urb[z0:z1, x0:x1] = np.maximum(urb[z0:z1, x0:x1], np.clip((r - d) / (.3 * r), 0, 1) * .5)
urb = np.maximum(urb, street_m * (urb > .05)) * land4
# fields (v3): exact field rectangles (drawn as crisp meshes in the viewer); raster only to keep trees off them
fim = Image.new('L', (GW, GH), 0); fdr = ImageDraw.Draw(fim)
for (x, z, w_, l_, th, cr) in FIELDS:
    c, s_ = math.cos(th), math.sin(th)
    fdr.polygon([((x + c * a_ * w_ / 2 - s_ * b_ * l_ / 2) / R4, (z + s_ * a_ * w_ / 2 + c * b_ * l_ / 2) / R4) for a_, b_ in ((-1, -1), (1, -1), (1, 1), (-1, 1))], fill=255)
fld = np.asarray(fim).astype(np.float32) / 255
_u = ((WX - B['x']) * bc_ + (WZ - B['z']) * bs_) / B['a']; _v = (-(WX - B['x']) * bs_ + (WZ - B['z']) * bc_) / B['b']; _e = np.sqrt(_u * _u + _v * _v)
patch = nd.gaussian_filter(rng.random((GH // 8, GW // 8)).astype(np.float32), 1.2); patch = nd.zoom(patch, 8, order=1)
patch = (patch - patch.min()) / (patch.max() - patch.min())
if bq_:
    _bd = np.hypot(WX - bq_['x'], WZ - bq_['z'])
    _bk = np.clip((78 - _bd) / 10, 0, 1) * land4
    h4 = np.where(land4, h4 + _bk * .085 * np.clip(dl4 / .25, 0, 1) ** .6, h4)
log('masks')
# ---------------- trees
lat = WZ / 768
hz = h4
forest = np.zeros_like(h4); ftype = np.zeros(h4.shape, np.uint8)     # 1 normal, 2 dark (Blavinken), 3 Karduwh, 4 Singulken/Louteberehn (elf)
fnoise = nd.zoom(nd.gaussian_filter(np.random.default_rng(5).random((GH // 16, GW // 16)).astype(np.float32), 1.0), 16, order=1)
fnoise = (fnoise - fnoise.min()) / (fnoise.max() - fnoise.min())
# v3: forest shapes follow the land: valleys + stream banks + slopes, ragged multi-scale edges, clearings
valley = np.clip((nd.gaussian_filter(h4, 3.0 / R4) - h4) * 5, -1, 1)
ripar = np.clip(nd.gaussian_filter(strm4, 4) * 2.5, 0, 1)
n45, n14, n4, n15 = gnoise(45, 41), gnoise(14, 42), gnoise(4, 43), gnoise(1.5, 44)
blobs = np.zeros_like(h4)
for p in SRCP['places']:
    if p['kind'] != 'forest': continue
    kind = 2 if p.get('style') == 'dark' else 3 if 'Karduwh' in p['name'] else 4 if p['name'].startswith(('Singulken', 'Louteberehn')) else 1
    for (bx_, by_) in p.get('blobs', [[p['px'], p['py']]]):
        r = 36 if p.get('blobs') else 30
        if kind == 3: r = 40
        bb = np.exp(-((WX - bx_ * KPP) ** 2 + (WZ - by_ * KPP) ** 2) / (r * r))
        ftype[bb > blobs] = kind; blobs = np.maximum(blobs, bb)
fshape = blobs * 1.25 + .5 * (n14 - .5) + .32 * (n4 - .5) + .14 * (n15 - .5) + .22 * valley + .2 * ripar - .25 * np.clip(-valley * 2, 0, 1)
forest = np.clip((fshape - .42) / .16, 0, 1)
wsuit = .5 * n45 + .32 * n14 + .18 * n4 + .2 * valley + .28 * ripar + .12 * np.clip(slope4 * 5, 0, 1) - .1 * np.clip(-valley * 3, 0, 1)
wood = np.clip((wsuit - .55) / .1, 0, 1) * np.clip((wsuit - .55) / .1 + .2 * (n15 - .5), 0, 1)
treeline = 2.25 - .55 * np.clip((0.33 - lat) / .2, 0, 1)
hillwood = np.clip((slope4 - .05) * 5, 0, 1) * np.clip((hz - .12) * 4, 0, 1) * np.clip((treeline - hz) * 2, 0, 1) * np.clip((fnoise - .3) * 3, 0, 1)
grove = np.clip((patch - .55) * 4, 0, 1) * np.clip((fnoise - .4) * 3, 0, 1)
dens = 24 * forest + 6.5 * wood + 4 * hillwood + 2.0 * grove + .6 * n4 + .1                     # trees per km2
dens *= land4 * (dl4 > .35) * (slope4 < .85) * np.clip((treeline - hz) * 3, 0, 1) * (1 - np.clip(road_m * 3, 0, 1)) * (1 - np.clip(strm4 * 2, 0, 1) * .6)
# t168 B: thin trees with altitude on steep mountain slopes (conifer belt only)
dens *= np.where((hz > 1.0) & (slope4 > .12), np.clip(1.15 - (hz - 1.0) * 0.55, 0.15, 1), 1)
dens *= 1 - np.clip(fld * 1.5, 0, 1)
fmim = Image.new('L', (GW, GH), 0); fmd = ImageDraw.Draw(fmim)
for (x, z) in FARMS: fmd.ellipse([(x - 2.0) / R4, (z - 2.0) / R4, (x + 2.0) / R4, (z + 2.0) / R4], fill=255)
farmcl = nd.gaussian_filter(np.asarray(fmim).astype(np.float32) / 255, 2.0)
dens *= 1 - .85 * farmcl * (1 - forest * .5)
dens *= 1 - pool4
north_snow = np.clip((0.26 - lat) / .08, 0, 1)
dens *= 1 - .6 * north_snow
# keep settlements clear (elf cities keep their trees)
urb_cut = np.clip(urb * 2.2, 0, 1)
elfland = nd.zoom((fac2 == 3).astype(np.float32), 2, order=0)
dens *= 1 - urb_cut * (1 - .55 * elfland)
dens *= 1 - np.clip(bm4 * 1.2, 0, 1) * (np.clip((1.0 - _e) * 6, 0, 1))       # nothing inside Balahnur
dens[np.hypot(WX - VX, WZ - VZ) < 9] = 0
_sw = byid.get('dornensumpf-batakligi')
if _sw:     # v3: Dornensumpf - dense stands of dead / twisted swamp trees between the pools
    _sd = np.hypot(WX - _sw['x'], WZ - _sw['z'])
    dens += 13 * np.clip((22 - _sd) / 6, 0, 1) * (1 - np.clip(pool4 * 2.5, 0, 1)) * land4 * (dl4 > .35) * (.4 + .9 * n4)
_fcls = np.zeros(h4.shape, np.uint8)
_fcls[(lat < .36) | (h4 > 1.15)] = 1
_fcls[ftype == 2] = 5; _fcls[ftype == 3] = 3; _fcls[elfland > .5] = 4
if _sw: _fcls[np.hypot(WX - _sw['x'], WZ - _sw['z']) < 24] = 2
_sc = down(dens * (1 - forest * .85), 2); _cls = _fcls[::2, ::2]
Image.fromarray(np.stack([np.clip(_sc / 24 * 255, 0, 255).astype(np.uint8), (_cls * 40).astype(np.uint8), np.clip(down(forest, 2) * 255, 0, 255).astype(np.uint8)], -1), 'RGB').save(f'{OUT}/veg.png', optimize=True)
cnt = rng.poisson(dens * R4 * R4)
ys, xs = np.nonzero(cnt)
reps = cnt[ys, xs]
ys = np.repeat(ys, reps); xs = np.repeat(xs, reps)
N = len(xs)
tx = (xs + rng.random(N)) * R4; tz = (ys + rng.random(N)) * R4
_dd, _ii = _RT.query(np.c_[tx, tz]); _ok = _dd > _RH[_ii] + .035      # v4b: no tree stands on a road
xs, ys, tx, tz = xs[_ok], ys[_ok], tx[_ok], tz[_ok]; N = len(xs); log('trees removed from roads', int((~_ok).sum()))
th = h4[ys, xs]; tl = lat[ys, xs]; ft = ftype[ys, xs] * (forest[ys, xs] > .15); fc = elfland[ys, xs] > .5
dwarfland = nd.zoom((fac2 == 2).astype(np.float32), 2, order=0)[ys, xs] > .5
u_ = rng.random(N); sp = np.zeros(N, np.uint8); hgt = np.zeros(N, np.float32); tint = np.zeros(N, np.uint8)
broad = rng.integers(0, 3, N); pine = 3 + rng.integers(0, 3, N); twist = 6 + rng.integers(0, 2, N); dead = 8 + rng.integers(0, 2, N)
north = (tl < .36) | (th > 1.15) | dwarfland
alpine = th > 1.2   # t168: high slopes -> pine only (lower bar so mid-slopes aren't garish)
# defaults: temperate mixed
sp[:] = np.where(u_ < .58, broad, np.where(u_ < .9, pine, 10 + (u_ > .97)))
sp = np.where(north, np.where(u_ < .82, pine, np.where(u_ < .92, broad, 10)), sp)
sp = np.where(alpine, pine, sp)
m = ft == 2; sp = np.where(m, np.where(u_ < .45, dead, np.where(u_ < .92, pine, 10)), sp)            # Blavinken: dead + dark pines
m3 = ft == 3; sp = np.where(m3, np.where(u_ < .7, broad, np.where(u_ < .9, twist, 11)), sp)          # Karduwh: colourful broadleaf + twisted
m4 = (ft == 4) | (fc & (ft == 0)); sp = np.where(m4, np.where(u_ < .72, broad, np.where(u_ < .86, twist, np.where(u_ < .93, pine, 11))), sp)
swamp = byid.get('dornensumpf-batakligi')
ms = np.zeros(N, bool)
if swamp:
    ms = np.hypot(tx - swamp['x'], tz - swamp['z']) < 24; sp = np.where(ms, np.where(u_ < .45, dead, np.where(u_ < .75, twist, np.where(u_ < .9, 10, broad))), sp)
hgt = np.where(sp <= 2, .30 + .16 * rng.random(N), np.where(sp <= 5, .34 + .22 * rng.random(N), np.where(sp <= 7, .34 + .16 * rng.random(N), np.where(sp <= 9, .26 + .12 * rng.random(N), .07 + .05 * rng.random(N)))))
hgt *= np.where(north & (sp >= 3) & (sp <= 5), 1.1, 1.0)
# ancient giants in Karduwh
giant = m3 & (rng.random(N) < .005)
sp = np.where(giant, twist, sp); hgt = np.where(giant, 1.1 + 1.0 * rng.random(N), hgt)
# tints: 0 natural, 1 deep green, 2 fresh yellow-green, 3 autumn orange, 4 crimson, 5 gold, 6 rose, 7 violet, 8 dark pine, 9 ashen
tint = np.where(sp <= 2, rng.choice([0, 0, 1, 2], N), 0).astype(np.uint8)
tint = np.where((sp >= 3) & (sp <= 5), np.where(rng.random(N) < .5, 8, 0), tint)
tint = np.where(m3 & (sp <= 7) & ~alpine, rng.choice([3, 4, 5, 6, 7, 3, 5, 2, 0], N), tint)
tint = np.where(m4 & (sp <= 2) & ~alpine, rng.choice([0, 2, 5, 3, 0], N), tint)
tint = np.where(alpine, np.where(rng.random(N) < .55, 8, 0), tint)   # t168: no garish tints on high slopes
tint = np.where(giant, rng.choice([4, 6, 7, 5], N), tint)
tint = np.where(m & (sp <= 9), 9, tint)
tint = np.where(ms, rng.choice([10, 10, 11, 9, 1], N), tint)
hgt = np.where(ms & (sp <= 9), hgt * .8, hgt)
# palms: warm southern beaches (Lorenval's long beach) + southern islands
lq = byid.get('lorenval')
beach = land4 & (dl4 < 1.8) & (h4 < .12) & (slope4 < .2) & ((lat > .62) | (np.hypot(WX - (lq['x'] if lq else -999), WZ - (lq['z'] if lq else -999)) < 30))
pd_ = beach * (6 + 20 * np.clip((n4 - .3) * 2, 0, 1)) * (1 - np.clip(urb * 3, 0, 1)) * (1 - np.clip(road_m * 3, 0, 1))
pc = rng.poisson(pd_ * R4 * R4); pys, pxs = np.nonzero(pc); pr_ = pc[pys, pxs]; pys = np.repeat(pys, pr_); pxs = np.repeat(pxs, pr_); NP = len(pxs)
tx = np.r_[tx, (pxs + rng.random(NP)) * R4]; tz = np.r_[tz, (pys + rng.random(NP)) * R4]
sp = np.r_[sp, np.where(rng.random(NP) < .55, 12, 13)].astype(np.uint8); hgt = np.r_[hgt, .2 + .14 * rng.random(NP)]; tint = np.r_[tint, np.zeros(NP, np.uint8)]
N = N + NP
log('palms', NP)
order = np.argsort(tz * 1024 + tx)
trees = np.zeros(N, dtype=[('x', '<u2'), ('z', '<u2'), ('s', 'u1'), ('h', 'u1'), ('t', 'u1'), ('r', 'u1')])
trees['x'] = np.clip(tx / 1024 * 65535, 0, 65535); trees['z'] = np.clip(tz / 768 * 65535, 0, 65535); trees['s'] = sp; trees['h'] = np.clip(hgt * 100, 1, 255); trees['t'] = tint
trees['r'] = rng.integers(0, 256, N)
trees = trees[order]
open(f'{OUT}/trees.bin', 'wb').write(trees.tobytes())
log('trees', N, 'giants', int(giant.sum()), np.bincount(sp, minlength=14).tolist())
# ---------------- exports: heights, normals, masks, factions, aux, colour tiles
h4 = np.where(land4, np.maximum(h4, 0.004), h4)
h2 = down(h4, 2)
q = np.clip((h2 - HMIN) / (HMAX - HMIN) * 65535, 0, 65535).astype(np.uint16)
Image.fromarray(np.stack([(q >> 8).astype(np.uint8), (q & 255).astype(np.uint8), np.zeros_like(q, np.uint8)], -1)).save(f'{OUT}/height.png', optimize=True)
gy, gx = np.gradient(np.maximum(h4, -0.05) * EX, R4)
n = np.stack([-gx, np.ones_like(gx), -gy], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
Image.fromarray(((n * .5 + .5) * 255).clip(0, 255).astype(np.uint8)).save(f'{OUT}/normal.webp', quality=92, method=4)
mask = np.stack([road_m, np.clip(strm4, 0, 1), fld * .35, urb], -1)
Image.fromarray((mask * 255).clip(0, 255).astype(np.uint8), 'RGBA').save(f'{OUT}/mask.webp', lossless=True, quality=60, method=4)
def soft(m_): return np.clip(nd.gaussian_filter(m_.astype(np.float32), 1.2) * 255, 0, 255).astype(np.uint8)
poolA = np.clip(nd.gaussian_filter(down(pool4, 2), .5) * 255 * 1.3, 0, 255).astype(np.uint8)
Image.fromarray(np.stack([soft(fac2 == 1), soft(fac2 == 2), soft(fac2 == 3), 255 - poolA], -1), 'RGBA').save(f'{OUT}/fac.png', optimize=True)
dw2 = down(dw4, 2); landsoft = np.clip(nd.gaussian_filter(land2.astype(np.float32), .6) * 255, 0, 255).astype(np.uint8)
SUN = np.array(EDIT.get('sun', [-0.78, 0.52, 0.2])); SUN = SUN / np.linalg.norm(SUN)
hz2 = np.maximum(h2, 0) * EX; sx, sz = SUN[0], SUN[2]; hor = math.hypot(sx, sz); tanE = SUN[1] / hor; ux_, uz_ = sx / hor, sz / hor
shade = np.zeros_like(hz2)
for k in range(1, 260):
    t = k * R2 * (1 if k < 60 else 1.6); ox, oz = int(round(ux_ * t / R2)), int(round(uz_ * t / R2))
    sh_ = np.roll(np.roll(hz2, -oz, 0), -ox, 1)
    shade = np.maximum(shade, np.clip((sh_ - hz2 - t * tanE) / .25, 0, 1))
shade = nd.gaussian_filter(shade, .8)
sun_lit = (255 * (1 - shade * .85)).astype(np.uint8)
Image.fromarray(np.stack([soft(fac2 == 4), landsoft, np.clip(np.sqrt(np.clip(dw2 / 40, 0, 1)) * 255, 0, 255).astype(np.uint8), sun_lit], -1), 'RGBA').save(f'{OUT}/aux.png', optimize=True)
np.save(f'{CACHE if False else C}fac2.npy', fac2)
# ---------------- v4 water types: sea / lake / river (with flow direction) / swamp water -> wat.png (0.5 km)
from skimage.graph import MCP_Geometric
water4 = ~land4
dtw = nd.distance_transform_edt(water4) * R4
wl = nd.maximum_filter(dtw, size=int(2.2 / R4))
_core = dtw > 2.5                                     # a disc of r=1.6 km fits -> wide water; its dilation back = wide water incl. shores
wide = water4 & (nd.distance_transform_edt(~_core) * R4 <= 2.65)
river = (water4 & ~wide) | (riv4 & water4)
_rl, _rn = nd.label(river); _rs = np.bincount(_rl.ravel()); _rs[0] = 0
river = river & (_rs[_rl] > 250)
rest = water4 & ~river
labw, nw = nd.label(rest)
border = np.unique(np.r_[labw[0], labw[-1], labw[:, 0], labw[:, -1]]); border = border[border > 0]
sea = np.isin(labw, border); lake = rest & ~sea
_ls = np.bincount(labw.ravel()); small = lake & (_ls[labw] < 900)       # narrow arms with wider spots stay river
river = river | (small & nd.binary_dilation(river, iterations=3)); lake = lake & ~river
wtype = np.zeros(h4.shape, np.uint8); wtype[lake] = 1; wtype[river] = 2
if _sw: wtype[water4 & (np.hypot(WX - _sw['x'], WZ - _sw['z']) < 26) & (wtype != 0)] = 3
costw = np.where(river | lake, np.where(lake, .3, 1.0), np.inf); costw[sea] = 1.0
starts = np.argwhere(sea & nd.binary_dilation(river | lake, iterations=1))
fl = np.zeros_like(h4); fx = np.zeros_like(h4); fz = np.zeros_like(h4)
if len(starts):
    mcp = MCP_Geometric(np.where(np.isfinite(costw), costw, -1))
    cum, _ = mcp.find_costs([tuple(p) for p in starts[::3]])
    cum = np.where(np.isfinite(cum) & (cum < 1e8), cum, np.nan)
    cs = nd.gaussian_filter(np.nan_to_num(cum, nan=0.0), 2.0)
    gzc, gxc = np.gradient(cs); gl = np.hypot(gxc, gzc) + 1e-6
    fx = np.where(river, -gxc / gl, 0); fz = np.where(river, -gzc / gl, 0)
fx = nd.gaussian_filter(fx, 1.5); fz = nd.gaussian_filter(fz, 1.5)
bank = np.clip(dtw / .8, 0, 1)
wt2 = wtype[::2, ::2]
Image.fromarray(np.stack([(wt2 * 64 + np.clip(down(bank, 2) * 63, 0, 63)).astype(np.uint8), np.clip(down(fx, 2) * 127 + 128, 0, 255).astype(np.uint8), np.clip(down(fz, 2) * 127 + 128, 0, 255).astype(np.uint8)], -1), 'RGB').save(f'{OUT}/wat.png', optimize=True)   # R = type*64 + bank(0-63)
log('water types: river', int(river.sum()), 'lake', int(lake.sum()), 'swamp', int((wtype == 3).sum()))
log('height/normal/mask written')
SRC = '/workspace/map3d_src/OnlyHoraghfus_Test/Horaghfus-Main_'
T = np.asarray(Image.open(SRC + 'Color_Transparent.png').convert('RGBA'))
col = T[..., :3].astype(np.float32); a = (T[..., 3] >= 250)
a = nd.binary_opening(a, iterations=2)
land8 = nd.zoom(land4, 2, order=0)
seabed = np.array([70, 104, 102], np.float32)
c = np.where(land8[..., None], col, seabed)
c = np.clip(c, 0, 255).astype(np.uint8)
im = Image.fromarray(c); del T, col, c
im.resize((2048, 1536), Image.LANCZOS).save(f'{OUT}/color_lo.webp', quality=86, method=5)
for ty in range(3):
    for tx_ in range(4):
        im.crop((tx_ * 2048, ty * 2048, tx_ * 2048 + 2048, ty * 2048 + 2048)).save(f'{OUT}/c_{tx_}_{ty}.webp', quality=86, method=5)
log('colour tiles')
# ---------------- buildings.bin
binst = np.zeros(len(INST), dtype=[('m', 'u1'), ('v', 'u1'), ('p', 'u1'), ('f', 'u1'), ('x', '<f4'), ('z', '<f4'), ('r', '<f2'), ('s', '<f2')])
for i, (m_, v_, p_, x, z, r, s, f) in enumerate(INST): binst[i] = (m_, v_, p_, f, x, z, r, s)
open(f'{OUT}/buildings.bin', 'wb').write(binst.tobytes())
# ---------------- places3d.json + editable yerler.json
OLD = {p['id']: p for p in json.load(open('/workspace/Ulunavir-Timeline/assets/map/places.json'))['places']}
FAC = {
 'human': {'name': 'İnsan İmparatorluğu', 'label': 'İNSAN\nİMPARATORLUĞU', 'cap': 'Balahnur', 'tag': 'İmparatorluk', 'tt': 'f', 'col': '#d8453b', 'id': 1},
 'dwarf': {'name': 'Cüceler', 'cap': 'Strömbah', 'tag': 'Cüceler', 'tt': 'f', 'col': '#4f9de8', 'id': 2},
 'elf': {'name': 'Elf Krallığı', 'cap': 'Arowhul', 'tag': 'Elfler', 'tt': 'f', 'col': '#f0d050', 'id': 3},
 'halldor': {'name': 'Halldor', 'cap': 'Halldor', 'tag': 'Halldor krallığı', 'tt': 'p', 'col': '#c9ccd6', 'id': 4,
             'note': 'İnsan İmparatorluğu’ndan yeni ayrılıp bağımsızlığını ilan eden krallık. Bir kale şehir ve çevresindeki köylerden oluşur.'},
}
for k, f in FAC.items():
    lab_, n_ = nd.label(fac2 == f['id']); sz = np.bincount(lab_.ravel()); sz[0] = 0; mm = lab_ == sz.argmax()
    ys_, xs_ = np.nonzero(mm); f['x'] = round(float(xs_.mean()) * .5, 1); f['z'] = round(float(ys_.mean()) * .5, 1); f['area'] = int((fac2 == f['id']).sum() * .25)
NOTES = {
 'deathwing-in-ini': 'Kıtanın kuzeydoğusunda, kızıl adadaki etkin yanardağ. Hiçbir faction’a ait değil; cüceler sık sık ziyaret eder ama yasal olarak tarafsız topraktır.',
 'tidehaven-adaciklari': 'Elflere ait küçük adacıklar. Üzerlerinde küçük balıkçı yerleşimleri var.',
 'kharadum': 'Cüce dağlarının ana girişi: Strömbah’a giden yolu kapatan dev kapı ve önündeki kasaba.',
 'karasirt-kuleleri': 'İnsan sınırı boyunca dağların eteğinde güneyden kuzeye uzanan cüce kule-kaleleri ve surlar hattı.',
 'koumtagar': 'Cücelerin şehirlerinden biri.',
 'balahnur': 'İnsan İmparatorluğu’nun başkenti ve diyarın en büyük şehri: bir uçtan öbür uca at arabasıyla günler süren dev bir megakent. Valdoran Nehri şehrin ortasından geçip limana dökülür.',
 'balahnur-kuzey-sanayi-bolgesi': 'Balahnur’un kuzeyindeki atölye ve demirhane semti.', 'balahnur-liman-bolgesi': 'Balahnur’un körfez kıyısındaki liman semti.',
 'balahnur-sehir-kapisi': 'Balahnur’un doğu surundaki anıtsal şehir kapısı.', 'askar-universitesi': 'Balahnur’un batı yakasındaki üniversite semti.',
 'folken': 'İnsan İmparatorluğu’na bağlı köy (Falkenried’den ayrı bir köy).', 'falkenried': 'İnsan İmparatorluğu’na bağlı köy (Folken’den ayrı bir köy).',
}
outp = []
for q in places:
    o = dict(id=q['id'], name=q['name'], kind=q['kind'], fac=q['fac'], x=round(float(q['x']), 2), z=round(float(q['z']), 2))
    for k in ('tag', 'pid', 'note', 'style', 'parent', 'line', 'forts', 'gate'):
        if q.get(k) is not None: o[k] = q[k]
    if q['id'] in NOTES and not o.get('note'): o['note'] = NOTES[q['id']]
    if q.get('pid') in OLD:
        p0 = OLD[q['pid']]; o['sub'] = p0.get('sub', ''); o['desc'] = p0.get('desc', [])[:2]; o['ph'] = p0.get('ph', [])[:6]; o['links'] = p0.get('links', [])[:8]; o['facts'] = p0.get('facts', [])[:4]
    outp.append(o)
# yerler.json: the one hand-editable file (names, lore, tags). Kept across bakes; new places are appended.
for o in outp:
    e = Y.get(o['id'])
    if e is None:
        Y[o['id']] = {k: o[k] for k in ('name', 'note', 'tag', 'sub') if o.get(k)}
        if o.get('desc'): Y[o['id']]['desc'] = o['desc']
Y = {'_nasıl': 'Bu dosyayı düzenleyerek 3D haritadaki yer adlarını ve açıklamalarını değiştirebilirsin. Anahtar = yer kimliği (değiştirme). Alanlar: name (ad), note (kısa açıklama), desc (paragraf listesi), sub (alt başlık), tag (etiket kartı adı). Silinen alanlar varsayılana döner. Ayrıntı: README.md',
     **{k: v for k, v in Y.items() if not k.startswith('_')}}
json.dump(Y, open(YF, 'w'), ensure_ascii=False, indent=1)
json.dump({'places': outp, 'factions': FAC, 'roads': roads, 'bridges': bridges, 'ships': SHIPS, 'smoke': SMOKE, 'streets': STREETS,
           'balahnur': EDIT['balahnur'], 'volcano': EDIT['volcano'], 'valdoran': EDIT['valdoran'], 'fields': FIELDS, 'farms': [[round(x, 2), round(z, 2)] for x, z in FARMS], 'bergs': BERGS,
           'swamp': ([swamp['x'], swamp['z'], 22] if swamp else None), 'aux_b': 'sqrt', 'outposts': [[round(x, 2), round(z, 2)] for x, z in OUTP]}, open(f'{OUT}/places3d.json', 'w'), ensure_ascii=False, separators=(',', ':'))
json.dump({'v': 4, 'kmPerPixel': KPP, 'srcSize': [8192, 6144], 'worldKm': [1024, 768], 'hgrid': [2048, 1536], 'ngrid': [4096, 3072], 'hmin': HMIN, 'hmax': HMAX, 'ex': EX,
           'tiles': [4, 3], 'tileKm': 256, 'trees': int(N), 'buildings': len(INST), 'continent': 'Horaghfus',
           'note': 'Diğer kıtalar eklenince her kıta kendi meta + offset ile yüklenecek.'}, open(f'{OUT}/meta.json', 'w'), ensure_ascii=False, indent=1)
log('done; buildings', len(INST))
