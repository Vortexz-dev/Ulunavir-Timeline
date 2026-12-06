#!/usr/bin/env python3
"""Post a site-update announcement to Discord.
Usage: python3 announce.py "madde 1" "madde 2" ... [--text FILE] [--image] [--commit HASH] [--title "..."] [--dry]
Webhook URL is read from /workspace/frp-timeline-private/discord_webhook.txt (never commit it)."""
import json, sys, urllib.request, datetime, argparse, subprocess
SITE = "https://vortexz-dev.github.io/Ulunavir-Timeline/"
LOGO = SITE + "assets/img/announce-hero.jpg"   # t163: landing hero (title + sigil ring), was assets/map/base.webp
HOOK_FILE = "/workspace/frp-timeline-private/discord_webhook.txt"
REPO = "/workspace/Ulunavir-Timeline"
ap = argparse.ArgumentParser()
ap.add_argument("items", nargs="*")
ap.add_argument("--text", default=None, help="free-form description (markdown) from a file instead of bullet items")
ap.add_argument("--image", action="store_true", help="also show the hero image large in the embed")
ap.add_argument("--footer", default="Site güncellemesi")
ap.add_argument("--title", default="🗺️ Harita 3D — yama notları")
ap.add_argument("--commit", default=None, help="hash; 'auto' = HEAD of repo")
ap.add_argument("--dry", action="store_true")
a = ap.parse_args()
commit = a.commit
if commit == "auto":
    commit = subprocess.check_output(["git", "-C", REPO, "rev-parse", "--short", "HEAD"], text=True).strip()
desc = open(a.text, encoding="utf-8").read().strip() if a.text else (
    ("\n".join("• " + i for i in a.items) + f"\n\n**ŞİMDİ YAYINDA**\n{SITE}") if a.items else ""
)
if not desc: sys.exit("nothing to announce")
footer = "Ulunavir Timeline • " + a.footer + (f" • {commit}" if commit else "")
payload = {
    "username": "Ulunavir Timeline", "avatar_url": LOGO,
    "allowed_mentions": {"parse": []},
    "embeds": [{
        "title": a.title, "url": SITE, "description": desc, "color": 0xE2B45A,
        "thumbnail": {"url": LOGO},
        "footer": {"text": footer, "icon_url": LOGO},
        **({"image": {"url": LOGO}} if a.image else {}),
        "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
    }],
}
emb = payload["embeds"][0]
tot = len(emb["title"]) + len(emb["description"]) + len(emb["footer"]["text"])
lim = {"title<=256": len(emb["title"]) <= 256, "description<=4096": len(emb["description"]) <= 4096, "total<=6000": tot <= 6000}
print("embed sizes: title", len(emb["title"]), "description", len(emb["description"]), "total", tot, "OK" if all(lim.values()) else "TOO LONG " + str(lim), file=sys.stderr)
if not all(lim.values()): sys.exit(1)
if a.dry:
    print(json.dumps(payload, ensure_ascii=False, indent=2)); sys.exit(0)
url = open(HOOK_FILE).read().strip() + "?wait=true"
req = urllib.request.Request(url, data=json.dumps(payload).encode(), method="POST",
      headers={"Content-Type": "application/json", "User-Agent": "UlunavirAnnounce/1.0"})
try:
    with urllib.request.urlopen(req, timeout=20) as r:
        body = json.loads(r.read() or b"{}")
        print("OK", r.status, "message id:", body.get("id"))
except urllib.error.HTTPError as e:
    print("HTTP", e.code, e.read().decode()[:500]); sys.exit(1)
