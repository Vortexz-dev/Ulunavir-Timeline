"""t141: bake data for the 3D Horaghfus map (assets/map3d/).
Inputs: Phoenix's Inkarnate layers (8192x6144) in /workspace/map3d_src/OnlyHoraghfus_Test.
Outputs: color tiles (webp), heightmap (RG16 png), faction/aux masks, trees.bin, roads.json, places3d.json, meta.json
World units: 1 unit = 1 km, map = 1024 x 768 km (0.125 km per source px)."""
import json, os, math, struct
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as nd
Image.MAX_IMAGE_PIXELS = None
SRC = '/workspace/map3d_src/OnlyHoraghfus_Test/Horaghfus-Main_'
OUT = '/workspace/Ulunavir-Timeline/assets/map3d'
HERE = os.path.dirname(os.path.abspath(__file__))
os.makedirs(OUT, exist_ok=True)
KPP = 0.125                      # km per source pixel (continent ~289k km2, Balahnur->Blavinken ~255 km straight / ~300 km road)
W, H = 8192, 6144
HW, HH = 2048, 1536              # height grid (0.5 km)
rng = np.random.default_rng(141)

def load(n): return np.asarray(Image.open(SRC + n + '.png').convert('RGBA'))
T = load('Color_Transparent'); O = load('Color_WithObjects'); B = load('Color_WithObjects_Borders')
aT = T[..., 3].astype(np.float32) / 255
obj = np.abs(T.astype(np.int16) - O.astype(np.int16)).sum(2)
mtn_full = (obj > 60)
# ice floes = objects drawn over water
ice_full = mtn_full & (aT < 0.5)
mtn_full &= ~ice_full

