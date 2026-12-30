#!/usr/bin/env python3
"""Snapshot poe.ninja PoE2 economy data into static JSON for the site.

Runs hourly from GitHub Actions (see .github/workflows/snapshot.yml). The site is
static (GitHub Pages) and poe.ninja sends no CORS headers, so browsers can't call
it directly: we fetch here, once, and every visitor reads the cached JSON.

Budget: 1 + leagues x (1 currency + len(UNIQUE_TYPES)) requests per run, sequential,
1 s apart, with If-None-Match so unchanged data costs poe.ninja a 304.
"""
import json, os, sys, time, urllib.error, urllib.parse, urllib.request
from datetime import datetime, timezone

BASE = "https://poe.ninja/poe2/api/economy"
UA = os.environ.get("COST_UA", "CostofExile/0.1 (+https://costofexile.com; <redacted:owner-email>)")
OUT = os.path.join(os.path.dirname(__file__), "..", "data")
# Current challenge league, softcore + hardcore. Picked from /leagues at run time.
WANT = 2
UNIQUE_TYPES = ["UniqueWeapons", "UniqueArmours", "UniqueAccessories",
                "UniqueJewels", "UniqueFlasks", "UniqueCharms"]
ETAGS = os.path.join(OUT, ".etags-v2.json")  # v2: snapshot also keeps 7-day sparklines (new name = full refetch once)


def get(url, etags):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    if url in etags:
        req.add_header("If-None-Match", etags[url])
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            if r.headers.get("ETag"):
                etags[url] = r.headers["ETag"]
            return json.load(r)
    except urllib.error.HTTPError as e:
        if e.code == 304:
            return None  # unchanged: keep the file we already have
        raise
    finally:
        time.sleep(1)


def slim_unique(line):
    return {k: line.get(k) for k in ("name", "baseType", "category", "primaryValue",
                                     "listingCount", "levelRequired", "icon", "detailsId")} | {
        "trend": (line.get("sparkLine") or {}).get("totalChange"),
        "spark": spark(line.get("sparkLine"))}


def spark(sl):
    """poe.ninja's 7-day history: % change vs 7 days ago, one point per day (oldest first). Gaps are null."""
    data = (sl or {}).get("data") or []
    return [None if v is None else round(v, 1) for v in data] or None


def main():
    os.makedirs(OUT, exist_ok=True)
    etags = json.load(open(ETAGS)) if os.path.exists(ETAGS) else {}
    leagues = get(f"{BASE}/leagues", {})[:WANT]  # first entries = current challenge league (SC, HC)
    index = {"fetched": datetime.now(timezone.utc).isoformat(timespec="seconds"), "leagues": []}
    for lg in leagues:
        lid = lg["id"]
        slug = lid.lower().replace(" ", "-")
        q = urllib.parse.quote(lid)
        path = os.path.join(OUT, f"{slug}.json")
        prev = json.load(open(path)) if os.path.exists(path) else {}
        cur = get(f"{BASE}/exchange/current/overview?league={q}&type=Currency", etags)
        snap = dict(prev)
        snap["league"] = lid
        if cur is not None:
            core = cur["core"]
            names = {i["id"]: i.get("name") for i in cur.get("items", [])}
            snap["primary"] = core["primary"]
            snap["rates"] = core["rates"]  # units of X per 1 primary (divine)
            snap["currency"] = sorted(
                ({"id": l["id"], "name": names.get(l["id"]) or l["id"],
                  "div": l["primaryValue"], "volumeDiv": l.get("volumePrimaryValue"),
                  "trend": (l.get("sparkline") or {}).get("totalChange"),
                  "spark": spark(l.get("sparkline"))}
                 for l in cur["lines"]), key=lambda x: -x["div"])
        uniques = {u["name"] + "|" + u["baseType"]: u for u in prev.get("uniques", [])}
        for t in UNIQUE_TYPES:
            data = get(f"{BASE}/stash/current/item/overview?league={q}&type={t}", etags)
            if data is None:
                continue
            for line in data.get("lines", []):
                s = slim_unique(line)
                uniques[s["name"] + "|" + s["baseType"]] = s
        snap["uniques"] = sorted(uniques.values(), key=lambda u: -(u["primaryValue"] or 0))
        snap["fetched"] = index["fetched"]
        json.dump(snap, open(path, "w"), separators=(",", ":"))
        index["leagues"].append({"id": lid, "file": f"data/{slug}.json",
                                 "hardcore": lid.startswith("HC ")})
        print(f"{lid}: 1 div = {snap['rates']}  uniques={len(snap['uniques'])}")
    json.dump(index, open(os.path.join(OUT, "index.json"), "w"), indent=1)
    json.dump(etags, open(ETAGS, "w"))
    mirror_stats()


def mirror_stats():
    """Copy GGG's public trade stat list to data/stats.json once a day. The CostofExile API reads this copy when
    GGG refuses its datacenter IP. A failure here never fails the snapshot: the previous copy stays."""
    path = os.path.join(OUT, "stats.json")
    if os.path.exists(path) and time.time() - os.path.getmtime(path) < 20 * 3600:
        return
    try:
        req = urllib.request.Request("https://www.pathofexile.com/api/trade2/data/stats",
                                     headers={"User-Agent": UA, "Accept": "application/json"})
        with urllib.request.urlopen(req, timeout=30) as r:
            body = r.read()
        if json.loads(body).get("result"):
            open(path, "wb").write(body)
            print(f"::notice title=stat list::refreshed from GGG ({len(body)} bytes)")
    except Exception as e:
        print(f"::warning title=stat list::not refreshed from GGG: {e!r}")


if __name__ == "__main__":
    sys.exit(main())
