"""Build assets/map/places.json for the world map (t121): named places + history pins.
Inputs: site-build/map/places_src.json (names/positions from Phoenix's captioned map, hand notes),
        SITE/data.js (built timeline incl. overlay), SITE/assets/tags.js (built tag cards with converted photos).
Run automatically at the end of build.py (after tags.js), or standalone: python3 map_places.py
Also writes site-build/t121_map_img_queue.json (pins whose event has no image -> drawing jobs)."""
import json, os, re, math
ROOT = '/workspace/frp-timeline'
SITE = '/workspace/Ulunavir-Timeline'
SRC = f'{ROOT}/site-build/map/places_src.json'
OUT = f'{SITE}/assets/map/places.json'
QUEUE = f'{ROOT}/site-build/t121_map_img_queue.json'
DRAWN = f'{ROOT}/site-build/t121_place_img'      # hand-drawn place images (<place-id>.png), converted to webp
DRAWN_OUT = f'{SITE}/assets/map/place'

def drawn_photo(pid, name, n=1, cap=None):
    """Hand-drawn place image: t121_place_img/<pid>.png (n=1) or <pid>__<n>.png (t127 extra views)."""
    import hashlib
    from PIL import Image
    stem = pid if n == 1 else f'{pid}__{n}'
    for ext in ('png', 'jpg', 'jpeg', 'webp'):
        src = f'{DRAWN}/{stem}.{ext}'
        if os.path.exists(src): break
    else: return None
    os.makedirs(DRAWN_OUT, exist_ok=True)
    dst = f'{DRAWN_OUT}/{stem}.webp'
    if not os.path.exists(dst) or os.path.getmtime(dst) < os.path.getmtime(src):
        im = Image.open(src); im = im.convert('RGBA' if im.mode in ('RGBA', 'LA', 'P') else 'RGB')
        im.thumbnail((1400, 1400), Image.LANCZOS); im.save(dst, 'WEBP', quality=80, method=5)
    w, h = Image.open(dst).size
    v = hashlib.md5(open(dst, 'rb').read()).hexdigest()[:10]
    return dict(f=f'assets/map/place/{stem}.webp?v={v}', w=w, h=h, cap=cap or name)

def drawn_photos(p):
    """All drawn photos of a place (main + __2.. extras), captions from places_src 'photo_caps'."""
    caps = p.get('photo_caps', [])
    out = []
    for n in range(1, 9):
        d = drawn_photo(p['id'], p['name'], n, caps[n - 1] if n - 1 < len(caps) else None)
        if d: out.append(d)
        elif n > 1: break
    return out

def load_js(path, var):
    s = open(path, encoding='utf-8').read()
    return json.loads(s[s.index('=') + 1:].rstrip().rstrip(';'))

BATTLE = re.compile(r'savaş|baskın|katliam|gazab|işgal|saldırı|ayaklanma|bozgun|pusu|cehennem|yakar|düşer|yanma', re.I)
FOUND = re.compile(r'kurul|kuruluş', re.I)
CAP = {'capital': 12, 'city': 8, 'region': 9, 'sea': 4, 'hidden': 9}

