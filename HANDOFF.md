# Ulunavir Timeline — Handoff (2026-12-06)

## Kısa özet (Phoenix için)

Bu dosya, **Ulunavir Timeline** sitesinin devir rehberidir. Bundan sonra gelen bir agent (örneğin ChatGPT Codex) işe buradan devam edebilir.

- Canlı site: https://vortexz-dev.github.io/Ulunavir-Timeline/
- Site, 2D/3D haritalar ve Kâtip Pirdevis, Grok Bot kutusuna bağlı değildir. Site **GitHub Pages** üzerinden, sohbet botu ise **Cloudflare Worker** (ücretsiz plan) üzerinden çalışır.
- Yapım ve 3D “bake” betikleri artık bu depoda `tools/` klasöründedir. Büyük kaynak dosyalar, model paketleri ve bilgi tabanı depoda yoktur; tam yedek Google Drive’da **Ulunavir_Backup_2026-12-06** klasöründedir (boyut ve bağlantı bu dosyanın sonuna işlenecektir / gün sonunda yenilenecektir).
- Discord duyuru webhook’u **asla** bu depoya konmaz. Gerekirse Phoenix, duyuru kanalında yeni bir webhook oluşturup onu yalnızca kutudaki özel dosyaya yazar.
- 6 Aralık 2026 tarihinde sitede başka büyük işler de yürüyor (Balahnur paketi, 3D yaşam, hava, Pirdevis, ansiklopedi vb.). Bu rehber gün sonunda o değişikliklerle güncellenecektir.

---

## 1. What this project is

Ulunavir Timeline is a static, single-page chronicle of the **Horaghfus** universe (Phoenix’s FRP campaign). Newest events are at the top; scrolling down goes back in time.

The same site also contains:

- a **2D** interactive world map (tiles, places, caravans, ships, weather-like atmosphere, audio)
- a **3D** explorable map / globe (three.js), baked from Phoenix’s Inkarnate layers
- **Kâtip Pirdevis**, a persona chatbot that answers only from a published knowledge corpus, via a Cloudflare Worker proxy to Gemini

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
assets/app.js       # timeline UI
assets/tags.js      # encyclopedia / tag cards
assets/themes.js    # era colours and particles
assets/style.css, map.css, explore.css, katip.css
assets/img/         # event card + lightbox WebP images; announce-hero.jpg
assets/tagimg/      # tag card images
assets/map/         # 2D tiles, places.json, roads, fog, life data…
assets/map3d/       # baked 3D terrain, models, yerler.json, ext/ (other continents), globe/
assets/map.js       # 2D map; lazily imports map3d.js
assets/map3d.js     # 3D map (three.js); lazily imports map3d_globe.js
assets/map3d_globe.js
assets/map-audio.js, music.js, music/, amb/, sfx/
assets/katip.js     # Pirdevis UI + client-side retrieval
assets/katip/       # kb.json, index.txt, shards in s/, pirdevis.webp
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

The 2D map already has a “living world” (caravans, ships, etc.). Extending that into 3D is a separate task; do not regress the 2D experience.

---

## 6. 3D map bake pipeline

Runtime code is `assets/map3d.js` + `assets/map3d_globe.js` (three.js r169, vendored). Place names and card text that editors should change without a rebake live in `assets/map3d/yerler.json` (do not change place ids). Licences: `assets/map3d/CREDITS.md`.

Bake scripts are in `tools/site-build/map3d/v2/` (original box path: `/workspace/frp-timeline/site-build/map3d/v2/`). They write into `/workspace/Ulunavir-Timeline/assets/map3d/` and use caches under `/workspace/map3d_work/`.

Typical Horaghfus (main continent) rebuild:

1. Edit `edits.json` (volcano, Balahnur ellipse, Valdoran, Strömbah mountain, sun direction, …).
2. `python3 terrain.py` — height (~100 s). Inputs: `/workspace/map3d_src/OnlyHoraghfus_Test/Horaghfus-Main_*`. Cache: `/workspace/map3d_work/v2cache/`.
3. `python3 content.py` — places, roads, forests, buildings, outputs (~4 min).
4. `python3 pack_models.py` — only when models change. Reads KayKit / Kenney / Quaternius packs from `/workspace/map3d_dl/` and `/workspace/map3d_src/Example models/`, plus simplified meshes in `/workspace/map3d_work/simp/`.
5. `python3 ../../stamp_map3d.py` — cache-bust stamp.

