"""Harbour-to-harbour sea routes v2 (t127): ships must stay on water all the way into the harbour.
v1 joined each quay to the open-water A* grid with straight 'approach' lines and routed on the coarse 1/8 landmask, so
ships entering/leaving harbours (Balahnur, Mital Alari, Blavinken ...) cut over quays, towers and small islands.
v2: one least-cost search per port on the 1/4-res mask (4 map px/cell). Navigable = sea + painted harbour water (bright
blue pixels within 220 px of a quay). Cost keeps ships ~100 px offshore in open water; within 260 px of a quay they may
come as close as 3 px to the shore (harbour basins / channels). Path -> RDP -> Catmull-Rom, verified on the mask.
Output: SITE/assets/map/searoutes.json (same schema as v1)."""
import json, math, numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from skimage.graph import MCP_Geometric
Image.MAX_IMAGE_PIXELS = None
SITE = '/workspace/Ulunavir-Timeline'; MS = '/workspace/mapsrc'
K = 4; GW, GH = 1278, 1230
land = np.asarray(Image.open(f'{MS}/landmask.png')) > 127
q = np.asarray(Image.open(f'{MS}/Ulunavir-Timeline_2DMap/Horaghfus.jpg').convert('RGB').resize((GW, GH), Image.BOX)).astype(float)
r, g, b = q[..., 0], q[..., 1], q[..., 2]
pwater = (b > r + 45) & (b > 95) & (g > r + 10)
PORTS = [  # id, name, quay (inside the painted harbour water)
  ['balahnur', 'Balahnur Limanı', [800, 1100]],
  ['mital-alari', 'Mital Alari', [3440, 1010]],
  ['blavinken', 'Blavinken', [425, 1540]],   # v1 quay lay on the shore
  ['arrowhul', 'Arrowhul', [1430, 2080]],
  ['singulken', 'Singulken', [2060, 1800]],
  ['halldor', 'Halldor', [1160, 460]],
  ['narnia', 'Narnia', [1760, 235]],
  ['dempur', 'Dempur', [2640, 1030]],
  ['ivar', 'Ivar’ın Adaları', None],
]
places = {p['id']: p for p in json.load(open(f'{SITE}/assets/map/places.json'))['places']}
yy, xx = np.mgrid[0:GH, 0:GW]
nav = ~land
quays = []
for pid, name, qp in PORTS:
    if qp is None:
        p = places[pid]; cx, cy = p['x'] / K, p['y'] / K
        dd = nd.distance_transform_edt(~land); ys, xs = np.nonzero(dd >= 6)
        i = np.argmin((xs - cx) ** 2 + (ys - cy) ** 2); qp = [xs[i] * K + 2, ys[i] * K + 2]
    quays.append(qp)
    near = (xx - qp[0] / K) ** 2 + (yy - qp[1] / K) ** 2 <= (220 / K) ** 2
    nav |= near & pwater
APPR = {'balahnur': [[800, 1100], [700, 1145], [625, 1170], [565, 1180], [505, 1180], [478, 1168], [462, 1128], [420, 1122], [360, 1122], [290, 1118]]}   # walled harbour: out between the two lighthouses
im0 = Image.new('L', (GW, GH), 0)
for pid, pts in APPR.items(): ImageDraw.Draw(im0).line([(x / K, y / K) for x, y in pts], fill=255, width=5)
corr = np.asarray(im0) > 0
for qp in quays:   # the quay cell itself and a tiny disc around it are always navigable
    nav |= (xx - qp[0] / K) ** 2 + (yy - qp[1] / K) ** 2 <= 2.2 ** 2
nav = nd.binary_opening(nav, iterations=1) | ~land | corr
for qp in quays: nav |= (xx - qp[0] / K) ** 2 + (yy - qp[1] / K) ** 2 <= 2.2 ** 2
bord = (xx < 3) | (yy < 3) | (xx >= GW - 3) | (yy >= GH - 3); nav &= ~bord   # never sail along the map frame
dist = nd.distance_transform_edt(nav) * K          # map px to the nearest non-navigable cell
nearQ = np.zeros_like(nav)
for qp in quays: nearQ |= (xx - qp[0] / K) ** 2 + (yy - qp[1] / K) ** 2 <= (260 / K) ** 2
nearQ |= nd.binary_dilation(corr, iterations=6)
cost = 1 + 6 * np.exp(-dist / 90.0)
cost[(dist < 14) & ~nearQ] = np.inf
cost[(dist < 3) & nearQ] = np.inf
cost[nearQ & (dist >= 3) & (dist < 14)] = 9
cost[~nav] = np.inf
cost[corr] = 1.0
for qp in quays: cost[int(qp[1] / K), int(qp[0] / K)] = 2
def rdp(P, eps):
    if len(P) < 3: return P
    a, bb = np.array(P[0]), np.array(P[-1]); ab = bb - a; Ln = np.hypot(*ab) or 1
    dd = [abs(ab[0] * (p[1] - a[1]) - ab[1] * (p[0] - a[0])) / Ln for p in P[1:-1]]
    k = int(np.argmax(dd)) + 1
    if dd[k - 1] > eps: return rdp(P[:k + 1], eps)[:-1] + rdp(P[k:], eps)
    return [P[0], P[-1]]
