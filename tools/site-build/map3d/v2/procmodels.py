"""v4: procedural low-poly buildings (houses, elven spires, lighthouses, piers, floating-island rocks) for variety.
Every face carries a role (wall/roof/timber/...); colour variants map roles to cells of the 32-cell 'flat' palette."""
import math
import numpy as np
ROLES = 'WRTSGDCKP'   # wall roof timber stone glass door chimney trim plank
# 32-cell palette (cells 0-15 = Kenney colours, 16-31 = building colours)
PAL2 = ['f2eadb', 'e6d3a8', 'd4a95a', 'a34a32', '8a6a40', '4d5560', '4e6b44', '7a2e28', 'a39d92', '6f6a64', '5a3b24', '24303d', '3d8f88', 'd9b34a', 'f7f4ec', '9fb8d4']
#           16 white  17 cream  18 ochre  19 terracotta 20 thatch 21 slate 22 moss  23 darkred 24 stone 25 darkstone 26 timber 27 window 28 teal 29 gold 30 elfwhite 31 silverblue
VARIANTS = {   # role -> cell
    'a': dict(W=17, R=19, T=26, S=24, G=27, D=26, C=25, K=16, P=8),     # human cream / terracotta
    'b': dict(W=16, R=20, T=26, S=24, G=27, D=26, C=25, K=17, P=8),     # white / thatch
    'c': dict(W=18, R=21, T=26, S=25, G=27, D=26, C=25, K=16, P=8),     # ochre / slate
    'd': dict(W=16, R=23, T=26, S=24, G=27, D=26, C=25, K=17, P=8),     # timber-frame white / dark red
    'e': dict(W=24, R=21, T=25, S=25, G=27, D=26, C=25, K=24, P=8),     # dwarf stone / slate
    'f': dict(W=25, R=23, T=26, S=9, G=13, D=26, C=25, K=24, P=8),      # dwarf dark stone / rust, lit windows
    'g': dict(W=30, R=28, T=31, S=30, G=27, D=29, C=30, K=29, P=8),     # elf white / teal
    'h': dict(W=30, R=29, T=31, S=24, G=27, D=26, C=30, K=28, P=8),     # elf white / gold
}
class MB:
    def __init__(s): s.P = []; s.N = []; s.R = []
    def tri(s, a, b, c, role):
        a, b, c = map(np.asarray, (a, b, c)); n = np.cross(b - a, c - a); l = np.linalg.norm(n)
        if l < 1e-12: return
        n = n / l; s.P += [a, b, c]; s.N += [n, n, n]; s.R += [role] * 3
    def quad(s, a, b, c, d, role): s.tri(a, b, c, role); s.tri(a, c, d, role)
    def box(s, x0, x1, y0, y1, z0, z1, role, top=True, bottom=False, roles=None):
        r = roles or {}
        p = lambda x, y, z: (x, y, z)
        s.quad(p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), r.get('pz', role))   # +z
        s.quad(p(x1, y0, z0), p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), r.get('nz', role))   # -z
        s.quad(p(x1, y0, z1), p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), r.get('px', role))   # +x
        s.quad(p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0), r.get('nx', role))   # -x
        if top: s.quad(p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), p(x0, y1, z0), r.get('py', role))
        if bottom: s.quad(p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1), role)
    def gable(s, x0, x1, z0, z1, y, rh, o=.05, axis='x', wall='W', roof='R'):
        """gable roof over rectangle; ridge along axis"""
        if axis == 'x':
            zm = (z0 + z1) / 2; X0, X1 = x0 - o, x1 + o; Z0, Z1 = z0 - o, z1 + o
            s.quad((X0, y, Z1), (X1, y, Z1), (X1, y + rh, zm), (X0, y + rh, zm), roof)
            s.quad((X1, y, Z0), (X0, y, Z0), (X0, y + rh, zm), (X1, y + rh, zm), roof)
            s.tri((x1, y, z1), (x1, y, z0), (x1, y + rh, zm), wall); s.tri((x0, y, z0), (x0, y, z1), (x0, y + rh, zm), wall)
            # roof thickness underside (eaves)
            s.quad((X1, y - .015, Z1), (X0, y - .015, Z1), (X0, y, Z1), (X1, y, Z1), roof); s.quad((X0, y - .015, Z0), (X1, y - .015, Z0), (X1, y, Z0), (X0, y, Z0), roof)
        else:
            xm = (x0 + x1) / 2; X0, X1 = x0 - o, x1 + o; Z0, Z1 = z0 - o, z1 + o
            s.quad((X1, y, Z1), (X1, y, Z0), (xm, y + rh, Z0), (xm, y + rh, Z1), roof)
            s.quad((X0, y, Z0), (X0, y, Z1), (xm, y + rh, Z1), (xm, y + rh, Z0), roof)
            s.tri((x0, y, z1), (x1, y, z1), (xm, y + rh, z1), wall); s.tri((x1, y, z0), (x0, y, z0), (xm, y + rh, z0), wall)
    def pyramid(s, x0, x1, z0, z1, y, rh, o=.05, roof='R'):
        X0, X1, Z0, Z1 = x0 - o, x1 + o, z0 - o, z1 + o; t = ((x0 + x1) / 2, y + rh, (z0 + z1) / 2)
        s.tri((X0, y, Z1), (X1, y, Z1), t, roof); s.tri((X1, y, Z1), (X1, y, Z0), t, roof); s.tri((X1, y, Z0), (X0, y, Z0), t, roof); s.tri((X0, y, Z0), (X0, y, Z1), t, roof)
    def cyl(s, cx, cz, y0, y1, r0, r1, n, role, top=None):
        a = np.linspace(0, 2 * math.pi, n + 1)
        for i in range(n):
            c0, s0, c1, s1 = math.cos(a[i]), math.sin(a[i]), math.cos(a[i + 1]), math.sin(a[i + 1])
            s.quad((cx + c0 * r1, y1, cz + s0 * r1), (cx + c1 * r1, y1, cz + s1 * r1), (cx + c1 * r0, y0, cz + s1 * r0), (cx + c0 * r0, y0, cz + s0 * r0), role)
            if top: s.tri((cx + c1 * r1, y1, cz + s1 * r1), (cx + c0 * r1, y1, cz + s0 * r1), (cx, y1, cz), top) if y1 >= y0 else None
    def cone(s, cx, cz, y0, h, r, n, role):
        a = np.linspace(0, 2 * math.pi, n + 1)
        for i in range(n):
            p0 = (cx + math.cos(a[i]) * r, y0, cz + math.sin(a[i]) * r); p1 = (cx + math.cos(a[i + 1]) * r, y0, cz + math.sin(a[i + 1]) * r)
            if h >= 0: s.tri(p1, p0, (cx, y0 + h, cz), role); s.tri(p0, p1, (cx, y0, cz), role)
            else: s.tri(p0, p1, (cx, y0 + h, cz), role); s.tri(p1, p0, (cx, y0, cz), role)
    def win_z(s, x, y, z, w=.08, h=.1, sgn=1, role='G'):   # window on a z-facing wall
        d = .012 * sgn; s.quad((x - w / 2, y, z + d), (x + w / 2, y, z + d), (x + w / 2, y + h, z + d), (x - w / 2, y + h, z + d), role) if sgn > 0 else s.quad((x + w / 2, y, z + d), (x - w / 2, y, z + d), (x - w / 2, y + h, z + d), (x + w / 2, y + h, z + d), role)
    def win_x(s, x, y, z, w=.08, h=.1, sgn=1, role='G'):
        d = .012 * sgn; s.quad((x + d, y, z + w / 2), (x + d, y, z - w / 2), (x + d, y + h, z - w / 2), (x + d, y + h, z + w / 2), role) if sgn > 0 else s.quad((x + d, y, z - w / 2), (x + d, y, z + w / 2), (x + d, y + h, z + w / 2), (x + d, y + h, z - w / 2), role)
    def arrays(s):
        P = np.array(s.P, np.float32); N = np.array(s.N, np.float32); R = s.R
        return P, N, R
