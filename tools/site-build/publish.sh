#!/usr/bin/env bash
# Rebuild data.js/images (picks up image_plan.json + gen2/ + gen/) and push to GitHub Pages.
# Do NOT run this until the parent agent says to publish.
set -euo pipefail
python3 /workspace/frp-timeline/site-build/build.py   # also regenerates assets/katip (Katip Pirdeviz corpus)
cd /workspace/Ulunavir-Timeline
git add -A
git diff --cached --quiet && { echo "no changes"; exit 0; }
git commit -qm "${1:-Update timeline art/data}"
git push -q origin main
echo "pushed: https://vortexz-dev.github.io/Ulunavir-Timeline/"
