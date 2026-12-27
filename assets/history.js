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

    /* Fill days without a visit: uniques from the API's daily prices (/v1/history), rares carried forward from
       the last visit. Uses the unique keys of the gear worn at that time (the latest point with keys). */
    fill(points, hist) {
      if (!points.length) return [];
      const first = points[0].d, byDay = new Map(points.map(p => [p.d, p])), out = [];
      const days = [...new Set([...points.map(p => p.d), ...((hist && hist.days) || []).filter(d => d >= first)])].sort();
      let last = null, keys = points[0].k || [];
      for (const d of days) {
        const p = byDay.get(d);
        if (p) { if (p.k) keys = p.k; last = p; out.push({ ...p, seen: true }); continue; }
        if (!last || !hist) continue;
        const vals = keys.map(k => hist.series?.[k]?.[d]);
        if (!keys.length || vals.some(v => v == null)) continue;           // a missing price would understate the day
        const u = vals.reduce((a, v) => a + v, 0);
        out.push({ d, u: r3(u), r: last.r, t: r3(u + last.r), ra: last.ra, g: last.g, seen: false });
      }
      return out;
    },

    /* SVG chart: uniques (gold) under rares (steel, hatched when their prices are over 3 days old), total line,
       gear-change markers, hover/tap readout. T = Cost (for units and formatting). */
    /* One line for a recorded change (CostPoB.changes): "Lv 48 → 62 · Pathfinder · 5 items changed". */
    changeText(c, short) {
      const out = [];
      if (c.lv && c.lv[0] !== c.lv[1] && c.lv[1]) out.push(c.lv[0] ? `${short ? "Lv" : "level"} ${c.lv[0]} → ${c.lv[1]}` : `${short ? "Lv" : "level"} ${c.lv[1]}`);
      if (c.asc && c.asc[1]) out.push(short ? c.asc[1] : `ascended to ${c.asc[1]}`);
      if (c.items) out.push(`${c.items} item${c.items === 1 ? "" : "s"}${short ? "" : " changed"}`);
      return out.join(" · ") || "updated";
    },

    chart(el, pts, T, { onPoint, changes = [], league } = {}) {
      const byDay = {}; for (const c of changes) byDay[c.d] = c;      // the day's last update labels its marker
      // An update is a step, not a slope: there is one point a day, so the value the old gear had just before the
      // day's first update (change.was) is drawn first, then the line goes straight up or down to the new gear's.
      const pre = {}; for (const c of changes) if (c.was?.[league] != null && !(c.d in pre)) pre[c.d] = c.was[league];
      const top = (p) => pre[p.d] != null ? pre[p.d] : p.t;   // where the day's line arrives
      const W = Math.max(320, Math.round(el.clientWidth || 800)), H = W < 560 ? 220 : 260, L = 54, R = 14, Tp = 16, B = 28;
      const unit = T.pickUnit(Math.max(...pts.map(p => p.t))), cv = v => T.toUnits(v)[unit];
      const lab = { ex: "ex", chaos: "c", div: "div" }[unit];
      const t0 = Date.parse(pts[0].d), t1 = Math.max(Date.parse(pts.at(-1).d), t0 + 6 * 864e5);
      const max = Math.max(...pts.map(p => cv(Math.max(p.t, pre[p.d] || 0)))) * 1.12 || 1;
      const step = [1, 2, 2.5, 5, 10].map(s => s * 10 ** Math.floor(Math.log10(max / 4))).find(s => max / s <= 5) || max / 4;
      const X = d => L + (W - L - R) * (Date.parse(d) - t0) / (t1 - t0), Y = v => Tp + (H - Tp - B) * (1 - cv(v) / max);
      const ageD = p => p.ra ? (Date.parse(p.d) + 864e5 - p.ra) / 864e5 : 0;
      let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Gear value over time"><defs><pattern id="hh" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#7f8ea833"/><rect width="2.2" height="6" fill="#7f8ea8"/></pattern></defs>`;
      for (let v = 0; v <= max; v += step) { const y = Tp + (H - Tp - B) * (1 - v / max);
        s += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="currentColor" stroke-opacity=".1"/><text x="${L - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="currentColor" fill-opacity=".5">${v ? T.fmtN(v) + " " + lab : "0"}</text>`; }
      const ticks = Math.min(W < 560 ? 3 : 6, Math.max(2, Math.round((t1 - t0) / 864e5)));
      for (let i = 0; i <= ticks; i++) { const t = t0 + (t1 - t0) * i / ticks, d = new Date(t);
        s += `<text x="${L + (W - L - R) * i / ticks}" y="${H - 8}" text-anchor="${i ? i === ticks ? "end" : "middle" : "start"}" font-size="11" fill="currentColor" fill-opacity=".5">${d.toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" })}</text>`; }
      if (pts.length > 1) {
        // the areas follow the stepped line: up to an update the old gear's split (uniques / rares) is carried along
        for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], stale = ageD(b) > 3;
          const bt = top(b), bu = pre[b.d] != null ? bt * (a.t ? a.u / a.t : 0) : b.u;
          s += `<path d="M${X(a.d)},${Y(0)} L${X(a.d)},${Y(a.u)} L${X(b.d)},${Y(bu)} L${X(b.d)},${Y(0)}Z" fill="#c9a85a" opacity=".8"/>`;
          s += `<path d="M${X(a.d)},${Y(a.u)} L${X(b.d)},${Y(bu)} L${X(b.d)},${Y(bt)} L${X(a.d)},${Y(a.t)}Z" fill="${stale ? "url(#hh)" : "#7f8ea8"}" opacity="${stale ? 1 : .85}"/>`; }
        s += `<path d="${pts.map((p, i) => `${i ? "L" : "M"}${X(p.d)},${Y(i ? top(p) : p.t)} L${X(p.d)},${Y(p.t)}`).join(" ")}" fill="none" stroke="currentColor" stroke-width="2"/>`;
        pts.forEach((p, i) => { if (i && pre[p.d] != null && Math.abs(Y(top(p)) - Y(p.t)) > 6)
          s += `<circle data-pre cx="${X(p.d)}" cy="${Y(top(p))}" r="3" fill="var(--panel,#111)" stroke="currentColor" stroke-width="1.5"><title>Before the update</title></circle>`; });
        pts.forEach((p, i) => { if (i && p.g && pts[i - 1].g && p.g !== pts[i - 1].g)
          s += `<line x1="${X(p.d)}" x2="${X(p.d)}" y1="${Tp}" y2="${H - B}" stroke="currentColor" stroke-opacity=".45" stroke-dasharray="4 4"/><text x="${X(p.d) > W - 110 ? X(p.d) - 5 : X(p.d) + 5}" y="${Tp + 11}" text-anchor="${X(p.d) > W - 110 ? "end" : "start"}" font-size="11" fill="currentColor" fill-opacity=".7">${byDay[p.d] ? this.changeText(byDay[p.d], true) : "gear changed"}</text>`; });
      }
      pts.forEach((p, i) => { s += `<circle data-i="${i}" cx="${X(p.d)}" cy="${Y(p.t)}" r="${p.seen ? 5 : 3.5}" fill="${p.seen ? "currentColor" : "var(--panel,#111)"}" stroke="currentColor" stroke-width="1.5" style="cursor:pointer"/>`; });
      el.innerHTML = s + "</svg>";
      el.querySelectorAll("circle").forEach(c => { const f = () => onPoint && onPoint(pts[+c.dataset.i], ageD(pts[+c.dataset.i]));
        c.addEventListener("mouseenter", f); c.addEventListener("click", f); });
    },
  };
})();