def body_with_windows(m, x0, x1, y0, y1, z0, z1, nwin, door=True, timber=False):
    m.box(x0, x1, y0, y1, z0, z1, 'W', top=False)
    xs = np.linspace(x0, x1, nwin + 2)[1:-1]; wy = y0 + (y1 - y0) * .45
    for i, x in enumerate(xs):
        if door and i == len(xs) // 2: m.win_z(x, y0, z1, .1, min(.2, (y1 - y0) * .55), 1, 'D')
        else: m.win_z(x, wy, z1, .07, .09, 1)
        m.win_z(x, wy, z0, .07, .09, -1)
    if timber:
        for x in np.linspace(x0, x1, nwin + 3):
            m.win_z(x, y0, z1, .025, y1 - y0, 1, 'T'); m.win_z(x, y0, z0, .025, y1 - y0, -1, 'T')
        m.win_z((x0 + x1) / 2, y0 + (y1 - y0) * .78, z1, x1 - x0, .025, 1, 'T')
def chimney(m, x, z, y0, y1): m.box(x - .045, x + .045, y0, y1, z - .045, z + .045, 'C')
def houses():
    out = {}
    m = MB(); m.box(-.42, .42, 0, .06, -.3, .3, 'S'); body_with_windows(m, -.4, .4, .06, .48, -.28, .28, 2); m.gable(-.4, .4, -.28, .28, .48, .34); chimney(m, .22, -.1, .55, .9); out['ph_cottage'] = m
    m = MB(); m.box(-.72, .72, 0, .06, -.3, .3, 'S'); body_with_windows(m, -.7, .7, .06, .44, -.28, .28, 4, timber=True); m.gable(-.7, .7, -.28, .28, .44, .32); chimney(m, -.45, .08, .5, .85); out['ph_long'] = m
    m = MB(); m.box(-.4, .4, 0, .48, -.32, .32, 'S', top=False); m.win_z(0, 0, .32, .12, .22, 1, 'D'); m.win_z(-.22, .22, .32, .07, .1, 1); m.win_z(.22, .22, .32, .07, .1, 1)
    body_with_windows(m, -.44, .44, .48, .9, -.36, .36, 3, door=False, timber=True); m.box(-.44, .44, .47, .49, -.36, .36, 'T', top=True, bottom=True); m.gable(-.44, .44, -.36, .36, .9, .42, axis='x'); chimney(m, -.25, .1, 1.0, 1.4); out['ph_two'] = m
    m = MB(); body_with_windows(m, -.5, .3, 0, .45, -.25, .25, 2); m.gable(-.5, .3, -.25, .25, .45, .3); m.box(.05, .55, 0, .45, -.25, .65, 'W', top=False); m.win_x(.55, .2, .4, .07, .09, 1); m.gable(.05, .55, -.25, .65, .45, .3, axis='z'); out['ph_L'] = m
    m = MB(); m.box(-.26, .26, 0, .07, -.36, .36, 'S'); body_with_windows(m, -.25, .25, .07, 1.0, -.35, .35, 1); m.win_z(0, .62, .35, .08, .1, 1); m.win_z(0, .62, -.35, .08, .1, -1); m.gable(-.25, .25, -.35, .35, 1.0, .42, axis='z'); out['ph_town'] = m
    m = MB(); m.box(-.4, .4, 0, .06, -.4, .4, 'S'); body_with_windows(m, -.38, .38, .06, .55, -.38, .38, 2); m.win_x(.38, .28, 0, .07, .09, 1); m.win_x(-.38, .28, 0, .07, .09, -1); m.pyramid(-.38, .38, -.38, .38, .55, .42); out['ph_hip'] = m
    m = MB(); m.box(-.62, .62, 0, .42, -.42, .42, 'T', top=False); m.win_z(0, 0, .42, .3, .32, 1, 'D'); m.gable(-.62, .62, -.42, .42, .42, .5, o=.07); out['ph_barn'] = m
    m = MB(); body_with_windows(m, -.4, .3, .0, .5, -.3, .3, 2); m.gable(-.4, .3, -.3, .3, .5, .32); m.cyl(.38, .2, 0, 1.05, .19, .17, 8, 'S'); m.cone(.38, .2, 1.05, .45, .23, 8, 'R'); m.win_z(.38, .7, .38, .06, .1, 1); out['ph_towerhouse'] = m
    m = MB(); m.box(-.42, .42, 0, .5, -.26, .26, 'S', top=False); m.win_z(0, 0, .26, .1, .2, 1, 'D'); m.gable(-.42, .42, -.26, .26, .5, .26, o=.03); m.box(-.42, .42, .5, .56, -.27, .27, 'K', top=False); out['ph_stone'] = m   # dwarf-ish stone hall
    return out