Other continents (ext/):

- `python3 world.py` — heights, biomes, buildings for continents under `assets/map3d/ext/`. Cache: `/workspace/map3d_work/wcache/`. Coast/biome hint image: `/workspace/map3d_src2/3D_Map/CompleteMap_Test.png`.
- `world_B1.py` is an older variant; keep it, but `world.py` is the current script.
- `globe.py` / `procmodels.py` support the globe view and procedural models.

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

The Balahnur gothic city pack lives at `/workspace/map3d_src/Balahnur_pack/` (large). Integrating it into the 3D map is a content task, not a publish of this handoff.

---

## 7. Katip Pirdevis

- **Spelling:** **Pirdevis** (not “Pirdeviz”). Older file names and the Worker hostname still say `pirdeviz`; leave those as they are, but all user-visible text and new docs must use Pirdevis.
- **Persona:** an ancient, immortal scribe of Horaghfus; formal, brief, slightly lofty Turkish; addresses the reader as a mortal; never a servant (“efendim”, “emredersiniz”); never invents facts; if it is not in the records, says so; marks inference; no sexual content; may use markdown. At the end of an informative answer he should point to the source (era / event). The full system prompt is in `tools/katip-worker/src/index.js`.
- **How it works:** the browser loads `assets/katip/kb.json`, retrieves the best chunk ids (BM25 + entities), and POSTs only the question, short history, and ids to the Worker. The Worker loads those chunks itself from the published site (so clients cannot inject context), calls Gemini, streams SSE, and caches answers in Cloudflare KV for 24 hours.
- **Pinned facts:** `tools/site-build/katip_facts.md` (always included).
- **Rebuild corpus:** automatically at the end of `build.py`, or `python3 tools/site-build/katip_kb.py`.
- **Deploy Worker:** directory `tools/katip-worker/`. `npx wrangler deploy` after Cloudflare login. `wrangler.toml` already has `account_id`, KV bindings `CACHE` and `PINS`, and `SITE`. If the secret is missing: `npx wrangler secret put GEMINI_API_KEY`. The key was not stored in the project tree; if you must rotate it, Phoenix has to provide a new Gemini key and you put it only in Cloudflare (never in git).
- Map community pins use the same Worker at `/pins`.

Models configured in the Worker (as of this handoff): `gemini-3.5-flash-lite`, fallbacks `gemini-3.1-flash-lite` and `gemini-3.5-flash`. Update here if you change them.

---

## 8. Build and publish

On the Grok Bot box the Pages clone is `/workspace/Ulunavir-Timeline` and `gh` is logged in as **Vortexz-dev**.

```bash
# 1. Rebuild data and assets (only if you changed timeline/images/tags/KB)
python3 /workspace/frp-timeline/site-build/build.py
#    or, from a checkout that has tools/: python3 tools/site-build/build.py
#    (paths inside the script still point at /workspace/... unless you edit them)

# 2. Other people may be pushing the same day — always rebase first. Never force-push main.
cd /workspace/Ulunavir-Timeline
git pull --rebase origin main

# 3. Commit only what you changed, then push main. GitHub Pages updates in a minute or two.
git add -A   # or a narrower path if others are also working
git commit -m "Clear message of what changed"
git push origin main
```

`tools/site-build/publish.sh` is a shorthand that runs `build.py`, `git add -A`, commits and pushes. **Do not use it blindly** on a day when several agents are editing the repo — it stages everything.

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

Archive file names and byte sizes are listed in `00_MANIFEST.txt` inside that folder (filled in after the upload). This section will also be refreshed at the end of 6 December together with other site changes from the same day.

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
| `/workspace/frp-kb` | Knowledge base (do not publish raw off-limits trees) |
| `/workspace/frp-timeline-private` | Webhook only — never copy into git or Drive |

---

*Written 6 December 2026 (Europe/Istanbul, UTC+3) so a future agent can continue after the Grok Bot subscription ends. Refresh this file at the end of the day’s remaining site work.*
