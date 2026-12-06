"""World-map road network (t121): A* / MCP least-cost paths on the land mask between named places + villages.
Prefers hand-traced painted roads (roads_auto.json) and the detected painted-road skeleton; water is impassable
except where a traced road crosses it (bridges). Output: SITE/assets/map/roadnet.json
  {nodes:[[x,y,kind,name]], edges:[{a,b,t,len,p:[[x,y],...]}]}  t: 0 royal, 1 trade, 2 side; kind: 0 major,1 minor,2 village"""
import json, math, numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from skimage.graph import MCP_Geometric
SITE = '/workspace/Ulunavir-Timeline'; ROOT = '/workspace/frp-timeline'; MS = '/workspace/mapsrc'
K = 4; GW, GH = 1278, 1230
land = np.asarray(Image.open(f'{MS}/landmask.png')) > 127
dist = nd.distance_transform_edt(land)           # distance to sea, in cells
cost = np.where(land, 1.0, np.inf)
cost[land & (dist < 3)] = 1.8                   # keep off the very shoreline
skel = np.asarray(Image.fromarray(np.load(f'{MS}/roadskel.npy').astype(np.uint8) * 255).resize((GW, GH), Image.BOX)) > 0
cost[skel & land] = 0.45
ra = json.load(open(f'{SITE}/assets/map/roads_auto.json'))
rim = Image.new('L', (GW, GH), 0); d = ImageDraw.Draw(rim)
for r in ra: d.line([(x / K, y / K) for x, y in r['points']], fill=255, width=2)
rr = np.asarray(rim) > 0
cost[rr] = 0.35                                  # traced roads, incl. bridges over water
src = json.load(open(f'{ROOT}/site-build/map/places_src.json'))['places']
life = json.load(open(f'{SITE}/assets/map/life.json'))
nodes = []
for p in src:
    if p['rank'] in ('region', 'sea', 'hidden') or p['id'] == 'deathwing': continue
    kind = 0 if p['rank'] in ('capital', 'city') else 1
    nodes.append([p['x'], p['y'], kind, p['name']])
for x, y, r in life['settlements']:
    if all(math.hypot(x - n[0], y - n[1]) > 170 for n in nodes): nodes.append([x, y, 2, ''])
EXTRA = [[1880, 1250, 2, ''], [1180, 1580, 2, ''], [2420, 1260, 2, ''], [3900, 1600, 2, ''], [1900, 4250, 2, ''], [2600, 4350, 2, '']]
for e in EXTRA:
    if all(math.hypot(e[0] - n[0], e[1] - n[1]) > 170 for n in nodes): nodes.append(e)
def snap(x, y):
    cx, cy = int(x / K), int(y / K)
    if 0 <= cy < GH and 0 <= cx < GW and land[cy, cx]: return cy, cx
    ys, xs = np.nonzero(land[max(0, cy - 40):cy + 40, max(0, cx - 40):cx + 40])
    if not len(ys): return None
    i = np.argmin((ys + max(0, cy - 40) - cy) ** 2 + (xs + max(0, cx - 40) - cx) ** 2)
    return ys[i] + max(0, cy - 40), xs[i] + max(0, cx - 40)
cells = [snap(n[0], n[1]) for n in nodes]
keep = [i for i, c in enumerate(cells) if c is not None]
nodes = [nodes[i] for i in keep]; cells = [cells[i] for i in keep]
N = len(nodes); C = np.full((N, N), np.inf); paths = {}
for i in range(N):
    m = MCP_Geometric(cost, fully_connected=True)
    cum, _ = m.find_costs([cells[i]])
    for j in range(N):
        if j == i: continue
        v = cum[cells[j]]
        if np.isfinite(v): C[i, j] = v; paths[(i, j)] = m
    # store traceback lazily
    for j in range(N):
        if np.isfinite(C[i, j]) and j > i: paths[(i, j)] = m.traceback(cells[j])
edges = set()
# MST per component (Prim on finite costs) + 2 nearest neighbours under a cost cap
inT = [False] * N
for s in range(N):
    if inT[s]: continue
    inT[s] = True; comp = [s]
    while True:
        best = None
        for a in comp:
            for b in range(N):
                if not inT[b] and np.isfinite(C[a, b]) and (best is None or C[a, b] < best[0]): best = (C[a, b], a, b)
        if not best: break
        inT[best[2]] = True; comp.append(best[2]); edges.add((min(best[1], best[2]), max(best[1], best[2])))