def elven():
    out = {}
    m = MB(); m.cyl(0, 0, 0, .25, .34, .3, 10, 'S'); m.cyl(0, 0, .25, 2.4, .26, .16, 10, 'W'); m.cyl(0, 0, 1.2, 1.26, .34, .34, 10, 'K', top='K'); m.cyl(0, 0, 1.9, 1.95, .26, .26, 10, 'K', top='K')
    m.cyl(0, 0, 2.4, 2.55, .22, .22, 10, 'G'); m.cone(0, 0, 2.55, .95, .27, 10, 'R'); m.cyl(.26, .1, .9, 1.7, .09, .07, 8, 'W'); m.cone(.26, .1, 1.7, .36, .11, 8, 'R'); out['elf_spire'] = m
    m = MB(); m.cyl(0, 0, 0, 1.3, .22, .15, 8, 'W'); m.cyl(0, 0, .8, .86, .28, .28, 8, 'K', top='K'); m.cone(0, 0, 1.3, .6, .21, 8, 'R'); out['elf_tower'] = m
    m = MB(); m.box(-.5, .5, 0, .08, -.3, .3, 'S'); body_with_windows(m, -.48, .48, .08, .55, -.28, .28, 3); m.gable(-.48, .48, -.28, .28, .55, .5, o=.08); m.cyl(.0, 0, .9, 1.7, .07, .03, 6, 'K'); out['elf_hall'] = m
    m = MB(); m.cyl(0, 0, 0, .55, .3, .26, 9, 'W'); m.win_z(0, 0, .27, .1, .2, 1, 'D'); m.cone(0, 0, .55, .55, .36, 9, 'R'); m.cyl(0, 0, 1.0, 1.2, .03, .03, 4, 'K'); out['elf_house'] = m
    m = MB(); m.box(-.12, .12, 0, .1, -.12, .12, 'S'); m.cyl(0, 0, .1, .9, .05, .04, 6, 'K'); m.cone(0, 0, .9, .25, .12, 6, 'R'); out['elf_shrine'] = m
    return out
