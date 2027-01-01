# Cost: PoE2 character gear prices

Static site on GitHub Pages. Prices every item a Path of Exile 2 character wears, in
Exalted, Chaos or Divine Orbs, for the current challenge league (Conquerors of Wraeclast,
softcore and hardcore). Not affiliated with or endorsed by Grinding Gear Games.

## Data sources (checked 2026-12-23)

| Source | What it gives | Can we use it? |
|---|---|---|
| poe.ninja economy API (`/poe2/api/economy/...`) | leagues, currency exchange rates (div/ex/chaos), unique prices with listing counts and 7-day trend | Yes. Documented and allowed. No CORS, so we snapshot it server-side. Refreshes about hourly; responses cached 10 min |
| poe.ninja builds/profiles API | characters, gear | **No.** Closed to third-party apps (their docs) |
| GGG official API (`api.pathofexile.com`) | `GET /character/poe2/<name>`: gear, inventory, passives over OAuth | Yes once approved, but GGG is "currently unable to process new applications". Apply now and wait |
| GGG public stash stream | every public listing | PoE1 only |
| GGG trade site (`/api/trade2/search`, `/fetch`) | live listings, used to price rares by comparison | Not in the official API docs (grey area; GGG ToS 7i forbids reverse-engineering undocumented endpoints). No CORS. Many tools use it, rate-limited. Phase 2, opt-in, behind a proxy |
| Path of Building code | the full item list of a build | Yes. Decoded in the browser (base64url + zlib -> XML). Main import path until OAuth |
| In-game Ctrl+C item text | one item | Yes. The user pastes it |

## Refresh rates (to stay under rate limits)

- poe.ninja: **hourly** cron at :17 from GitHub Actions, sequential requests 1 s apart, ETag/304.
  That's 15 requests/hour (1 leagues + 2 leagues x 7 categories). Visitors never call poe.ninja.
- GGG trade static data (stats, leagues): **daily** (their cache headers say 4 h).
- Trade search (phase 2): **only when a user clicks**, never on a schedule. A single global queue
  that reads `X-Rate-Limit-*` / `Retry-After` and stays at half the limit or less. Each price check
  is cached for 1 h, keyed by a hash of the item's mods.

## Pricing

- Currency: poe.ninja exchange `core.rates` (X per 1 Divine).
- Uniques: poe.ninja stash overview (`primaryValue` in Divine), matched on name + base; confidence
  comes from the listing count. Outliers like Temporalis at 2,190 div are flagged, not trusted.
- Rares (phase 2): search the item's strongest mods at about 80% of its rolls, take the median of
  the cheapest instant-buyout matches, drop price-fixers.
- Units: Auto = Exalted under 1 Chaos, Chaos under 1 Divine, otherwise Divine. Manual override.
- Confidence (`assets/score.js`): 0-100 per price with reasons, shown as 1-4 bars (red/yellow/green).
  Uniques: listings (log scale), 7-day trend (>25% moving, >100% unstable), outlier check (>10x the
  next well-listed unique in its slot on <100 listings, unless another variant agrees). Rares: number
  of comparables, their spread, share of key mods matched; capped at 70. Logged paid price = 100.
  The character total shows a "likely between" range built from each item's confidence.
- Paid price: logged by the user, stored with the Divine rate of that day.
- Crafting: no API records it. We show a lower bound from visible marks (fractured, corrupted,
  desecrated, augment sockets) priced at current currency rates.

## Phases

1. Static MVP: snapshot Action, market page, PoB import, unique pricing, purchases log (localStorage).
2. Trade comps worker (Cloudflare Worker or the existing k3s node) for rare pricing.
3. GGG OAuth character import once GGG approves the app; this needs a backend (confidential client).
4. Price history (keep hourly snapshots), more leagues, Standard.

## Layout

`index.html` Import · `character.html` Character · `item.html` Item ·
`market.html` Market · `ledger.html` Purchases · `scripts/snapshot.py` + `.github/workflows/snapshot.yml`.
Local preview: `python3 scripts/snapshot.py && python3 -m http.server`.

## Contributing

All contributions are welcome: bug reports, wrong prices, ideas and pull requests.

- Open an [issue](https://github.com/r3lik/costofexile/issues) first for anything larger than a small fix, so the approach can be agreed before you write it.
- Keep a pull request to one change, describe what it does and why, and add or update a test for it.
- Run `npm install` once, then `npm run check` (unit and browser tests) before opening the pull request. The same tests run on every push.
- Be kind and constructive in issues and reviews.

New to open source? GitHub's [How to Contribute to Open Source](https://opensource.guide/how-to-contribute/) covers the usual etiquette.

The pricing service and the browser extension live in their own repositories: [costofexile-api](https://github.com/r3lik/costofexile-api) and [costofexile-helper](https://github.com/r3lik/costofexile-helper).

## Licence

[MIT](LICENSE) for the code in this repository. It does not cover Path of Exile item names, art and game data, which belong to Grinding Gear Games, or price data from poe.ninja. CostofExile is a fan-made tool, not affiliated with or endorsed by Grinding Gear Games.
