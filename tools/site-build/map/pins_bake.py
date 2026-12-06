"""Bake the shared map position overrides (moved in the map's lock/edit mode) into the build (t124).
Fetches GET https://katip-pirdeviz.ulunavir.workers.dev/pins and writes site-build/map/pos_overrides.json;
map_places.py applies that file on every rebuild ("pl:<place id>" -> label lx/ly, "pin:<o>" -> pin x/y).
Usage:  python3 site-build/map/pins_bake.py && python3 site-build/map_places.py   (or the full build.py)
Baked positions then live in places.json; the live overrides can stay (they are identical) or be cleared in KV."""
import json, urllib.request, os
URL = 'https://katip-pirdeviz.ulunavir.workers.dev/pins'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pos_overrides.json')
d = json.load(urllib.request.urlopen(urllib.request.Request(URL, headers={'User-Agent': 'ulv-bake'}), timeout=20))
old = json.load(open(OUT)) if os.path.exists(OUT) else {}
o = dict(old.get('o', {})); o.update(d.get('o', {}))
json.dump({'_doc': 'map position overrides baked from the worker /pins (pins_bake.py); applied by map_places.py', 'v': d.get('v'), 'o': o},
          open(OUT, 'w'), ensure_ascii=False, indent=1)
print(f'{len(o)} overrides -> {OUT}')
