"""World-map road network v2 (t127). Smooth roads that follow the geography and the roads painted on Horaghfus.jpg.
 1. Terrain cost on a 1/4-res grid from the painted map: open grass/fields/desert cheap, forest dearer, rock/mountain
    and snow expensive, rivers/lakes on land very expensive (crossed at their narrowest), sea impassable except along
    the hand-traced bridges/causeways of roads_auto.json.
 2. Painted roads: pale, thin beige lines detected with a white top-hat on the half-res map (elongated components only,
    kept off the coastline) are made very cheap, so least-cost paths trace them where they exist.
 3. Edges = Delaunay neighbours, pruned on least-cost path cost (no edge when the way over a third settlement is barely
    dearer) -> no parallel duplicates, no absurd long links; built cheapest-first and every
    finished road is discounted so later roads merge into it (trunks).
 4. Geometry: RDP -> centripetal Catmull-Rom spline resampled every ~9 px, checked against the land mask (falls back
    locally to the raw path where a curve would cut over water).
Output: SITE/assets/map/roadnet.json  {nodes:[[x,y,kind,name]], edges:[{a,b,t,len,tr,p}]}  (tr = caravan traffic weight)"""
import json, math, heapq, numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.spatial import Delaunay
from skimage.graph import MCP_Geometric
from skimage.morphology import white_tophat, disk, remove_small_objects
Image.MAX_IMAGE_PIXELS = None
SITE = '/workspace/Ulunavir-Timeline'; ROOT = '/workspace/frp-timeline'; MS = '/workspace/mapsrc'
K = 4; GW, GH = 1278, 1230
full = Image.open(f'{MS}/Ulunavir-Timeline_2DMap/Horaghfus.jpg').convert('RGB')
q = np.asarray(full.resize((GW, GH), Image.BOX)).astype(float)
hh = np.asarray(full.resize((GW * 2, GH * 2), Image.BOX)).astype(float)
land = np.asarray(Image.open(f'{MS}/landmask.png')) > 127
# ---- terrain classes (1/4 res)
r, g, b = q[..., 0], q[..., 1], q[..., 2]
L = .3 * r + .59 * g + .11 * b
mx = q.max(2); mn = q.min(2); sat = (mx - mn) / (mx + 1)
m = nd.uniform_filter(L, 7); var = np.sqrt(np.maximum(0, nd.uniform_filter(L * L, 7) - m * m))
gs = nd.uniform_filter(g - r, 5); ss = nd.uniform_filter(sat, 5); Ls = nd.uniform_filter(L, 5)
snow = (Ls > 185) & (ss < .22)
rock = (gs < -8) & (ss < .55) & (var > 22) & ~snow
forest = (gs > -5) & (Ls < 95) & (var > 18)
inwater = land & (b > r + 35) & (b > g - 5) & (b > 90)
inwater = nd.binary_opening(inwater, iterations=1)
cls = np.zeros(L.shape, np.uint8); cls[forest] = 1; cls[rock] = 2; cls[snow] = 3
cls = nd.median_filter(cls, 5)
cost = np.choose(cls, [1.0, 1.7, 7.0, 5.0]).astype(float)
cost = nd.uniform_filter(cost, 5)              # soft: roads keep a little distance from slopes/forest edges
cost[inwater] = 14.0
sea_d = nd.distance_transform_edt(land)
cost[land & (sea_d < 3)] = np.maximum(cost[land & (sea_d < 3)], 2.2)
cost[~land] = np.inf
# ---- painted roads (half res top-hat, elongated pale beige lines, off the coast)
R2, G2, B2 = hh[..., 0], hh[..., 1], hh[..., 2]
L2 = (.3 * R2 + .59 * G2 + .11 * B2).astype(np.uint8)
th = white_tophat(L2, disk(4)).astype(float)
land2 = np.asarray(Image.open(f'{MS}/landmask.png').resize((GW * 2, GH * 2))) > 127
land2 = nd.binary_erosion(land2, iterations=9)
beige = (R2 > 150) & (G2 > 125) & (B2 < R2 - 20) & (B2 > 40) & (R2 - G2 < 55) & (G2 > B2 + 15)
cls2 = np.asarray(Image.fromarray(cls).resize((GW * 2, GH * 2), Image.NEAREST))
cand = (th > 28) & beige & land2 & (cls2 != 3)
cand = remove_small_objects(cand, max_size=25, connectivity=2)
lab, n = nd.label(cand, np.ones((3, 3))); objs = nd.find_objects(lab); sz = nd.sum(cand, lab, range(1, n + 1)); keep = np.zeros(n + 1, bool)
for i, s in enumerate(objs):
    h0 = s[0].stop - s[0].start; w0 = s[1].stop - s[1].start
    if max(h0, w0) >= 14 and sz[i] / (h0 * w0) < .35: keep[i + 1] = True
