"""t141 v2 — pack CC0 models (KayKit Medieval Hexagon, Quaternius Stylized Nature) into one compact binary for the 3D map.
models.bin: per model, per primitive: positions f32x3, normals i8x4, uv f32x2 (one uv set per colour variant), indices u16/u32.
models.json: index (offsets in bytes), bbox, material names."""
import json, struct, os, io
import numpy as np
from PIL import Image
OUT = '/workspace/Ulunavir-Timeline/assets/map3d'
KK = '/workspace/map3d_dl/kaykit/addons/kaykit_medieval_hexagon_pack/Assets/gltf'
SIM = '/workspace/map3d_work/simp'
CT = {5126: ('<f4', 4), 5123: ('<u2', 2), 5125: ('<u4', 4), 5121: ('u1', 1), 5122: ('<i2', 2), 5120: ('i1', 1)}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
def read_gltf(path):
    if path.endswith('.glb'):
        b = open(path, 'rb').read(); jl = struct.unpack('<I', b[12:16])[0]; J = json.loads(b[20:20 + jl]); off = 20 + jl
        bl = struct.unpack('<I', b[off:off + 4])[0]; bins = [b[off + 8:off + 8 + bl]]
    else:
        J = json.load(open(path)); d = os.path.dirname(path); bins = [open(os.path.join(d, bf['uri']), 'rb').read() for bf in J['buffers']]
    def acc(i):
        a = J['accessors'][i]; bv = J['bufferViews'][a['bufferView']]; dt, sz = CT[a['componentType']]; nc = NC[a['type']]
        start = bv.get('byteOffset', 0) + a.get('byteOffset', 0); stride = bv.get('byteStride', 0) or sz * nc
        raw = bins[bv['buffer']]
        if stride == sz * nc: arr = np.frombuffer(raw, dt, a['count'] * nc, start).reshape(a['count'], nc)
        else: arr = np.stack([np.frombuffer(raw, dt, nc, start + k * stride) for k in range(a['count'])])
        arr = arr.astype(np.float32) if dt != '<u4' and dt != '<u2' or a['type'] != 'SCALAR' else arr.astype(np.uint32)
        if a.get('normalized') and a['componentType'] in (5121, 5123): arr = arr / (255.0 if a['componentType'] == 5121 else 65535.0)
        return arr
    return J, acc
def mat_of(n):
    T = np.eye(4, dtype=np.float64)
    if 'matrix' in n: return np.array(n['matrix'], np.float64).reshape(4, 4).T
    t = n.get('translation', [0, 0, 0]); r = n.get('rotation', [0, 0, 0, 1]); s = n.get('scale', [1, 1, 1])
    x, y, z, w = r
    R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    T[:3, :3] = R * np.array(s)[None, :]; T[:3, 3] = t; return T
def flatten(path, matmap):
    """returns {mat: (pos, nrm, uv, idx)} merged per material in model space"""
    J, acc = read_gltf(path); out = {}
    def walk(ni, M):
        n = J['nodes'][ni]; M2 = M @ mat_of(n)
        if 'mesh' in n:
            for pr in J['meshes'][n['mesh']]['primitives']:
                a = pr['attributes']; p = acc(a['POSITION']); nm = acc(a['NORMAL']) if 'NORMAL' in a else np.tile([0, 1, 0], (len(p), 1)).astype(np.float32)
                uv = acc(a['TEXCOORD_0']) if 'TEXCOORD_0' in a else np.zeros((len(p), 2), np.float32)
                ix = acc(pr['indices']).ravel() if 'indices' in pr else np.arange(len(p), dtype=np.uint32)
                ph = np.c_[p, np.ones(len(p))] @ M2.T; N3 = np.linalg.inv(M2[:3, :3]).T; nn = nm @ N3.T; nn /= np.linalg.norm(nn, axis=1, keepdims=True) + 1e-9
                mname = J['materials'][pr['material']]['name'] if 'material' in pr else 'default'
                key = matmap(mname)
                if key not in out: out[key] = [[], [], [], [], 0]
                o = out[key]; o[0].append(ph[:, :3]); o[1].append(nn); o[2].append(uv); o[3].append(ix + o[4]); o[4] += len(p)
        for c in n.get('children', []): walk(c, M2)
    sc = J['scenes'][J.get('scene', 0)]
    for ni in sc['nodes']: walk(ni, np.eye(4))
    return {k: (np.concatenate(v[0]).astype(np.float32), np.concatenate(v[1]).astype(np.float32), np.concatenate(v[2]).astype(np.float32), np.concatenate(v[3]).astype(np.uint32)) for k, v in out.items()}

