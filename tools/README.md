# Tools copied into the public repo (2026-12-06)

These are the **build and bake scripts** that used to live only on the Grok Bot box. They contain no secrets. Full source images, model packs, caches, the knowledge base and the Git history of the published site are **not** all in this folder — restore those from the Google Drive backup `Ulunavir_Backup_2026-12-06` or from the box paths below.

Almost every script still hard-codes absolute paths under `/workspace/...`. If you are not on that box, either unpack the backup so those paths exist, or edit the path constants at the top of each script.

## Layout

| Path in this repo | Original box path | What it does |
|---|---|---|
| `tools/site-build/build.py` | `/workspace/frp-timeline/site-build/build.py` | Builds `data.js`, card/lightbox WebP images, cache-busts `index.html`, then runs map places + Katip KB |
| `tools/site-build/merge_v2.py` | same folder | Merges pre-campaign `timeline.json` (§A) with `postgame_v2.json` → `timeline_v2.json` |
| `tools/site-build/publish.sh` | same folder | Runs `build.py`, commits all changes in the GitHub Pages repo, pushes `main` |
| `tools/site-build/announce.py` | same folder | Posts a Discord announcement. Reads the webhook from a **private** file that must never be committed |
| `tools/site-build/katip_kb.py` + `katip_facts.md` | same folder | Rebuilds the Pirdevis corpus under `assets/katip/` |
| `tools/site-build/map_places.py` + `map/` | same folder | 2D map places, roads, sea routes helpers |
| `tools/site-build/map3d/` | `/workspace/frp-timeline/site-build/map3d/` | 3D bake: `terrain.py`, `content.py`, `world.py`, `pack_models.py`, `globe.py`, `procmodels.py`, `edits.json` |
| `tools/katip-worker/` | `/workspace/frp-timeline/katip/worker/` | Cloudflare Worker source (`wrangler.toml`, `src/index.js`, `src/pins.js`) |
| `tools/mapsrc/` | `/workspace/mapsrc/` | Original 2D tile / mask / road scripts (Python only; large rasters stay on the box / in the backup) |

## Not copied (too large, generated, or secret)

- Image plans, generated art, user photos, tag images, story images, character refs
- 3D source maps and model packs (`/workspace/map3d_src`, `map3d_dl`, `map3d_src2`)
- Bake caches (`/workspace/map3d_work`)
- FRP knowledge base (`/workspace/frp-kb`)
- One-off task scripts (`t88_*.py`, `t124/`, shoot scripts, …)
- `/workspace/frp-timeline-private/` (Discord webhook) — **never copy this into the repo**

See `/HANDOFF.md` at the repo root for the full guide.