painted = keep[lab]
painted = np.asarray(Image.fromarray(painted.astype(np.uint8) * 255).resize((GW, GH), Image.BOX)) > 40
painted = nd.binary_dilation(painted) & land
cost[painted & ~inwater] = np.minimum(cost[painted & ~inwater], 0.32)
# hand-traced roads incl. bridges / causeways over water
ra = json.load(open(f'{SITE}/assets/map/roads_auto.json'))
rim = Image.new('L', (GW, GH), 0); d = ImageDraw.Draw(rim)
for rd in ra: d.line([(x / K, y / K) for x, y in rd['points']], fill=255, width=2)
traced = np.asarray(rim) > 0
cost[traced] = 0.3
passable = np.isfinite(cost)
# ---- nodes (same sources as v1)
src = json.load(open(f'{ROOT}/site-build/map/places_src.json'))['places']
life = json.load(open(f'{SITE}/assets/map/life.json'))
nodes = []
for p in src:
    if p['rank'] in ('region', 'sea', 'hidden') or p['id'] == 'deathwing': continue
    nodes.append([p['x'], p['y'], 0 if p['rank'] in ('capital', 'city') else 1, p['name']])
for x, y, rr in life['settlements']:
    if all(math.hypot(x - n0[0], y - n0[1]) > 170 for n0 in nodes): nodes.append([x, y, 2, ''])
for e in [[1880, 1250, 2, ''], [1180, 1580, 2, ''], [2420, 1260, 2, ''], [3900, 1600, 2, ''], [1900, 4250, 2, ''], [2600, 4350, 2, '']]:
    if all(math.hypot(e[0] - n0[0], e[1] - n0[1]) > 170 for n0 in nodes): nodes.append(e)
def snap(x, y):
    cx, cy = int(x / K), int(y / K)
    if 0 <= cy < GH and 0 <= cx < GW and passable[cy, cx] and cost[cy, cx] < 6: return cy, cx
    y0, x0 = max(0, cy - 40), max(0, cx - 40)
    ys, xs = np.nonzero(passable[y0:cy + 40, x0:cx + 40] & (cost[y0:cy + 40, x0:cx + 40] < 6))
    if not len(ys): return None
    i = np.argmin((ys + y0 - cy) ** 2 + (xs + x0 - cx) ** 2); return ys[i] + y0, xs[i] + x0
cells = [snap(n0[0], n0[1]) for n0 in nodes]
keepi = [i for i, c in enumerate(cells) if c is not None]
nodes = [nodes[i] for i in keepi]; cells = [cells[i] for i in keepi]; N = len(nodes)
# settlements are cheap to pass through (streets)
for (cy, cx), n0 in zip(cells, nodes):
    rad = 9 if n0[2] == 0 else 5
    yy, xx = np.ogrid[max(0, cy - rad):cy + rad + 1, max(0, cx - rad):cx + rad + 1]
    sl = (slice(max(0, cy - rad), cy + rad + 1), slice(max(0, cx - rad), cx + rad + 1))
    msk = ((yy - cy) ** 2 + (xx - cx) ** 2 <= rad * rad) & passable[sl]
    sub = cost[sl]; sub[msk] = np.minimum(sub[msk], 0.8); cost[sl] = sub
# ---- all-pairs least costs (one MCP per node)
C = np.full((N, N), np.inf)
for i in range(N):
    mcp = MCP_Geometric(cost, fully_connected=True); cum, _ = mcp.find_costs([cells[i]])
    for j in range(N):
        if j != i: C[i, j] = cum[cells[j]]
# candidate pairs: Delaunay neighbours (+ any finite pair in tiny components)
P = np.array([[n0[0], n0[1]] for n0 in nodes], float)
cand_e = set()
for s in Delaunay(P).simplices:
    for a, bb in ((s[0], s[1]), (s[1], s[2]), (s[0], s[2])): cand_e.add((min(a, bb), max(a, bb)))
cand_e = {e for e in cand_e if np.isfinite(C[e])}
# redundancy pruning on path cost: drop (a,b) if going over some settlement c is barely dearer (C[a,c]+C[c,b] < 1.12*C[a,b])
rng = set()
for a, bb in cand_e:
    cab = C[a, bb]; ok = True
    for c in range(N):
        if c in (a, bb): continue
        if C[a, c] + C[c, bb] < cab * 1.12: ok = False; break
    if ok: rng.add((a, bb))
