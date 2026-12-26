/* CostofExile: value-over-time snapshots for a character (step 1 of the history chart).
   Every time a character page shows prices, today's point is saved in this browser (one per character, league
   and day; a later view the same day replaces it). Uniques and currency can later be backfilled for days without
   a visit from our API's daily price history (/v1/history); rares can't, so each point remembers how old its
   rare prices were.

   localStorage "cost.hist.<character id>" = { "<league>": [point, ...] }, oldest first, at most 400 per league.
   point = { d: "YYYY-MM-DD" (UTC, same days as the API), t: total div, u: uniques+currency div, r: rares div,
             ra: oldest rare price time (ms) or null, n: priced items, m: unpriced items, g: gear signature,
             k: ["u:<name>|<base>", ...] unique keys, only when the gear signature changed (for backfill) }   */
(() => {
  const PREFIX = "cost.hist.", MAX = 400;
  const day = (ms = Date.now()) => new Date(ms).toISOString().slice(0, 10);
  // short stable hash of what's equipped (slot + name + base + mods): a re-import with new gear changes it
  const sig = (items) => { let h = 2166136261; const s = items.map(it => [it.slot, it.name, it.base, (it.mods || []).join("|")].join("~")).sort().join("\n");
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
  const read = (id) => { try { return JSON.parse(localStorage.getItem(PREFIX + id) || "{}") || {}; } catch { return {}; } };
  const r3 = (x) => Math.round((x || 0) * 1000) / 1000;

  window.CostHistory = {
    day, sig,
    get(id, league) { return (read(id)[league] || []).slice(); },
    /* priced = [{ it, div, src }] from Cost.appraise. Returns the saved point, or null when nothing is priced. */
    record(id, league, priced, now = Date.now()) {
      const have = priced.filter(p => p.div != null);
      if (!id || !league || !have.length) return null;
      const u = have.filter(p => p.src === "ninja").reduce((a, p) => a + p.div, 0);
      const rare = have.filter(p => p.src !== "ninja");
      const ats = rare.map(p => p.it._live?.price?.at).filter(Boolean).map(a => typeof a === "number" ? a : Date.parse(a));
      const g = sig(priced.map(p => p.it));
      const all = read(id), list = all[league] || [];
      const pt = { d: day(now), t: r3(u + rare.reduce((a, p) => a + p.div, 0)), u: r3(u), r: r3(rare.reduce((a, p) => a + p.div, 0)),
        ra: ats.length ? Math.min(...ats) : null, n: have.length, m: priced.length - have.length, g };
      const prevG = [...list].reverse().find(p => p.d !== pt.d)?.g;
      if (g !== prevG || list.at(-1)?.d === pt.d && list.at(-1).k)
        pt.k = [...new Set(priced.filter(p => p.it.rarity === "unique").map(p => `u:${p.it.name}|${p.it.base || ""}`))];
      if (list.at(-1)?.d === pt.d) list[list.length - 1] = pt; else list.push(pt);
      all[league] = list.slice(-MAX);
      try { localStorage.setItem(PREFIX + id, JSON.stringify(all)); } catch { return null; }   // storage full: skip quietly
      return pt;
    },
    forget(id) { try { localStorage.removeItem(PREFIX + id); } catch {} },
  };
})();
