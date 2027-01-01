#!/usr/bin/env python3
"""Writes real rows into market.html and graveyard.html at deploy time.

Both pages draw their tables with a script after loading, so what a search engine first reads is a title and an
empty table. This runs after snapshot.py in the deploy job and fills the table bodies with the current rows; the
page's own script replaces them with the live ones as soon as it runs, so visitors see no difference.

Market: the Softcore league's currency rates and its 150 dearest uniques, from the snapshot just written.
Graveyard: the current Hardcore list from our own API (names there are already public on the page).
Nothing here may fail the deploy: a page whose data is missing is left as it is.
"""
import html, json, os, re, sys, urllib.parse, urllib.request

ROOT = os.environ.get("COST_ROOT", ".")
API = os.environ.get("COST_API", "https://api.costofexile.com")
UA = os.environ.get("COST_UA", "CostofExile/0.1 (+https://costofexile.com)")
E = lambda s: html.escape(str(s if s is not None else ""), quote=True)


def num(n):
    """Like the site: 12.4, 0.31, 0.044; thousands grouped with a thin space."""
    a = abs(n)
    if a >= 1000: return f"{round(n):,}".replace(",", "\u202f")
    if a >= 100: return f"{n:.0f}"
    if a >= 10: return f"{n:.1f}".rstrip("0").rstrip(".")
    if a >= 1: return f"{n:.2f}".rstrip("0").rstrip(".")
    return f"{n:.3f}".rstrip("0").rstrip(".") or "0"


def price(div, rates):
    """A price in the unit a player would quote: div from 1 up, else chaos (or exalted when chaos is missing)."""
    if div >= 1 or not rates: return f"{num(div)} div"
    if rates.get("chaos"): return f"{num(div * rates['chaos'])} c"
    return f"{num(div * rates.get('exalted', 1))} ex"


def fill(page, tbody_id, rows):
    """Put rows into <tbody id=...></tbody>; the page is left alone when the (empty) body is not found."""
    path = os.path.join(ROOT, page)
    text = open(path, encoding="utf-8").read()
    new, n = re.subn(rf'(<tbody id="{tbody_id}">)(</tbody>)', lambda m: m.group(1) + "".join(rows) + m.group(2), text, count=1)
    if n:
        open(path, "w", encoding="utf-8").write(new)
    return bool(n)


def market():
    index = json.load(open(os.path.join(ROOT, "data", "index.json")))
    lg = next((l for l in index["leagues"] if not l.get("hardcore")), index["leagues"][0])
    snap = json.load(open(os.path.join(ROOT, lg["file"])))
    rates = snap.get("rates") or {}
    cur = [f'<tr><td>{E(c["name"])}</td><td class="r">{E(price(c["div"], rates))}</td><td></td><td class="mk-opt"></td></tr>'
           for c in snap.get("currency", []) if (c.get("div") or 0) > 0]
    uni = [f'<tr><td><a class="mk-u" href="item.html?u={urllib.parse.quote(u["name"])}&amp;b={urllib.parse.quote(u["baseType"])}">{E(u["name"])}<small>{E(u["baseType"])}</small></a></td>'
           f'<td class="mk-opt"></td><td></td><td class="r">{E(price(u["primaryValue"], rates))}</td></tr>'
           for u in snap.get("uniques", [])[:150] if (u.get("primaryValue") or 0) > 0]
    ok = fill("market.html", "cur", cur) and fill("market.html", "uni", uni)
    print(f"market: {lg['id']}: {len(cur)} currency rows, {len(uni)} unique rows{'' if ok else ' (table not found, page unchanged)'}")


def graveyard():
    index = json.load(open(os.path.join(ROOT, "data", "index.json")))
    lg = next((l for l in index["leagues"] if l.get("hardcore")), None)
    if not lg:
        return print("graveyard: no Hardcore league")
    src = os.environ.get("COST_GY_FILE")          # tests read a saved answer instead of calling the API
    if src:
        g = json.load(open(src))
    else:
        req = urllib.request.Request(f"{API}/v1/graveyard?league={urllib.parse.quote(lg['id'])}",
                                     headers={"User-Agent": UA, "Origin": "https://costofexile.com"})
        with urllib.request.urlopen(req, timeout=20) as r:
            g = json.load(r)
    rows = []
    for i, e in enumerate((g.get("entries") or [])[:200]):
        v = e.get("value")
        rows.append(f'<tr><td class="c-x"></td><td class="num c-rank">{i + 1}</td><td class="c-ch">{E(e.get("name"))}</td><td class="c-lv">{E(e.get("level"))}</td>'
                    f'<td class="c-asc">{E(e.get("asc") or e.get("cls"))}</td><td class="num c-val">{E(num(v) + " div") if isinstance(v, (int, float)) else ""}</td>'
                    f'<td class="c-kill">{E(e.get("killer"))}</td><td class="c-died">{E(e.get("died"))}</td></tr>')
    ok = fill("graveyard.html", "tb", rows) if rows else False
    print(f"graveyard: {lg['id']}: {len(rows)} rows{'' if ok or not rows else ' (table not found, page unchanged)'}")


if __name__ == "__main__":
    for job in (market, graveyard):
        try:
            job()
        except Exception as err:          # never fail the deploy over this
            print(f"{job.__name__}: skipped ({type(err).__name__}: {err})", file=sys.stderr)
