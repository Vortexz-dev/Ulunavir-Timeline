# Ulunavir Timeline — Handoff (2026-12-06)

## Kısa özet (Phoenix için)

Bu dosya, **Ulunavir Timeline** sitesinin devir rehberidir. Bundan sonra gelen bir agent (örneğin ChatGPT Codex) işe buradan devam edebilir.

- Canlı site: https://vortexz-dev.github.io/Ulunavir-Timeline/
- Site, 2D/3D haritalar ve Kâtip Pirdevis, Grok Bot kutusuna bağlı değildir. Site **GitHub Pages** üzerinden, sohbet botu ise **Cloudflare Worker** (ücretsiz plan) üzerinden çalışır.
- Yapım ve 3D “bake” betikleri bu depoda `tools/` klasöründedir. Büyük kaynaklar ve bilgi tabanı depoda yoktur; yedek Google Drive’da **Ulunavir_Backup_2026-12-06** klasöründedir (§12).
- Discord duyuru webhook’u **asla** bu depoya konmaz. Gerekirse Phoenix, duyuru kanalında yeni bir webhook oluşturup onu yalnızca kutudaki özel dosyaya yazar.
- 6 Aralık 2026 günü yayınlananlar (ayrıntı §14): Kâtip Pirdevis (kaynak bağlantıları, isteğe bağlı ses, günlük bilmece, Ulunavir Tales, Inoraxium süzgeci), Ulunavir Kütüphanesi, arama / kaldığın yerden devam, 3D yaşayan dünya, hava ve mevsimler, Balahnur gotik şehir paketi, arazi düzeltmesi, birinci şahıs + at, mobil dokunma iyileştirmesi.
- Sonraki eklemeler, hepsi yayında (ayrıntı §15): Pirdevis sesi (Gemini TTS, Charon, 1,11× hız), kitap ayna hatası düzeltmesi ve kitap yenilemesi, yaşayan dünya 2, bölgesel hava hücreleri ve gerçekçi küre, Kâtip Yarışma (601 soru) + Günün Kehaneti + Discord girişi. Günlük Discord bilmece gönderisi **kapalıdır** (`DAILY_ON = "0"`).

---

## 1. What this project is

Ulunavir Timeline is a static, single-page chronicle of the **Horaghfus** universe (Phoenix’s FRP campaign). Newest events are at the top; scrolling down goes back in time.

The same site also contains:

- a **2D** interactive world map (tiles, places, caravans, ships, weather-like atmosphere, audio)
- a **3D** explorable map / globe (three.js), with a living world, weather/seasons, first-person + horse, and the Balahnur gothic city pack
- **Kâtip Pirdevis**, a persona chatbot (optional speech, source links, daily riddle) over a Cloudflare Worker proxy to Gemini
- the **Ulunavir Library**: a candle-lit book UI for nine main character biographies plus a general Horaghfus encyclopaedia

Live URL: https://vortexz-dev.github.io/Ulunavir-Timeline/

GitHub repo (this is also the GitHub Pages source, branch `main`): https://github.com/Vortexz-dev/Ulunavir-Timeline

This is **not** the Inoraxium wiki or the Ulunavir Tales writing site. Do not mix Inoraxium lore into this site.

Related but separate:

- Ulunavir Tales (stories): https://cptshape.github.io/ulunavir-tales/#/browser
- FRP player-assistant knowledge base on the box: `/workspace/frp-kb/`
- Qorves / Demir Kervan is a different project (Qorves Codex). Do not edit `D:\Games\FRP\Qorves` unless Phoenix has explicitly asked.

---

## 2. Independence (no Grok Bot box required at runtime)

Checked on 2026-12-06:

| Piece | How it is hosted | Status |
|---|---|---|
| Timeline site, images, fonts, music, 2D/3D map assets | GitHub Pages, all relative paths | HTTP 200 |
| GSAP, ScrollTrigger, three.js r169 | Vendored under `assets/vendor/` (no CDN) | Present |
| Katip Pirdevis UI + corpus (`assets/katip/kb.json`, shards) | GitHub Pages | HTTP 200 (`kb.json` ≈ 1.8 MB) |
| Chat API | Cloudflare Worker `https://katip-pirdeviz.ulunavir.workers.dev/chat` | OPTIONS 204, CORS allows only `https://vortexz-dev.github.io` (and localhost for dev) |
| Worker knowledge fetch | Worker reads shards from the published site (`SITE` env = the GitHub Pages URL) | No box URL |
| Gemini key | Cloudflare Worker **secret** `GEMINI_API_KEY` (not in the repo, not in `tools/`) | Not found in git or working tree |

Findings:

- No box-hosted URLs, no expiring signed links, no hotlinked runtime assets in the published site.
- No Discord webhook, Gemini key, or private key in the repo or its git history (scan on 2026-12-06).
- The only `/workspace/...` strings in the **published** tree are documentation notes in `assets/map/README.md` and `assets/map3d/README.md` (bake instructions). They are not requested at runtime.
- The Worker hostname still contains the historical typo **pirdeviz**. Do **not** rename the Worker or the URL; `assets/katip.js` and `assets/map.js` (map pins) call that host.

The site can keep running for years with: GitHub Pages left on, the Cloudflare Worker left deployed, and the Gemini API key still valid on that Worker. If the box disappears, you lose only the *build pipeline, source maps, refs and private webhook file* — restore those from the Drive backup (and re-create the webhook; see §12).

---

## 3. Repository layout (published site)

```
index.html          # shell, styles, script tags (cache-busted ?v= hashes)
data.js             # window.TIMELINE — all published events/chapters (~239 on 2026-12-06)
assets/app.js       # timeline UI (search also lists library books + recently viewed)
assets/tags.js      # encyclopedia / tag cards
assets/themes.js    # era colours and particles
assets/books.js, books.css, library/   # Ulunavir Library (character books + Horaghfus encyclopaedia)
assets/style.css, map.css, explore.css, katip.css
assets/img/         # event card + lightbox WebP images; announce-hero.jpg
assets/tagimg/      # tag card images
assets/map/         # 2D tiles, places.json, roads, fog, life data…
assets/map3d/       # baked 3D terrain, models, yerler.json, ext/ (other continents), globe/
assets/map.js       # 2D map; lazily imports map3d.js (?v=M3D_V cache key)
assets/map3d.js     # 3D map (assembled from box parts p1..p14); lazily imports map3d_globe.js
assets/map3d_globe.js
assets/map3d_life.js  # 3D living world (caravans, ships, pirates, rare dragon/serpent)
assets/map3d_wx.js    # 3D weather and seasons
assets/map-audio.js, music.js, music/, amb/, sfx/
assets/katip.js     # Pirdevis UI + retrieval + optional speech + daily riddle
assets/katip/       # kb.json, index.txt, shards in s/, pirdevis.webp, riddles.json
assets/fonts/, assets/vendor/, assets/explore.js
HANDOFF.md          # this file
tools/              # build/bake/worker scripts (see tools/README.md)
```

There is no Jekyll build (`.nojekyll` is present). Pushing `main` publishes the files as they are.

---

## 4. Data files and how timeline / cards / tags / images are built

Authoritative sources normally live on the box (and in the Drive backup), not all of them in this git repo:

| File | Role |
|---|---|
| `/workspace/frp-timeline/timeline.json` | Pre-campaign events only (section A). Do not use it as the full site data. |
| `/workspace/frp-timeline/postgame_v2.json` (copy also in `handoff/`) | Authoritative post-campaign chronology (`seq`, chapters, drafts, confidence). |
| `/workspace/frp-timeline/handoff/timeline_v2.json` | Full display timeline = §A + post-game. `build.py` reads this (or `TIMELINE_SRC`). |
| `/workspace/frp-timeline/site-build/timeline_overlay.json` | Phoenix/agent patches and added events, applied on top at build time. |
| `/workspace/frp-timeline/site-build/image_plan.json` | Which photo/generated image goes on which event. |
| `/workspace/frp-timeline/site-build/story_photos.json` | Story-page photos from Ulunavir Tales, attached by event title/seq; each photo used at most once. |
| `/workspace/frp-timeline/site-build/tag_info.json` | Text for tag / encyclopedia cards (~287 tags). |
| `/workspace/frp-timeline/images/`, `gen2/`, `images_story/` | Source images. `gen/` is an old fallback only. |

Build chain:

1. If post-game JSON changed: run `python3 tools/site-build/merge_v2.py` (on the box this is `/workspace/frp-timeline/site-build/merge_v2.py`). It writes `timeline_v2.json`. Post-game `order = 102 + seq`. Copy the result to `handoff/timeline_v2.json` if that is the file `build.py` reads.
2. Edit overlay / image plan / tag_info as needed. Do not hand-edit generated `data.js`.
3. Run `python3 tools/site-build/build.py` (cwd or paths expect the box layout):
   - Loads `timeline_v2.json`, applies the overlay.
   - Skips events with `"draft": true` — they must never appear on the site.
   - Emits two WebP sizes per image (card ≤1100px, lightbox ≤1920px) into `assets/img/`.
   - Writes `data.js` and rebuilds `assets/tags.js`.
   - Content-hashes images and the `<script>` / `<link>` tags in `index.html` (`?v=…`) so browsers do not keep stale files.
   - Calls `map_places.py` → `assets/map/places.json`.
   - Calls `katip_kb.py` → `assets/katip/` (corpus from `data.js`, `tags.js`, `/workspace/frp-kb`, and `katip_facts.md`).

User photos may appear **at most once** on the whole site. Draft events are omitted entirely (no title placeholder).

