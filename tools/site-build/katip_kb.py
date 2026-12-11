#!/usr/bin/env python3
"""Katip Pirdevis knowledge corpus generator (run by build.py after data.js/tags.js are written).

Sources (all regenerated on every build, so new events/tags become known automatically):
  1. site data.js  (all published events: pre-game + post-game; drafts are never in data.js)
  2. site assets/tags.js (tag cards; 'tahmin ediliyor' markers kept)
  3. FRP knowledge base /workspace/frp-kb (FRP Oyuncu Asistanım's KB: timeline, world, places,
     factions, systems, characters, sheets, wiki characters, Ulunavir Tales public chapters)
Outputs (in the site, published with GitHub Pages):
  assets/katip/kb.json        chunks for client-side BM25 retrieval  {v, shards, chunks:[{i,k,t,x,e}]}
  assets/katip/index.txt      compact index (all event dates+titles, all tag names) sent with every question
  assets/katip/s/<hash>.json  content-addressed shards {idx: text}; the Cloudflare worker only accepts chunk ids
                              and fetches their text itself from these files (no arbitrary context injection).
"""
import json, os, re, glob, hashlib, shutil, unicodedata
def _fixn(t):   # t141: Arrowhul / Arowuhl -> Arowhul (Phoenix); t170: Pirdeviz -> Pirdevis
    t = t.replace('Pirdeviz', 'Pirdevis').replace('PİRDEVİZ', 'PİRDEVİS').replace('katip-pirdeviz.md', 'katip-pirdevis.md').replace('Aetherion Magnus', 'Aethrion Magnus').replace('Pird@viz', 'Pirdeviz')
    return re.sub(r'tag:(?:arrowhul|arowuhl)', 'tag:arowhul', re.sub(r"\barrowhul(?=['’])", 'Arowhul', re.sub(r'Arowuhl', 'Arowhul', re.sub(r'Arrowhul(?!_)', 'Arowhul', t))))

def slug(s):
    """tag slug for Kâtip deep links; must match slug() in assets/explore.js"""
    s = s.replace('I', 'ı').replace('İ', 'i').lower().replace('ı', 'i')
    s = ''.join(ch for ch in unicodedata.normalize('NFD', s) if not unicodedata.combining(ch))
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-')


SITE = '/workspace/Ulunavir-Timeline'
KB = '/workspace/frp-kb'
OUT = f'{SITE}/assets/katip'
MAXC = 1400          # chars per chunk
SHARD = 40           # chunks per shard

KB_FILES = ['timeline.md', 'current-events.md', 'world.md', 'places.md', 'factions.md', 'systems.md', 'stories.md',
            'index.md', 'characters/*.md', 'sheets/*.md', 'wiki/systems-wiki.md', 'wiki/skilltree-modular-polymorph.md',
            'wiki/characters/*.md', 'tales/*.md', 'tales/*/*.md']
KB_SKIP = {'sheets/README.md', 'tales/last-sync-report.md', 'tales/index.md', 'tales/cross-reference.md'}
# never put explicit/adult material into the public corpus
BAD = re.compile(r'\b(seks|sex|nsfw|erotik|porno?|çıplak|naked|nude|orgazm)', re.I)

def load_js(p):
    s = open(p, encoding='utf-8').read(); return json.loads(s[s.index('=') + 1:].rstrip().rstrip(';'))

def clean_md(s):
    s = re.sub(r'<br\s*/?>', '\n', s)
    s = re.sub(r'\[görsel:[^\]]*\]', '', s)
    s = re.sub(r'!\[[^\]]*\]\([^)]*\)', '', s)
    s = re.sub(r'\[([^\]]+)\]\([^)]*\)', r'\1', s)                       # links -> text
    s = re.sub(r'`[^`]*(?:/|\\|\.(?:docx|pdf|md|png|jpe?g|xlsx|json|txt|webp|ps1|py))[^`]*`', '', s)   # file paths
    s = re.sub(r'https?://\S+', '', s)
    s = re.sub(r'\(\s*[;,·]?\s*\)', '', s)
    s = re.sub(r'[ \t]+', ' ', s); s = re.sub(r'\n{3,}', '\n\n', s)
    return s.strip()

