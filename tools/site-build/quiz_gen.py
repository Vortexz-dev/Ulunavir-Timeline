"""t211: Kâtip Pirdevis quiz bank (assets/katip/quiz.json) + daily Kehanet schedule (assets/katip/kehanet.json).
Facts come only from data.js / tags.js / places.json / riddles.json (already Horaghfus-only) and a few hand-verified quotes."""
import json, re, random, os
SITE = '/workspace/Ulunavir-Timeline'
OUT = f'{SITE}/assets/katip'
BAN = re.compile(r'inoraxium|matthias|mira clara|griffin|pink lotus|zappgirl|ayrı kampanya', re.I)
BATTLE = re.compile(r'savaş|muharebe|kuşatma|baskın|düşüş|isyan|çatışma|zafer|yenilgi|katliam|saldırı|hesaplaşma|istila|yıkım|kıyım', re.I)
def L(p):
    s = open(p, encoding='utf-8').read(); return json.loads(s[s.index('=') + 1:].rstrip().rstrip(';'))
def fold(x): return re.sub(r'[^a-z0-9]+', ' ', x.lower().translate(str.maketrans('çğıöşüâîûİIéë', 'cgiosuaiuiiee'))).strip()
def short(t, n=240):
    t = re.sub(r'\s+', ' ', str(t)).strip(); out = ''
    for s in re.split(r'(?<=[.!?])\s+', t):
        if len(out) + len(s) > n and out: break
        out += (' ' if out else '') + s
    return out[:n + 40]