blob = io.BytesIO(); index = {}
def put(arr):
    while blob.tell() % 4: blob.write(b'\0')
    o = blob.tell(); blob.write(arr.tobytes()); return o
def add_model(name, prims_by_variant, recenter=False, norm_h=None):
    """prims_by_variant: {variant: {mat: (pos,nrm,uv,idx)}} — geometry from first variant; uvs from all"""
    vs = list(prims_by_variant); base = prims_by_variant[vs[0]]
    allp = np.concatenate([g[0] for g in base.values()])
    lo, hi = allp.min(0), allp.max(0); sh = np.zeros(3, np.float32); sc = 1.0
    if recenter: sh = np.array([-(lo[0] + hi[0]) / 2, -lo[1], -(lo[2] + hi[2]) / 2], np.float32)
    if norm_h: sc = norm_h / (hi[1] - lo[1])
    prims = []
    for m, (p, n, uv, ix) in base.items():
        p2 = (p + sh) * sc
        e = {'mat': m, 'n': len(p2), 'pos': put(p2.astype(np.float32)), 'nrm': put(np.c_[np.clip(n * 127, -127, 127), np.zeros(len(n))].astype(np.int8))}
        e['uv'] = {}
        for v in vs: e['uv'][v] = put(prims_by_variant[v][m][2].astype(np.float32))
        big = len(p2) > 65535
        e['ni'] = len(ix); e['i32'] = big; e['idx'] = put(ix.astype(np.uint32 if big else np.uint16))
        prims.append(e)
    lo2, hi2 = (lo + sh) * sc, (hi + sh) * sc
    index[name] = {'prims': prims, 'bb': [round(float(x), 4) for x in list(lo2) + list(hi2)], 'tris': int(sum(p['ni'] for p in prims) // 3)}
# ---- KayKit buildings (palette texture); team colour variants share geometry
kkmat = lambda m: 'kk'
B = ['home_A', 'home_B', 'church', 'castle', 'tower_A', 'tower_B', 'tower_base', 'tower_catapult', 'market', 'tavern', 'blacksmith', 'barracks', 'lumbermill', 'windmill', 'watermill', 'well', 'mine', 'archeryrange']
for b in B:
    pv = {c: flatten(f'{KK}/buildings/{c}/building_{b}_{c}.gltf', kkmat) for c in ('red', 'blue', 'yellow')}
    add_model(b, pv)
for b in ['wall_straight', 'wall_straight_gate', 'wall_corner_A_outside', 'building_bridge_A', 'building_grain', 'fence_wood_straight', 'building_scaffolding', 'building_stage_A', 'building_dirt']:
    add_model(b.replace('building_', ''), {'n': flatten(f'{KK}/buildings/neutral/{b}.gltf', kkmat)})
for b in ['tent', 'crate_A_big', 'barrel', 'resource_lumber', 'resource_stone', 'wheelbarrow']:
    add_model(b, {'n': flatten(f'{KK}/decoration/props/{b}.gltf', kkmat)})
for b in ['flag_red', 'flag_blue', 'flag_yellow']:
    add_model(b, {'n': flatten(f'{KK}/decoration/props/{b}.gltf', kkmat)})
for b in ['rock_single_A', 'rock_single_C', 'rock_single_E']:
    add_model(b, {'n': flatten(f'{KK}/decoration/nature/{b}.gltf', kkmat)})
# ---- Quaternius trees: normalised to unit height, base at y=0
def tmat(m):
    m = m.lower()
    if 'leaves_pine' in m or 'leaf_pine' in m: return 'leaf_p'
    if 'leaves_twisted' in m: return 'leaf_t'
    if 'leaves' in m or 'leaf' in m: return 'leaf_n'
    if 'twisted' in m: return 'bark_t'
    if 'dead' in m: return 'bark_d'
    return 'bark_n'
TREES = [('tree_a', 'Tree.glb'), ('tree_b', 'Tree-QVOop92WmG.glb'), ('tree_c', 'Tree-aVOxaHRPWe.glb'), ('pine_a', 'Pine.glb'), ('pine_b', 'Pine-699sFuLCN2.glb'), ('pine_c', 'Pine-79gmlLnweB.glb'),
         ('twist_a', 'Twisted_Tree.glb'), ('twist_b', 'Twisted_Tree-7PDBpElkQr.glb'), ('dead_a', 'Dead_Tree.glb'), ('dead_b', 'Dead_Tree-CD4edbPSGm.glb'), ('bush', 'Bush.glb'), ('bush_f', 'Bush_with_Flowers.glb')]
for nm, f in TREES:
    add_model(nm, {'n': flatten(f'{SIM}/{f}', tmat)}, recenter=True, norm_h=1.0)
# ---- Kenney Nature Kit (CC0): palms, ground vegetation, icebergs. Flat material colours -> 'flat' palette texture (one cell per colour)
KEN = '/workspace/map3d_dl/kenney_nature/Models/GLTF format'
FLATC = ['6b4a30', '5f8f2e', '6f9a38', '4f7a2a', '8a857c', 'b9b4aa', 'e8c040', 'c84a3c', 'd8b890', '3f6a30', 'eef5fa', 'a8d0e8', 'e0b860', '7a6048', '9fb24a', 'ffffff']
KMAT = {'woodBark': 0, 'woodBarkDark': 0, 'leafsGreen': 1, 'grass': 2, 'leafsDark': 9, 'dirt': 4, 'stone': 5, 'stoneDark': 4, 'colorYellow': 6, 'colorRed': 7, 'woodInner': 8, 'wood': 8, 'corn': 12, '_defaultMat': 4}
def ken(path, matmap, cellmap, override=None):
    J, acc = read_gltf(path)
    d = flatten(path, lambda m: m)
    out = {}
    for m, (p, n, uv, ix) in d.items():
        c = (override or {}).get(m, cellmap.get(m, 4))
        key = matmap(m)
        uv2 = np.tile([(c + .5) / 32, .5], (len(p), 1)).astype(np.float32)
        if key in out:
            o = out[key]; out[key] = (np.r_[o[0], p], np.r_[o[1], n], np.r_[o[2], uv2], np.r_[o[3], ix + len(o[0])])
        else: out[key] = (p, n, uv2, ix)
    return out
palm_m = lambda m: 'leaf_f' if m.startswith('leafs') else 'bark_f'
for nm, f in [('palm_a', 'tree_palmDetailedTall'), ('palm_b', 'tree_palmBend')]:
    add_model(nm, {'n': ken(f'{KEN}/{f}.glb', palm_m, KMAT)}, recenter=True, norm_h=1.0)
flat_m = lambda m: 'flat'
VEG = [('v_grass', 'grass_large', None), ('v_leafs', 'grass_leafsLarge', None), ('v_bush', 'plant_bushLarge', {'grass': 3}), ('v_rock', 'rock_largeA', {'grass': 10, 'dirt': 10}), ('v_rocks', 'rock_smallA', {'grass': 10, 'dirt': 10}),   # A1: grey stone, no green tops
       ('v_flowery', 'flower_yellowA', None), ('v_flowerr', 'flower_redA', None), ('v_stump', 'stump_old', None), ('v_lily', 'lily_large', None), ('v_log', 'log', None), ('v_reed', 'grass_leafs', {'grass': 14}),
       ('berg_a', 'stone_largeA', {'stone': 10}), ('berg_b', 'rock_tallA', {'dirt': 10, 'grass': 11, '_defaultMat': 10}), ('berg_c', 'stone_tallB', {'stone': 10})]
for nm, f, ov in VEG:
    add_model(nm, {'n': ken(f'{KEN}/{f}.glb', flat_m, KMAT, ov)}, recenter=True)
# A1: snow-capped rock variants (same mesh, pale stone palette)
for nm, f in [('v_rock_sn', 'rock_largeA'), ('v_rocks_sn', 'rock_smallA'), ('rk_sn_tall', 'rock_tallB'), ('rk_sn_large', 'rock_largeC')]:
    add_model(nm, {'n': ken(f'{KEN}/{f}.glb', flat_m, KMAT, {'grass': 10, 'dirt': 5, 'stone': 5, '_defaultMat': 5})}, recenter=True)
# ---- v4: more Kenney nature models (rocks for slopes/cliffs, desert, camps, ruins)
for nm, f, ov in [('rk_tall_b', 'rock_tallB', None), ('rk_tall_e', 'rock_tallE', None), ('rk_tall_h', 'rock_tallH', None), ('rk_large_c', 'rock_largeC', None), ('rk_large_e', 'rock_largeE', None),
                  ('rk_cliff', 'cliff_large_rock', None), ('rk_cliff2', 'cliff_rock', None), ('st_tall_d', 'stone_tallD', None), ('st_large_d', 'stone_largeD', None),
                  ('cactus_t', 'cactus_tall', None), ('cactus_s', 'cactus_short', None), ('tent_big', 'tent_detailedOpen', None), ('tent_small', 'tent_smallClosed', None), ('campfire', 'campfire_stones', None),
                  ('ruin_col', 'statue_columnDamaged', None), ('ruin_col2', 'statue_column', None), ('ruin_obelisk', 'statue_obelisk', None), ('ruin_block', 'statue_block', None), ('canoe', 'canoe', None), ('log_stack', 'log_stackLarge', None)]:
    add_model(nm, {'n': ken(f'{KEN}/{f}.glb', flat_m, KMAT, ov)}, recenter=True)
# ---- t168: Quaternius rocks (textured diffuse) — replace flat Kenney slope rocks
NATR = '/workspace/map3d_src/Example models/Stylized_Nature_MegaKit'
def rmat(m): return 'rock'
QR = [('rk_med_a', 'Rock Medium.glb'), ('rk_med_b', 'Rock Medium-JQxF95498B.glb'), ('rk_med_c', 'Rock Medium-s1OJ3bBzqc.glb'),
      ('rk_path_a', 'Rock Path Round Wide.glb'), ('rk_path_b', 'Rock Path Round Small.glb'), ('rk_path_c', 'Rock Path Square Wide.glb'),
      ('rk_path_d', 'Rock Path Square Thin.glb'), ('rk_path_e', 'Rock Path Round Thin.glb')]
for nm, f in QR:
    add_model(nm, {'n': flatten(f'{NATR}/{f}', rmat)}, recenter=True, norm_h=1.0)
# snow / dark variants share geometry; tint at runtime via instanceColor
for nm, f in QR[:5]:
    add_model(nm + '_sn', {'n': flatten(f'{NATR}/{f}', lambda m: 'rock_sn')}, recenter=True, norm_h=1.0)
    add_model(nm + '_dk', {'n': flatten(f'{NATR}/{f}', lambda m: 'rock_dk')}, recenter=True, norm_h=1.0)
# ---- v4: procedural buildings (houses x 8 colour variants, elven architecture, coastal, floating islands)
import procmodels as PM
for grp, variants in ((PM.houses(), PM.VARIANTS), (PM.elven(), {k: PM.VARIANTS[k] for k in 'gh'}), (PM.coastal(), {k: PM.VARIANTS[k] for k in 'abce'}), (PM.floating_islands(), PM.FI_VARIANTS), (PM.ancient(), {k: PM.VARIANTS[k] for k in 'ie'}), (PM.airship(), {k: PM.VARIANTS[k] for k in 'ag'})):
    for nm, m in grp.items():
        P_, N_, R_ = m.arrays(); ix = np.arange(len(P_), dtype=np.uint32)
        add_model(nm, {v: {'flat': (P_, N_, PM.uv_for(R_, var), ix)} for v, var in variants.items()})
data = blob.getvalue()
open(f'{OUT}/models.bin', 'wb').write(data)
# ---- textures
os.makedirs(f'{OUT}/tex', exist_ok=True)
Image.open(f'{KK}/buildings/red/hexagons_medieval.png').convert('RGB').resize((256, 256), Image.LANCZOS).save(f'{OUT}/tex/kk.png')
def glb_images(path):
    J, _ = read_gltf(path); b = open(path, 'rb').read(); jl = struct.unpack('<I', b[12:16])[0]; off = 20 + jl + 8
    res = {}
    for im in J['images']:
        bv = J['bufferViews'][im['bufferView']]; s = off + bv.get('byteOffset', 0); res[im['name'] if 'name' in im else im.get('uri')] = b[s:s + bv['byteLength']]
    return J, res
NAT = '/workspace/map3d_src/Example models/Stylized_Nature_MegaKit'
want = {'leaf_n': ('Tree.glb', 'Leaves_NormalTree_C'), 'leaf_p': ('Pine.glb', 'Leaf_Pine_C'), 'leaf_t': ('Twisted Tree.glb', 'Leaves_TwistedTree_C'),
        'bark_n': ('Tree.glb', 'Bark_NormalTree'), 'bark_t': ('Twisted Tree.glb', 'Bark_TwistedTree'), 'bark_d': ('Dead Tree.glb', 'Bark_DeadTree')}
for k, (f, imn) in want.items():
    J, ims = glb_images(f'{NAT}/{f}')
    key = [x for x in ims if x and x.startswith(imn) and '_Normal.' not in x][0]
    im = Image.open(io.BytesIO(ims[key]))
    if k.startswith('leaf'): im.convert('RGBA').resize((512, 512), Image.LANCZOS).save(f'{OUT}/tex/{k}.webp', quality=88, method=6)
    else: im.convert('RGB').resize((256, 256), Image.LANCZOS).save(f'{OUT}/tex/{k}.webp', quality=82, method=6)
# t168: Quaternius rock diffuse (+ snow / dark variants)
Jrock, ims_rock = glb_images(f'{NAT}/Rock Medium.glb')
rk_key = [x for x in ims_rock if x and 'Diffuse' in x][0]
rk = Image.open(io.BytesIO(ims_rock[rk_key])).convert('RGB').resize((512, 512), Image.LANCZOS)
rk.save(f'{OUT}/tex/rock.webp', quality=88, method=6)
import numpy as _np
arr = _np.array(rk).astype(_np.float32)
sn = Image.fromarray(_np.clip(arr * [.55, .58, .62] + [140, 145, 155], 0, 255).astype(_np.uint8))
sn.save(f'{OUT}/tex/rock_sn.webp', quality=88, method=6)
dk = Image.fromarray(_np.clip(arr * [.25, .22, .2], 0, 255).astype(_np.uint8))
dk.save(f'{OUT}/tex/rock_dk.webp', quality=88, method=6)
fl = Image.new('RGB', (256, 8)); px = fl.load()
import procmodels as PM
for i, c in enumerate(FLATC + PM.PAL2):
    for x in range(8):
        for y in range(8): px[i * 8 + x, y] = tuple(int(c[k:k + 2], 16) for k in (0, 2, 4))
fl.save(f'{OUT}/tex/flat.png')
json.dump({'models': index, 'bytes': len(data)}, open(f'{OUT}/models.json', 'w'), separators=(',', ':'))
print('models', len(index), 'bytes', len(data), {k: v['tris'] for k, v in index.items()})
