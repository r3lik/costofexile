/* CostofExile: value-over-time snapshots for a character (step 1 of the history chart).
   Every time a character page shows prices, today's point is saved in this browser (one per character, league
   and day; a later view the same day replaces it). Uniques and currency can later be backfilled for days without
   a visit from our API's daily price history (/v1/history); rares can't, so each point remembers how old its
   rare prices were.

   localStorage "cost.hist.<character id>" = { "<league>": [point, ...] }, oldest first, at most 400 per league.
   point = { d: "YYYY-MM-DD" (the visitor's own calendar day; points saved before 29 Dec 2026 used UTC days), t: total div, u: uniques+currency div, r: rares div,
             ra: oldest rare price time (ms) or null, n: priced items, m: unpriced items, g: gear signature,
             k: ["u:<name>|<base>", ...] unique keys, only when the gear signature changed (for backfill) }   */
(() => {
  const PREFIX = "cost.hist.", MAX = 400;
  // the visitor's own calendar day, so an evening update lands on the date their clock shows
  const day = (ms = Date.now()) => { const d = new Date(ms), p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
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
      const all = read(id);
      const today = day(now), list = (all[league] || []).filter(p => p.d <= today);   // an old UTC-dated point can sit a day ahead of the local date: today's replaces it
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
    /* Start over: keep only today's point in each league (an earlier day held a price that was wrong). */
    restart(id, now = Date.now()) {
      const all = read(id), today = day(now);
      for (const lg in all) all[lg] = (all[lg] || []).filter(p => p.d === today);
      try { localStorage.setItem(PREFIX + id, JSON.stringify(all)); } catch {}
    },

    /* Fill days without a visit: uniques from the API's daily prices (/v1/history), rares carried forward from
       the last visit. Uses the unique keys of the gear worn at that time (the latest point with keys). */
    fill(points, hist) {
      if (!points.length) return [];
      const first = points[0].d, byDay = new Map(points.map(p => [p.d, p])), out = [];
      const days = [...new Set([...points.map(p => p.d), ...((hist && hist.days) || []).filter(d => d >= first && d <= day())])].sort();   // the API's days are UTC: none past the visitor's today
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

    /* A day's updates read as one: first level to last, the gear value before the first, and per slot what was worn
       before the first update and after the last. sw is null when any of the updates predates the per-slot record. */
    dayChange(cs, league) {
      if (!cs || !cs.length) return null;
      const a = cs.find(c => c.lv && c.lv[0])?.lv[0], b = [...cs].reverse().find(c => c.lv && c.lv[1])?.lv[1];
      const was = cs.find(c => c.was?.[league] != null)?.was[league];
      let sw = new Map();
      for (const c of cs) { if (!c.sw) { sw = null; break; } for (const x of c.sw) sw.set(x.s, { s: x.s, a: sw.has(x.s) ? sw.get(x.s).a : x.a, b: x.b }); }
      const list = sw && [...sw.values()];
      return { lv: a && b && a !== b ? [a, b] : null, was, sw: list, items: list ? list.length : cs.reduce((n, c) => n + (c.items || 0), 0) };
    },

    /* One line of total gear value with a soft fill, one dot a day. An update is a step (the old gear's value, then
       straight to the new gear's) with a short label beside it. No key: uniques / rares, filled-in days and stale
       rare prices are said in the line under the chart when a dot is pointed at. */
    chart(el, pts, T, { onPoint, changes = [], league } = {}) {
      // an update's day is read from its time, in the visitor's zone (c.d was written as a UTC day by older versions)
      changes = changes.map(c => c.at ? { ...c, d: this.day(c.at) } : c);
      // ...and belongs to the first point on or after it (the day it was priced; older points can be dated a day off)
      changes = changes.map(c => ({ ...c, d: (pts.find(p => p.d >= c.d) || pts.at(-1)).d }));
      const day = {}; for (const c of changes) (day[c.d] = day[c.d] || []).push(c);
      // the value the old gear had just before the day's first update
      const pre = {}; for (const c of changes) if (c.was?.[league] != null && !(c.d in pre)) pre[c.d] = c.was[league];
      const top = (p) => pre[p.d] != null ? pre[p.d] : p.t;   // where the day's line arrives
      // a day's updates as one label: the first level to the last
      const label = (d) => { const cs = day[d]; if (!cs) return "gear changed";
        const a = cs.find(c => c.lv && c.lv[0])?.lv[0], b = [...cs].reverse().find(c => c.lv && c.lv[1])?.lv[1];
        return a && b && a !== b ? `Lv ${a} → ${b}` : cs.length === 1 ? this.changeText(cs[0], true) : "gear changed"; };
      const W = Math.max(320, Math.round(el.clientWidth || 800)), H = W < 560 ? 200 : 230, L = 54, R = 14, Tp = 22, B = 28;
      const unit = T.pickUnit(Math.max(...pts.map(p => p.t))), cv = v => T.toUnits(v)[unit];
      const lab = { ex: "ex", chaos: "c", div: "div" }[unit];
      const t0 = Date.parse(pts[0].d), t1 = Math.max(Date.parse(pts.at(-1).d), t0 + 864e5);   // the line fills the width (a fixed week left most of it empty)
      const max = Math.max(...pts.map(p => cv(Math.max(p.t, pre[p.d] || 0)))) * 1.12 || 1;
      const step = [1, 2, 2.5, 5, 10].map(s => s * 10 ** Math.floor(Math.log10(max / 4))).find(s => max / s <= 5) || max / 4;
      const X = d => L + (W - L - R) * (Date.parse(d) - t0) / (t1 - t0), Y = v => Tp + (H - Tp - B) * (1 - cv(v) / max);
      const ageD = p => p.ra ? (Date.parse(p.d) + 864e5 - p.ra) / 864e5 : 0;
      const GOLD = "#ecd394";
      let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Gear value over time">`;
      for (let v = 0; v <= max; v += step) { const y = Tp + (H - Tp - B) * (1 - v / max);
        s += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="currentColor" stroke-opacity=".08"/><text x="${L - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="currentColor" fill-opacity=".5">${v ? T.fmtN(v) + " " + lab : "0"}</text>`; }
      const ticks = Math.min(W < 560 ? 3 : 6, Math.max(1, Math.round((t1 - t0) / 864e5)));
      for (let i = 0; i <= ticks; i++) { const t = t0 + (t1 - t0) * i / ticks, d = new Date(t);
        s += `<text x="${L + (W - L - R) * i / ticks}" y="${H - 8}" text-anchor="${i ? i === ticks ? "end" : "middle" : "start"}" font-size="11" fill="currentColor" fill-opacity=".5">${d.toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" })}</text>`; }
      if (pts.length > 1) {
        // the corners of the line: where each day's drift arrives, then (on an update) straight to the new value
        const vs = []; pts.forEach((p, i) => { for (const y of [Y(i ? top(p) : p.t), Y(p.t)]) { const v = [X(p.d), y], l = vs.at(-1); if (!l || Math.hypot(l[0] - v[0], l[1] - v[1]) > 0.5) vs.push(v); } });
        // ...drawn with each corner slightly rounded: a step stays a step, without the spike
        const toward = (a, b, r) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [a[0] + (b[0] - a[0]) * r / d, a[1] + (b[1] - a[1]) * r / d]; };
        const f = (v) => v.map(n => +n.toFixed(1)).join(",");
        const path = vs.map((v, i) => { if (!i) return "M" + f(v); if (i === vs.length - 1) return "L" + f(v);
          const a = vs[i - 1], b = vs[i + 1], r = Math.min(7, Math.hypot(v[0] - a[0], v[1] - a[1]) / 2, Math.hypot(b[0] - v[0], b[1] - v[1]) / 2);
          return `L${f(toward(v, a, r))} Q${f(v)} ${f(toward(v, b, r))}`; }).join(" ");
        s += `<path d="${path} L${X(pts.at(-1).d)},${Y(0)} L${X(pts[0].d)},${Y(0)}Z" fill="${GOLD}" opacity=".13"/>`;
        s += `<path d="${path}" fill="none" stroke="${GOLD}" stroke-width="2" stroke-linejoin="round"/>`;
        pts.forEach((p, i) => { if (!i || !(day[p.d] || (p.g && pts[i - 1].g && p.g !== pts[i - 1].g))) return;
          const x = X(p.d), end = x > W - 110, y = Math.max(Tp - 8, Math.min(Y(p.t), Y(top(p))) - 10);
          s += `<text data-upd data-i="${i}" style="cursor:pointer" x="${end ? x - 8 : x + 8}" y="${y}" text-anchor="${end ? "end" : "start"}" font-size="11.5" fill="currentColor" fill-opacity=".8">${label(p.d)}</text>`; });
      }
      pts.forEach((p, i) => { s += `<circle data-i="${i}" cx="${X(p.d)}" cy="${Y(p.t)}" r="4.5" fill="${GOLD}" stroke="var(--panel,#111)" stroke-width="2" style="cursor:pointer"/>`; });
      // a larger unseen target over each dot, so it's easy to point at or tap
      pts.forEach((p, i) => { s += `<circle data-i="${i}" data-hit cx="${X(p.d)}" cy="${Y(p.t)}" r="${Math.max(7, Math.min(13, (W - L - R) / pts.length / 2.2))}" fill="transparent" style="cursor:pointer"/>`; });
      el.innerHTML = s + "</svg>";
      // a dot or a step's label tells its day; a day with updates also gets what changed
      el.querySelectorAll("circle, text[data-upd]").forEach(c => { const f = () => { const p = pts[+c.dataset.i]; onPoint && onPoint(p, ageD(p), this.dayChange(day[p.d], league), c); };
        c.addEventListener("mouseleave", () => onPoint && onPoint(null));
        c.addEventListener("mouseenter", f); c.addEventListener("click", f); });
    },
  };
})();
