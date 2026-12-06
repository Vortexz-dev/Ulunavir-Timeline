#!/usr/bin/env python3
"""Build data.js + images for the Ulunavir-Timeline site (v2).

Images:
  * Pre-game era: read from site-build/image_plan.json
      user slot -> /workspace/frp-timeline/images/<file>
      gen slot  -> /workspace/frp-timeline/gen2/<id>.(png|jpg|webp)
                   (slot 1 falls back to the old gen/e<order>.png so the site never shows a hole)
  * Post-game (section "P", from timeline_v2.json = merge_v2.py output): image_plan.json entries
    matched by "seq" (order = 102 + seq). gen slot -> gen2/pg<seq>_<n>.*, else its "existing"
    placeholder (old gen/ image), else skipped. Every user photo is used AT MOST ONCE on the whole site.
  * Two WebP sizes per image: card (<=1100px) and full (<=1920px, lightbox).
Drafts: events with "draft": true are never written to data.js (no placeholder, no title, no image).
"""
import json, os, re, glob, sys, hashlib
from PIL import Image

ROOT = '/workspace/frp-timeline'
SRC = os.environ.get('TIMELINE_SRC') or f'{ROOT}/handoff/timeline_v2.json'   # authoritative (FRP bot handoff, 2026-10-09)
PLAN = f'{ROOT}/site-build/image_plan.json'
USER_DIR = f'{ROOT}/images'
GEN_OLD = f'{ROOT}/gen'
GEN2 = f'{ROOT}/gen2'
SITE = '/workspace/Ulunavir-Timeline'
IMG_OUT = f'{SITE}/assets/img'
OVERLAY = f'{ROOT}/site-build/timeline_overlay.json'   # user corrections + enrichments (patch/add by seq), applied on top of SRC
STORY_PHOTOS = f'{ROOT}/site-build/story_photos.json'  # player story-page photos (Ulunavir Tales) attached by seq, each used once
STORY_DIR = f'{ROOT}/images_story'
_HCACHE = {}
def vhash(path):
    """short content hash for cache busting (?v=...) — changes whenever the file bytes change"""
    st = os.stat(path); k = (path, st.st_mtime_ns, st.st_size)
    if k not in _HCACHE: _HCACHE[k] = hashlib.md5(open(path, 'rb').read()).hexdigest()[:10]
    return _HCACHE[k]

def apply_overlay(data):
    if not os.path.exists(OVERLAY): return 0, 0
    ov = json.load(open(OVERLAY))
    by_seq = {e.get('seq'): e for e in data['events'] if e.get('section') == 'P'}
    for seq, fields in ov.get('patch', {}).items():
        e = by_seq.get(int(seq))
        if not e: sys.exit(f'overlay patch: unknown seq {seq}')
        e.update(fields)
    # t141: the FRP handoff (2026-10-17) grew new ch11 events with seq 126-139, colliding with our overlay adds (seq 130-141, which
    # own image_plan entries + gen2/pg<seq>_* images). If a handoff event holds an overlay seq but is a different event (other title),
    # the HANDOFF event is moved to seq 1000+seq (it has no plan/images yet) so both are kept. A true duplicate still stops the build.
    for a in ov.get('add', []):
        ex = by_seq.get(a['seq'])
        if ex is not None and not ex.get('_ov') and ex.get('title') != a.get('title'):
            ns = 1000 + ex['seq']
            while ns in by_seq: ns += 1
            print(f"overlay add seq {a['seq']} ({a['title'][:30]!r}) collides with handoff event {ex['title'][:30]!r} -> handoff event moved to seq {ns}")
            del by_seq[a['seq']]; ex['seq_src'] = ex['seq']; ex['seq'] = ns; by_seq[ns] = ex
    for a in ov.get('add', []):
        if a['seq'] in by_seq: sys.exit(f"overlay add: seq {a['seq']} already exists")
        x = {'date': None, 'section': 'P', 'draft': False, 'factions': [], 'places': [], 'characters': []}
        x.update(a); x['_ov'] = True; data['events'].append(x); by_seq[a['seq']] = x
    # t101: chips_by_order + chip_rename
    ren, addo = ov.get('chip_rename', {}), ov.get('chips_by_order', {})
    for e in data['events']:
        for f, extra in addo.get(str(e['order']), {}).items():
            cur = list(e.get(f) or []); e[f] = cur + [x for x in extra if x not in cur]
        for f in ('characters', 'places', 'factions'):
            out = []
            for n in e.get(f) or []:
                v = ren.get(n, n)
                for m in (v if isinstance(v, list) else [v]):
                    if m not in out: out.append(m)
            e[f] = out
    for c in data.get('meta', {}).get('chapters', []):
        if c['id'] in ov.get('chapters', {}): c.update(ov['chapters'][c['id']])
    orders = [e['order'] for e in data['events']]
    if len(orders) != len(set(orders)): sys.exit('overlay: duplicate order values')
    return len(ov.get('patch', {})), len(ov.get('add', []))

