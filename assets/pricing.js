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

  // an equipped item as the Upgrades endpoints want it. imp/rmods (implicit and rune lines) exist on characters
  // imported since the site started keeping them; without them our API compares explicit mods only.
  const upItem = (item) => ({ base: item.base, rarity: item.rarity, mods: (item.mods || []).slice(0, 20), quality: item.quality || undefined,
    imp: Array.isArray(item.imp) ? item.imp.slice(0, 6) : undefined, rmods: Array.isArray(item.rmods) ? item.rmods.slice(0, 8) : undefined });

  T.live = {
    api: API, helper,
    /* -> array aligned with `items`: {key, url, strict, loose, price|null} or null when the API is unreachable */
    async load(charId, items, league) {
      const id = league + "|" + charId;
      if (!batches.has(id)) batches.set(id, (async () => {
        const want = items.map((it) => ({ base: it.base, rarity: it.rarity, mods: (it.mods || []).slice(0, 20), quality: it.quality || undefined,
          // twink gear: the item's level requirement, else the character's level (it can't wear anything above it)
          req: it.req || it._reqcap || undefined,
          // socketed runes: part of a weapon's physical DPS (never searched as mods)
          rmods: it.rmods && it.rmods.length ? it.rmods.slice(0, 8) : undefined }));
        if (!want.length) return [];
        try {
          const r = await fetch(`${API}/v1/query/batch`, { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ league, items: want }), signal: AbortSignal.timeout(6000) });
          if (!r.ok) throw new Error(r.status);
          return (await r.json()).items;
        } catch (e) { console.warn("pricing API unreachable:", e); return null; }
      })());
      const answers = await batches.get(id);
      if (!answers) return null;
      return answers.map((a) => {
        const m = mine(league, a.key);
        const price = m ? { div: m.prices?.length ? CoeCheapEnd(m.prices) : m.div, listings: m.listings, spread: m.spread, at: m.at, source: "you",
            prices: m.prices || null, searchId: m.searchId || null, mode: m.mode || null }
          : a.cached ? { div: a.cached.div, listings: a.cached.listings, contributors: a.cached.contributors, spread: a.cached.spread, at: a.cached.updated * 1000, source: "shared" } : null;
        return { ...a, price };
      });
    },
    /* Open an item's search on the trade site. With the helper, the search is created with the player's login and
       opened by id (every filter shows). Without it, fall back to the long link. */
    openTrade(live, league, fallbackUrl) {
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
          localStorage.setItem(lsKey(league, m.key), JSON.stringify({ div, listings: m.total, spread, at: Date.now(),
            prices: m.prices.slice(0, 10), searchId: m.searchId || null, mode: m.mode || null }));
          fetch(`${API}/v1/prices`, { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ key: m.key, league, prices: m.prices }) }).catch(() => {});
        }
        if (m.type === "result") T.live.observe(league, jobs[m.index]?.base, m.searchId, m.listings);
        onEvent(m);
        if (m.type === "done" || m.type === "stopped") window.removeEventListener("message", handler);
      };
      T.live._runHandler = handler;
      window.addEventListener("message", handler);
      window.postMessage({ source: "coe-page", type: "price", jobs: jobs.map((j) => ({ key: j.key, league, strict: j.strict, loose: j.loose, widest: j.widest || undefined, force: !!j.force })), divValue }, location.origin);
    },
    /* Market data: the listings a search saw (item + price; the helper already left out everything about the
       seller) go to our API, which learns from them which mods move prices. */
    observe(league, base, grp, listings) {
      if (!base || !grp || !listings?.length) return;
      const clean = listings.map(({ online, ...l }) => l);
      fetch(`${API}/v1/market`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ league, base, grp, listings: clean.slice(0, 20) }) }).catch(() => {});
    },
    /* Upgrades: the trade search for one equipped item and goal (our API builds it). */
    async upQuery(item, league, goal, gain, budgetDiv, keepRes, noUniques) {
      const ex = T.snap.currency.find((c) => c.id === "exalted")?.div;
      const budget_ex = budgetDiv && ex ? budgetDiv / ex : null;
      const r = await fetch(`${API}/v1/upgrades/query`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ league, goal, gain, budget_ex, keep_res: !!keepRes, no_uniques: !!noUniques,
          item: { ...upItem(item),
            // upgrades: gear this character can wear now or within 3 levels (it'll get there in a session)
            req: item._reqcap ? Math.min(100, item._reqcap + 3) : undefined } }), signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(r.status);
      return r.json();
    },
    async upScore(item, goal, listings) {
      const r = await fetch(`${API}/v1/upgrades/score`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ goal, listings: listings.slice(0, 20),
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
  const CoeCheapEnd = (a) => { let s = [...a].filter((x) => x > 0).sort((x, y) => x - y); if (!s.length) return null;
    if (s.length >= 3 && s[0] < 0.4 * s[1]) s = s.slice(1);
    return s[0]; };

})();