def coastal():
    out = {}
    m = MB(); m.cyl(0, 0, 0, .3, .5, .46, 12, 'S'); m.cyl(0, 0, .3, 2.2, .4, .3, 12, 'W'); m.cyl(0, 0, .9, 1.15, .37, .36, 12, 'R'); m.cyl(0, 0, 1.6, 1.8, .335, .33, 12, 'R')
    m.cyl(0, 0, 2.2, 2.28, .42, .42, 12, 'K', top='K'); m.cyl(0, 0, 2.28, 2.6, .24, .24, 8, 'G'); m.cone(0, 0, 2.6, .5, .32, 8, 'R')
    m.box(.3, .9, 0, .4, -.3, .3, 'W', top=False); m.gable(.3, .9, -.3, .3, .4, .25); out['lighthouse'] = m
    m = MB(); m.box(-.4, .4, 0, 2.0, -.4, .4, 'S', top=False)
    for i in range(4):
        for k in (-1, 1):
            m.box(-.46 + i * .26, -.46 + i * .26 + .14, 2.0, 2.18, k * .46 - .07, k * .46 + .07, 'S'); m.box(k * .46 - .07, k * .46 + .07, 2.0, 2.18, -.46 + i * .26, -.46 + i * .26 + .14, 'S')
    m.box(-.46, .46, 1.94, 2.0, -.46, .46, 'S', top=True); m.cyl(0, 0, 2.0, 2.5, .07, .07, 4, 'T'); m.pyramid(-.25, .25, -.25, .25, 2.5, .35); m.win_z(0, 1.4, .4, .1, .16, 1); m.win_z(0, .9, .4, .1, .14, 1); m.win_z(0, 0, .4, .14, .26, 1, 'D')
    out['watch_big'] = m
    m = MB(); m.box(-1.0, 1.0, .1, .16, -.16, .16, 'P', bottom=True)
    for x in np.linspace(-.95, .95, 6):
        for z in (-.13, .13): m.box(x - .03, x + .03, -.6, .1, z - .03, z + .03, 'T')
    out['pier'] = m
    m = MB(); m.box(-.6, .6, .1, .16, -.6, .6, 'P', bottom=True)
    for x in (-.55, 0, .55):
        for z in (-.55, 0, .55): m.box(x - .035, x + .035, -.6, .1, z - .035, z + .035, 'T')
    m.box(-.35, .35, .16, .5, -.4, .1, 'T', top=False); m.gable(-.35, .35, -.4, .1, .5, .22, wall='T'); m.cyl(.45, .4, .16, 1.3, .03, .025, 5, 'T'); m.box(.0, .6, 1.2, 1.25, .37, .43, 'T')
    out['dock'] = m
    return out
