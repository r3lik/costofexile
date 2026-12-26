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
    try { const v = JSON.parse(localStorage.getItem(lsKey(league, key))); return v && Date.now() - v.at < TTL ? v : null; } catch { return null; }
  };
  const batches = new Map(); // league|charId -> promise of API answers

  T.live = {
    api: API, helper,
    /* -> array aligned with `items`: {key, url, strict, loose, price|null} or null when the API is unreachable */
    async load(charId, items, league) {
      const id = league + "|" + charId;
      if (!batches.has(id)) batches.set(id, (async () => {
        const want = items.map((it) => ({ base: it.base, rarity: it.rarity, mods: (it.mods || []).slice(0, 20), quality: it.quality || undefined }));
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
        onEvent(m);
        if (m.type === "done" || m.type === "stopped") window.removeEventListener("message", handler);
      };
      T.live._runHandler = handler;
      window.addEventListener("message", handler);
      window.postMessage({ source: "coe-page", type: "price", jobs: jobs.map((j) => ({ key: j.key, league, strict: j.strict, loose: j.loose, widest: j.widest || undefined, force: !!j.force })), divValue }, location.origin);
    },
  };
  const CoeMedian = (a) => { const s = [...a].sort((x, y) => x - y), i = s.length >> 1; return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2; };
  /* What the item sells for. Six or more listings: the cheap end (median of the cheapest half, at most five).
     Fewer: too few to call a cheap end (one quiver search found 5c, 1, 12 and 30 div), so the median of all
     of them, shown with low confidence (score.js FEW). Same rule as our API (app/cache.py). */
  const CoeCheapEnd = (a) => { const s = [...a].filter((x) => x > 0).sort((x, y) => x - y); if (!s.length) return null;
    return s.length < 6 ? CoeMedian(s) : CoeMedian(s.slice(0, Math.min(5, Math.ceil(s.length / 2)))); };
})();