def split_long(text, maxc=MAXC):
    out, cur = [], ''
    for para in re.split(r'\n(?=\s*[-*]\s|\n)', text):
        para = para.strip('\n')
        while len(para) > maxc:                                        # hard split very long paragraphs at sentence ends
            cut = para.rfind('. ', 0, maxc); cut = cut + 1 if cut > maxc // 2 else maxc
            if cur: out.append(cur); cur = ''
            out.append(para[:cut]); para = para[cut:].strip()
        if len(cur) + len(para) + 1 > maxc and cur: out.append(cur); cur = ''
        cur = (cur + '\n' + para) if cur else para
    if cur.strip(): out.append(cur)
    return [c.strip() for c in out if len(c.strip()) > 40]

def md_chunks(path, label):
    raw = open(path, encoding='utf-8').read()
    raw = '\n'.join(l for l in raw.split('\n') if not re.search(r'(?i)matthias|ayrı kampanya|pink lotus|zappgirl|mira clara|griffin', l))   # t200: no Inoraxium lines in the Horaghfus corpus
    title0, heads, sec, res = label, [], [], []
    def flush():
        body = clean_md('\n'.join(sec))
        if body: res.extend((' › '.join([title0] + heads), c) for c in split_long(body))
    for line in raw.split('\n'):
        m = re.match(r'^(#{1,4})\s+(.*)', line)
        if m:
            flush(); sec = []
            lvl, h = len(m.group(1)), clean_md(m.group(2)).strip('* ')
            if lvl == 1: title0, heads = (h or label), []
            else: heads = heads[:max(0, lvl - 2)] + [h]
        else: sec.append(line)
    flush()
    return res

# ---------------------------------------------------------------- t200: "Kumlardan bir sır" (daily riddle), token-free
# Precomputed from the tag cards: three clues (names masked) per riddle; the browser picks one per day and checks
# guesses locally (fuzzy match on name + aliases). Gemini is never called for riddles.
_RGEN = {'katip', 'kâtip', 'doktor', 'prof', 'kral', 'kraliçe', 'the', 'of', 'adası', 'madeni', 'dağı', 'cadısı', 'bey', 'lord', 'sir',
         'büyük', 'kara', 'kızıl', 'eski', 'yeni', 'ordu', 'ordusu', 'kilisesi', 'şirketi', 'loncası', 'ekibi', 'savaşı', 'çağı'}
def _rtok(n):
    n = re.sub(r'\([^)]*\)', ' ', n)
    return [w for w in re.findall(r"[\wÀ-ɏ’'-]+", n) if len(w) >= 3 and w.lower().replace('’', "'") not in _RGEN]
def _mask(text, names):
    out = text
    for n in sorted(names, key=len, reverse=True):
        if len(n) < 3: continue
        out = re.sub(r"(?i)(?<![\wÀ-ɏ])" + re.escape(n) + r"(?:[’'][\wÀ-ɏ]*|[\wÀ-ɏ]{0,4})?(?![\wÀ-ɏ])", '▒▒▒', out)
    return re.sub(r'(▒▒▒[\s,]*){2,}', '▒▒▒ ', out)
def _sent(b):
    return [x.strip() for x in re.split(r'(?<=[.!?])\s+(?=[A-ZÇĞİÖŞÜÂ“"])', b) if len(x.strip()) >= 28]