def floating_islands(seed=3):
    """irregular floating rocks: grass top with relief + jagged, stratified underside (taper with lumps)"""
    out = {}
    rng = np.random.default_rng(seed)
    for k in range(5):
        m = MB(); n = 22; rings = 9
        ph = rng.random(6) * 6.283
        def rad(a):
            return 1 + .14 * math.sin(3 * a + ph[0]) + .08 * math.sin(5 * a + ph[1]) + .05 * math.sin(9 * a + ph[2])
        A = np.linspace(0, 2 * math.pi, n + 1)[:-1]
        # top: fan of rings, slight dome + bumps
        top = []
        for r_ in range(rings + 1):
            t = r_ / rings
            ring = []
            for a in A:
                rr = t * rad(a); y = .1 * (1 - t * t) + .05 * math.sin(a * 4 + ph[3] + t * 5) * t * (1 - t) * 3
                ring.append((math.cos(a) * rr, y, math.sin(a) * rr))
            top.append(ring)
        for r_ in range(rings):
            for i in range(n):
                j = (i + 1) % n
                a, b, c, d = top[r_][i], top[r_][j], top[r_ + 1][j], top[r_ + 1][i]
                m.quad(a, b, c, d, 'R') if r_ else m.tri(a, d, c, 'R')
        # edge lip (grass->dirt) and underside layers
        layers = [(0, 1.0, 'R'), (-.08, 1.0, 'S'), (-.25, .93, 'T'), (-.5, .82, 'S'), (-.8, .66, 'T'), (-1.15, .5, 'S'), (-1.5, .34, 'T'), (-1.85, .2, 'S'), (-2.2, .09, 'T')]
        prev = [(p[0], p[1] if True else 0, p[2]) for p in top[-1]]
        prev = [(x, 0, z) for x, _, z in top[-1]]
        for li, (y, f, role) in enumerate(layers[1:]):
            cur = []
            for i, a in enumerate(A):
                jag = 1 + (rng.random() - .5) * .28 * (li > 0); off = (rng.random() - .5) * .15
                rr = rad(a) * f * jag; cur.append((math.cos(a) * rr + off * .3, y + (rng.random() - .5) * .08 * li, math.sin(a) * rr + off * .3))
            for i in range(n):
                j = (i + 1) % n
                m.quad(prev[i], prev[j], cur[j], cur[i], role)
            prev = cur
        tip = (rng.random() * .2 - .1, -2.6 - rng.random() * .6, rng.random() * .2 - .1)
        for i in range(n): m.tri(prev[i], prev[(i + 1) % n], tip, 'S')
        # hanging rock spikes
        for s_ in range(4):
            a = rng.random() * 6.283; r0 = .3 + rng.random() * .4; cx, cz = math.cos(a) * r0, math.sin(a) * r0
            m.cone(cx, cz, -.5, -1.2 - rng.random(), .16 + rng.random() * .1, 6, 'S')
        out[f'fisle_{k}'] = m
    return out
FI_VARIANTS = {'n': dict(R=2, S=13, T=0, W=2, G=2, D=2, C=2, K=2, P=8)}   # grass top / brown-grey rock bands
def uv_for(R, var):
    cells = np.array([var.get(r, 4) for r in R], np.float32)
    return np.stack([(cells + .5) / 32, np.full(len(R), .5, np.float32)], 1).astype(np.float32)