def down(a, f=4): a = a.astype(np.float32); return a.reshape(a.shape[0] // f, f, a.shape[1] // f, f).mean((1, 3))
land = down(aT >= 0.5)            # 2048x1536 fraction
ice = down(ice_full)
mtn = down(mtn_full)
# Valdoran river (drawn by Phoenix as a green line on the captions layer)
P = json.load(open(f'{HERE}/places3d_src.json'))
riv = Image.new('L', (HW, HH), 0)
from PIL import ImageDraw
ImageDraw.Draw(riv).line([(x / 4, y / 4) for x, y in P['valdoran']], fill=255, width=2)
riv = np.asarray(riv.filter(ImageFilter.GaussianBlur(0.8))).astype(np.float32) / 255
land = land * (1 - np.clip(riv * 1.6, 0, 1))
landm = land > 0.5

# ---------------- noise helpers
def vnoise(scale, shape=(HH, HW)):
    gh, gw = int(shape[0] / scale) + 3, int(shape[1] / scale) + 3
    g = rng.random((gh, gw)).astype(np.float32)
    z = nd.zoom(g, scale, order=3)
    return z[:shape[0], :shape[1]]
def fbm(base, oct=5):
    s = np.zeros((HH, HW), np.float32); a = 1; t = 0
    for i in range(oct): s += a * vnoise(max(base / 2 ** i, 1.5)); t += a; a *= .5
    return s / t
def ridged(base, oct=5):
    s = np.zeros((HH, HW), np.float32); a = 1; t = 0
    for i in range(oct):
        n = vnoise(max(base / 2 ** i, 1.5)); r = 1 - np.abs(n * 2 - 1); s += a * r * r; t += a; a *= .5
    return s / t

dl = nd.distance_transform_edt(landm) * 0.5          # km to water (on land)
dw = nd.distance_transform_edt(~landm) * 0.5         # km to land (in water)
def km(px): return px * KPP
def blob(cx, cy, r_km):
    yy, xx = np.mgrid[0:HH, 0:HW]
    d = np.hypot(xx * 0.5 - km(cx), yy * 0.5 - km(cy))
    return np.exp(-(d / r_km) ** 2)

# ---------------- heights (km)
Dsmall = nd.gaussian_filter(mtn, 3)
Dbig = nd.gaussian_filter(mtn, 24); Dbig /= Dbig.max()
Dsmall /= max(Dsmall.max(), 1e-6)
rid = 0.55 * ridged(90, 6) + 0.45 * ridged(26, 4)
hillsN = fbm(60, 5)
plainN = fbm(160, 4)
mfac = np.clip(Dsmall * 1.15, 0, 1) ** 0.9
range_lift = np.clip(Dbig * 1.6, 0, 1)
h = 0.06 + 0.22 * np.clip(dl / 40, 0, 1) ** 0.7 + 0.18 * (plainN - .5)
# hills: mixed zones around mountain ranges + captioned hill country
hz = np.clip(nd.gaussian_filter(mtn, 60) * 9, 0, 1)
for p in P['places']:
    if p['kind'] == 'hills': hz = np.maximum(hz, blob(p['px'], p['py'], 32))
h += hz * (0.12 + 0.55 * hillsN ** 1.6)
# mountains
h += mfac * (0.6 + 2.9 * rid) * (0.55 + 0.45 * range_lift)
h += range_lift * 0.45
# flats: swamp + plains
for p in P['places']:
    if p['kind'] == 'swamp': b = blob(p['px'], p['py'], 26); h = h * (1 - b) + 0.04 * b
    if p['kind'] == 'plains': b = blob(p['px'], p['py'], 45) * (1 - mfac); h = h * (1 - .6 * b) + 0.12 * .6 * b
# coast & river banks
h *= np.clip(dl / 1.6, 0, 1) ** 0.8
h = np.where(landm, np.maximum(h, 0.012), 0)
sea = -(0.04 + 1.6 * np.clip(dw / 30, 0, 1) ** 0.8) * (0.8 + 0.4 * plainN)
h = np.where(landm, h, sea)
h = np.where((ice > 0.3) & ~landm, 0.02, h)
h = nd.gaussian_filter(h, 0.45)
h = np.where(landm, np.maximum(h, 0.008), np.minimum(h, -0.02))
print('height km: land mean %.2f p50 %.2f p90 %.2f p99 %.2f max %.2f' % (h[landm].mean(), *np.percentile(h[landm], [50, 90, 99]), h.max()))
HMIN, HMAX = -2.5, 5.0
q = np.clip((h - HMIN) / (HMAX - HMIN) * 65535, 0, 65535).astype(np.uint16)
rgb = np.stack([(q >> 8).astype(np.uint8), (q & 255).astype(np.uint8), np.zeros_like(q, np.uint8)], -1)
Image.fromarray(rgb).save(f'{OUT}/height.png', optimize=True)

# ---------------- factions from border lines
bd = (np.abs(B.astype(np.int16) - O.astype(np.int16)).sum(2) > 60)
bc = B[..., :3].astype(np.int16)
r, g, b_ = bc[..., 0], bc[..., 1], bc[..., 2]
cls = np.zeros((H, W), np.uint8)
cls[bd & (r > 170) & (g < 110) & (b_ < 110)] = 1           # red   human
cls[bd & (b_ > 150) & (r < 120)] = 2                         # blue  dwarf
cls[bd & (r > 170) & (g > 170) & (b_ < 120)] = 3             # yellow elf
cls[bd & (r < 60) & (g < 60) & (b_ < 60)] = 4                # black halldor
c4 = cls.reshape(HH, 4, HW, 4).max((1, 3))
line = nd.binary_dilation(c4 > 0, iterations=1)
lab, n = nd.label(landm & ~line)
fac = np.zeros((HH, HW), np.uint8)
rim_src = nd.grey_dilation(c4, size=(5, 5))
for i in range(1, n + 1):
    m = lab == i
    if m.sum() < 4: continue
    rim = nd.binary_dilation(m, iterations=3) & ~m
    v = c4[rim]; v = v[v > 0]
    if len(v) == 0: continue
    fac[m] = np.bincount(v, minlength=5).argmax()
# fill line pixels / unlabelled land from nearest labelled
known = fac > 0
idx = nd.distance_transform_edt(~known, return_distances=True, return_indices=True)
dd, (iy, ix) = idx
near = fac[iy, ix]
fac = np.where(landm & (fac == 0) & (dd < 12), near, fac)
# Deathwing island stays neutral
for p in P['places']:
    if p['style' if 'style' in p else 'kind'] == 'volcano':
        m = blob(p['px'], p['py'], 14) > .3; fac[m] = 0
print('faction px', np.bincount(fac.ravel(), minlength=5))
np.save(f'{HERE}/fac.npy', fac)
def soft(m): return np.clip(nd.gaussian_filter(m.astype(np.float32), 1.2) * 255, 0, 255).astype(np.uint8)
Image.fromarray(np.stack([soft(fac == 1), soft(fac == 2), soft(fac == 3)], -1)).save(f'{OUT}/fac.png', optimize=True)
wd = np.clip(dw / 40 * 255, 0, 255).astype(np.uint8)
landsoft = np.clip(nd.gaussian_filter(land, 0.6) * 255, 0, 255).astype(np.uint8)
Image.fromarray(np.stack([soft(fac == 4), landsoft, wd], -1)).save(f'{OUT}/aux.png', optimize=True)

# ---------------- color tiles
col = T[..., :3].astype(np.float32)
a = aT[..., None]
seabed = np.array([62, 92, 96], np.float32)
glow = np.array([200, 220, 215], np.float32)
c = col * a + seabed * (1 - a)
oa = O[..., 3:4].astype(np.float32) / 255 * ice_full[..., None]
c = c * (1 - oa) + O[..., :3].astype(np.float32) * oa
c = np.clip(c, 0, 255).astype(np.uint8)
im = Image.fromarray(c)
im.resize((2048, 1536), Image.LANCZOS).save(f'{OUT}/color_lo.webp', quality=86, method=5)
for ty in range(3):
    for tx in range(4):
        im.crop((tx * 2048, ty * 2048, tx * 2048 + 2048, ty * 2048 + 2048)).save(f'{OUT}/c_{tx}_{ty}.webp', quality=84, method=5)
Image.fromarray(c[::8, ::8]).save(f'{HERE}/color_preview.jpg')

# ---------------- trees
greenish = down(((col[..., 1] > col[..., 0] * 1.02) & (aT > .5)).astype(np.float32))
forest = np.zeros((HH, HW), np.float32)
ftype = np.zeros((HH, HW), np.uint8)
for p in P['places']:
    if p['kind'] != 'forest': continue
    for (bx, by) in p.get('blobs', [[p['px'], p['py']]]):
        bb = blob(bx, by, 34 if p.get('blobs') else 28)
        if p.get('style') == 'dark': ftype[bb > forest] = 2
        else: ftype[bb > forest] = 1
        forest = np.maximum(forest, bb)
fn = fbm(14, 4)
dens = np.clip(forest * 1.25, 0, 1) * np.clip((fn - .32) * 3, 0, 1) + 0.06 * greenish * np.clip((fn - .55) * 4, 0, 1)
dens *= landm * (h > 0.03) * (h < 1.9) * np.clip(dl / 1.2, 0, 1) * (1 - np.clip(mfac * 2.2, 0, 1))
# keep clear around settlements
for p in P['places']:
    if p['kind'] in ('capital', 'city', 'village', 'district', 'landmark'):
        dens *= 1 - blob(p['px'], p['py'], 9 if p['kind'] in ('capital', 'city') else 3.5)
trees = []
cell = 0.5
for _ in range(1):
    u = rng.random((HH, HW))
    ys, xs = np.nonzero(u < dens * 1.6)
    for y, x in zip(ys, xs):
        wx = (x + rng.random()) * cell; wz = (y + rng.random()) * cell
        lat = wz / 768
        hh = h[y, x]
        if ftype[y, x] == 2: t = 2 if rng.random() < .55 else 0          # Blavinken: dead + dark pines
        elif lat < .34 or hh > 1.0: t = 0                                   # north / high: pine
        elif fac[y, x] == 3: t = 1 if rng.random() < .8 else 3              # elf woods: broadleaf + tall elf trees
        else: t = 1 if rng.random() < .6 else 0
        trees.append((wx, wz, t, .75 + .6 * rng.random()))
print('trees', len(trees))
with open(f'{OUT}/trees.bin', 'wb') as f:
    for wx, wz, t, s in trees: f.write(struct.pack('<HHBB', int(wx / 1024 * 65535), int(wz / 768 * 65535), t, int(s * 100)))

# ---------------- roads (least-cost paths on 1 km grid)
from skimage.graph import route_through_array
h1 = h[::2, ::2]; land1 = landm[::2, ::2]
gy, gx = np.gradient(h1)
slope = np.hypot(gx, gy)
cost = 1 + slope * 40 + np.where(h1 > 1.2, (h1 - 1.2) * 6, 0)
cost = np.where(land1, cost, 400.0)
# riverbank crossing: allow narrow water (bridges) at moderate cost
narrow = (~land1) & (nd.distance_transform_edt(~land1) <= 1.5) & (nd.binary_closing(land1, iterations=3))
cost = np.where(narrow, 25.0, cost)
pl = [p for p in P['places'] if p['kind'] in ('capital', 'city', 'village', 'district', 'landmark') and p.get('style') != 'volcano']
def xy(p): return (p['px'] * KPP, p['py'] * KPP)
def path(a, b, c=cost):
    ax, ay = xy(a); bx, by = xy(b)
    pts, _ = route_through_array(c, (min(int(ay), 767), min(int(ax), 1023)), (min(int(by), 767), min(int(bx), 1023)), fully_connected=True, geometric=True)
    pts = np.array(pts, np.float32)[:, ::-1] + .5
    pts = nd.gaussian_filter1d(pts, 2.2, axis=0, mode='nearest') if len(pts) > 6 else pts
    keep = [pts[0]]
    for q in pts[1:-1]:
        if np.hypot(*(q - keep[-1])) >= 1.5: keep.append(q)
    keep.append(pts[-1])
    return [[round(float(x), 2), round(float(y), 2)] for x, y in keep]
def d(a, b): (ax, ay), (bx, by) = xy(a), xy(b); return math.hypot(ax - bx, ay - by)
majors = [p for p in pl if p['kind'] in ('capital', 'city')]
edges = set()
for p in pl:
    others = sorted([q for q in pl if q is not p and (q['fac'] == p['fac'] or q['kind'] in ('capital', 'city'))], key=lambda q: d(p, q))
    k = 2 if p['kind'] in ('capital', 'city') else 1
    for q in others[:k]:
        if d(p, q) < 160: edges.add(tuple(sorted((p['name'], q['name']))))
TRADE = [('Balahnur', 'Narnia'), ('Balahnur', 'Blavinken Şehri'), ('Balahnur', 'Halldor'), ('Balahnur', 'Strömbah'), ('Strömbah', 'Dempur'), ('Strömbah', 'Koumtagar'),
         ('Koumtagar', 'Gimbatul'), ('Balahnur', 'Gimbatul'), ('Gimbatul', 'Singulken'), ('Gimbatul', 'Arowhul'), ('Singulken', 'Arowhul'), ('Karasırt Kuleleri', 'Kharadûm'), ('Kharadûm', 'Strömbah'), ('Narnia', 'Karasırt Kuleleri')]
byn = {p['name']: p for p in pl}
roads = []
for a_, b_ in sorted(edges):
    if tuple(sorted((a_, b_))) in {tuple(sorted(t)) for t in TRADE}: continue
    roads.append({'a': a_, 'b': b_, 't': 'road', 'p': path(byn[a_], byn[b_])})
# trade roads: cheaper along existing roads not modelled; just cost
for a_, b_ in TRADE: roads.append({'a': a_, 'b': b_, 't': 'trade', 'p': path(byn[a_], byn[b_])})
# sea trade lanes (water only)
wcost = np.where(land1, 1e4, 1 + 3 * np.exp(-nd.distance_transform_edt(~land1) / 3))
SEA = [((2040, 2700), (4300, 5420)), ((2040, 2700), (1000, 1400)), ((4300, 5420), (6400, 5200)), ((6400, 5200), (6900, 2500))]
for (ax, ay), (bx, by) in SEA:
    A = {'px': ax, 'py': ay}; Bp = {'px': bx, 'py': by}
    roads.append({'a': '', 'b': '', 't': 'sea', 'p': path(A, Bp, wcost)})
print('roads', len(roads))

# ---------------- places
OLD = {p['id']: p for p in json.load(open('/workspace/Ulunavir-Timeline/assets/map/places.json'))['places']}
out = []
for i, p in enumerate(P['places']):
    q = dict(id='p%d' % i, name=p['name'], kind=p['kind'], fac=p['fac'], x=round(p['px'] * KPP, 2), z=round(p['py'] * KPP, 2))
    for k in ('tag', 'pid', 'note', 'style'):
        if p.get(k): q[k] = p[k]
    if p.get('pid') in OLD:
        o = OLD[p['pid']]; q['sub'] = o.get('sub', ''); q['desc'] = o.get('desc', [])[:2]; q['ph'] = o.get('ph', [])[:6]; q['links'] = o.get('links', [])[:8]; q['facts'] = o.get('facts', [])[:4]
    out.append(q)
FAC = {
 'human': {'name': 'İnsan İmparatorluğu', 'cap': 'Balahnur', 'tag': 'İmparatorluk', 'tt': 'f', 'col': '#d8453b', 'id': 1},
 'dwarf': {'name': 'Cüceler', 'cap': 'Strömbah', 'tag': 'Cüceler', 'tt': 'f', 'col': '#4f9de8', 'id': 2},
 'elf': {'name': 'Elf Krallığı', 'cap': 'Arowhul', 'tag': 'Elfler', 'tt': 'f', 'col': '#f0d050', 'id': 3},
 'halldor': {'name': 'Halldor', 'cap': 'Halldor', 'tag': 'Halldor krallığı', 'tt': 'p', 'col': '#c9ccd6', 'id': 4,
             'note': 'İnsan İmparatorluğu’ndan yeni ayrılıp bağımsızlığını ilan eden krallık. Bir kale şehir ve çevresindeki köylerden oluşur.'},
}
# faction label anchor = centroid of the main region
for k, f in FAC.items():
    ys, xs = np.nonzero(fac == f['id'])
    lab_, n_ = nd.label(fac == f['id']); sz = np.bincount(lab_.ravel()); sz[0] = 0; mm = lab_ == sz.argmax()
    ys, xs = np.nonzero(mm)
    f['x'] = round(float(xs.mean()) * .5, 1); f['z'] = round(float(ys.mean()) * .5, 1)
    f['area'] = int((fac == f['id']).sum() * .25)
json.dump({'places': out, 'factions': FAC, 'roads': roads}, open(f'{OUT}/places3d.json', 'w'), ensure_ascii=False, separators=(',', ':'))
json.dump({'kmPerPixel': KPP, 'srcSize': [W, H], 'worldKm': [1024, 768], 'hgrid': [HW, HH], 'hmin': HMIN, 'hmax': HMAX,
           'tiles': [4, 3], 'tileKm': 256, 'trees': len(trees), 'continent': 'Horaghfus',
           'note': 'Diğer kıtalar eklenince her kıta kendi meta + offset ile yüklenecek (globe için lat/lon eşlemesi sonraki tur).'},
          open(f'{OUT}/meta.json', 'w'), ensure_ascii=False, indent=1)
print('done')