Confidence badges (post-game): `high` normal; `medium` ≈ estimated order; `low` uncertain order — never present uncertain order as fact.

---

## 5. 2D map

Published files: `assets/map/` (see `assets/map/README.md`).

- Tiles: `tiles/{z}/{x}_{y}.webp` plus `base.webp`, `tiles.json`.
- Places: `places.json` (generated from `tools/site-build/map/places_src.json` + timeline tags).
- Roads / caravan routes, sealanes, life/smoke points, fog field.
- Original tile/mask scripts: `tools/mapsrc/` (large rasters live in `/workspace/mapsrc/` and the backup).

The 2D map already has a “living world” (caravans, ships, etc.). The 3D map now has its own living world (`assets/map3d_life.js`); do not regress the 2D experience when changing either.

---

## 6. 3D map bake pipeline

Runtime code is `assets/map3d.js` + `assets/map3d_globe.js` (three.js r169, vendored). Place names and card text that editors should change without a rebake live in `assets/map3d/yerler.json` (do not change place ids). Licences: `assets/map3d/CREDITS.md`.

Bake scripts are in `tools/site-build/map3d/v2/` (original box path: `/workspace/frp-timeline/site-build/map3d/v2/`). They write into `/workspace/Ulunavir-Timeline/assets/map3d/` and use caches under `/workspace/map3d_work/`.

**Assembling the 3D client JS (required after editing the part files):**

- Canonical parts live only on the box: `/workspace/map3d_work/js/p1.js` … `p14.js`.
- `assets/map3d.js` **is** `cat p1.js … p14.js` (nothing else). A helper exists at `/workspace/map3d_work/t200/asm.sh` but that script writes a *worktree* copy; for the published repo, concatenate the **canonical** parts into `/workspace/Ulunavir-Timeline/assets/map3d.js`.
- Do not rebuild `map3d.js` from a stale private copy of the parts (that can revert someone else’s terrain or hook fixes). The coordination note `/workspace/map3d_work/COORD_t200.md` (box-only, 6 lines) explains this. Older bake history is in `/workspace/map3d_work/v4/PROGRESS.md` (box-only). This file is meant to be enough to continue without those notes.
- After `map3d.js`, `map3d_*.js`, globe JS, or `assets/map3d/**` data change, run the canonical `python3 /workspace/frp-timeline/site-build/map3d/stamp_map3d.py` (not the older copy in `tools/site-build/map3d/`). It writes a new `var M3D_V = '…';` in `assets/map.js` (the cache key used when lazily importing `map3d.js`) and refreshes `?v=` hashes in `index.html`. After the later storm-darkening commit `d34d7f0`, the live value is `f167bd23b4`.

Typical Horaghfus (main continent) rebuild:

1. Edit `edits.json` (volcano, Balahnur ellipse, Valdoran, Strömbah mountain, sun direction, …).
2. `python3 terrain.py` — height (~100 s). Inputs: `/workspace/map3d_src/OnlyHoraghfus_Test/Horaghfus-Main_*`. Cache: `/workspace/map3d_work/v2cache/`.
3. `python3 content.py` — places, roads, forests, buildings, outputs (~4 min).
4. `python3 pack_models.py` — only when models change. Reads KayKit / Kenney / Quaternius packs from `/workspace/map3d_dl/` and `/workspace/map3d_src/Example models/`, plus simplified meshes in `/workspace/map3d_work/simp/`.
5. **If `buildings.bin` for Balahnur was rewritten, rerun the gothic pack:** `python3 /workspace/frp-timeline/site-build/map3d/v2/balahnur_pack.py /workspace/Ulunavir-Timeline` (not yet copied into `tools/`; source meshes are `/workspace/map3d_src/Balahnur_pack/extracted/…`). The script is idempotent. Facade clean-up after the first pack is in commit `56d7f4d`.
6. `python3 ../../stamp_map3d.py` — cache-bust stamp (`M3D_V` + `index.html`).

Other continents (ext/):

- `python3 world.py` — heights, biomes, buildings for continents under `assets/map3d/ext/`. Cache: `/workspace/map3d_work/wcache/`. Coast/biome hint image: `/workspace/map3d_src2/3D_Map/CompleteMap_Test.png`.
- `world_B1.py` is an older variant; keep it, but `world.py` is the current script.
- `globe.py` / `procmodels.py` support the globe view and procedural models.

Runtime modules added 6 December 2026 (do not drop them when reassembling `map3d.js` — they are separate files): `assets/map3d_life.js` (living world), `assets/map3d_wx.js` (weather and seasons). First-person walk and horse (H / “At” button, collision, hoof/foot sounds) live in the assembled `map3d.js` parts (commit `d8ac321`). Terrain “ruffles” were smoothed and fields placed only on flat ground in `f4374a5`.