# MST guarantee (Kruskal over candidates)
par = list(range(N))
def fnd(x):
    while par[x] != x: par[x] = par[par[x]]; x = par[x]
    return x
for a, bb in sorted(cand_e, key=lambda e: C[e]):
    ra_, rb_ = fnd(a), fnd(bb)
    if ra_ != rb_: par[ra_] = rb_; rng.add((a, bb))
# drop links that are absurd detours (path cost >> straight distance) unless needed for connectivity
def comps(E):
    p2 = list(range(N))
    def f2(x):
        while p2[x] != x: p2[x] = p2[p2[x]]; x = p2[x]
        return x
    for a, bb in E: p2[f2(a)] = f2(bb)
    return len({f2(i) for i in range(N)})
base_c = comps(rng)
for e in sorted(rng, key=lambda e: -C[e] / (math.dist(P[e[0]], P[e[1]]) / K + 1)):
    ratio = C[e] / (math.dist(P[e[0]], P[e[1]]) / K + 1)
    if ratio > 3.2:
        E2 = rng - {e}
        if comps(E2) == base_c: rng = E2
edges = sorted(rng, key=lambda e: C[e])
print('nodes', N, 'delaunay', len(cand_e), 'kept', len(edges))
# ---- build roads cheapest first; finished roads are discounted so later ones merge into them
cost2 = cost.copy()
paths = {}
for a, bb in edges:
    mcp = MCP_Geometric(cost2, fully_connected=True); mcp.find_costs([cells[a]], [cells[bb]])
    tb = mcp.traceback(cells[bb]); paths[(a, bb)] = tb
    pr = np.array(tb); msk = np.zeros_like(passable); msk[pr[:, 0], pr[:, 1]] = True
    msk = nd.binary_dilation(msk) & passable
    cost2[msk] = np.minimum(cost2[msk], np.maximum(.22, cost2[msk] * .45))
landF = np.asarray(Image.open(f'{MS}/landmask.png')) > 127
def okpt(x, y, raw_ok):
    cx, cy = int(x / K), int(y / K)
    if not (0 <= cx < GW and 0 <= cy < GH): return False
    return landF[cy, cx] or traced[cy, cx] or raw_ok
def rdp(Pp, eps):
    if len(Pp) < 3: return Pp
    a, bb = np.array(Pp[0]), np.array(Pp[-1]); ab = bb - a; Ln = np.hypot(*ab) or 1
    dd = [abs(ab[0] * (p[1] - a[1]) - ab[1] * (p[0] - a[0])) / Ln for p in Pp[1:-1]]
    k = int(np.argmax(dd)) + 1
    if dd[k - 1] > eps: return rdp(Pp[:k + 1], eps)[:-1] + rdp(Pp[k:], eps)
    return [Pp[0], Pp[-1]]
def catmull(Pp, step=9.0):
    if len(Pp) < 3:
        a, bb = Pp[0], Pp[-1]; n = max(1, int(math.dist(a, bb) / step)); return [(a[0] + (bb[0] - a[0]) * i / n, a[1] + (bb[1] - a[1]) * i / n) for i in range(n + 1)]
    E = [(2 * Pp[0][0] - Pp[1][0], 2 * Pp[0][1] - Pp[1][1])] + list(Pp) + [(2 * Pp[-1][0] - Pp[-2][0], 2 * Pp[-1][1] - Pp[-2][1])]
    out = [Pp[0]]
    for i in range(1, len(E) - 2):
        p0, p1, p2, p3 = map(np.array, E[i - 1:i + 3])
        def tj(ti, pi, pj): return ti + max(1e-3, np.linalg.norm(pj - pi)) ** .5
        t0 = 0; t1 = tj(t0, p0, p1); t2 = tj(t1, p1, p2); t3 = tj(t2, p2, p3)
        n = max(1, int(np.linalg.norm(p2 - p1) / step))
        for k in range(1, n + 1):
            t = t1 + (t2 - t1) * k / n
            A1 = (t1 - t) / (t1 - t0) * p0 + (t - t0) / (t1 - t0) * p1
            A2 = (t2 - t) / (t2 - t1) * p1 + (t - t1) / (t2 - t1) * p2
            A3 = (t3 - t) / (t3 - t2) * p2 + (t - t2) / (t3 - t2) * p3
            B1 = (t2 - t) / (t2 - t0) * A1 + (t - t0) / (t2 - t0) * A2
            B2 = (t3 - t) / (t3 - t1) * A2 + (t - t1) / (t3 - t1) * A3
            Cc = (t2 - t) / (t2 - t1) * B1 + (t - t1) / (t2 - t1) * B2
            out.append((float(Cc[0]), float(Cc[1])))
    return out