def fold_s(x): return re.sub(r'[^a-z0-9]+', ' ', x.lower().translate(str.maketrans('çğıöşüâîûİI', 'cgiosuaiuii'))).strip()
def riddles(tags, places):
    TN = {'c': 'kişi', 'p': 'yer', 'f': 'topluluk ya da nesne'}
    out = []
    for name, v in tags.items():
        if v.get('t') not in TN or BAD.search(name): continue
        al = [a for a in v.get('alias', []) if len(a) >= 3]
        paren = re.findall(r'\(([^)]+)\)', name)
        names = [name, re.sub(r'\s*\([^)]*\)', '', name).strip()] + al + paren + _rtok(name) + [t for a in al for t in _rtok(a)]
        if v['t'] == 'f' and not v.get('ph'): continue
        sents = [x for b in v.get('bio', []) for x in _sent(re.sub(r'\s*\((?:[^()]*teyid[^()]*|[^()]*\d{4}-\d\d-\d\d[^()]*)\)', '', b)) if not BAD.search(x) and not re.search(r'(?i)yazımı|tahmin ediliyor|belirsiz|⚠|kayıt yok|ayrıntılı bir kayıt|ayrıntılı rolü|karıştırılma|bilinmiyor|oyuncu|kampanyada|phoenix', x) and x.count('“') == x.count('”') and x.count('"') % 2 == 0 and not re.search(r'\b[IVX]+\.$', x)]
        clues = []
        for x in sents:
            m = _mask(x, names)
            if m.count('▒▒▒') > 3 or len(m) > 260: continue
            if m not in clues: clues.append(m)
        if len(clues) < 3: continue
        sub = v.get('sub') and _mask(v['sub'], names)
        last = clues[0]                                   # the first bio sentence is the most telling one -> last clue
        rest = clues[1:]
        c = [rest[-1] if len(rest) > 1 else rest[0]] + ([rest[0]] if len(rest) > 1 else []) + [last]
        if sub and '▒▒▒' not in sub and len(c) < 4 and not any(fold_s(sub.split(' · ')[0]) in fold_s(x) for x in c): c.append('Kumlarda ona şöyle denir: “' + sub + '”.')
        out.append({'a': name, 'al': sorted(set([re.sub(r'\s*\([^)]*\)', '', name).strip()] + al + paren)), 't': v['t'], 'k': TN[v['t']], 'c': c[:4], 's': slug(name)})
    cnt = {}
    for r in out:
        for x in r['c']: cnt[x] = cnt.get(x, 0) + 1
    out = [r for r in out if all(cnt[x] == 1 for x in r['c'])]       # clue shared by two tags = ambiguous riddle
    import random
    random.Random(20261206).shuffle(out)
    json.dump({'v': 1, 'n': len(out), 'r': out}, open(f'{OUT}/riddles.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    return len(out)

AVATAR = '/workspace/frp-timeline/katip/pirdeviz_avatar.png'
def avatar():
    from PIL import Image
    dst = f'{OUT}/pirdevis.webp'
    if os.path.exists(dst) and os.path.getmtime(dst) >= os.path.getmtime(AVATAR): return
    im = Image.open(AVATAR).convert('RGB').resize((192, 192), Image.LANCZOS)   # t124: avatar file is pre-cropped square (old crop: 165,40,505,380 on pirdeviz_avatar.pre_t124.png)
    im.save(dst, 'WEBP', quality=86)

def main():
    os.makedirs(OUT, exist_ok=True)
    if os.path.exists(AVATAR): avatar()
    tl = load_js(f'{SITE}/data.js'); tags = load_js(f'{SITE}/assets/tags.js')
    chn = {c['id']: c['name'] for c in tl['chapters']}
    chunks, dropped = [], 0
    def add(kind, title, text, ents=(), ref=None):
        nonlocal dropped
        if BAD.search(text) or BAD.search(title): dropped += 1; return
        chunks.append({'k': kind, 't': title, 'x': text, 'e': sorted(set(ents)), 'r': ref})
    CONF = {'high': 'yüksek', 'medium': 'orta', 'low': 'düşük (tarih/sıra çıkarım)'}
    # 1) events
    for e in tl['events']:
        L = [f"[Olay] {e['date']} — {e['title']}  (Bölüm/Çağ: {chn.get(e['era'], e['era'])}; {'oyun öncesi evren tarihi' if e['sec'] != 'P' else 'kampanya'}{'; büyük olay' if e.get('major') else ''})"]
        L.append('Özet: ' + e['sum'])
        if e.get('det'): L.append('Ayrıntı: ' + (e['det'] if isinstance(e['det'], str) else ' '.join(map(str, e['det']))))
        if e.get('cons'): L.append('Sonuç: ' + e['cons'])
        for k, n in (('chars', 'Kişiler'), ('places', 'Yerler'), ('factions', 'Gruplar')):
            if e.get(k): L.append(f"{n}: {', '.join(e[k])}")
        if e.get('rel'): L.append('Zaman notu: ' + e['rel'])
        if e.get('note'): L.append('Tarih notu: ' + e['note'])
        if e.get('unc'): L.append('Tarih belirsiz (≈).')
        if e.get('conf'): L.append('Sıralama kesinliği: ' + CONF.get(e['conf'], e['conf']))
        if e.get('evid') and e.get('conf') == 'low': L.append('Dayanak: ' + e['evid'][:500])
        txt = '\n'.join(L)
        parts = split_long(txt, 2200) if len(txt) > 2200 else [txt]
        for p in parts: add('ev', f"{e['date']} — {e['title']}", p, e.get('chars', []) + e.get('places', []) + e.get('factions', []), f"kart:{e['o']}")
    # 2) tag cards
    TK = {'c': 'Kişi', 'p': 'Yer', 'f': 'Grup/Nesne'}
    for name, v in tags.items():
        L = [f"[Bilgi kartı · {TK.get(v.get('t'), 'Etiket')}] {name}" + (f" — {v['sub']}" if v.get('sub') else '')]
        if v.get('alias'): L.append('Diğer adları: ' + ', '.join(v['alias']))
        L += [b for b in v.get('bio', [])]
        for f in v.get('facts', []): L.append(f'{f[0]}: {f[1]}')
        add('tag', name, '\n'.join(L), [name] + v.get('alias', []), f'tag:{slug(name)}')
    # 2b) t200: map places (assets/map/places.json) -> ⟦yer:id⟧ link target (Kâtip can open the map at that place)
    PL = f'{SITE}/assets/map/places.json'
    places = []
    if os.path.exists(PL):
        pj = json.load(open(PL, encoding='utf-8')); places = pj['places'] if isinstance(pj, dict) else pj
    RK = {'capital': 'başkent', 'city': 'şehir', 'town': 'kasaba', 'village': 'köy', 'castle': 'kale', 'ruin': 'harabe', 'region': 'bölge', 'sea': 'deniz', 'landmark': 'simge yapı', 'poi': 'önemli yer'}
    for p in places:
        if not p.get('id') or not p.get('name'): continue
        L = [f"[Harita yeri] {p['name']}" + (f" — {p['sub']}" if p.get('sub') else '') + (f" ({RK.get(p.get('rank') or p.get('type'), p.get('rank') or p.get('type'))})" if (p.get('rank') or p.get('type')) else '')]
        if p.get('alias'): L.append('Diğer adları: ' + ', '.join(p['alias']))
        L += list(p.get('desc') or p.get('description') or [])
        for f in p.get('facts', []): L.append(f'{f[0]}: {f[1]}')
        add('yer', p['name'], '\n'.join(L), [p['name']] + ([p['tag']] if p.get('tag') else []) + list(p.get('alias', [])), f"yer:{p['id']}")
    # 3) FRP KB
    seen = set()
    # t200: Phoenix'in ayrı kampanyası Inoraxium (Matthias, Griffin, Mira Clara…) Horaghfus korpusuna ASLA girmez.
    # Ulunavir Tales'ta 'Etiketler: … Inoraxium' olan hikâyelerin özet dosyası ve bölüm klasörü atlanır; kb/inoraxium hiç taranmaz.
    inox = set()
    for sp in glob.glob(f'{KB}/tales/*.md'):
        head = open(sp, encoding='utf-8').read(1500)
        if re.search(r'(?im)^- Etiketler:.*\binoraxium\b', head) or re.search(r'(?i)\bmatthias\b', os.path.basename(sp)):
            inox.add(os.path.basename(sp)[:-3])
    skipped_inox = 0
    for pat in KB_FILES:
        for p in sorted(glob.glob(f'{KB}/{pat}')):
            rel = os.path.relpath(p, KB)
            if rel in seen or rel in KB_SKIP: continue
            seen.add(rel)
            if rel.startswith('inoraxium/') or (rel.startswith('tales/') and (rel.split('/')[1].removesuffix('.md') in inox)): skipped_inox += 1; continue
            if rel.startswith('tales/') and rel.count('/') == 2:
                label = 'Hikâye (Ulunavir Tales)'
            elif rel.startswith('tales/'): label = 'Hikâye özeti'
            elif rel.startswith(('sheets/', 'wiki/characters/')): label = 'Karakter kâğıdı'
            else: label = 'Kayıt'
            for t, c in md_chunks(p, label):
                add('kb', t, c)
    # KB sections whose heading names a tag (person/place/group) get that tag as entity -> boosted when it is asked about
    def fold(x): return re.sub(r'[^a-z0-9]+', ' ', x.lower().translate(str.maketrans('çğıöşüâîûİI', 'cgiosuaiuii'))).strip()
    names = []
    for name, v in tags.items():
        for a in [name] + v.get('alias', []):
            f = fold(a)
            if len(f) >= 4: names.append((' ' + f + ' ', name))
    for c in chunks:
        if c['k'] != 'kb': continue
        ft = ' ' + fold(c['t']) + ' '
        c['e'] = sorted({n for f, n in names if f in ft})
    # shards (content-addressed) + ids
    for f in glob.glob(f'{OUT}/s/*.json'): os.remove(f)
    os.makedirs(f'{OUT}/s', exist_ok=True)
    shards = []
    for si in range(0, len(chunks), SHARD):
        grp = chunks[si:si + SHARD]
        body = {str(j): f"{c['t']}\n{c['x']}" if c['k'] == 'kb' else (f"⟦{c['r']}⟧ " if c.get('r') else '') + c['x'] for j, c in enumerate(grp)}   # ⟦yer:id⟧ = map place   # ⟦kart:ID⟧/⟦tag:slug⟧ = link targets Kâtip may cite
        js = _fixn(json.dumps(body, ensure_ascii=False, separators=(',', ':')))
        h = hashlib.sha1(js.encode()).hexdigest()[:12]
        open(f'{OUT}/s/{h}.json', 'w', encoding='utf-8').write(js); shards.append(h)
        for j, c in enumerate(grp): c['i'] = f'{h}:{j}'
    # compact index (always sent): every event date+title by chapter, every tag name
    by = {}
    def short(t, n=46):
        t = re.sub(r'\s*\([^)]*\)', '', t).strip()
        return t if len(t) <= n else t[:n].rsplit(' ', 1)[0] + '…'
    for e in tl['events']: by.setdefault(e['era'], []).append(f"{'' if e['sec'] == 'P' and not e['num'] else e['date'] + ' '}{short(e['title'])}")
    idx = ['OLAY DİZİNİ (eskiden yeniye; kampanya bölümlerinde sıra yaklaşık)']
    for c in tl['chapters']:
        if by.get(c['id']): idx.append(f"■ {c['name']}: " + ' · '.join(by[c['id']]))
    FACTS = '/workspace/frp-timeline/site-build/katip_facts.md'   # editable pinned facts, always sent with every question
    if os.path.exists(FACTS):
        ft = '\n'.join(l for l in open(FACTS, encoding='utf-8').read().split('\n') if l.strip() and not l.startswith('#'))
        if ft: idx.insert(0, 'KESİN BİLGİLER (kullanıcı onaylı; çelişen her kaydın üstündedir):\n' + ft + '\n')
    index_txt = _fixn('\n'.join(idx))
    open(f'{OUT}/index.txt', 'w', encoding='utf-8').write(index_txt)
    v = hashlib.sha1((index_txt + ''.join(shards)).encode()).hexdigest()[:10]
    kb = {'v': v, 'n': len(chunks), 'chunks': [{'i': c['i'], 'k': c['k'], 't': c['t'], 'x': c['x'], **({'e': c['e']} if c['e'] else {}), **({'r': c['r']} if c.get('r') else {})} for c in chunks]}   # r = card/tag link target (frontend 'İlgili kartlar')
    open(f'{OUT}/kb.json', 'w', encoding='utf-8').write(_fixn(json.dumps(kb, ensure_ascii=False, separators=(',', ':'))))
    nr = riddles(tags, places)
    import quiz_gen; quiz_gen.main()   # t211: quiz bank + daily Kehanet schedule
    print(f'katip riddles: {nr}')
    tot = sum(len(c['x']) for c in chunks)
    print(f'katip kb: {len(chunks)} chunks ({sum(c["k"]=="ev" for c in chunks)} events, {sum(c["k"]=="tag" for c in chunks)} tags, '
          f'{sum(c["k"]=="kb" for c in chunks)} KB, {sum(c["k"]=="yer" for c in chunks)} map places; Inoraxium files skipped {skipped_inox}) {tot/1e6:.2f}M chars, index {len(index_txt)} chars, {len(shards)} shards, dropped(explicit) {dropped}, v={v}')
    return v

if __name__ == '__main__':
    main()