EXCLUDE = re.compile(r'(Kronolojik_cetvel|01_Aegis|05_Ark_Armatech_Logo)')

ERAS = [  # fallback chapters when the data has no "chapter" field: (first, last, id, name, sub)
    (1, 15, 'kadim', 'Kadim Çağ', 'Kadim Tanrılar ve Keder Yağışları'),
    (16, 19, 'kanunsuz', 'Kanunsuz Dönem', 'Işık Elfleri ve Manayutan Baskınları'),
    (20, 39, 'kurtulus', 'Kurtuluş ve Krallıklar Çağı', 'Horaghfus Savaşı’ndan Dwarrebanih’e'),
    (40, 61, 'gunes', 'Güneş Savaşları Çağı', 'Ejderhalar, Hobbitler ve Khotekx'),
    (62, 97, 'imparatorluk', 'İmparatorluk Çağı', 'Aidiyet Savaşları’ndan Akademinin Çöküşüne'),
    (98, 102, 'donus', '9902 — Boraldmir’in Yenilgisi', 'Cetvelin son kayıtları'),
]

# Style ladder (same thresholds as make_plan.py): (min_year, tier, card skin)
LADDER = [(9500, 't0', 'modern'), (9000, 't1', 'klasik'), (8000, 't2', 'yagli'), (7000, 't3', 'yagli'),
          (6000, 't4', 'ortacag'), (5000, 't5', 'ortacag'), (4000, 't6', 'ortacag'), (3000, 't7', 'antik'),
          (2050, 't8', 'antik'), (-99999, 't9', 'antik')]
YEAR_MIN, YEAR_MAX = 1949, 9903

def year_of(e):
    m = re.search(r'\d{4}', e.get('date') or '')
    return int(m.group(0)) if m else None

def ladder(e):
    y = year_of(e)
    if e.get('section', 'A') != 'A' or y is None: return 't0', 'modern', 0.0
    for mn, t, skin in LADDER:
        if y >= mn: break
    age = max(0.0, min(1.0, (YEAR_MAX - y) / (YEAR_MAX - YEAR_MIN))) ** 0.8
    return t, skin, round(age, 3)