def smooth_path(raw):
    for eps in (7, 4.5, 2.5):
        ctrl = rdp(raw, eps); sp = catmull(ctrl)
        bad = sum(1 for x, y in sp if not okpt(x, y, False))
        if bad == 0: return sp
    # fall back: moving average of the raw path (stays within a cell or two of it)
    A = np.array(raw, float); k = 3
    if len(A) > 2 * k + 1:
        S = A.copy()
        for i in range(k, len(A) - k): S[i] = A[i - k:i + k + 1].mean(0)
        A = S
    return [tuple(p) for p in A]
out = []
for a, bb in edges:
    tb = paths[(a, bb)]
    raw = [(c * K + 2.0, rr * K + 2.0) for rr, c in tb]
    raw = [(float(nodes[a][0]), float(nodes[a][1]))] + raw[1:-1] + [(float(nodes[bb][0]), float(nodes[bb][1]))]
    sp = smooth_path(raw)
    ka, kb = nodes[a][2], nodes[bb][2]
    t = 0 if ka == 0 and kb == 0 else 1 if min(ka, kb) == 0 or (ka == 1 and kb == 1) else 2
    Ln = sum(math.dist(p0, p1) for p0, p1 in zip(sp, sp[1:]))
    out.append({'a': int(a), 'b': int(bb), 't': t, 'len': round(Ln), 'tr': 1, 'p': [[round(x), round(y)] for x, y in sp]})
# royal roads: network routes from each realm's hub to its cities
adj = {}
for k, e in enumerate(out): adj.setdefault(e['a'], []).append((e['b'], k)); adj.setdefault(e['b'], []).append((e['a'], k))
def routes(hb):
    D = {hb: 0}; prev = {}; qq = [(0, hb)]
    while qq:
        dd, u = heapq.heappop(qq)
        if dd > D[u]: continue
        for v, k in adj.get(u, []):
            nd2 = dd + out[k]['len'] * (0.8 if out[k]['t'] < 2 else 1)
            if nd2 < D.get(v, 1e18): D[v] = nd2; prev[v] = (u, k); heapq.heappush(qq, (nd2, v))
    return D, prev
name_i = {n0[3]: i for i, n0 in enumerate(nodes) if n0[3]}
for hub, targets in (('Balahnur', None), ('Mital Alari', 'named'), ('Kara Budun', 'named')):
    if hub not in name_i: continue
    D, prev = routes(name_i[hub])
    for v in D:
        if v == name_i[hub]: continue
        if (targets is None and nodes[v][2] == 0) or (targets == 'named' and nodes[v][3]):
            u = v
            while u in prev: pu, k = prev[u]; out[k]['t'] = 0; u = pu
for e in out:
    if e['t'] == 2 and (nodes[e['a']][2] < 2 and nodes[e['b']][2] < 2): e['t'] = 1
# caravan traffic weights: the Balahnur/Halldor corridor was far too busy -> thin it out, favour the other roads
for e in out:
    na, nb = nodes[e['a']][3], nodes[e['b']][3]
    pair = {na, nb}
    if 'Halldor' in pair or ('Balahnur' in pair and 'Balahnur Kuzey Sanayi Bölgesi' in pair): e['tr'] = .35
    elif 'Balahnur' in pair or 'Balahnur Kuzey Sanayi Bölgesi' in pair or 'Balahnur Liman Bölgesi' in pair: e['tr'] = .6
json.dump({'_doc': 'GENERATED by frp-timeline/site-build/map/roadnet2.py (t127): least-cost paths over a terrain cost from the painted map (grass cheap, forest dearer, mountains/snow/rivers expensive, sea impassable except traced bridges), tracing the painted roads; relative-neighbourhood graph, merged trunks, Catmull-Rom smoothed. t: 0 royal road, 1 trade route, 2 side road. tr: caravan traffic weight. node kind: 0 city, 1 town/landmark, 2 village.',
           'nodes': [[n0[0], n0[1], n0[2], n0[3]] for n0 in nodes], 'edges': out}, open(f'{SITE}/assets/map/roadnet.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print('edges', len(out), 'by type', [sum(1 for e in out if e['t'] == t) for t in range(3)], 'pts', sum(len(e['p']) for e in out), 'total len', sum(e['len'] for e in out))
np.save('/tmp/m7/cost.npy', cost); np.save('/tmp/m7/painted.npy', painted)