def main():
    src = json.load(open(SRC))['places']
    tl = load_js(f'{SITE}/data.js', 'TIMELINE'); evs = tl['events']
    tags = load_js(f'{SITE}/assets/tags.js', 'TAGINFO')
    keys = {k.lower(): k for k in tags}
    for k, v in tags.items():
        for a in v.get('alias', []): keys.setdefault(a.lower(), k)
    def tkey(n): return keys.get(n.lower())
    match = {}   # event place name (lower) -> (place id, est)
    for p in src:
        for n, est in p.get('match', []): match.setdefault(n.lower(), (p['id'], est))
    by_id = {p['id']: p for p in src}
    # events per place (any mapped name)
    ev_of = {p['id']: [] for p in src}
    for e in evs:
        seen = set()
        for n in e['places']:
            m = match.get(n.lower())
            if m and m[0] not in seen: seen.add(m[0]); ev_of[m[0]].append(e)
    places = []
    for p in src:
        tk = tkey(p['tag']) if p.get('tag') else None
        info = tags.get(tk, {}) if tk else {}
        pe = ev_of[p['id']]
        photos = [dict(f=x['f'], w=x['w'], h=x['h'], cap=x.get('cap', '')) for x in info.get('ph', []) if not x.get('m')][:5]   # t130: skip tag copies of map images
        auto = False
        dps = drawn_photos(p) if p['rank'] != 'hidden' else []
        dp = dps[0] if dps else None
        if dps: photos = dps + photos[:max(1, 5 - len(dps))]
        if not photos:
            for e in pe:
                if e.get('imgs') and len(photos) < 4:
                    im = e['imgs'][0]; photos.append(dict(f=im['c'], w=im['w'], h=im['h'], cap=e['title'])); auto = True
        links, seenl = [], set()
        def add(n):
            k = tkey(n)
            if k and k not in seenl: seenl.add(k); links.append([k, tags[k].get('t', 'p')])
        if tk: add(tk)
        for n in p.get('links', []): add(n)
        freq = {}
        for e in pe:
            for f in ('chars', 'factions'):
                for n in e.get(f, []): freq[n] = freq.get(n, 0) + 1
        for n, _ in sorted(freq.items(), key=lambda kv: -kv[1])[:8]: add(n)
        out = {'id': p['id'], '_drawn': bool(dp), 'name': p['name'], 'rank': p['rank'], 'x': p['x'], 'y': p['y']}
        if 'lx' in p: out['lx'] = p['lx']; out['ly'] = p['ly']
        if tk: out['tag'] = tk
        if info.get('sub'): out['sub'] = info['sub']
        desc = list(info.get('bio', [])) + list(p.get('note', []))
        if desc: out['desc'] = desc
        facts = [f for f in info.get('facts', []) if f[0] != 'Harita']   # t130: 'on the map' fact is for the tag card only
        if facts: out['facts'] = facts
        if photos: out['ph'] = photos
        if auto: out['phAuto'] = 1
        if pe: out['ev'] = [e['o'] for e in sorted(pe, key=lambda e: e['o'])]
        if links: out['links'] = links
        places.append(out)
    # ---- history pins
    cand = {}
    for e in evs:
        best = None
        for n in e['places']:
            m = match.get(n.lower())
            if not m: continue
            if best is None or (best[1] and not m[1]): best = (m[0], m[1], n)
        if not best: continue
        t = e['title']
        typ = 'battle' if BATTLE.search(t) else 'found' if FOUND.search(t) else 'event'
        if typ == 'event' and not e.get('major'): continue
        rank = by_id[best[0]]['rank']
        est = 1 if (best[1] or rank in ('region', 'sea', 'hidden')) else 0
        cand.setdefault(best[0], []).append({'o': e['o'], 'type': typ, 'est': est, 'via': best[2], 'pl': best[0], 'major': bool(e.get('major')), 'img': bool(e.get('imgs'))})
    pins, queue = [], []
    for pid, L in cand.items():
        L.sort(key=lambda q: ({'battle': 0, 'found': 1, 'event': 2}[q['type']], not q['major'], q['o']))
        L = L[:CAP.get(by_id[pid]['rank'], 6)]
        L.sort(key=lambda q: q['o'])
        p = by_id[pid]
        for k, q in enumerate(L):
            a = k * 2.399 + (sum(map(ord, pid)) % 7); r = 38 + 22 * math.sqrt(k)
            if p['rank'] in ('region', 'sea', 'hidden'): r *= 2.2
            x, y = round(p['x'] + math.cos(a) * r), round(p['y'] + math.sin(a) * r * .8)
            pin = {'o': q['o'], 'x': x, 'y': y, 'type': q['type'], 'est': q['est'], 'pl': pid}
            if q['via'].lower() != p['name'].lower(): pin['via'] = q['via']
            pins.append(pin)
            if not q['img']:
                e = next(e for e in evs if e['o'] == q['o'])
                queue.append({'kind': 'pin', 'o': e['o'], 'title': e['title'], 'date': e['big'], 'place': p['name'],
                              'tier': e.get('tier'), 'prompt': f"{e['title']} — {e['sum'][:400]}", 'refs': []})
    # places with no image at all (no tag photo, no event image) -> optional drawing jobs (present-day look, ladder t0)
    t0 = 'Fantasy digital painting, semi-realistic high-end fantasy game key art, detailed painterly rendering, rich glowing magical light and particles, dramatic cinematic lighting, illustrated not photographic'
    EXTRA = {'deathwing': ['Refs2_ForAI/Characters/Deathwing-WoW.png'], 'balahnur-kuzey': ['Refs_ForAI/Mekan_Refs/Balahnur_gece.png', 'Refs_ForAI/Mekan_Refs/Ark Armatech Old'],
             'boraldmirin-k': ['Refs2_ForAI/Characters/Boraldmir.jpg'], 'boraldmirin-g': ['Refs2_ForAI/Characters/Boraldmir.jpg']}
    for p in places:
        drawn = p.pop('_drawn', False)
        if p['rank'] == 'hidden' or (p.get('ph') and not (drawn and len(p['ph']) == 1)): continue
        src_p = by_id[p['id']]; crop = f"site-build/map/refcrops/{p['id']}.jpg"
        refs = ([crop] if os.path.exists(f'{ROOT}/{crop}') else []) + EXTRA.get(p['id'], [])
        if p['id'] in ('ak-budun', 'kara-budun', 'gok-budun', 'kizil-budun', 'kem-afaki', 'gaytul-hak', 'sibbir-tiggir', 'rud-i-dirahsan', 'ilgen', 'ulugal-tamga'):
            refs.append('Refs_ForAI/Mekan_Refs/AldricPOV_GüneyTopraklarıKumlar.png')
        queue.append({'kind': 'place', 'id': p['id'], 'title': p['name'], 'tier': 't0', 'style': t0,
                      'prompt': f"{p['name']}, Horaghfus. " + ' '.join(src_p.get('note', [])[:1]) + ' Depict the place as painted on the world map crop (architecture, terrain, colours); no text, no labels.',
                      'refs': refs, **({'done': True, 'img': f"site-build/t121_place_img/{p['id']}.png"} if drawn else {})})
    for p in places: p.pop('_drawn', None)
    pins.sort(key=lambda q: q['o'])
    # shared position overrides from the map edit mode (baked by map/pins_bake.py)
    ovf = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'map', 'pos_overrides.json')
    if os.path.exists(ovf):
        ov = json.load(open(ovf)).get('o', {}); n_ov = 0
        for p in places:
            v = ov.get('pl:' + p['id'])
            if v and 'lx' in p: p['lx'], p['ly'] = int(v[0]), int(v[1]); n_ov += 1
        for q in pins:
            v = ov.get('pin:' + (str(int(q['o'])) if float(q['o']).is_integer() else str(q['o'])))
            if v: q['x'], q['y'] = int(v[0]), int(v[1]); n_ov += 1
        print(f'map places: applied {n_ov} position overrides')
    json.dump({'_doc': 'GENERATED by site-build/map_places.py from site-build/map/places_src.json + data.js + tags.js. Do not edit by hand.',
               'places': places, 'pins': pins}, open(OUT, 'w'), ensure_ascii=False, separators=(',', ':'))
    json.dump({'_doc': 't121 harita pinleri için çizilmesi gereken görseller (olayın hiç görseli yoksa). Boşsa hepsi mevcut timeline görsellerini kullanıyor.', 'jobs': queue},
              open(QUEUE, 'w'), ensure_ascii=False, indent=1)
    ne = sum(1 for q in pins if q['est'])
    print(f'map places: {sum(1 for p in places if p["rank"] != "hidden")} (+{sum(1 for p in places if p["rank"] == "hidden")} hidden) pins: {len(pins)} (estimated {ne}, exact {len(pins) - ne}) img queue: {len(queue)} (done {sum(1 for q in queue if q.get('done'))}, pins {sum(1 for q in queue if q["kind"] == "pin")}, places {sum(1 for q in queue if q["kind"] == "place")})')
    return len(places), len(pins)

if __name__ == '__main__':
    main()