# ---- v4 B: ancient southern ruins + airship
VARIANTS['i'] = dict(W=18, R=17, T=26, S=1, G=11, D=26, C=25, K=17, P=8)     # sandstone ruins (ochre / cream / dark openings)
def ancient():
    out = {}
    m = MB()      # stepped pyramid temple (Sibbir ve Tiggir)
    for k in range(6):
        w = 1.0 - k * .15; m.box(-w, w, k * .28, (k + 1) * .28, -w, w, 'W' if k % 2 == 0 else 'K')
    m.box(-.2, .2, 1.68, 2.1, -.2, .2, 'W'); m.win_z(0, 1.7, .2, .1, .22, 1, 'G'); m.box(-.12, .12, 0, 1.68, .95, 1.25, 'S', top=True)   # stair ramp
    out['pyramid_st'] = m
    m = MB()      # greek-style colonnade temple (İlgen Tapınağı)
    m.box(-1.0, 1.0, 0, .12, -.6, .6, 'S'); m.box(-.92, .92, .12, .2, -.52, .52, 'K')
    for x in np.linspace(-.82, .82, 7):
        for z in (-.44, .44): m.cyl(x, z, .2, 1.0, .055, .05, 8, 'W')
    for x in (-.82, .82):
        for z in np.linspace(-.22, .22, 2): m.cyl(x, z, .2, 1.0, .055, .05, 8, 'W')
    m.box(-.6, .6, .2, .95, -.3, .3, 'W'); m.win_z(0, .2, .3, .14, .35, 1, 'G')
    m.box(-.95, .95, 1.0, 1.1, -.55, .55, 'K'); m.gable(-.95, .95, -.55, .55, 1.1, .3, o=.02, wall='K', roof='W')
    out['temple_gr'] = m
    m = MB()      # monumental arch gate with guardian pylons (Gayt'ül Hak)
    m.box(-1.0, -.55, 0, 2.2, -.35, .35, 'W'); m.box(.55, 1.0, 0, 2.2, -.35, .35, 'W'); m.box(-1.05, 1.05, 2.2, 2.6, -.4, .4, 'K')
    m.box(-1.08, -.5, 0, .25, -.42, .42, 'S'); m.box(.5, 1.08, 0, .25, -.42, .42, 'S')
    for x in (-1.35, 1.35): m.box(x - .15, x + .15, 0, .35, -.15, .15, 'S'); m.box(x - .1, x + .1, .35, 1.1, -.1, .1, 'K'); m.box(x - .14, x + .14, 1.1, 1.3, -.12, .12, 'K')
    out['arch_gate'] = m
    m = MB()      # broken walls of a roofless house
    m.box(-.45, .45, 0, .5, -.32, -.24, 'W'); m.box(-.45, -.37, 0, .38, -.32, .3, 'W'); m.box(.37, .45, 0, .22, -.32, .3, 'W'); m.box(-.45, .05, 0, .3, .22, .3, 'W')
    m.box(-.2, .1, 0, .08, -.1, .15, 'S'); out['ruin_house'] = m
    m = MB()      # crumbling round tower (Ak Budun / Kem Afaki)
    m.cyl(0, 0, 0, .3, .55, .5, 12, 'S'); m.cyl(0, 0, .3, 2.6, .42, .34, 12, 'W'); m.cyl(0, 0, 1.2, 1.3, .38, .38, 12, 'K', top='K')
    for i in range(6):
        a = i / 6 * 6.283; m.box(math.cos(a) * .3 - .06, math.cos(a) * .3 + .06, 2.6, 2.6 + .1 + .14 * (i % 3), math.sin(a) * .3 - .06, math.sin(a) * .3 + .06, 'W')
    m.win_z(0, 1.8, .36, .08, .2, 1, 'G'); m.win_z(0, .9, .4, .08, .2, 1, 'G'); out['ruin_tower'] = m
    return out
def airship():
    m = MB()
    m.box(-.9, .9, 0, .25, -.22, .22, 'T'); m.box(-.7, .7, .25, .3, -.18, .18, 'P'); m.box(-.3, .2, .3, .55, -.15, .15, 'W'); m.gable(-.3, .2, -.15, .15, .55, .15, o=.02)
    m.tri((.9, 0, -.22), (1.25, .28, 0), (.9, .25, -.22), 'T'); m.tri((.9, .25, .22), (1.25, .28, 0), (.9, 0, .22), 'T')
    # envelope (balloon) above, elongated
    n = 12; L = 1.1
    for i in range(n):
        a0 = i / n * 6.283; a1 = (i + 1) / n * 6.283
        for j in range(8):
            t0 = j / 8; t1 = (j + 1) / 8
            r0 = math.sin(t0 * math.pi) * .42 + .02; r1 = math.sin(t1 * math.pi) * .42 + .02; x0_ = -L + 2 * L * t0; x1_ = -L + 2 * L * t1
            P = lambda x, r, a: (x, 1.15 + math.cos(a) * r, math.sin(a) * r)
            m.quad(P(x0_, r0, a0), P(x0_, r0, a1), P(x1_, r1, a1), P(x1_, r1, a0), 'R' if (i + j) % 4 else 'K')
    for x in (-.6, .6):
        for z in (-.15, .15): m.box(x - .015, x + .015, .25, .78, z - .015, z + .015, 'T')
    m.box(-1.25, -1.05, 1.05, 1.55, -.02, .02, 'K'); m.box(-1.25, -1.05, 1.13, 1.17, -.25, .25, 'K')
    return {'airship': m}