def nice_source(s):
    out = []
    s = re.sub(r'\([^)]*\)', '', s or '')
    for part in [p.strip() for p in s.split(';')]:
        if not part or part.startswith('timeline.md') or part.startswith('characters/'):
            continue
        p = re.sub(r'\s*\(.*?\)\s*$', '', part)
        if 'Kronolojik cetvel' in p or 'Horaghfus_Lore' in p: n = 'Horaghfus Kronolojik Cetveli'
        elif p.startswith('tales/'):
            slug = p.split('/')[1]
            names = {'julius-vane': 'Julius Vane hikâyesi', 'gideon-blackwood': 'Gideon Blackwood hikâyesi',
                     'ayrton-octappen': 'Ayrton Octappen hikâyesi', 'the-arkwright-chronicles': 'The Arkwright Chronicles',
                     'olay-ozetleri.md': 'Olay özetleri'}
            n = names.get(slug, slug.replace('-', ' ').title())
        elif 'FRP Olanlar' in p: n = 'FRP Olanlar'
        elif 'FRP NOTES' in p: n = 'FRP Notları'
        elif 'Campaign Chronicle' in p: n = 'Aldric Campaign Chronicle'
        elif 'Story.pdf' in p: n = 'Aldric’in hikâyesi'
        elif '/Stories/' in p:
            seg = p.split('/Stories/')[1].split('/'); key = seg[0]
            names = {'TimeSkips': ' '.join(seg[1:2]).replace('TimeSkip', 'TimeSkip ') or 'TimeSkips',
                     'RiverLane': 'Echoes of the Past', 'KısaSürenBirZafer': 'Kısa Süren Bir Zafer',
                     'WisdomThatChokesYou': 'Wisdom That Chokes You', 'ElfAdası': 'ElfAdası', 'Yük Dağılımı': 'Yük Dağılımı'}
            n = names.get(key, key)
            if key == 'ElfAdası' and 'Mektup' in p: n = 'Aldric’in Revalor’a mektubu'
        elif 'VINDICATOR' in p: n = 'Vindicator kayıtları'
        elif 'CROWNFORGE' in p: n = 'Project Crownforge'
        elif 'Grafted' in p: n = 'The Grafted'
        elif 'V.E.L.O.C.I.S' in p: n = 'V.E.L.O.C.I.S'
        elif p.startswith('current-events'): n = 'Güncel olaylar'
        elif 'Character Sheet' in p: n = 'Karakter kâğıdı'
        elif 'Ulunavir Tales' in p: n = 'Ulunavir Tales (taslak)'
        else: n = os.path.splitext(p.rstrip('/').split('/')[-1])[0]
        if n and n not in out: out.append(n)
    return out[:3]

def short_date(d):
    m = re.match(r'^(\d{4}(?:\s*[–-]\s*\d{4})?)$', d.strip())
    if m: return m.group(1), True
    s = re.split(r'\s+—\s+|\s*\(', d)[0].strip()
    if len(s) > 30: s = s[:28].rsplit(' ', 1)[0] + '…'
    return s, False

def split_summary(text, limit=260):
    """Auto summary for long descriptions without an explicit 'summary' field."""
    text = (text or '').strip()
    if len(text) <= limit + 60: return text, ''
    sents = re.split(r'(?<=[.!?…])\s+(?=[A-ZÇĞİÖŞÜ"“‘\'(])', text)
    summ = ''
    for s in sents:
        if summ and len(summ) + len(s) > limit: break
        summ = (summ + ' ' + s).strip()
    if not summ or len(summ) > limit + 140:
        summ = text[:limit].rsplit(' ', 1)[0] + '…'
        return summ, text
    return summ, text[len(summ):].strip()

def save_webp(src, dst, maxs, q):
    if os.path.exists(dst) and os.path.getmtime(dst) >= os.path.getmtime(src):
        return Image.open(dst).size
    im = Image.open(src)
    if im.mode in ('RGBA', 'LA', 'P'):
        im = im.convert('RGBA'); bg = Image.new('RGB', im.size, (12, 9, 16)); bg.paste(im, mask=im.split()[-1]); im = bg
    else: im = im.convert('RGB')
    im.thumbnail((maxs, maxs), Image.LANCZOS)
    im.save(dst, 'WEBP', quality=q, method=5)
    return im.size

def find_gen2(i):
    for ext in ('png', 'jpg', 'jpeg', 'webp'):
        p = f'{GEN2}/{i}.{ext}'
        if os.path.exists(p): return p
    return None

