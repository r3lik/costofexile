/* CostofExile — live rare pricing on the site side.
   1. Ask our API for the exact trade search of every unpriced item, plus any shared price (one batch call).
   2. If the helper extension is installed, hand it the searches; it runs them with the player's
      own trade-site login and streams back prices, which we keep locally and share with the API.
   Nothing here talks to pathofexile.com directly: browsers don't allow that from another site. */
(() => {
  const T = window.Cost;
  const local = ["127.0.0.1", "localhost"].includes(location.hostname);
  const API = window.COST_API || (local ? "http://127.0.0.1:8080" : "https://api.costofexile.com");
  const TTL = 24 * 3600e3;
  const lsKey = (league, key) => `cost.px.${league}.${key}`;

  const helper = { version: document.documentElement.dataset.coeHelper || null };
  window.addEventListener("message", (e) => {
    if (e.source === window && e.data?.source === "coe-helper" && e.data.type === "hello") {
      const was = helper.version; helper.version = e.data.version;
      if (!was) T.emit?.();
    }
  });
  window.postMessage({ source: "coe-page", type: "hello" }, location.origin);

  const mine = (league, key) => {
    try { const v = JSON.parse(localStorage.getItem(lsKey(league, key)));
      // stored asking prices are re-read with today's rule, so a rule change applies without searching again
      if (v && v.prices?.length) v.div = CoeCheapEnd(v.prices) ?? v.div;
      return v && Date.now() - v.at < TTL ? v : null; } catch { return null; }
  };
  const batches = new Map(); // league|charId -> promise of API answers
  const CEIL_FROM = 0.5;     // divines: from this price an item also gets the "as good as yours" search (helper 1.0.3+)
  const WALL = 1.5;          // listings within 1.5x of the cheapest real one stand "at the same price" (as in app/cache.py)
  const wallOf = (prices) => { const low = CoeCheapEnd(prices || []); return low == null ? 0 : prices.filter((p) => p >= low && p <= low * WALL).length; };
  /* How close the cheapest comparables are to the item itself, on the two things nearly every piece of gear is
     bought for: life and total resistance. 1 = they have at least as much; 0.5 = half. null = the item has neither.
     Runes aren't counted (a buyer sockets their own). */
  const plainMod = (s) => String(s?.description ?? s).replace(/\[[^\]|]*\|([^\]]*)\]/g, "$1").replace(/\[([^\]|]*)\]/g, "$1").replace(/^(Fractured|Desecrated): /, "");
  const lifeRes = (lines) => { let life = 0, res = 0;
    for (const raw of lines || []) { const s = plainMod(raw); let m;
      if ((m = s.match(/^\+?(\d+) to maximum Life$/))) life += +m[1];
      else if ((m = s.match(/^\+?(\d+)% to (all Elemental|\w+(?: and \w+)?) Resistances?$/))) res += +m[1] * (m[2] === "all Elemental" ? 3 : m[2].includes(" and ") ? 2 : 1); }
    return { life, res }; };
  const closeness = (mods, listings) => { const own = lifeRes(mods), keys = ["life", "res"].filter((k) => own[k] > 0);
    const near = (listings || []).filter((l) => l && l.div > 0).slice(0, 3);
    if (!keys.length || !near.length) return null;
    const each = near.map((l) => { const t = lifeRes(["e", "f", "d", "i", "c"].flatMap((k) => l.mods?.[k] || []));
      return keys.reduce((a, k) => a + Math.min(1, t[k] / own[k]), 0) / keys.length; });
    return Math.round(each.reduce((a, b) => a + b, 0) / each.length * 100) / 100; };

  // an equipped item as the Upgrades endpoints want it. imp/rmods (implicit and rune lines) exist on characters
  // imported since the site started keeping them; without them our API compares explicit mods only.
  const ownSeen = new Map(), ownKey = (it) => [it.base, it.quality || 0, ...(it.mods || []), "|", ...(it.rmods || [])].join("\n");
  const upItem = (item) => ({ base: item.base, rarity: item.rarity, mods: (item.mods || []).slice(0, 20), quality: item.quality || undefined,
    imp: Array.isArray(item.imp) ? item.imp.slice(0, 6) : undefined, rmods: Array.isArray(item.rmods) ? item.rmods.slice(0, 8) : undefined });

  // Did a trial rule decide this result? The tighter search; or the wider search when the main one had matched 3
  // or more (the live site widens only under 3). `tried` comes from helper 1.0.5+.
  // With the "widen" trial on (the job carries widen_below), the wider search itself differs from the live site's,
  // so any result that isn't the main search's is the trial's.
  const byTrial = (m, job) => m.mode === "tight" || m.mode === "mid" || (job?.widen_below ? m.mode !== "strict" : m.mode === "loose" && (m.tried?.strict ?? 0) >= 3);

  // A share link carries the rare prices its owner saw, each found by a search for that exact item. They are what
  // the link shows: our shared cache is only "an item like this", may be older, and on the testing sites comes
  // from a different search, so mixing the two gave a total nobody had seen (3.9 div shared, 11.6 div shown).
  // Only the visitor's own search (source "you") replaces a shared price.
  const sharedWins = (cur, px) => !!px && !(cur && cur.source === "you");

  T.live = {
    sharedWins,
    api: API, helper,
    /* -> array aligned with `items`: {key, url, strict, loose, price|null} or null when the API is unreachable */
    async load(charId, items, league) {
      const id = league + "|" + charId;
      if (!batches.has(id)) batches.set(id, (async () => {
        const want = items.map((it) => ({ base: it.base, rarity: it.rarity, mods: (it.mods || []).slice(0, 20), quality: it.quality || undefined,
          // twink gear: the item's level requirement, else the character's level (it can't wear anything above it)
          req: it.req || it._reqcap || undefined,
          // socketed runes: part of a weapon's physical DPS (never searched as mods)
          rmods: it.rmods && it.rmods.length ? it.rmods.slice(0, 8) : undefined,
          // the item's implicits (a corruption's enchantment is not one): an endgame item is compared with items
          // that share them, and a belt with belts that have as many charm slots. clvl = the wearer's level,
          // which decides "endgame" when the item's own requirement is low or unknown.
          imp: ((l) => (l.length ? l : undefined))((it.imp || []).filter((m) => !(it.ench || []).includes(m)).slice(0, 6)),
          clvl: it._reqcap || undefined }));
        if (!want.length) return [];
        try {
          const r = await fetch(`${API}/v1/query/batch`, { method: "POST", headers: { "Content-Type": "application/json" },
            // class and ascendancy go along (no name, no level) so mod suggestions can say what players like this one wear: privacy.html
            body: JSON.stringify({ league, items: want, ...(() => { try { const c = window.CostPoB?.load?.(charId); return c ? { cls: c.cls || undefined, asc: c.asc && c.asc !== "—" ? c.asc : undefined } : {}; } catch { return {}; } })() }), signal: AbortSignal.timeout(6000) });
          if (!r.ok) throw new Error(r.status);
          return (await r.json()).items;
        } catch (e) { console.warn("pricing API unreachable:", e); return null; }
      })());
      const answers = await batches.get(id);
      if (!answers) return null;
      FAIR = answers.some((a) => a && a.agree) ? "agree" : answers.some((a) => a && a.fair);
      return answers.map((a) => {
        const m = mine(league, a.key);
        // the evidence behind the price, for the confidence rating: total = listings the search matched, wall =
        // how many stand at about the cheapest price, close = how like the item the cheapest ones are, ceil = the
        // cheapest item at least as good, left = similar listings that recently left the market
        const price = m ? { div: m.prices?.length ? CoeCheapEnd(m.prices) : m.div, listings: m.listings, total: m.listings, spread: m.spread, at: m.at, source: "you",
            prices: m.prices || null, searchId: m.searchId || null, mode: m.mode || null,
            wall: m.prices?.length ? wallOf(m.prices) : null, seen: m.prices?.length ?? null, close: m.close ?? null, ceil: m.ceil || null }
          : a.cached ? { div: a.cached.div, listings: a.cached.listings, total: a.cached.total ?? null, contributors: a.cached.contributors, spread: a.cached.spread, at: a.cached.updated * 1000, source: "shared",
            mode: a.cached.mode || null, wall: a.cached.wall ?? null, seen: a.cached.seen ?? null, close: null, ceil: a.cached.ceil ? { div: a.cached.ceil.div, total: a.cached.ceil.total } : null } : null;
        if (price) price.left = a.left || null;
        return { ...a, price };
      });
    },
    /* Each item's own armour / evasion / energy shield, for items that get no search (uniques). Fills it._own.
       Asked once per item per page; quietly does nothing when the service is unreachable. */
    async own(items) {
      const need = items.filter((it) => it.base && !ownSeen.has(ownKey(it)));
      if (need.length) try {
        const r = await fetch(`${API}/v1/own`, { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items: need.slice(0, 30).map(upItem) }), signal: AbortSignal.timeout(6000) });
        if (r.ok) (await r.json()).own.forEach((o, i) => ownSeen.set(ownKey(need[i]), o));
      } catch (e) { console.warn("pricing API unreachable:", e); }
      items.forEach((it) => { const o = ownSeen.get(ownKey(it)); if (o) it._own = o; });
    },
    /* Open an item's search on the trade site. With the helper, the search is created with the player's login and
       opened by id (every filter shows). Without it, fall back to the long link. */
    /* The search the item's price came from (the tighter, middle or wider one when that decided it), else the main
       one: a link that opened the main search showed 1 c rings next to a price taken from three tight matches. */
    pricedBy(live) { const q = live && { tight: live.tight, mid: live.mid, loose: live.loose, widest: live.widest }[live.price?.mode]; return q || live?.strict; },
    // ...and its plain link, for browsers without the helper
    pricedUrl(live, league) { const q = T.live.pricedBy(live);
      return q && q !== live.strict ? `https://www.pathofexile.com/trade2/search/poe2/${encodeURIComponent(league)}?q=${encodeURIComponent(JSON.stringify(q))}` : live?.url; },
    openTrade(live, league, fallbackUrl) {
      if (live?.strict && live.price) { fallbackUrl = T.live.pricedUrl(live, league) || fallbackUrl; live = { ...live, strict: T.live.pricedBy(live) }; }
      if (!helper.version || !live?.strict) return void open(fallbackUrl, "_blank", "noopener");
      const h = (e) => { if (e.source !== window || e.data?.source !== "coe-helper") return;
        if (e.data.type === "opened" || e.data.type === "open-failed") { window.removeEventListener("message", h); if (e.data.type === "open-failed") open(fallbackUrl, "_blank", "noopener"); } };
      window.addEventListener("message", h);
      window.postMessage({ source: "coe-page", type: "open", job: { key: live.key, league, strict: live.strict } }, location.origin);
    },
    /* Run searches through the helper. onEvent gets {type: progress|result|stopped|done, index, ...}. */
    run(jobs, league, onEvent) {
      const divValue = Object.fromEntries(T.snap.currency.map((c) => [c.id, c.div]));
      // one listener per page: a run abandoned after a stall left its listener behind, so a retry logged every
      // event twice, posted each price twice and mapped results onto the old run's item list
      if (T.live._runHandler) window.removeEventListener("message", T.live._runHandler);
      const handler = async (e) => {
        if (e.source !== window || e.data?.source !== "coe-helper" || e.data.type === "hello") return;
        const m = e.data;
        (window.__coeEvents = window.__coeEvents || []).push({ t: Date.now(), type: m.type, index: m.index, total: m.total, mode: m.mode, n: m.prices?.length, code: m.code, message: m.message, seconds: m.seconds });
        if (m.type === "result" && m.prices?.length) {
          const div = CoeCheapEnd(m.prices), spread = m.prices.length > 2 ? (m.prices[m.prices.length - 1] - m.prices[0]) / div : null;
          // keep the evidence: the asking prices seen and the exact search, so the item page can show why
          const job = jobs[m.index] || {};
          // helper 1.0.3+: the "as good as yours" search ran (ceil.prices may be empty: nothing that good is listed)
          const ceil = m.ceil ? { div: CoeCheapEnd(m.ceil.prices || []), total: m.ceil.total || 0, searchId: m.ceil.searchId || null } : null;
          localStorage.setItem(lsKey(league, m.key), JSON.stringify({ div, listings: m.total, spread, at: Date.now(),
            prices: m.prices.slice(0, 10), searchId: m.searchId || null, mode: m.mode || null, tried: m.tried || null,
            close: closeness(job.mods, m.listings), ceil }));
          // A price the plain main search decided is the same on every site: it is shared under the item's key.
          // One a trial rule decided (the tighter search, or the wider one where the live site wouldn't widen)
          // goes under key_trial, which only the testing sites read.
          const trial = byTrial(m, job);
          fetch(`${API}/v1/prices`, { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ key: trial && job.key_trial ? job.key_trial : m.key, league, prices: m.prices, total: m.total ?? undefined,
              ceil: m.ceil ? (m.ceil.prices || []) : undefined, ctotal: m.ceil ? m.ceil.total || 0 : undefined,
              mode: ["strict", "tight", "mid", "loose", "widest"].includes(m.mode) ? m.mode : undefined, first: m.tried?.strict ?? undefined, trial: trial || undefined,
              cat: /^[a-z]+(\.[a-z0-9]+)?$/.test(job.category || "") ? job.category : undefined }) }).catch(() => {});
        }
        if (m.type === "result") T.live.observe(league, jobs[m.index]?.base, m.searchId, m.listings, m.key, m.mode);
        onEvent(m);
        if (m.type === "done" || m.type === "stopped") window.removeEventListener("message", handler);
      };
      T.live._runHandler = handler;
      window.addEventListener("message", handler);
      window.postMessage({ source: "coe-page", type: "price", jobs: jobs.map((j) => ({ key: j.key, league, strict: j.strict, loose: j.loose, widest: j.widest || undefined, force: !!j.force,
        ceil: j.ceil || undefined, ceilFrom: j.ceil ? CEIL_FROM : undefined,
        // a trial on the testing sites: a tighter search for deep markets, and the listing count from which to use it (helper 1.0.4+)
        tight: j.tight || undefined, tightFrom: j.tight ? j.tight_from || undefined : undefined,
        // helper 1.0.6+: the search between the main and the tighter one, for when the tighter one finds only a handful
        mid: j.tight && j.mid ? j.mid : undefined, midBelow: j.tight && j.mid ? j.mid_below || undefined : undefined,
        // helper 1.0.5+: when to also try the wider search (our API sends these on the testing sites; without them the helper's own defaults apply)
        widenBelow: j.widen_below || undefined, widenMax: j.widen_max || undefined })), divValue }, location.origin);
    },
    /* Market data: the listings a search saw (item + price; the helper already left out everything about the
       seller) go to our API, which learns from them which mods move prices. */
    observe(league, base, grp, listings, key, mode) {
      // what became of each report shows in the run's Details: this feed once went quiet without anyone noticing
      const say = (line) => window.dispatchEvent(new CustomEvent("coe-market", { detail: line }));
      if (!base || !grp || !listings?.length) return void say(`market data not sent: no ${!base ? "base" : !grp ? "search id" : "listings"}`);
      const clean = listings.map(({ online, ...l }) => l);
      // key + mode: pricing searches only (cheapest first). Our API notices which of an item's cheapest
      // comparables are gone the next time the same search runs: sold, taken down or re-priced.
      fetch(`${API}/v1/market`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ league, base, grp, listings: clean.slice(0, 30), key: key || undefined, mode: key ? mode || "strict" : undefined }) })
        .then(async (r) => say(r.ok ? `market data: ${clean.length} listings sent, ${(await r.json()).stored ?? 0} kept` : `market data refused (${r.status})`))
        .catch((e) => say(`market data not sent: ${String(e.message || e).slice(0, 80)}`));
    },
    /* Upgrades: the trade search for one equipped item and goal (our API builds it). */
    /* Upgrades: mod types players like this one wear in each item's slot and the item lacks -> [[{mod, n, of, share, group, who}]] */
    async upSuggest(league, cls, asc, weapon, items) {
      const r = await fetch(`${API}/v1/upgrades/suggest`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ league, cls: cls || undefined, asc: asc && asc !== "—" ? asc : undefined, weapon: weapon || undefined,
          items: items.slice(0, 30).map((it) => ({ base: it.base, mods: (it.mods || []).slice(0, 20) })) }), signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(r.status);
      return (await r.json()).items || [];
    },
    async upQuery(item, league, goal, gain, budgetDiv, keepRes, noUniques, ahead = 5, keepImp = [], want = []) {
      const ex = T.snap.currency.find((c) => c.id === "exalted")?.div;
      const budget_ex = budgetDiv && ex ? budgetDiv / ex : null;
      const r = await fetch(`${API}/v1/upgrades/query`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ league, goal, gain, budget_ex, keep_res: !!keepRes, no_uniques: !!noUniques, keep_imp: keepImp && keepImp.length ? keepImp : undefined, want: want && want.length ? want : undefined,
          item: { ...upItem(item),
            // upgrades: gear this character can wear now, or within `ahead` levels (5: it'll get there in a session)
            req: item._reqcap ? Math.min(100, item._reqcap + ahead) : undefined } }), signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(r.status);
      return r.json();
    },
    /* The tier of each mod on these items, where our API has learned it -> [[{t, m, l} | null]] aligned with items */
    async tiers(items) {
      const r = await fetch(`${API}/v1/tiers`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: items.slice(0, 40).map((it) => ({ base: it.base, mods: (it.mods || []).slice(0, 20) })) }), signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(r.status);
      return (await r.json()).tiers || [];
    },
    /* Upgrades: which of these implicit lines the trade site can search for -> [bool] */
    async upImps(lines) {
      const r = await fetch(`${API}/v1/upgrades/implicits`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lines: lines.slice(0, 60) }), signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(r.status);
      return (await r.json()).ok || [];
    },
    async upScore(item, goal, listings) {
      const r = await fetch(`${API}/v1/upgrades/score`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ goal, listings: listings.slice(0, 30),
          item: upItem(item) }), signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(r.status);
      return (await r.json()).scores;
    },
    /* Run upgrade searches through the helper (1.0+). jobs: [{key, base, query}]. onEvent gets the helper's
       messages with the "up-" taken off: progress | result {listings, total, searchId} | waiting | log | stopped | done. */
    upgrade(jobs, league, onEvent) {
      const divValue = Object.fromEntries(T.snap.currency.map((c) => [c.id, c.div]));
      const handler = (e) => {
        if (e.source !== window || e.data?.source !== "coe-helper") return;
        const m = e.data;
        if (m.type === "disconnected" || (m.type === "stopped" && m.code === "user")) { window.removeEventListener("message", handler); return onEvent({ ...m, type: "stopped" }); }
        if (!String(m.type).startsWith("up-")) return;
        const ev = { ...m, type: m.type.slice(3) };
        if (ev.type === "result") T.live.observe(league, jobs[ev.index]?.base, ev.searchId, ev.listings);
        onEvent(ev);
        if (ev.type === "done" || ev.type === "stopped") window.removeEventListener("message", handler);
      };
      window.addEventListener("message", handler);
      window.postMessage({ source: "coe-page", type: "upgrade", jobs: jobs.map((j) => ({ key: j.key, league, query: j.query })), divValue }, location.origin);
    },
  };
  const CoeMedian = (a) => { const s = [...a].sort((x, y) => x - y), i = s.length >> 1; return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2; };
  /* What the item sells for: the cheapest real listing (what a buyer pays, what a seller has to beat). One
     suspiciously cheap listing (under 40% of the next, with 3+ listings) is skipped as bait or already sold; the
     helper drops bait among 6+ listings. Fewer than 6 still shows with low confidence (score.js FEW).
     Same rule as our API (app/cache.py). */
  // The price from a set of asking prices. Proven rule: the cheapest, skipping one bait listing under 40% of the
  // next. Trial rule "fair" (our API says when it applies: the testing sites): the cheapest when it sits within
  // the market (half the median or more), otherwise the median. Same as cheap_end in the API's cache.py.
  let FAIR = false;
  function CoeCheapEnd(a, fair = FAIR) { let s = [...a].filter((x) => x > 0).sort((x, y) => x - y); if (!s.length) return null;
    if (fair) { const m = s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; if (s.length < 3 || s[0] >= 0.5 * m || s[1] <= 1.5 * s[0]) return s[0];   // two that agree are a market
      // trial "agree" (testing sites): past a lone lowball, the first price a second listing agrees with, never above the median
      if (fair === "agree") { for (let i = 1; i < s.length - 1; i++) if (s[i + 1] <= 1.5 * s[i]) return Math.min(s[i], m);
        // a handful of asks that don't agree is not a market (3, 15 and 30 div were priced 15): the cheapest stands,
        // unless it is under a tenth of the next. Same rule as our API (app/cache.py).
        if (s.length < 5) return s[0] < 0.1 * s[1] ? s[1] : s[0]; }
      return m; }
    if (s.length >= 3 && s[0] < 0.4 * s[1]) s = s.slice(1);
    return s[0]; }
  // The order a character's rares are searched in. The trade site allows only so many searches a minute, so a
  // full character pauses for a minute or two part-way: what carries the value goes first, and flasks and charms
  // (a few chaos between them) go last. `div` = the price an item has now, when it has one.
  const RANK = ["weapon", "offhand", "amulet", "ring", "body", "helmet", "gloves", "boots", "belt", "jewel"];
  const rankOf = (slot) => { const s = String(slot || ""); if (/^(flask|charm)/.test(s)) return 99; const i = RANK.findIndex((r) => s.startsWith(r)); return i < 0 ? 50 : i; };
  const runOrder = (list) => list.map((x, n) => ({ x, n, r: rankOf(x.slot) })).sort((a, b) =>
    (a.r === 99) - (b.r === 99) || (b.x.div ?? -1) - (a.x.div ?? -1) || a.r - b.r || a.n - b.n).map((o) => o.x);
  T.live.runOrder = runOrder;
  T.live._test = { CoeCheapEnd, wallOf, closeness, lifeRes, byTrial, sharedWins, runOrder };   // for test/pricing.test.js

})();
