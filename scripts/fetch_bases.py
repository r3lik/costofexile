#!/usr/bin/env python3
"""One-off: base-type art for every released PoE2 equippable base -> ~/poe2-cost/assets/bases/*.webp + bases.json.
Names/art paths from RePoE (poe2 base_items.json); images from poe2db's CDN (game art, same files the game ships)."""
import json, re, time, concurrent.futures as cf, urllib.request
from pathlib import Path
SRC = Path.home() / ".hermes/cache/scratch/poe2_bases.json"
OUT = Path.home() / "poe2-cost/assets/bases"; OUT.mkdir(parents=True, exist_ok=True)
d = json.loads(SRC.read_text())
sel = [v for v in d.values() if v.get("release_state") == "released" and v.get("item_class") not in ("HiddenItem", "FishingRod", "TrapTool")
       and (v.get("domain") == "item" or v.get("item_class") in ("LifeFlask", "ManaFlask", "UtilityFlask", "Jewel"))]
files = {}
for v in sel:
    dds = v["visual_identity"]["dds_file"]
    files.setdefault(dds, re.sub(r"[^A-Za-z0-9]+", "-", dds.split("2DItems/")[-1][:-4]).strip("-").lower() + ".webp")

def get(item):
    dds, fn = item; p = OUT / fn
    if p.exists() and p.stat().st_size > 200: return fn, True
    url = "https://cdn.poe2db.tw/image/" + dds[:-4] + ".webp"
    for a in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "costofexile-icon-fetch/1 (+https://costofexile.com)"})
            data = urllib.request.urlopen(req, timeout=20).read()
            if data[:4] == b"RIFF": p.write_bytes(data); return fn, True
        except Exception:
            time.sleep(1 + a)
    return fn, False

with cf.ThreadPoolExecutor(4) as ex:
    res = list(ex.map(get, files.items()))
ok = {fn for fn, good in res if good}
m = {}
for v in sel:
    fn = files[v["visual_identity"]["dds_file"]]
    if fn in ok: m[v["name"]] = [fn[:-5], v.get("inventory_width", 1), v.get("inventory_height", 1)]
(OUT.parent / "bases.json").write_text(json.dumps(m, separators=(",", ":"), sort_keys=True))
print(len(files), "art files,", len(ok), "ok;", len(m), "base names mapped;",
      round(sum((OUT / f).stat().st_size for f in ok) / 1e6, 1), "MB")
