"""t122: night-light layout for the world map -> Ulunavir-Timeline/assets/map/lights.bin
Lights sit on buildings / walls / streets detected in the painted map (roof colours + stone + local detail),
inside settlement zones (named places, life.json settlements, auto-detected villages), with a density gradient
toward each centre. Southern Lands (abandoned, ancient): only rare sparse lights.
Binary layout (little-endian Uint16): header [nPts, nPools], then nPts*[x, y, s*100|b*100<<8 packed? no: x, y, sb], then nPools*[x, y, r, b*1000]
  sb = round(size*20) | round(bright*255) << 8   (size 0.5..2.5 -> 10..50)
"""
import json, numpy as np
from PIL import Image
from scipy import ndimage as ndi
SITE = '/workspace/Ulunavir-Timeline'
SRC = '/workspace/mapsrc/Ulunavir-Timeline_2DMap/Horaghfus.jpg'
rng = np.random.default_rng(122)
W, H = 5112, 4920
F = 2                                            # analysis at 1/2 res
im = Image.open(SRC).convert('RGB').resize((W // F, H // F), Image.LANCZOS)
a = np.asarray(im).astype(np.float32) / 255
hh, ww = a.shape[:2]
lm = np.asarray(Image.open(f'{SITE}/assets/map/landmask.png').convert('L').resize((ww, hh), Image.NEAREST)) > 127
lm = ndi.binary_erosion(lm, iterations=2)
r, g, b = a[..., 0], a[..., 1], a[..., 2]
mx, mn = a.max(2), a.min(2); v = mx; s = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
hue = np.zeros_like(v); d = np.maximum(mx - mn, 1e-6)
hue = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
lum = .3 * r + .59 * g + .11 * b
gx, gy = ndi.sobel(lum, 1), ndi.sobel(lum, 0); edge = ndi.uniform_filter(np.hypot(gx, gy), 5)
edge = np.clip(edge / np.percentile(edge[lm], 92), 0, 1)
roof = (((hue < 24) | (hue > 350)) & (s > .4) & (v > .22) & (v < .8))
water = (hue > 165) & (hue < 255) & (s > .18)
water = ndi.binary_dilation(water, iterations=2)
lmE = ndi.binary_erosion(lm, iterations=8)
broof = (hue > 200) & (hue < 250) & (s > .35) & (v > .25) & (v < .7) & lmE
stone = (s < .2) & (v > .32) & (v < .8)
wood = (hue >= 20) & (hue < 40) & (s > .3) & (s < .6) & (v > .18) & (v < .5)
green = (hue > 55) & (hue < 175) & (s > .2); pink = (hue > 285) & (hue < 348) & (s > .2); snow = (v > .86) & (s < .15)
bld = (roof * 1.0 + broof * .8 + stone * .7 + wood * .55) * (~green) * (~pink) * (~snow) * (~water | broof) * lm
score = bld * (.25 + .75 * edge)
places = json.load(open(f'{SITE}/assets/map/places.json'))['places']
life = json.load(open(f'{SITE}/assets/map/life.json'))
SOUTH_Y = 3800
zones = []   # x, y, R, n, bright
RK = {'capital': (230, 950, 1.0), 'city': (150, 380, .95), 'district': (120, 230, .9), 'town': (85, 170, .85), 'landmark': (55, 40, .7)}
for p in places:
    k = RK.get(p['rank'])
    if k: zones.append([p['x'], p['y'], k[0], k[1], k[2], p['id']])
for st in life['settlements']:
    if any(np.hypot(z[0] - st[0], z[1] - st[1]) < max(z[2], st[2]) * .6 for z in zones): continue
    zones.append([st[0], st[1], st[2] * .75, 230 if st[2] >= 200 else 130, .9, 'settlement'])
# auto-detected villages: dense roof clusters away from known zones
dens = ndi.uniform_filter((roof & (s > .5) & (v < .7)).astype(np.float32) * lm * (~water) * edge, 36)
cand = dens > .12
lab, n = ndi.label(cand)
vill = []
for i, sl in enumerate(ndi.find_objects(lab)):
    m = lab[sl] == i + 1; area = m.sum()
    if area < 120: continue
    cy, cx = ndi.center_of_mass(m); cx = (cx + sl[1].start) * F; cy = (cy + sl[0].start) * F
    if any(np.hypot(z[0] - cx, z[1] - cy) < z[2] * 1.3 + 40 for z in zones + vill): continue
    R = float(np.clip(np.sqrt(area / np.pi) * F * 1.1, 28, 90))
    vill.append([float(cx), float(cy), R, int(np.clip(R * .7, 18, 60)), .8, 'village'])
zones += vill

pts, pools = [], []
occ = set()
def place_zone(z):
    x0, y0, R, n, br, kind = z
    south = y0 > SOUTH_Y
    if south: n = max(2, int(n * .05))
    Rx = R * 1.35
    xa, xb = int(max(0, (x0 - Rx) / F)), int(min(ww - 1, (x0 + Rx) / F)); ya, yb = int(max(0, (y0 - Rx) / F)), int(min(hh - 1, (y0 + Rx) / F))
    sub = score[ya:yb + 1, xa:xb + 1]
    yy, xx = np.mgrid[ya:yb + 1, xa:xb + 1]
    dd = np.hypot(xx * F - x0, (yy * F - y0) / .9) / R
    alt = (edge[ya:yb + 1, xa:xb + 1] * lm[ya:yb + 1, xa:xb + 1] * ~green[ya:yb + 1, xa:xb + 1] * ~water[ya:yb + 1, xa:xb + 1]) * .35
    if (sub > .2).sum() < n * 2.5: sub = np.maximum(sub, alt)
    wgt = sub * (.3 + .7 * np.exp(-dd * dd * 1.6)) * (dd < 1.35)
    wgt = wgt.ravel(); tot = wgt.sum()
    if tot <= 0: return 0
    k = min(int(n * 3), int((wgt > 0).sum()))
    idx = rng.choice(wgt.size, size=k, replace=False, p=wgt / tot)
    got = 0
    for j in idx:
        px = xx.ravel()[j] * F + rng.uniform(-.8, .8) * F; py = yy.ravel()[j] * F + rng.uniform(-.8, .8) * F
        cell = (int(px // 8), int(py // 8))
        if cell in occ: continue
        occ.add(cell); dj = dd.ravel()[j]
        size = rng.uniform(.7, 1.3) * (1.15 if dj < .4 else 1)
        bright = br * rng.uniform(.45, 1) * (.75 + .25 * np.exp(-dj * dj)) * (.7 if south else 1)
        pts.append((px, py, size, bright)); got += 1
        if got >= n: break
    pools.append((x0, y0, R * 1.25, br * (.35 if south else 1) * (1 if n > 100 else .7)))
    return got
stat = {}
for z in zones:
    c = place_zone(z); stat[z[5]] = stat.get(z[5], 0) + c
order = rng.permutation(len(pts))        # shuffled => drawing the first N gives an even thinning (zoom LOD)
P = np.array(pts)[order]
buf = [len(P), len(pools)]
arr = np.zeros((len(P), 3), np.uint16)
arr[:, 0] = np.clip(np.round(P[:, 0]), 0, 65535); arr[:, 1] = np.clip(np.round(P[:, 1]), 0, 65535)
arr[:, 2] = np.clip(np.round(P[:, 2] * 20), 1, 255).astype(np.uint16) | (np.clip(np.round(P[:, 3] * 255), 1, 255).astype(np.uint16) << 8)
pl = np.array([[round(x), round(y), round(r), round(bb * 1000)] for x, y, r, bb in pools], np.uint16)
out = np.concatenate([np.array(buf, np.uint16), arr.ravel(), pl.ravel()])
out.astype('<u2').tofile(f'{SITE}/assets/map/lights.bin')
print('lights', len(P), 'pools', len(pools), 'villages', len(vill), 'south', sum(1 for p in pts if p[1] > SOUTH_Y), 'bytes', out.nbytes)
print({k: v for k, v in stat.items() if k in ('settlement', 'village')}, min((v for k, v in stat.items()), default=0))
json.dump({'villages': vill, 'zones': zones}, open('/tmp/lights_zones.json', 'w'))
# preview
pv = Image.open(SRC).convert('RGB').resize((W // 4, H // 4)); pa = np.asarray(pv).astype(np.float32) * .35
for x, y, sz, bb in pts:
    X, Y = int(x / 4), int(y / 4)
    if 0 <= X < pa.shape[1] and 0 <= Y < pa.shape[0]: pa[Y, X] = [255, 210 * bb + 40, 120 * bb]
for z in vill:
    X, Y = int(z[0] / 4), int(z[1] / 4); pa[max(0, Y - 1):Y + 2, max(0, X - 6):X + 7] = [80, 255, 80]
Image.fromarray(pa.clip(0, 255).astype(np.uint8)).save('/tmp/lights_prev.png')