def emit_image(path, key, kind, focal=None, cap=None):
    sw, sh = Image.open(path).size
    fw, fh = save_webp(path, f'{IMG_OUT}/{key}.webp', 1920, 82)
    cw, ch = save_webp(path, f'{IMG_OUT}/{key}-c.webp', 1100, 72)
    if not focal: focal = '50% 22%' if sh > sw * 1.05 else '50% 50%'
    d = {'c': f'assets/img/{key}-c.webp?v={vhash(f"{IMG_OUT}/{key}-c.webp")}', 'f': f'assets/img/{key}.webp?v={vhash(f"{IMG_OUT}/{key}.webp")}',
         'w': cw, 'h': ch, 'fw': fw, 'fh': fh,
         'k': kind, 'fp': focal}
    if sh > sw * 1.05: d['p'] = 1  # portrait
    if cap: d['cap'] = cap
    return d

def main():
    data = json.load(open(SRC))
    n_patch, n_add = apply_overlay(data)
    story = json.load(open(STORY_PHOTOS)) if os.path.exists(STORY_PHOTOS) else {'photos': []}
    story_by = {}
    for ph in story.get('photos', []): story_by.setdefault(ph['seq'], []).append(ph)
    plan = json.load(open(PLAN)) if os.path.exists(PLAN) else {'events': []}
    plan_pre = {p['order']: p for p in plan['events'] if 'seq' not in p}
    plan_post = {p['seq']: p for p in plan['events'] if 'seq' in p}
    # t141: the 2026-10-17 handoff inserted new events and renumbered later seqs; image_plan + story_photos are keyed by the OLD seq.
    # Re-key by title: a plan entry whose title is an event's exact title goes to that event; story photos follow their plan entry's title.
    cur = {e['title']: e['seq'] for e in data['events'] if e.get('section') == 'P'}
    _st = f'{ROOT}/site-build/seq_titles_pre_t141.json'
    OLDT = {int(k): v for k, v in json.load(open(_st))['seq'].items()} if os.path.exists(_st) else {}
    plan_by_title = {p['title']: p for p in plan_post.values()}
    def plan_for(e):
        if e['title'] in plan_by_title: return plan_by_title[e['title']]
        p0 = plan_post.get(e.get('seq')); ot = OLDT.get(e.get('seq'))
        if p0 and ot and ot != e['title'] and ot in cur: return None   # that seq meant another (now renumbered) event
        if p0 and p0['title'] in cur and cur[p0['title']] != e.get('seq'): return None
        return p0
    sb2 = {}
    for sq, L in list(story_by.items()):   # t170: photos carrying an exact event 'title' are keyed by that title (no old-seq remap)
        keep = [ph for ph in L if not ph.get('title')]
        for ph in L:
            if ph.get('title'):
                curf = {fixn(k): v for k, v in cur.items()}
                if fixn(ph['title']) not in curf: sys.exit(f"story photo {ph['file']}: unknown title {ph['title']!r}")
                sb2.setdefault(curf[fixn(ph['title'])], []).append(ph)
        L = keep
        if not L: continue
        ot = OLDT.get(sq) or (plan_post[sq]['title'] if sq in plan_post else None); ns = cur.get(ot, sq) if ot else sq; p0 = {'title': ot or ''}
        if ns != sq: print(f'story photos seq {sq} -> {ns} (title {p0["title"][:30]!r})')
        sb2.setdefault(ns, []).extend(L)
    story_by = sb2
    # site-wide uniqueness of user photos across the whole plan (drafts included)
    seen_u = {}
    for p in plan['events']:
        for s in p['slots']:
            if s['type'] == 'user':
                if s['file'] in seen_u: sys.exit(f"user photo {s['file']} planned twice ({seen_u[s['file']]} / {p['order']})")
                seen_u[s['file']] = p['order']
    os.makedirs(IMG_OUT, exist_ok=True)
    evs = sorted([e for e in data['events'] if not e.get('draft')], key=lambda e: e['order'])
    drafts = [e for e in data['events'] if e.get('draft')]
    used_user = {}
    stats = {'gen2': 0, 'placeholder_old_gen': 0, 'missing_gen': 0, 'user': 0}
    imgs_by = {}
    for e in evs:
        post = e.get('section') == 'P'
        p = plan_for(e) if post else plan_pre.get(e['order'])
        if not p: p = {'slots': [], 'title': e['title']}
        if post and p.get('slots') and p['title'] != e['title']:
            print(f"WARN plan title mismatch seq {e['seq']}: plan={p['title']!r} data={e['title']!r}")
        out = []
        for i, s in enumerate(p['slots']):
            if s['type'] == 'user':
                f = s['file']; path = f'{USER_DIR}/{f}'
                if not os.path.exists(path): continue
                used_user[f] = e['order']; stats['user'] += 1
                out.append(emit_image(path, 'u-' + os.path.splitext(f)[0], 'user', s.get('focal')))
            else:
                path = find_gen2(s['id'])
                if path: stats['gen2'] += 1
                elif s.get('existing') and os.path.exists(s['existing']): path = s['existing']; stats['placeholder_old_gen'] += 1
                elif not post and (i == 0 or not out):   # pre-game only: old gen/e<order>.png fallback
                    old = f'{GEN_OLD}/e{e["order"]}.png'
                    if os.path.exists(old) and not any(x['f'].endswith(f'/g-e{e["order"]}.webp') for x in out):
                        path = old; stats['placeholder_old_gen'] += 1
                if not path: stats['missing_gen'] += 1; continue
                if path.startswith(GEN2): key = 'g-' + s['id']
                else: key = 'g-' + os.path.splitext(os.path.basename(path))[0]
                out.append(emit_image(path, key, 'gen', s.get('focal')))
        if post:
            for ph in story_by.get(e.get('seq'), []):
                path = f"{STORY_DIR}/{ph['file']}"
                if not os.path.exists(path): print('WARN story photo missing', path); continue
                if ph['file'] in used_user: sys.exit(f"story photo {ph['file']} used twice")
                used_user[ph['file']] = e['order']; stats['story'] = stats.get('story', 0) + 1
                im = emit_image(path, 's-' + os.path.splitext(ph['file'])[0], 'user', ph.get('focal'), ph.get('cap'))
                if ph.get('first'): out.insert(0, im)
                else: out.append(im)
        if out: imgs_by[e['order']] = out
    # chapters (data meta chapters for post-game, ERAS for section A)
    meta_ch = {c['id']: c for c in data.get('meta', {}).get('chapters', [])}
    def chapter_of(e):
        if e.get('chapter'): return e['chapter']
        for a, b, i, n, s in ERAS:
            if a <= e['order'] <= b: return i
        return ERAS[-1][2]
    chapters, seen = [], set()
    for e in evs:
        cid = chapter_of(e)
        if cid in seen: continue
        seen.add(cid)
        if cid in meta_ch:
            c = meta_ch[cid]; chapters.append({'id': cid, 'name': c.get('title') or cid, 'sub': c.get('subtitle', ''), 'sum': c.get('summary', '')})
        else:
            r = next((x for x in ERAS if x[2] == cid), None)
            chapters.append({'id': cid, 'name': r[3] if r else cid, 'sub': r[4] if r else '', 'sum': ''})
    out = []
    for e in evs:
        o = e['order']; t, skin, age = ladder(e)
        post = e.get('section') == 'P'
        if post:
            big = e.get('date_label') or meta_ch.get(e['chapter'], {}).get('label', '') or '—'
            x = {'o': o, 'seq': e['seq'], 'date': big, 'big': big, 'num': False, 'title': e['title'], 'sum': e['summary'],
                 'chars': e.get('characters') or [], 'places': e.get('places') or [], 'factions': e.get('factions') or [],
                 'major': e['importance'] == 'major', 'src': nice_source('; '.join(e.get('source_files') or [])),
                 'era': e['chapter'], 'sec': 'P', 'tier': skin, 'lad': t, 'age': age}
            if e.get('details'): x['det'] = e['details']
            for k_src, k in (('consequences', 'cons'), ('relative_note', 'rel'), ('confidence', 'conf'), ('evidence', 'evid'), ('theme', 'theme')):
                if e.get(k_src): x[k] = e[k_src]
            c = (e.get('confidence') or '').lower()
            if c == 'low': x['cb'] = 'low'        # visible 'belirsiz sıra' badge + evidence in Detaylar
            elif c == 'medium': x['cb'] = 'med'   # small '≈ sıra tahmini' badge
        else:
            big, numeric = short_date(e['date'])
            if e.get('summary'):
                summ, det = e['summary'], e.get('details') or (e['description'] if e.get('description') and e['description'] != e['summary'] else '')
            elif e.get('section', 'A') == 'A':
                summ, det = e['description'], e.get('details') or ''
            else:
                summ, det = split_summary(e['description'])
            x = {'o': o, 'date': e['date'], 'big': big, 'num': numeric, 'title': e['title'], 'sum': summ,
                 'chars': e.get('characters') or [], 'places': e.get('places') or [], 'factions': e.get('factions') or [],
                 'major': e['importance'] == 'major', 'src': nice_source(e.get('source_file')),
                 'era': chapter_of(e), 'sec': e.get('section', 'A'), 'tier': skin, 'lad': t, 'age': age}
            for k_src, k in (('consequences', 'cons'), ('date_note', 'note'), ('relative_note', 'rel'),
                             ('confidence', 'conf'), ('evidence', 'evid'), ('theme', 'theme')):
                if e.get(k_src): x[k] = e[k_src]
            if det: x['det'] = det
            if e.get('date_uncertain'): x['unc'] = True
        if imgs_by.get(o): x['imgs'] = imgs_by[o]
        out.append(x)
    # clean stale images (draft images are never written, so they never ship)
    keep = set()
    for x in out:
        for im in x.get('imgs', []): keep.add(os.path.basename(im['c'].split('?')[0])); keep.add(os.path.basename(im['f'].split('?')[0]))
    for f in os.listdir(IMG_OUT):
        if f not in keep and f != 'announce-hero.jpg': os.remove(os.path.join(IMG_OUT, f))   # t170: Discord announce hero lives here too
    payload = {'title': data['meta']['title'], 'count': len(out), 'chapters': chapters, 'events': out}
    with open(f'{SITE}/data.js', 'w') as fh:
        fh.write(fixn('window.TIMELINE=' + json.dumps(payload, ensure_ascii=False, separators=(',', ':')) + ';\n'))
    n_tags = build_tags()
    import map_places; map_places.main()  # world map places + history pins (assets/map/places.json) from places_src.json + data.js + tags.js
    import katip_kb; katip_kb.main()      # Katip Pirdevis corpus: regenerated from data.js + tags.js + frp-kb on every build
    stamp_index()
    by_o = {e['order']: e for e in data['events']}
    all_user = sorted(os.path.basename(f) for f in glob.glob(f'{USER_DIR}/*'))
    notes = plan.get('user_photo_notes', {})
    usage = {
        'used': {f: {'order': o, 'seq': by_o[o].get('seq'), 'title': by_o[o]['title']} for f, o in sorted(used_user.items(), key=lambda kv: kv[1])},
        'planned_on_drafts': {f: {'order': o, 'seq': by_o[o].get('seq'), 'title': by_o[o]['title']} for f, o in seen_u.items()
                              if f not in used_user and o in by_o and by_o[o].get('draft')},
        'unused': {f: notes.get(f, '') for f in all_user if f not in seen_u},
    }
    json.dump(usage, open(f'{ROOT}/site-build/user_photo_usage.json', 'w'), ensure_ascii=False, indent=1)
    n_img = sum(len(x.get('imgs', [])) for x in out)
    n_post = sum(1 for x in out if x['sec'] == 'P')
    print(f'overlay: {n_patch} patched, {n_add} added; tag cards: {n_tags}')
    print(f'src={os.path.basename(SRC)} events={len(out)} (post-game {n_post}) drafts_hidden={len(drafts)} chapters={len(chapters)} '
          f'images={n_img} events_with_images={sum(1 for x in out if x.get("imgs"))} stats={stats} '
          f'user_photos_used={len(used_user)}/{len(all_user)}')