for i in range(N):
    nn = sorted([j for j in range(N) if j != i and np.isfinite(C[i, j])], key=lambda j: C[i, j])[:3]
    for k, j in enumerate(nn):
        if k < 2 or C[i, j] < 260: 
            if C[i, j] < 520: edges.add((min(i, j), max(i, j)))
def rdp(P, eps):
    if len(P) < 3: return P
    a, b = np.array(P[0]), np.array(P[-1]); ab = b - a; L = np.hypot(*ab) or 1
    dd = [abs(ab[0] * (p[1] - a[1]) - ab[1] * (p[0] - a[0])) / L for p in P[1:-1]]
    k = int(np.argmax(dd)) + 1
    if dd[k - 1] > eps: return rdp(P[:k + 1], eps)[:-1] + rdp(P[k:], eps)
    return [P[0], P[-1]]
def chaikin(P):
    if len(P) < 3: return P
    o = [P[0]]
    for a, b in zip(P, P[1:]): o += [(a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25), (a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75)]
    o.append(P[-1]); return o
out = []
for a, b in sorted(edges):
    tb = paths.get((a, b))
    if tb is None: continue
    P = [(c * K + 2, r * K + 2) for r, c in tb]
    P = chaikin(rdp(P, 5)); P = [(nodes[a][0], nodes[a][1])] + P[1:-1] + [(nodes[b][0], nodes[b][1])]
    ka, kb = nodes[a][2], nodes[b][2]
    t = 0 if ka == 0 and kb == 0 else 1 if min(ka, kb) == 0 or (ka == 1 and kb == 1) else 2
    L = sum(math.hypot(q[0] - p[0], q[1] - p[1]) for p, q in zip(P, P[1:]))
    out.append({'a': a, 'b': b, 't': t, 'len': round(L), 'p': [[round(x), round(y)] for x, y in P]})
# royal roads: the network routes from each realm's hub to its cities (Dijkstra over the edge graph)
import heapq
adj = {}
for k, e in enumerate(out): adj.setdefault(e['a'], []).append((e['b'], k)); adj.setdefault(e['b'], []).append((e['a'], k))
def routes(h):
    D = {h: 0}; prev = {}; q = [(0, h)]
    while q:
        dd, u = heapq.heappop(q)
        if dd > D[u]: continue
        for v, k in adj.get(u, []):
            nd2 = dd + out[k]['len'] * (0.8 if out[k]['t'] < 2 else 1)
            if nd2 < D.get(v, 1e18): D[v] = nd2; prev[v] = (u, k); heapq.heappush(q, (nd2, v))
    return D, prev
name_i = {n[3]: i for i, n in enumerate(nodes) if n[3]}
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
json.dump({'_doc': 'GENERATED by site-build/map/roadnet.py (least-cost paths on the land mask, preferring painted/traced roads). t: 0 royal road, 1 trade route, 2 side road. node kind: 0 city, 1 town/landmark, 2 village.',
           'nodes': [[n[0], n[1], n[2], n[3]] for n in nodes], 'edges': out}, open(f'{SITE}/assets/map/roadnet.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print('nodes', N, 'edges', len(out), 'by type', [sum(1 for e in out if e['t'] == t) for t in range(3)], 'total len', sum(e['len'] for e in out))
# preview
im = Image.open(f'{MS}/Ulunavir-Timeline_2DMap/Horaghfus.jpg').resize((GW, GH)); d = ImageDraw.Draw(im)
col = [(255, 40, 40), (255, 200, 0), (255, 255, 255)]
for e in out: d.line([(x / K, y / K) for x, y in e['p']], fill=col[e['t']], width=3 - e['t'] if e['t'] < 2 else 1)
for n in nodes: d.ellipse([n[0] / K - 4, n[1] / K - 4, n[0] / K + 4, n[1] / K + 4], fill=(0, 255, 255) if n[2] < 2 else (0, 160, 255))
im.save('/tmp/roadnet.png')