def catmull(P, step=14.0):
    if len(P) < 3: P = [P[0], ((P[0][0] + P[-1][0]) / 2, (P[0][1] + P[-1][1]) / 2), P[-1]]
    E = [(2 * P[0][0] - P[1][0], 2 * P[0][1] - P[1][1])] + list(P) + [(2 * P[-1][0] - P[-2][0], 2 * P[-1][1] - P[-2][1])]
    out = [P[0]]
    for i in range(1, len(E) - 2):
        p0, p1, p2, p3 = map(np.array, E[i - 1:i + 3])
        tj = lambda ti, a, c: ti + max(1e-3, np.linalg.norm(c - a)) ** .5
        t0 = 0; t1 = tj(t0, p0, p1); t2 = tj(t1, p1, p2); t3 = tj(t2, p2, p3); n = max(1, int(np.linalg.norm(p2 - p1) / step))
        for k in range(1, n + 1):
            t = t1 + (t2 - t1) * k / n
            A1 = (t1 - t) / (t1 - t0) * p0 + (t - t0) / (t1 - t0) * p1; A2 = (t2 - t) / (t2 - t1) * p1 + (t - t1) / (t2 - t1) * p2; A3 = (t3 - t) / (t3 - t2) * p2 + (t - t2) / (t3 - t2) * p3
            B1 = (t2 - t) / (t2 - t0) * A1 + (t - t0) / (t2 - t0) * A2; B2 = (t3 - t) / (t3 - t1) * A2 + (t - t1) / (t3 - t1) * A3
            Cc = (t2 - t) / (t2 - t1) * B1 + (t - t1) / (t2 - t1) * B2; out.append((float(Cc[0]), float(Cc[1])))
    return out
def ok(P):
    soft = 0   # a few samples grazing a quay/basin edge inside a harbour are tolerated (slight clipping)
    for a, bb in zip(P, P[1:]):
        n = max(1, int(math.dist(a, bb) / 2))
        for i in range(n + 1):
            x = a[0] + (bb[0] - a[0]) * i / n; y = a[1] + (bb[1] - a[1]) * i / n; cx, cy = int(x / K), int(y / K)
            if not (0 <= cx < GW and 0 <= cy < GH): return False
            if not nav[cy, cx]:
                soft += 1
                if not nearQ[cy, cx] or soft > 1: return False
            if not nearQ[cy, cx] and dist[cy, cx] < 8: return False
    return True
routes = []; cells = [(int(qp[1] / K), int(qp[0] / K)) for qp in quays]
for i in range(len(quays)):
    mcp = MCP_Geometric(cost, fully_connected=True); cum, _ = mcp.find_costs([cells[i]])
    for j in range(i + 1, len(quays)):
        if not np.isfinite(cum[cells[j]]): print('no route', PORTS[i][0], PORTS[j][0]); continue
        tb = mcp.traceback(cells[j]); raw = [(c * K + 2.0, rr * K + 2.0) for rr, c in tb]
        raw = [tuple(map(float, quays[i]))] + raw[1:-1] + [tuple(map(float, quays[j]))]
        sp = None
        for eps in (10, 6, 3.5, 2):
            cand = catmull(rdp(raw, eps))
            if ok(cand): sp = cand; break
        if sp is None: sp = raw; print('raw path kept', PORTS[i][0], PORTS[j][0])
        pts = [[round(x), round(y)] for x, y in sp]
        Ln = sum(math.dist(a, c) for a, c in zip(pts, pts[1:]))
        routes.append({'a': i, 'b': j, 'len': round(Ln), 'p': pts})
out = {'_doc': 'generated by frp-timeline/site-build/map/searoutes2.py (t127): harbour quays + least-cost sea routes between every pair of ports on the 1/4 mask incl. painted harbour water (map px)',
       'ports': [{'id': p[0], 'name': p[1], 'x': round(qp[0]), 'y': round(qp[1])} for p, qp in zip(PORTS, quays)], 'routes': routes}
json.dump(out, open(f'{SITE}/assets/map/searoutes.json', 'w'), separators=(',', ':'), ensure_ascii=False)
print(len(quays), 'ports', len(routes), 'routes', sum(len(rt['p']) for rt in routes), 'pts')
np.save('/tmp/m7/seanav.npy', nav)
