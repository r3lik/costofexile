/* Cost — shared runtime: league + unit state, snapshot loading, price formatting, chrome. */
(() => {
  const LS = { league: "cost.league", unit: "cost.unit" };
  // skull: one filled path, eyes/nose/teeth cut out with evenodd so it works on any background
  const SKULL_D = "M32 5C18.5 5 9 14.6 9 27.2c0 7.3 3.2 12.6 7.6 15.8v6.3c0 1.9 1.4 3.2 3.2 3.2H23v-5.2h3.4v5.2h3.9v-5.2h3.4v5.2h3.9v-5.2H41v5.2h3.2c1.8 0 3.2-1.3 3.2-3.2V43c4.4-3.2 7.6-8.5 7.6-15.8C55 14.6 45.5 5 32 5Z" +
    "M17.5 27.5 30 30.5 28.2 37.4 20 36.4Z M46.5 27.5 34 30.5 35.8 37.4 44 36.4Z M32 38.6 29 44.6h6Z";
  const skull = (cls = "") => `<svg class="skull ${cls}" viewBox="0 0 64 64" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${SKULL_D}"/></svg>`;
  /* Softcore gets a respawn mark instead of the skull: a circular "try again" arrow around a spare life.
     Drawn in the same 64x64 box as the skull so either fits wherever the skull goes. */
  const RESPAWN = `<path d="M14.7 22A20 20 0 1 1 14.7 42" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"/>
    <path d="M7.6 34.6 19.9 39 9.5 47.2Z" fill="currentColor"/>
    <path d="M32 41.5 23.6 33.2A4.9 4.9 0 0 1 32 26.4 4.9 4.9 0 0 1 40.4 33.2Z" fill="currentColor"/>`;
  const markInner = (hc) => hc ? `<path fill="currentColor" stroke="none" fill-rule="evenodd" d="${SKULL_D}"/>` : RESPAWN;
  const sigil = (hc) => `<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1" aria-hidden="true">
    <circle cx="20" cy="20" r="18.5"/><circle cx="20" cy="20" r="15.5" stroke-dasharray="1 2.2"/>
    <g transform="translate(8.6 8.2) scale(.36)" stroke="none">${markInner(hc)}</g></svg>`;
  const SIGIL = sigil(true);
  const T = (window.Cost = {
    snap: null, index: null, skull, SKULL_D, markInner,
    /* 7-day sparkline. `pts` = poe.ninja's daily % change (oldest first, nulls = no data).
       Green/red follows `trend` (poe.ninja's 7-day change, the % shown beside it) or else last vs first point. Returns "" when there's too little data. */
    spark(pts, { w = 72, h = 20, invert = false, trend = null } = {}) {
      const v = (pts || []).map((x) => (x == null ? null : invert ? 100 / (1 + x / 100) - 100 : x));
      const ok = v.filter((x) => x != null);
      if (ok.length < 2) return "";
      const lo = Math.min(...ok), hi = Math.max(...ok), span = hi - lo || 1, n = v.length - 1;
      const xy = v.map((x, i) => (x == null ? null : [(i / n) * (w - 2) + 1, h - 1 - ((x - lo) / span) * (h - 2)]));
      const d = xy.reduce((a, p, i) => (p ? a + (a && xy[i - 1] ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1) : a), "");
      const last = ok[ok.length - 1], first = ok[0], chg = trend ?? last - first, cls = chg > 0 ? "up" : chg < 0 ? "down" : "flat";
      const end = xy.filter(Boolean).pop();
      return `<svg class="spark ${cls}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-label="7-day trend ${(chg > 0 ? "+" : "") + chg.toFixed(1)}%"><path d="${d}"/><circle cx="${end[0].toFixed(1)}" cy="${end[1].toFixed(1)}" r="1.6"/></svg>`;
    },
    unit: localStorage.getItem(LS.unit) || "auto",
    // League choice lasts for this visit only (sessionStorage): every new visit starts on Hardcore.
    leagueIdx: (localStorage.removeItem(LS.league), sessionStorage.getItem(LS.league) == null ? null : +sessionStorage.getItem(LS.league)),
    listeners: [],
    onChange(fn) { this.listeners.push(fn); },
    emit() { this.listeners.forEach((f) => f(this)); },
    get hc() { return !!this.index?.leagues[this.leagueIdx]?.hardcore; },

    async load() {
      this.index = await (await fetch("data/index.json", { cache: "no-cache" })).json();
      // new visit: Hardcore; within a visit, whatever the visitor last picked
      if (this.leagueIdx == null || this.leagueIdx >= this.index.leagues.length) this.leagueIdx = Math.max(0, this.index.leagues.findIndex((l) => l.hardcore));
      this.snap = await (await fetch(this.index.leagues[this.leagueIdx].file, { cache: "no-cache" })).json();
      document.body.classList.toggle("hc", this.hc);
      this.byName = this.nameIndex(this.snap);
      return this;
    },
    nameIndex(snap) {
      const m = new Map();
      for (const u of snap.uniques) {
        const k = u.name.toLowerCase();
        // keep the best-supported line per name (most listings), variants live in the full list
        if (!m.has(k) || (u.listingCount || 0) > (m.get(k).listingCount || 0)) m.set(k, u);
      }
      return m;
    },
    /* Run fn with another league's snapshot active (prices, rates, peers), then restore. */
    async other(leagueId) {
      const l = this.index.leagues.find((x) => x.id === leagueId);
      return l ? (this._snaps ||= {})[l.id] ||= await (await fetch(l.file)).json() : null;
    },
    withSnap(snap, fn) {
      const keep = [this.snap, this.byName];
      this.snap = snap; this.byName = this.nameIndex(snap);
      try { return fn(this); } finally { [this.snap, this.byName] = keep; }
    },
    unique(name, base) {
      if (base) {
        const hit = this.snap.uniques.filter((u) => u.name === name && u.baseType === base)
          .sort((a, b) => (b.listingCount || 0) - (a.listingCount || 0))[0];
        if (hit) return hit;
      }
      return this.byName.get(String(name).toLowerCase()) || null;
    },
    /* rates: X per 1 divine */
    toUnits(div) {
      const r = this.snap.rates;
      return { div, chaos: div * r.chaos, ex: div * r.exalted };
    },
    /* Auto: under one chaos -> ex; under one divine -> chaos; else divine. */
    pickUnit(div) {
      if (this.unit !== "auto") return this.unit;
      const u = this.toUnits(div);
      return u.chaos < 1 ? "ex" : div < 1 ? "chaos" : "div";
    },
    fmtN(n) {
      if (n == null || !isFinite(n)) return "—";
      const a = Math.abs(n);
      if (a >= 1000) return n.toLocaleString("en-US", { maximumFractionDigits: 0 });
      if (a >= 100) return n.toFixed(0);
      if (a >= 10) return n.toFixed(1).replace(/\.0$/, "");
      if (a >= 1) return n.toFixed(2).replace(/0$/, "").replace(/\.0$/, "");
      return n.toFixed(2);
    },
    price(div, forceUnit) {
      if (div == null) return `<span class="muted">unpriced</span>`;
      const unit = forceUnit || this.pickUnit(div);
      const v = this.toUnits(div)[unit];
      const label = { ex: "ex", chaos: "c", div: "div" }[unit];
      const all = this.toUnits(div);
      const tip = `${this.fmtN(all.div)} div · ${this.fmtN(all.chaos)} chaos · ${this.fmtN(all.ex)} ex`;
      return `<span class="price" title="${tip}"><span class="num">${this.fmtN(v)}</span><span class="cur ${unit}">${label}</span></span>`;
    },
    ago(iso) {
      const m = Math.round((Date.now() - new Date(iso)) / 60000);
      return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
    },
    conf(listings) {
      const n = listings || 0, on = n >= 50 ? 4 : n >= 15 ? 3 : n >= 5 ? 2 : n >= 1 ? 1 : 0;
      return `<span class="conf" title="${n} listings">${[0, 1, 2, 3].map((i) => `<i class="${i < on ? "on" : ""}"></i>`).join("")}</span>`;
    },
    /* Official trade site search for this base, cheapest first. A manual check until rare pricing is wired. */
    tradeUrl(it, league) {
      const q = { query: { status: { option: "any" }, type: it.base, stats: [{ type: "and", filters: [] }] }, sort: { price: "asc" } };
      if (it.rarity === "unique") q.query.name = it.name;
      return `https://www.pathofexile.com/trade2/search/poe2/${encodeURIComponent(league || this.snap.league)}?q=${encodeURIComponent(JSON.stringify(q))}`;
    },
    esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); },

    chrome(active) {
      const pages = [["index.html", "Import"], ["character.html", "Character"], ["market.html", "Market"], ["ledger.html", "Purchases"]];
      const bar = document.createElement("header");
      bar.className = "bar";
      bar.innerHTML = `<div class="wrap">
        <a class="brand" href="./">${SIGIL}<span class="wm">Cost<i>of</i>Exile</span></a>
        <nav class="nav">${pages.map(([h, t]) => `<a href="${h === "index.html" ? "./#import" : h}" ${h === active ? 'aria-current="page"' : ""}>${t}</a>`).join("")}</nav>
        <div class="ctl ctl-lg"><label>League <b id="lgname" class="lgname"></b></label><div class="seg" id="seg-league"></div></div>
        <div class="ctl"><label>Show in</label><div class="seg" id="seg-unit">
          ${["auto", "ex", "chaos", "div"].map((u) => `<button data-u="${u}" aria-pressed="${u === this.unit}" title="${{ auto: "Pick the unit per price", ex: "Exalted Orbs", chaos: "Chaos Orbs", div: "Divine Orbs" }[u]}">${{ auto: "auto", ex: "ex", chaos: "c", div: "div" }[u]}</button>`).join("")}</div></div>
      </div>`;
      document.body.prepend(bar);
      const foot = document.createElement("footer");
      foot.className = "foot";
      foot.innerHTML = `<div class="wrap">
        <span>Prices from <a href="https://poe.ninja/poe2/economy">poe.ninja</a> · <span id="stamp" class="stamp"></span></span>
        <span><a href="pricing.html">How pricing works</a> · <a href="privacy.html">Privacy</a></span>
        <span title="CostofExile is a fan-made tool. It isn't affiliated with or endorsed by Grinding Gear Games in any way. Path of Exile 2 is a trademark of Grinding Gear Games.">Fan-made, not affiliated with GGG</span>
        <span class="built">${skull()} Built by <a href="https://r3lik.com">r3lik</a> · SS GL</span></div>`;
      document.body.append(foot);
      bar.querySelector("#seg-unit").addEventListener("click", (e) => {
        const b = e.target.closest("button"); if (!b) return;
        this.unit = b.dataset.u; localStorage.setItem(LS.unit, this.unit);
        bar.querySelectorAll("#seg-unit button").forEach((x) => x.setAttribute("aria-pressed", x === b));
        this.emit();
      });
    },
    paintLeague() {
      const seg = document.querySelector("#seg-league");
      seg.innerHTML = this.index.leagues.map((l, i) =>
        `<button class="${l.hardcore ? "hc" : "sc"}" data-i="${i}" aria-pressed="${i === this.leagueIdx}" title="${this.esc(l.id)}">${l.hardcore ? "HC" : "SC"}</button>`).join("");
      seg.onclick = async (e) => {
        const b = e.target.closest("button"); if (!b) return;
        this.leagueIdx = +b.dataset.i; sessionStorage.setItem(LS.league, this.leagueIdx);
        await this.load(); this.paintLeague(); this.emit();
      };
      // the live league's name (the softcore id; the HC league is the same name with "HC " in front)
      const lgName = this.snap.league.replace(/^HC /, "");
      const ln = document.querySelector("#lgname"); ln.textContent = lgName; ln.title = lgName;
      // the logo follows the league: skull for Hardcore, respawn arrow for Softcore
      const brand = document.querySelector(".brand");
      brand.querySelector("svg").outerHTML = sigil(this.hc);
      brand.title = this.hc ? "Hardcore: one life" : "Softcore: respawns included";
      document.querySelectorAll("[data-mark]").forEach((g) => { g.innerHTML = markInner(this.hc); });
      const r = this.snap.rates;
      document.querySelector("#stamp").textContent =
        `updated ${this.ago(this.snap.fetched)}`;
      document.querySelector("#stamp").title = `${this.snap.league} · 1 div = ${this.fmtN(r.exalted)} ex = ${this.fmtN(r.chaos)} c`;
    },
    async boot(active, render) {
      this.chrome(active);
      await this.load(); this.paintLeague();
      this.onChange(render); render(this);
    },
  });
})();

/* Analytics: self-hosted Umami (stats.costofexile.com). Country only, no cookies, no IPs stored.
   Loaded only on the live site, and not at all when the browser sends Do Not Track or Global Privacy Control. */
(() => {
  const n = navigator;
  if (!/^(www\.)?costofexile\.com$/.test(location.hostname) || n.globalPrivacyControl || n.doNotTrack === "1" || window.doNotTrack === "1") return;
  const s = document.createElement("script");
  s.defer = true; s.src = "https://stats.costofexile.com/script.js";
  s.dataset.websiteId = "09c9cd9f-e7f6-4f18-afc7-67f7b559abb8";
  s.dataset.domains = "costofexile.com,www.costofexile.com";
  s.dataset.doNotTrack = "true";
  document.head.appendChild(s);
})();

/* Show the bare domain instead of /index.html in the address bar (old links and bookmarks still work). */
if (/\/index\.html$/.test(location.pathname)) history.replaceState(null, "", location.pathname.replace(/index\.html$/, "") + location.search + location.hash);