TAG_INFO = f'{ROOT}/site-build/tag_info.json'   # tag popup cards ("bilgi kağıdı"): bios + photos, editable
TAG_OUT = f'{SITE}/assets/tagimg'
def build_tags():
    """tag_info.json -> assets/tags.js (window.TAGINFO) + assets/tagimg/*.webp (photos converted, <=1400px)"""
    if not os.path.exists(TAG_INFO): return 0
    src = json.load(open(TAG_INFO)).get('tags', {})
    os.makedirs(TAG_OUT, exist_ok=True)
    keep, out = set(), {}
    for name, v in src.items():
        x = {k: v[k] for k in ('t', 'sub', 'bio', 'facts', 'alias') if v.get(k)}
        ph = []
        for i, p in enumerate(v.get('photos', [])):
            path = p['src'] if p['src'].startswith('/') else f"{ROOT}/{p['src']}"
            if not os.path.exists(path): print('WARN tag photo missing', path); continue
            key = hashlib.md5((name + '|' + p['src']).encode()).hexdigest()[:12]
            dst = f'{TAG_OUT}/{key}.webp'; w, h = save_webp(path, dst, 1400, 80); keep.add(f'{key}.webp')
            ph.append({'f': f'assets/tagimg/{key}.webp?v={vhash(dst)}', 'w': w, 'h': h, 'cap': p.get('cap', '')})
            if p.get('map'): ph[-1]['m'] = 1   # t130: copy of a map place image (map panel shows the original, skips this)
        if ph: x['ph'] = ph
        out[name] = x
    for f in os.listdir(TAG_OUT):
        if f not in keep: os.remove(os.path.join(TAG_OUT, f))
    with open(f'{SITE}/assets/tags.js', 'w') as fh:
        fh.write(fixn('window.TAGINFO=' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n'))
    return len(out)

# t141: Phoenix: elf başkentinin doğru yazımı "Arowhul" (tek R). Kaynak metinlerdeki Arrowhul / Arowuhl yazımları çıktıda düzeltilir
_NAME_FIX = [(re.compile(r'Pirdeviz'), 'Pirdevis'), (re.compile(r'PİRDEVİZ'), 'PİRDEVİS'), (re.compile(r'Pird@viz'), 'Pirdeviz'), (re.compile(r'Aetherion Magnus'), 'Aethrion Magnus'),   # t170: Phoenix: doğru yazım Pirdevis (eski yazım yalnızca alias 'Pird@viz' olarak korunur)
             (re.compile(r'Arrowhul(?!_)'), 'Arowhul'), (re.compile(r'Arowuhl'), 'Arowhul'), (re.compile(r"\barrowhul(?=['’])"), 'Arowhul')]
def fixn(t):
    for rx, rep in _NAME_FIX: t = rx.sub(rep, t)
    return t

def stamp_index():
    """cache-bust index.html references to data.js / assets/*.js / assets/*.css with their content hash"""
    p = f'{SITE}/index.html'; h = open(p).read()
    def rep(m):
        f = f'{SITE}/{m.group(2)}'
        return f'{m.group(1)}="{m.group(2)}?v={vhash(f)}"' if os.path.exists(f) else m.group(0)
    h2 = re.sub(r'(src|href)="((?:data\.js|assets/[\w./-]+\.(?:js|css)))(?:\?v=[\w]*)?"', rep, h)
    if h2 != h: open(p, 'w').write(h2)

if __name__ == '__main__':
    main()