# hand-verified quotes: (quote, speaker tag, card o or None, source note)
QUOTES = [
    ('Bin yıllar boyunca, burada hayat olduğu sürece bu şelale şeklini değiştirmesin, kimseye zarar vermesin.', 'Ægnádr', 24),
    ('Bana da etmeliydin, niye etmedin?', 'Omux', None),
    ('Sedonia öldü. Artık Ark Armatech’i ve bizi rahatsız edemeyecek.', 'River Lane', None),
    ('Yüce Boraldmir’in hizmetkârı.', 'Tamrill Ar Aserihn', None),
    ('Ben burada Daria’yla mutluyum.', 'Gideon Blackwood', None),
    ('O ışıklar bir gün sönecek. Ama biz hâlâ burada olacağız.', 'Thanatos', None),
    ('Bunu düzelteceğiz.', 'Aldric Vorn Arkwright', 175),
    ('Önce eve dönelim. Dünyayı yarın yeniden tasarlarsın.', 'River Lane', 175),
    ('Kolay gelsin müdür hanım. Emirlerinize ne güzel uyuyor işçiler.', 'Aldric Vorn Arkwright', 194),
    ('Ben de herkesi aynı kefeye koymuyorum.', 'Efa', 218),
    ('Önce neyin yanlış olduğunu bilmelerini sağlayacağız. İnsanlardan, kendilerine söylenmemiş kurallara uymadıkları için hesap soramayız.', 'Gideon Blackwood', 217),
    ('Dans etmeyeceğim.', 'Aldric Vorn Arkwright', 174),
]
QSPK = ['Aldric Vorn Arkwright', 'Gideon Blackwood', 'River Lane', 'Julius Vane', 'Serylda', 'Ayrton Octappen', 'Levi', 'Daria', 'Murat Bey', 'Revalor Olawarin', 'Omux', 'Thanatos']
def main():
    d = L(f'{SITE}/data.js'); T = L(f'{SITE}/assets/tags.js')
    P = json.load(open(f'{SITE}/assets/map/places.json'))['places']
    R = json.load(open(f'{OUT}/riddles.json'))['r']
    rnd = random.Random('pirdevis-quiz-v1')
    chs = {c['id']: c['name'] for c in d['chapters']}
    E = [e for e in d['events'] if not BAN.search(json.dumps(e, ensure_ascii=False))]
    def etext(e): return ' '.join(str(e.get(k) or '') for k in ('title', 'sum', 'det', 'cons'))
    names = {}
    for k, v in T.items():
        for n in [k] + (v.get('alias') or []): names[fold(n)] = k
    def tagof(n): return names.get(fold(n))
    ptag = {}
    for p in P:
        for n in (p.get('tag'), p.get('name')):
            if n: ptag[fold(n)] = p['id']
    def yer_of(e):
        for n in e.get('places') or []:
            t = tagof(n) or n
            if fold(t) in ptag: return ptag[fold(t)]
            if fold(n) in ptag: return ptag[fold(n)]
        return None
    cnt = {}
    for e in E:
        for n in (e.get('chars') or []) + (e.get('places') or []) + (e.get('factions') or []):
            t = tagof(n)
            if t: cnt[t] = cnt.get(t, 0) + 1
    def mentions(e, tag):
        tx = ' ' + fold(etext(e)) + ' '
        for n in [tag] + (T[tag].get('alias') or []):
            f = fold(n)
            if f and (' ' + f + ' ') in tx: return True
            for w in f.split():
                if len(w) >= 5 and (' ' + w + ' ') in tx: return True
        return False
    Q = []
    def add(ty, q, c, ex, cat, e=None, tag=None, yer=None, **kw):
        if BAN.search(q + ' '.join(map(str, c)) + ex): return
        if e and ('Kronolojik cetvel' in ex or 'yalnızca başlık' in ex or len(ex) < 25):
            alt = e.get('cons') or ''
            ex = short(alt) if alt and 'Kronolojik cetvel' not in alt else 'Kayıt: «%s» (%s). Cetvelde bu olay için yalnızca başlık yazılı.' % (e['title'], e['date'])
        x = {'id': '', 'ty': ty, 'q': q, 'c': c, 'ex': ex, 'cat': sorted(set(cat))}
        if e: x['k'] = e['o']; x['cl'] = e['era']
        if tag: x['t'] = tag
        if yer: x['y'] = yer
        x.update(kw); Q.append(x)
    def first_card(tag):
        best = None
        for e in E:
            if any(tagof(n) == tag for n in (e.get('chars') or []) + (e.get('places') or []) + (e.get('factions') or [])):
                if best is None or (e.get('major') and not best.get('major')): best = e
        return best
    # 1) riddle clues -> multiple choice "who/what is this"
    by_t = {}
    for r in R: by_t.setdefault(r['t'], []).append(r)
    for r in R:
        pool = [x['a'] for x in by_t[r['t']] if x['a'] != r['a']]
        if len(pool) < 3: continue
        dis = rnd.sample(pool, 3); tag = tagof(r['a']) or r['a']; e = first_card(tag)
        cat = ['karakter'] if r['t'] == 'c' else ['yer'] if r['t'] == 'p' else []
        bio = (T.get(tag, {}).get('bio') or [''])[0]
        add('mc', 'Kumlara bir ' + r['k'] + ' adı gömdüm. İzler:\n' + '\n'.join('> ' + c for c in r['c'][:2]) + '\nKimden ya da neyden söz ediyorum?',
            [r['a']] + dis, short(bio), cat + (['karisik'] if not cat else []), e=e, tag=tag if tag in T else None, yer=ptag.get(fold(tag)))
    # 2) which chapter/era
    eras_pre = [c for c in chs if not c.startswith('ch')]; eras_camp = [c for c in chs if c.startswith('ch')]
    for e in E:
        if not e.get('major') or len(e['title']) < 8: continue
        same = eras_camp if e['era'].startswith('ch') else eras_pre
        pool = [c for c in same if c != e['era']]
        if len(pool) < 3: pool += [c for c in chs if c != e['era'] and c not in pool]
        dis = rnd.sample(pool, 3)
        cat = ['cilt'] + (['savas'] if BATTLE.search(e['title']) else [])
        add('mc', '«' + e['title'] + '» hangi bölümde (çağda) yaşandı?', [chs[e['era']]] + [chs[c] for c in dis], short(e.get('sum') or e.get('cons') or ''), cat, e=e, yer=yer_of(e), sub='era')
    # 3) year of a pre-game numeric event
    num = [e for e in E if e.get('num') and re.fullmatch(r'\d{3,4}', str(e['date']))]
    years = sorted({int(e['date']) for e in num})
    for e in num:
        y = int(e['date']); pool = [x for x in years if abs(x - y) >= 25]
        near = sorted(pool, key=lambda x: abs(x - y))[:8]
        if len(near) < 3: continue
        dis = rnd.sample(near, 3)
        cat = ['cilt'] + (['savas'] if BATTLE.search(e['title']) else [])
        add('mc', '«' + e['title'] + '» hangi yılda yaşandı?', [str(y)] + [str(x) for x in dis], short(e.get('sum') or ''), cat, e=e, yer=yer_of(e), sub='yil')
    # 4) who took part / where did it happen
    chars_pool = [k for k, v in T.items() if v['t'] == 'c' and cnt.get(k, 0) >= 2]
    places_pool = [k for k, v in T.items() if v['t'] == 'p' and cnt.get(k, 0) >= 2]
    for e in E:
        ec = [tagof(n) for n in (e.get('chars') or [])]; ec = [t for t in ec if t in chars_pool]
        tl = fold(e['title'])
        ec = [t for t in ec if not any(fold(n) in tl or any(w in tl.split() for w in fold(n).split() if len(w) >= 4) for n in [t] + (T[t].get('alias') or []))]
        if ec:
            a = ec[0]; pool = [t for t in chars_pool if t not in ec and not mentions(e, t) and (cnt[t] >= 3)]
            pool = [t for t in pool if (t in [x for x in chars_pool]) ]
            if len(pool) >= 3:
                dis = rnd.sample(pool, 3)
                add('mc', '«' + e['title'] + '» kaydında adı geçen kimdir?', [a] + dis, short(e.get('sum') or ''), ['karakter'] + (['savas'] if BATTLE.search(e['title']) else []) + ['cilt'], e=e, tag=a, yer=yer_of(e), sub='kim')
        ep = [tagof(n) for n in (e.get('places') or [])]; ep = [t for t in ep if t in places_pool and not any(w in tl.split() for w in fold(t).split() if len(w) >= 4)]
        if ep:
            a = ep[0]; pool = [t for t in places_pool if t not in ep and not mentions(e, t)]
            if len(pool) >= 3:
                dis = rnd.sample(pool, 3)
                add('mc', '«' + e['title'] + '» nerede yaşandı?', [a] + dis, short(e.get('sum') or ''), ['yer'] + (['savas'] if BATTLE.search(e['title']) else []) + ['cilt'], e=e, tag=a, yer=ptag.get(fold(a)) or yer_of(e), sub='nerede')
    # 5) image: identify the character
    imgc = [k for k, v in T.items() if v['t'] == 'c' and v.get('ph') and cnt.get(k, 0) >= 1]
    others = [fold(n) for n in names if len(n) >= 4]
    for k in imgc:
        own = {fold(n) for n in [k] + (T[k].get('alias') or [])}
        ph = None
        for p in T[k]['ph']:
            cap = fold(p.get('cap') or '')
            if any(names.get(f) not in (None, k) and f in cap and len(f) >= 4 for f in others): continue
            ph = p; break
        if not ph: continue
        pool = [x for x in imgc if x != k]
        dis = rnd.sample(pool, 3); e = first_card(k)
        add('img', 'Kumların yüzeyinde bir suret beliriyor. Bu kim?', [k] + dis, short((T[k].get('bio') or [''])[0]), ['karakter'], e=e, tag=k, im=ph['f'].split('?')[0] if False else ph['f'], cap=ph.get('cap') or '')
    # 6) order
    numu = {}
    for e in num: numu.setdefault(int(e['date']), e)
    ys = sorted(numu)
    for i in range(40):
        pick = sorted(rnd.sample(ys, 4))
        if min(b - a for a, b in zip(pick, pick[1:])) < 40: continue
        ev = [numu[y] for y in pick]
        cat = ['cilt', 'karisik'] + (['savas'] if sum(bool(BATTLE.search(x['title'])) for x in ev) >= 3 else [])
        add('order', 'Bu olayları en eskiden en yeniye sırala.', [x['title'] for x in ev], 'Doğru sıra: ' + ' → '.join(f"{x['title']} ({x['date']})" for x in ev) + '.', cat, e=ev[0], ks=[x['o'] for x in ev])
    camp = [e for e in E if e['era'] in eras_camp[1:] and e.get('major')]
    for i in range(30):
        cs = rnd.sample(eras_camp[1:], 4); ev = []
        for c in cs:
            xs = [e for e in camp if e['era'] == c]
            if xs: ev.append(rnd.choice(xs))
        if len(ev) < 4: continue
        ev.sort(key=lambda x: x['o'])
        add('order', 'Seferin bu anlarını yaşandıkları sıraya diz.', [x['title'] for x in ev], 'Doğru sıra: ' + ' → '.join(x['title'] for x in ev) + '.', ['cilt', 'karisik'], e=ev[0], ks=[x['o'] for x in ev])
    # 7) kim söyledi
    for qt, spk, o in QUOTES:
        if spk not in T: continue
        pool = [x for x in QSPK if x != spk and x in T]
        dis = rnd.sample(pool, 3); e = next((x for x in E if x['o'] == o), None) if o else first_card(spk)
        add('quote', '“' + qt + '”\nBu sözleri kim söyledi?', [spk] + dis, short((T[spk].get('bio') or [''])[0]), ['karakter'], e=e, tag=spk)
    # dedupe, ids, karisik on all
    seen = set(); out = []; capn = {}
    for x in Q:
        key = x['ty'] + x['q'] + x['c'][0]
        if key in seen: continue
        ak = (x.get('sub'), x['c'][0])
        if x.get('sub') in ('kim', 'nerede'):
            seen.add(ak) if ak not in seen else None
            capn[ak] = capn.get(ak, 0) + 1
            if capn[ak] > 6: continue
        seen.add(key); x['cat'] = sorted(set(x['cat'] + ['karisik'])); out.append(x)
    for i, x in enumerate(out): x['id'] = 'q%03d' % i
    by = {}
    for x in out: by[x.get('sub', x['ty'])] = by.get(x.get('sub', x['ty']), 0) + 1
    cl = [{'id': c, 'n': chs[c], 'q': sum(1 for x in out if x.get('cl') == c)} for c in chs]
    json.dump({'v': 1, 'n': len(out), 'by': by, 'cilt': cl, 'q': out}, open(f'{OUT}/quiz.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    # daily Kehanet schedule: stable order of riddle slugs (existing order kept, new slugs appended)
    kp = f'{OUT}/kehanet.json'; old = []
    try: old = json.load(open(kp))['seq']
    except Exception: pass
    slugs = [r['s'] for r in R]; seq = [s for s in old if s in slugs]
    new = sorted(s for s in slugs if s not in seq); random.Random('kehanet-v1').shuffle(new); seq += new
    json.dump({'v': 1, 'start': '2026-12-11', 'seq': seq}, open(kp, 'w'), separators=(',', ':'))
    print('quiz', len(out), by)
    return len(out)
if __name__ == '__main__': main()