Source / tool paths that are **not** in this git repo (restore from Drive backup):

| Path | What |
|---|---|
| `/workspace/map3d_src/` | Inkarnate / test maps, Example models, Balahnur city pack, `Horaghfus3DTest_Images.zip` |
| `/workspace/map3d_src2/` | CompleteMap and continent crops used by `world.py` |
| `/workspace/map3d_dl/` | KayKit, Kenney Nature, ground textures |
| `/workspace/map3d_work/` | Bake caches (`v2cache`, `wcache`, `v4`), work JS, simplified models |
| `/workspace/mapsrc/` | 2D map source rasters and tile scripts |
| `/workspace/frp-timeline/` | All site-build data, images, refs, overlay, plans |
| `/workspace/frp-kb/` | Markdown knowledge base used by Pirdevis |

The Balahnur gothic city pack source is `/workspace/map3d_src/Balahnur_pack/` (large). It is already applied on the live map (`3c79aaa`, facades `56d7f4d`). Rerun `balahnur_pack.py` after any city rebake, then stamp.

---

## 7. Katip Pirdevis

- **Spelling:** **Pirdevis** (not “Pirdeviz”). Older file names and the Worker hostname still say `pirdeviz`; leave those as they are, but all user-visible text and new docs must use Pirdevis.
- **Persona:** an ancient, immortal scribe of Horaghfus; formal, brief, slightly lofty Turkish; addresses the reader as a mortal; never a servant (“efendim”, “emredersiniz”); never invents facts; if it is not in the records, says so; marks inference; no sexual content; may use markdown. At the end of an informative answer he should point to the source (era / event). The full system prompt is in `tools/katip-worker/src/index.js`.
- **How it works:** the browser loads `assets/katip/kb.json`, retrieves the best chunk ids (BM25 + entities), and POSTs only the question, short history, and ids to the Worker. The Worker loads those chunks itself from the published site (so clients cannot inject context), calls Gemini, streams SSE, and caches answers in Cloudflare KV for 24 hours.
- **Sources in answers (bfed518, c17100d):** replies may include clickable links to timeline cards (`#eNNN` deep links), tag cards, and map places (⚲). Malformed link markup is shown as plain text. Map links also work from earlier chat turns.
- **Optional speech (8facdf3, 1b82235):** each answer has a 🔊 button. The browser POSTs the plain text to Worker `POST /tts`. The Worker calls Gemini TTS with the prebuilt voice **Charon** (tried in order: `gemini-3.8-flash-lite-tts`, `gemini-3.8-flash-tts`, `gemini-3.1-flash-tts-preview`) and returns `audio/wav` (24 kHz mono). Audio is cached per text hash in KV (`tts2:…`, 30 days). The client plays it through HTMLAudio at **1.11×** with pitch preserved (`preservesPitch`), so cached audio is sped up too. If the TTS quota runs out, it falls back to the browser’s Turkish voice (rate 0.90). The Gemini key is a Cloudflare secret only.
- **Daily riddle:** “Kumlardan bir sır” — a local, daily riddle; data in `assets/katip/riddles.json`.
- **Corpus:** rebuilt from the timeline, tags, `/workspace/frp-kb`, and stories taken from Ulunavir Tales (https://cptshape.github.io/ulunavir-tales/#/browser). **Inoraxium lines must stay filtered out** of the KB (`c17100d`). Pinned facts: `tools/site-build/katip_facts.md`.
- **Rebuild corpus:** automatically at the end of `build.py`, or `python3 tools/site-build/katip_kb.py`. Then run `build.py` before you rely on a freshly stamped `index.html`.
- **Deploy Worker:** the **canonical** Worker source is `/workspace/frp-timeline/katip/worker/` (`src/index.js`, `src/pins.js`, `src/tts.js`, `src/daily.js`, `wrangler.toml`). The copy in this repo, `tools/katip-worker/`, is **outdated**: it lacks `tts.js`, `daily.js` and the daily settings. Deploy with `cd /workspace/frp-timeline/katip/worker && npx wrangler deploy` after Cloudflare login.
- **Worker routes:** `/chat` (answers), `/pins`, `/tts` (voice, POST), `/kstat`, `/auth/discord/login`, `/auth/discord/callback`, `/daily/preview` (dry preview of the daily Discord post; does not post).
- **Secrets:** `GEMINI_API_KEY`, `DISCORD_WEBHOOK` and `DISCORD_CLIENT_SECRET` exist **only** as Cloudflare Worker secrets. Never write their values anywhere, and never put `/workspace/frp-timeline-private/` into git or into the Drive backup. `DISCORD_CLIENT_ID` is a public var in `wrangler.toml`.
- **Daily Discord post is OFF:** `wrangler.toml` has `DAILY_ON = "0"` (and `DAILY_FROM`). A cron `0 17 * * *` (20:00 TSİ) is defined, but `daily.js` posts nothing while `DAILY_ON` is `"0"`. Turn it on only if Phoenix asks, by setting `DAILY_ON = "1"` and redeploying. Design doc (box-only): `/workspace/frp-timeline/t200_tales/discord_daily_cron_design.md`.
- Map community pins use the same Worker at `/pins`.

Models configured in the Worker (as of this handoff): `gemini-3.5-flash-lite`, fallbacks `gemini-3.1-flash-lite` and `gemini-3.5-flash`. Update here if you change them.

---

## 8. Build and publish

On the Grok Bot box the Pages clone is `/workspace/Ulunavir-Timeline` and `gh` is logged in as **Vortexz-dev**.

Order matters:

1. If you changed timeline, images, tags or the Pirdevis corpus, run `build.py` **first**. It rewrites `data.js`, images, `tags.js`, `assets/katip/`, and cache-busts `index.html`.
2. If you changed 3D parts or baked map data, assemble `assets/map3d.js` from canonical `p1.js`–`p14.js` if needed, rerun `balahnur_pack.py` after a city rebake, then run `stamp_map3d.py` so `M3D_V` in `assets/map.js` and the `?v=` hashes in `index.html` match the new bytes. Running only `build.py` after a map JS change is not enough to bump `M3D_V`.
   **Use the canonical stamp script:** `/workspace/frp-timeline/site-build/map3d/stamp_map3d.py`. The copy in `tools/site-build/map3d/stamp_map3d.py` is outdated: it does not hash `assets/map3d_*.js` (living world, weather), so it can miss a change and leave a stale `M3D_V`.
3. Deploy the Worker only if `tools/katip-worker/` changed: `npx wrangler deploy`. API keys stay in Cloudflare; never commit them.
4. Then publish the static repo.

```bash
# Timeline / tags / KB (paths inside the script still assume /workspace/...)
python3 /workspace/frp-timeline/site-build/build.py
# or: python3 tools/site-build/build.py

# 3D JS or baked assets, after assembly / balahnur_pack.py if needed:
python3 /workspace/frp-timeline/site-build/map3d/stamp_map3d.py

# Other people may be pushing the same day — always rebase first. Never force-push main.
cd /workspace/Ulunavir-Timeline
git pull --rebase origin main
git add path/to/changed/files   # not git add -A on a busy day
git commit -m "Clear message of what changed"
git push origin main
```

`tools/site-build/publish.sh` runs `build.py`, `git add -A`, commits and pushes. **Do not use it blindly** when several agents are editing the repo.

Verify on the live URL before telling Phoenix it is done. If you cannot test a change, say so.

---

## 9. How to roll back (plain words)

The live site is whatever is on the `main` branch. To undo a bad publish:

1. Open https://github.com/Vortexz-dev/Ulunavir-Timeline/commits/main
2. Find the last good commit (or the bad one).
3. Prefer **Revert**: create a new commit that puts the files back. Then `git pull` / or revert locally and `git push origin main`. The site will follow that new commit. This is safe when other people also pushed today.
4. Do **not** use `git push --force` on `main`. That can erase someone else’s work.
5. If you only need to restore one file, `git checkout <good-commit> -- path/to/file`, commit, and push.
6. A full offline copy also sits in the Google Drive folder `Ulunavir_Backup_2026-12-06`.

---

## 10. Rules a successor must follow

**Lore and mixing**

- This site is Horaghfus / Ulunavir Timeline only. **Never mix in Inoraxium** FRP, wiki, or events.
- Do not invent events, dates, relationships, or numbers. Plot-level chronicle voice only (no “our hero”, no table talk).
- No sexual content on the site or in Pirdevis answers. The Julius–Serylda relationship is not described (at most a single neutral phrase if a source already requires it). Serylda appears only as a child/stepdaughter.
- Draft events stay unpublished until Phoenix says they are ready.

**Images and refs**

- Use only approved refs and images already in the timeline image plan / `images_manifest.json` / character ref lists. All of those were checked against allowed folders under `D:\Games\FRP`.
- Do not use anything from `Stories\Seks\`, any `NSFW`/`nsfw` folder, `Photos\Tatil`, the excluded `Refs_ForAI` copies, or `/workspace/frp-kb/raw/**/Seks/**`.
- Phoenix’s PC (`D:\Games\FRP`) is read-only. Write nothing there. Qorves Codex may edit `D:\Games\FRP\Qorves` only after asking Phoenix.

**Quality**

- Do not lower visual or writing quality to go faster. Verify a change works before publishing. If it cannot be tested, say so.
- Do not send Phoenix screenshots as a substitute for a working site (project convention).
- Do not tell Phoenix to start a new chat to save tokens.

**Pirdevis**

- Visible name: **Pirdevis**. Persona and “only the records” rules in §7.

---

## 11. Discord announcements

Used when a site update is published and Phoenix wants a Discord post.

- Patch-note **bullets**, with a **blank line between** each bullet.
- End with `ŞİMDİ YAYINDA` and the site URL: https://vortexz-dev.github.io/Ulunavir-Timeline/
- Hero image: `assets/img/announce-hero.jpg` (already on the site).

Helper script: `tools/site-build/announce.py`. It reads the webhook from:

```
/workspace/frp-timeline-private/discord_webhook.txt
```

That directory is chmod 600 / private. **Never commit it, never paste the URL into chat, into this file, or into the repo.**

### If the webhook must be re-created

The URL itself is not stored anywhere in this repository or in the Drive backup (on purpose).

1. In Discord, open the channel Phoenix uses for **Ulunavir Timeline** site announcements.
2. Create a new webhook (channel settings → Integrations → Webhooks).
3. Save only the webhook URL into `/workspace/frp-timeline-private/discord_webhook.txt` on the box, file mode `600`.
4. Test with `python3 tools/site-build/announce.py --dry "test madde"`.

Do not put a fallback webhook in source control.

---

## 12. Backup (2026-12-06)

Folder (Google Drive, Phoenix’s My Drive):

https://drive.google.com/drive/folders/1RRv78XwiAmMY91-U408--SNL53XCgbA2

Name: **Ulunavir_Backup_2026-12-06**. It includes this repo, box-only pipelines, source maps, model packs, refs and the FRP knowledge base. It excludes `/workspace/frp-timeline-private/` (webhook), huge redundant `backup_*` folders, old bake caches such as `map3d_work/v2cache_preB`, debug `.npy` dumps, `frp-timeline/screens` QA shots, and `npm` caches.

That first Drive account is **full** (about 15 GiB cap; it holds only an incomplete set of parts). Do not upload there.

The backup was **rebuilt fresh** on 11 December 2026 after all feature work was live. The old stale archives and parts in `/workspace/ulunavir_backup_2026-12-06/` were replaced. Same structure: six `.tar.gz` archives, 90 MiB split parts, `SHA256SUMS.txt`, `00_MANIFEST.txt`, `00_HOW_TO_JOIN.txt`, `00_UPLOAD_STATUS.txt`, `HANDOFF.txt`.

Upload target: Phoenix’s **second** Google Drive (connector `user-Google-drive--yedek`), folder **Ulunavir_Backup_2026-12-06**. Progress and the Drive folder link are in `00_UPLOAD_STATUS.txt` in that box folder and, once uploaded, in the Drive folder. If the box is replaced, read that status file and continue with the parts not yet recorded as uploaded and size-verified.

Excluded from every archive: `/workspace/frp-timeline-private/` and any secret file (webhook, API keys, client secret).

---

## 13. Working copy on the Grok Bot box

These paths are box-specific. After the subscription ends they may vanish unless the Drive backup is restored.

| Path | Role |
|---|---|
| `/workspace/Ulunavir-Timeline` | Git clone / GitHub Pages working tree (`gh` auth: Vortexz-dev) |
| `/workspace/frp-timeline/site-build` | Canonical build tree (includes one-off task scripts not all copied to `tools/`) |
| `/workspace/frp-timeline/katip` | Worker + avatars |
| `/workspace/frp-timeline/handoff` | Earlier FRP-bot handoff JSONs |
| `/workspace/map3d_work`, `map3d_src`, `map3d_src2`, `map3d_dl`, `mapsrc` | 3D/2D sources and caches |
| `/workspace/map3d_work/js/p1.js` … `p14.js` | Canonical 3D client parts (concatenate → `assets/map3d.js`) |
| `/workspace/map3d_work/COORD_t200.md` | Short box-only note on not overwriting `map3d.js` from stale parts |
| `/workspace/map3d_work/v4/PROGRESS.md` | Older 3D bake / globe history (box-only) |
| `/workspace/frp-timeline/site-build/map3d/v2/balahnur_pack.py` | Re-skin Balahnur after a city rebake |
| `/workspace/frp-kb` | Knowledge base (do not publish raw off-limits trees) |
| `/workspace/frp-timeline-private` | Webhook only — never copy into git or Drive |

---

## 14. What landed on 6 December 2026 (t200)

Commits on `main` after `18f0448` (this handoff) and before the later set in §15. Always `git pull --rebase` and never force-push.

| Commit | What |
|---|---|
| `bfed518` | Pirdevis: source links also to the map (⚲ place), `#eNNN` deep links, optional spoken answers, daily riddle “Kumlardan bir sır”, new card Julius “I - The Weight of Truth”, KB refreshed from Ulunavir Tales (**no Inoraxium**) |
| `c17100d` | Pirdevis: malformed links become plain text; map links work from earlier turns; Inoraxium lines removed from the KB |
| `187664d` | Ulunavir Library: nine main-character life books + a general Horaghfus encyclopaedia (candle-lit stormy desk, page turn, contents/index, page sound); “Kaldığın yerden devam et” button; search lists books and recently viewed; light paper sound when a lore sheet opens (`assets/books.js`, `assets/books.css`, `assets/library/`) |
| `c050cf1` | Library typography/paging (no empty page bottoms, images shrink or yield to text, contents page numbers checked), more realistic page turn, worn edges, candle falloff; larger mobile touch targets |
| `f4374a5` | 3D terrain: smoothed the “ruffles” / faceted hills; fields sit only on flat ground |
| `14f5226` | 3D living world (`assets/map3d_life.js`): road caravans, riders, walkers, army columns; trade ships that enter/leave ports and never cross land; coastal fishers; pirates hunt, chase, fight, flee or sink; rare dragon and sea serpent; night lanterns, wakes, dust; distance- and zoom-scaled sound |
| `3c79aaa` | Balahnur gothic city pack: 13,467 buildings re-skinned (common houses, noble mansions, wall modules, watchtowers, gatehouse), night window lights, low-poly LOD |
| `d8ac321` | First-person + horse (H / “At”: faster, higher eye line, bay horse, gallop); collision with buildings/walls (gates open; do not start inside a house); footsteps by ground type, hooves, distant city bells and a neigh — all synthesized in the browser, not recorded files |
| `6e69f1a` | Weather and seasons (`assets/map3d_wx.js`): five cloud/rain tiers (tier 4 lightning, max two cells; tier 5 rare tornado, never at first open); no rain in the South (sandstorm instead); snow on high/northern peaks, Karduwh wind-drift; season cycle + “Mevsim ve hava” button; close-range rain streaks, storm haze; light weather audio |
| `56d7f4d` | Balahnur facade clean-up: LOD colour flecks removed (collapsed ornament shards stripped, details lifted off the wall, softer normals) |
| `a95cfc7` | Sea-route dashes fade at close zoom, which fixed the large pale rectangles on the sea; routes stay visible when zoomed out |
| `a329694` | Seasonal trees (autumn orange/red/yellow, winter sparse snow-dusted crowns; evergreens stay green); tornado made clearly visible (dark funnel, debris at the base) |
| `f7bf89d` | Seasonal grass tufts and bushes (dry gold/brown in autumn, pale and snow-dusted in winter where trees take snow); tornado top fades into the cloud base at far zoom |

3D cache key at that point: `M3D_V = '68e73cd7dc'` in `assets/map.js`. Superseded; see §15 for the later live value.


---

*Refreshed 6 December 2026, 17:25-hour wrap-up (Europe/Istanbul, UTC+3), after the last map commits (`a95cfc7`, `a329694`, `f7bf89d`; live `M3D_V` `68e73cd7dc`). A future agent can continue from this file without the Grok Bot box, provided the Drive/box sources are restored for rebakes.*

---

## 15. Later additions (after `bb23e02`, all live)

| Commit | What |
|---|---|
| `8facdf3` | Pirdevis voice: Worker `POST /tts`, Gemini TTS voice **Charon**, per-text KV cache (30 days), WebAudio warmth + light echo, fallback to the browser Turkish voice when quota runs out, 🔊 button per answer |
| `a8df111` | Library: fixed the mirror-image page when turning (a leaf `filter`/`opacity` flattened the 3D); multi-strip curling page with a real back face; 3D tilt, page thickness by progress, moving candle light, dust motes, lightning lights the room, warm vignette; realistic page sound + candle crackle |
| `1f3c9fb` | Living world 2 (`assets/map3d_life.js`): about 1000 caravans/travellers/riders, 9 bannered armies, about 720 ships (cog, oared galley, Viking longship, navy, pirate) at 1.2× on dense and sparse lanes, river barges, ships and boats at anchor in ports, 120 forest camps (tents, fire, smoke, night lights), herds, gull/crow flocks; close-range sounds follow mute; instanced + distance cut-off; ocean depth-precision fix |
| `1b82235` | Pirdevis voice about 11% faster, pitch preserved (HTMLAudio + `preservesPitch`; applies to cached audio); browser-voice fallback rate 0.82 → 0.90 |
| `6cc7cbd` | Weather and globe (`assets/map3d_wx.js`): regional weather cells each with its own strength — overcast, drizzle, rain, thunderstorm + lightning, hail, tornadic supercell, snow, blizzard, sea storm with big waves and foam, fog banks, sandstorm, heat haze, northern lights; storm tower + anvil clouds, ground cloud shadows; light/fog/colour change when entering a cell; layered rain, distance-delayed thunder, blizzard/sand/hail sounds (CC0/PD, `assets/sfx/wx/CREDITS.md`). Globe: baked cloud map (climate belts, cyclones), shadows on the ground, night lightning, Rayleigh + Mie atmosphere scattering, ocean glint |
| `e2423bc` | Quiz and daily Kehanet: **Kâtip Yarışma** with **601** questions (`assets/katip/quiz.json`, generated by `/workspace/frp-timeline/site-build/quiz_gen.py`, Horaghfus-only ban list), daily **Günün Kehaneti** (`assets/katip/kehanet.json`, 20:00 TSİ day boundary, share, global stats), **Discord OAuth login** (scope `identify`) and leaderboard, spoken reactions (`assets/katip/vo/`), larger window with mode tabs. Worker `daily.js` holds the daily Discord post; it is **off** via `DAILY_ON = "0"` in `wrangler.toml`. Design: `/workspace/frp-timeline/t200_tales/discord_daily_cron_design.md` (box-only) |
| `d34d7f0` | Storm polish: inside strong storm / sea storm / blizzard the view gets clearly darker and gloomier (by intensity and closeness, soft edges; light rain darkens little; lightning more striking in the dark); northern lights now visible; fog banks more distinct (distance fog reduced) |

Live 3D cache key after `d34d7f0`: `M3D_V = 'f167bd23b4'` in `assets/map.js`.

Quiz rebuild (box): `python3 /workspace/frp-timeline/site-build/quiz_gen.py` rewrites `assets/katip/quiz.json` and `assets/katip/kehanet.json` from `data.js`, `tags.js`, map places and riddles. It filters Inoraxium and other campaigns; do not loosen that filter.

---

*Refreshed 11 December 2026 (Europe/Istanbul, UTC+3) after the later feature commits through `d34d7f0`. A future agent can continue from this file.*


## 13. Pirdevis v2 (Dec 2026): Günlük Kehanet, Yarışma, Discord, ses tepkileri — nerede ne çalışır

Hepsi Grok Bot / kutudan bağımsız çalışır:

| Parça | Nerede çalışır | Not |
|---|---|---|
| Site (Sohbet / Günlük / Bilmece / Yarışma sekmeleri, 601 soru `assets/katip/quiz.json`, 69 bilmece, 50+10 ses tepkisi `assets/katip/vo/`) | GitHub Pages (`Vortexz-dev/Ulunavir-Timeline`) | Tamamen statik |
| Worker `katip-pirdeviz` (`/chat`, `/tts`, `/pins`, `/kstat`, `/auth/discord/*`, `/daily/preview`, cron) | Cloudflare hesabı `Ulasoz.dev@gmail.com` (account `4f16990af471575ab66412e74286ff77`), ücretsiz plan | Kaynak: `tools/katip-worker/` (src + wrangler.toml). Dağıtım: `cd tools/katip-worker && npx wrangler deploy` (kendi Cloudflare girişin gerekir) |
| Günlük bilmece Discord gönderisi | Aynı Worker, cron `0 17 * * *` UTC = 20:00 TSİ | `wrangler.toml` içinde `DAILY_ON = "1"` iken gönderir; `DAILY_FROM` tarihinden önce göndermez; KV `daily:posted:<gün>` çift gönderimi engeller |
| Discord girişi (OAuth2 `identify`) | Aynı Worker; redirect `https://katip-pirdeviz.ulunavir.workers.dev/auth/discord/callback` | Discord Developer Portal'daki uygulama (Client ID `1580704106241200363`, `wrangler.toml` içinde) |
| İstatistik / liderlik | Worker + KV (`CACHE`: `ks:*`, `ksu:*`; `PINS`: `du:*`, `lb`) | Anonim toplamlar; günlük 400 oyuncu sınırı (KV ücretsiz yazma limiti için) |

**Cloudflare secret'ları** (değerler repoda YOK; `npx wrangler secret list` yalnızca adları gösterir): `GEMINI_API_KEY`, `DISCORD_WEBHOOK`, `DISCORD_CLIENT_SECRET`. Yeniden kurmak için `npx wrangler secret put <AD>`.

**Gün sınırı:** bilmece günü 20:00 TSİ'de değişir (`dayKey = UTC(now + 7s)`), hem `assets/katip.js` hem `src/daily.js` aynı kuralı kullanır. Günün sırası `assets/katip/kehanet.json` (start + seq).

**Yeniden üretim (kutu gerekir):** `tools/site-build/quiz_gen.py` (quiz.json + kehanet.json) `katip_kb.py` içinden çağrılır; ses tepkileri bir kez Gemini TTS ile üretilip statik mp3 olarak repoya konuldu (`assets/katip/vo/`, çalışma zamanında kota harcamaz).

**Dikkat:** Gemini anahtarı Worker'da kalır; kota/anahtar biterse sohbet ve `/tts` kapanır ama site, bilmece, yarışma, ses tepkileri ve istatistikler çalışmaya devam eder (tarayıcı sesi yedeği devrede).
