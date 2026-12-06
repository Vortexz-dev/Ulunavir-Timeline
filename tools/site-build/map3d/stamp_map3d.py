"""t141: map3d cache-bust: hash(map3d.js + map3d data + three) -> M3D_V in assets/map.js; then index.html ?v= for changed assets (same md5[:10] scheme as build.py)."""
import hashlib, glob, re, os
SITE = '/workspace/Ulunavir-Timeline'
h = hashlib.md5()
for f in sorted([f'{SITE}/assets/map3d.js', f'{SITE}/assets/map3d_globe.js', f'{SITE}/assets/vendor/three/three.module.min.js'] + [g for g in glob.glob(f'{SITE}/assets/map3d/**', recursive=True) if os.path.isfile(g)]): h.update(open(f, 'rb').read())
v = h.hexdigest()[:10]
p = f'{SITE}/assets/map.js'; s = open(p).read(); s2 = re.sub(r"var M3D_V = '[\w]*';", f"var M3D_V = '{v}';", s)
if s2 != s: open(p, 'w').write(s2)
def vh(f): return hashlib.md5(open(f, 'rb').read()).hexdigest()[:10]
p = f'{SITE}/index.html'; s = open(p).read()
s2 = re.sub(r'(src|href)="((?:data\.js|assets/[\w./-]+\.(?:js|css)))(?:\?v=[\w]*)?"', lambda m: f'{m.group(1)}="{m.group(2)}?v={vh(SITE + "/" + m.group(2))}"' if os.path.exists(SITE + '/' + m.group(2)) else m.group(0), s)
if s2 != s: open(p, 'w').write(s2)
print('M3D_V', v)
