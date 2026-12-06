#!/usr/bin/env python3
"""NOTE (2026-10-09): handoff/timeline_v2.json is authoritative and build.py reads it directly; this script
reproduces it byte-for-byte from handoff/postgame_v2.json (verified) and is only needed if postgame changes.
Merge pre-game section A (timeline.json, untouched) + post-game v2 (postgame_v2.json)
into timeline_v2.json — the LOCAL source of truth (drafts included, flip "draft": false to publish).
Post-game events get order = 102 + seq. Old sections C0, B, C1–C5, D, D2 are dropped."""
import json, os
ROOT = '/workspace/frp-timeline'
OFFSET = 102
LABEL = {  # short card/HUD label per chapter (post-game has no in-game dates)
    'ch01': 'Kampanya öncesi', 'ch02': 'Cilt I', 'ch03': 'Festival günleri', 'ch04': 'Güney seferi',
    'ch05': 'TimeSkip 1', 'ch06': 'TimeSkip 2', 'ch07': 'Ayin öncesi', 'ch08': 'Balahnur düşerken',
    'ch09': 'Tahliye', 'ch10': 'Mital Alari', 'ch11': 'Mital Alari',
}

def main():
    old = json.load(open(f'{ROOT}/timeline.json'))
    pg = json.load(open(f'{ROOT}/handoff/postgame_v2.json'))  # authoritative handoff copy
    pre = [e for e in old['events'] if e.get('section', 'A') == 'A']
    assert max(e['order'] for e in pre) <= OFFSET, 'section A must end at order <= 102'
    post = []
    for e in sorted(pg['events'], key=lambda e: e['seq']):
        x = dict(e)
        x['order'] = OFFSET + e['seq']
        x['section'] = 'P'
        x['date'] = None
        x['date_label'] = LABEL.get(e['chapter'], '')
        x['draft'] = bool(e.get('draft'))
        post.append(x)
    seqs = [e['seq'] for e in post]
    assert len(seqs) == len(set(seqs)), 'duplicate seq'
    chapters = []
    for c in pg['chapters']:
        chapters.append({'id': c['id'], 'title': c['title'], 'summary': c.get('summary', ''), 'label': LABEL.get(c['id'], '')})
    meta = {
        'title': old['meta']['title'],
        'generated': 'merge_v2.py',
        'pre_source': 'timeline.json (yalnızca §A, değiştirilmedi)',
        'post_source': 'postgame_v2.json (' + pg['meta'].get('generated_at', '') + ')',
        'order_rule': f'oyun sonrası order = {OFFSET} + seq',
        'drafts': 'draft:true olaylar sitede yayımlanmaz; yayımlamak için false yapıp build.py çalıştır.',
        'chapters': chapters,
        'post_meta': {k: pg['meta'][k] for k in pg['meta'] if k not in ('character_refs_verification',)},
        'character_refs': pg.get('character_refs', {}),
    }
    out = {'meta': meta, 'events': pre + post}
    json.dump(out, open(f'{ROOT}/timeline_v2.json', 'w'), ensure_ascii=False, indent=1)
    n_d = sum(1 for e in post if e['draft'])
    print(f'pre={len(pre)} post={len(post)} drafts={n_d} published_post={len(post)-n_d} chapters={len(chapters)}')

if __name__ == '__main__':
    main()
