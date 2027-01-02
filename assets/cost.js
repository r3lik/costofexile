/* Cost — shared runtime: league + unit state, snapshot loading, price formatting, chrome. */
/* One set of saved characters for the beta site and the live site.
   Browsers keep each address's storage apart, so beta.costofexile.com could not see characters saved on
   costofexile.com. On beta, a hidden frame from the live site (bridge.html) holds the real copy:
     - every change beta makes to a character is noted as "dirty" and sent across at once (and again on the next
       page if the tab closed first);
     - on each page load beta takes the live copy for everything it hasn't changed itself, then reloads once if
       that changed anything.
   Shared: characters and what was recorded about them (death, time played, share link, Graveyard entry, change
   log, what was paid). Not shared: prices and value history (beta prices with trial rules that must not show on
   the live site) and settings. The dev site shares nothing. The key lists are repeated in bridge.html. */
(() => {
  if (!location.hostname.startsWith("beta.") || window.top !== window) return;
  let ls; try { ls = window.localStorage; ls.getItem("x"); } catch { return; }
  const LIVE = location.protocol + "//" + location.host.slice(5);
  const PRE = ["cost.char.", "cost.died.", "cost.rip.", "cost.played.", "cost.share.", "cost.sharepk.", "cost.grave.", "cost.changes."], ONE = ["cost.apart", "cost.ledger"];
  const synced = (k) => typeof k === "string" && (ONE.includes(k) || PRE.some((p) => k.startsWith(p)));
  const P = Storage.prototype, set = P.setItem, del = P.removeItem, DIRTY = "cost.sync.dirty";
  const dirty = () => { try { return new Set(JSON.parse(ls.getItem(DIRTY) || "[]")); } catch { return new Set(); } };
  const save = (d) => set.call(ls, DIRTY, JSON.stringify([...d]));
  let ready = false, mirrored = false, timer = null, sent = null;
  const frame = document.createElement("iframe");
  const post = (m) => frame.contentWindow?.postMessage({ coeSync: 1, ...m }, LIVE);
  const flush = () => { if (!ready || sent) return; const d = [...dirty()]; if (!d.length) return;
    sent = {}; const put = {}, rm = [];
    for (const k of d) { const v = ls.getItem(k); sent[k] = v; if (v == null) rm.push(k); else put[k] = v; }
    post({ op: "apply", set: put, del: rm }); };
  const soon = () => { clearTimeout(timer); timer = setTimeout(flush, 0); };
  const mark = (k) => { const d = dirty(); if (!d.has(k)) { d.add(k); save(d); } soon(); };
  P.setItem = function (k, v) { set.call(this, k, v); if (this === ls && synced(k)) mark(k); };
  P.removeItem = function (k) { del.call(this, k); if (this === ls && synced(k)) mark(k); };
  window.addEventListener("message", (e) => {
    if (e.origin !== LIVE || e.source !== frame.contentWindow || e.data?.coeSync !== 1) return;
    const m = e.data;
    if (m.op === "ready") { ready = true; if (dirty().size) flush(); else post({ op: "dump" }); }
    else if (m.op === "applied") {
      const d = dirty(); for (const k in sent) if (ls.getItem(k) === sent[k]) d.delete(k);    // changed again meanwhile: stays dirty
      save(d); sent = null;
      if (d.size) soon(); else if (!mirrored) post({ op: "dump" });
    }
    else if (m.op === "dump" && !mirrored && m.data && typeof m.data === "object") {
      mirrored = true;
      const d = dirty(), first = !ls.getItem("cost.sync.on"); let changed = false;
      for (const [k, v] of Object.entries(m.data)) if (synced(k) && typeof v === "string" && !d.has(k) && ls.getItem(k) !== v) { set.call(ls, k, v); changed = true; }
      const mine = []; for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (synced(k) && !(k in m.data) && !d.has(k)) mine.push(k); }
      // only here, not there: the first time, these were saved on beta before the two were joined, so they go across;
      // after that it means the live site removed them
      for (const k of mine) { if (first) d.add(k); else { del.call(ls, k); changed = true; } }
      save(d); set.call(ls, "cost.sync.on", "1"); soon();
      // show what came across. Once the two agree nothing changes, so this can't loop; the count is a backstop.
      if (changed) { let rl = []; try { rl = JSON.parse(sessionStorage.getItem("cost.sync.rl") || "[]").filter((t) => Date.now() - t < 10000); } catch {}
        if (rl.length < 3) { rl.push(Date.now()); sessionStorage.setItem("cost.sync.rl", JSON.stringify(rl)); location.reload(); } }
    }
  });
  frame.src = LIVE + "/bridge.html"; frame.hidden = true; frame.tabIndex = -1; frame.setAttribute("aria-hidden", "true"); frame.id = "coe-bridge";
  (document.body || document.documentElement).appendChild(frame);
})();
(() => {
  const LS = { league: "cost.league", unit: "cost.unit", pick: "cost.league.pick" };
  // skull: one filled path, eyes/nose/teeth cut out with evenodd so it works on any background
  const SKULL_D = "M32 5C18.5 5 9 14.6 9 27.2c0 7.3 3.2 12.6 7.6 15.8v6.3c0 1.9 1.4 3.2 3.2 3.2H23v-5.2h3.4v5.2h3.9v-5.2h3.4v5.2h3.9v-5.2H41v5.2h3.2c1.8 0 3.2-1.3 3.2-3.2V43c4.4-3.2 7.6-8.5 7.6-15.8C55 14.6 45.5 5 32 5Z" +
    "M17.5 27.5 30 30.5 28.2 37.4 20 36.4Z M46.5 27.5 34 30.5 35.8 37.4 44 36.4Z M32 38.6 29 44.6h6Z";
  const skull = (cls = "") => `<svg class="skull ${cls}" viewBox="0 0 64 64" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${SKULL_D}"/></svg>`;
  /* Softcore gets an ankh instead of the skull: the sign of life, since death isn't the end there.
     Drawn in the same 64x64 box as the skull so either fits wherever the skull goes. */
  const ANKH = `<path d="M32 31C19 27 21 7 32 7s13 20 0 24Z" fill="none" stroke="currentColor" stroke-width="6" stroke-linejoin="round"/>
    <path d="M32 31V58M15 38H49" fill="none" stroke="currentColor" stroke-width="6.5" stroke-linecap="round"/>`;
  const markInner = (hc) => hc ? `<path fill="currentColor" stroke="none" fill-rule="evenodd" d="${SKULL_D}"/>` : ANKH;
  const sigil = (hc) => `<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1" aria-hidden="true">
    <circle cx="20" cy="20" r="18.5"/><circle cx="20" cy="20" r="15.5" stroke-dasharray="1 2.2"/>
    <g transform="translate(8.6 8.2) scale(.36)" stroke="none">${markInner(hc)}</g></svg>`;
  const SIGIL = sigil(document.documentElement.classList.contains("lg-hc"));   // theme.js's guess, corrected in paintLeague
  // No feature is behind a Beta switch at the moment (Upgrades left beta on 2026-12-31): `beta` is on for
  // everyone and there is no switch. To hide a new feature again, make `beta` depend on a saved setting and
  // bring back a switch. beta. and dev.costofexile.com are the testing sites.
  const BETA_HOST = /^(beta|dev)\.costofexile\.com$/.test(location.hostname), DEV_HOST = location.hostname === "dev.costofexile.com";
  const T = (window.Cost = {
    /* The Feedback form: a message, and an address only if the visitor wants a reply. Sent to our API, which
       stores it for the owner; the page and setup go along so a bug report can be reproduced. */
    feedback() {
      let d = document.querySelector("#fbdlg");
      if (!d) {
        d = document.createElement("dialog"); d.id = "fbdlg"; d.className = "fbdlg";
        d.innerHTML = `<form method="dialog" novalidate>
          <h2>Feedback</h2>
          <p class="muted">Ideas, feature requests, a wrong price, a bug: all welcome. It goes straight to the person who builds the site.</p>
          <label>Your message<textarea name="message" rows="6" maxlength="3000" required placeholder="What would make this site better for you?"></textarea></label>
          <label>Email, if you'd like a reply <span class="muted">(optional)</span><input name="contact" type="email" maxlength="120" autocomplete="email" placeholder="you@example.com"></label>
          <label class="fbhp" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label>
          <p class="fberr" role="alert" hidden></p>
          <div class="fbact"><button class="btn primary" value="send">Send</button><button class="btn" value="cancel" formnovalidate>Cancel</button></div>
          <p class="small muted">We keep the message, the page you're on and your setup (league, helper version). Nothing else: no IP address, no account. <a href="privacy#feedback">Privacy</a></p>
        </form>`;
        document.body.append(d);
        const f = d.querySelector("form"), err = d.querySelector(".fberr");
        f.addEventListener("submit", async (e) => {
          if (e.submitter?.value !== "send") return;                 // Cancel closes the dialog
          e.preventDefault(); err.hidden = true;
          const message = f.message.value.trim();
          if (message.length < 5) { err.textContent = "Write a few words first."; err.hidden = false; return; }
          const api = window.COST_API || (["127.0.0.1", "localhost"].includes(location.hostname) ? "http://127.0.0.1:8080" : "https://api.costofexile.com");
          const context = [this.snap?.league, "helper " + (document.documentElement.dataset.coeHelper || "none"), `${innerWidth}x${innerHeight}`].filter(Boolean).join(" · ");
          e.submitter.disabled = true;
          try {
            const r = await fetch(api + "/v1/feedback", { method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ message, contact: f.contact.value.trim(), website: f.website.value, page: location.pathname + location.search.replace(/([?&]c=)[^&]*/, "$1…"), context }), signal: AbortSignal.timeout(10000) });
            if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || (r.status === 429 ? "That's a lot of feedback in one hour. Try again later." : "Couldn't send it. Try again in a minute."));
            f.innerHTML = `<h2>Thank you</h2><p>Your message is on its way.${f.contact.value.trim() ? " We'll reply to the address you left." : ""}</p><div class="fbact"><button class="btn primary" value="cancel">Close</button></div>`;
            d.addEventListener("close", () => d.remove(), { once: true });
          } catch (x) { err.textContent = typeof x.message === "string" && !/fetch|abort|network/i.test(x.message) ? x.message : "Couldn't send it. Check your connection and try again."; err.hidden = false; e.submitter.disabled = false; }
        });
        d.addEventListener("click", (e) => { if (e.target === d) d.close(); });      // a click outside closes it
      }
      d.showModal(); d.querySelector("textarea")?.focus();
    },
    beta: true,
    // "Recently priced": a public list of characters on the home page, with a "don't list" box on the import form.
    // One switch for the list, the box and what the character page tells our API (which has its own switch too).
    listOn: true,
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
    /* The league shown: what this tab is on (sessionStorage, also set by pages that open a character in its own
       league), else the league the visitor last picked with the SC / HC switch (localStorage "cost.league.pick",
       kept by name so a new league list can't point it at the wrong one), else Softcore, where most players are. */
    leagueIdx: (localStorage.removeItem(LS.league), sessionStorage.getItem(LS.league) == null ? null : +sessionStorage.getItem(LS.league)),
    listeners: [],
    onChange(fn) { this.listeners.push(fn); },
    emit() { this.listeners.forEach((f) => f(this)); },
    get hc() { return !!this.index?.leagues[this.leagueIdx]?.hardcore; },

    async load() {
      this.index = await (await fetch("data/index.json", { cache: "no-cache" })).json();
      if (this.leagueIdx == null || this.leagueIdx >= this.index.leagues.length) {
        let pick = null; try { pick = localStorage.getItem(LS.pick); } catch {}
        const mine = this.index.leagues.findIndex((l) => l.id === pick);
        this.leagueIdx = mine >= 0 ? mine : Math.max(0, this.index.leagues.findIndex((l) => !l.hardcore));
      }
      this.snap = await (await fetch(this.index.leagues[this.leagueIdx].file, { cache: "no-cache" })).json();
      document.body.classList.toggle("hc", this.hc); document.body.classList.toggle("sc", !this.hc);
      document.documentElement.classList.toggle("lg-hc", this.hc); document.documentElement.classList.toggle("lg-sc", !this.hc);
      try { localStorage.setItem("cost.lgmap", JSON.stringify(this.index.leagues.map((l) => !!l.hardcore))); } catch {}   // for theme.js on the next page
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
      // thousands grouped with a thin space (ISO style): commas read as decimals in much of Europe
      if (a >= 1000) return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "\u202F");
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
    /* An armour piece's own figures (from the pricing service), as the game writes them: [["Energy Shield", 1482], ...] */
    defs(own) { return own ? [["ar", "Armour"], ["ev", "Evasion Rating"], ["es", "Energy Shield"]].filter(([k]) => own[k] > 0).map(([k, n]) => [n, own[k]]) : []; },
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
      const q = { query: { status: { option: "available" }, type: it.base, stats: [{ type: "and", filters: [] }] }, sort: { price: "asc" } };
      if (it.rarity === "unique") q.query.name = it.name;
      return `https://www.pathofexile.com/trade2/search/poe2/${encodeURIComponent(league || this.snap.league)}?q=${encodeURIComponent(JSON.stringify(q))}`;
    },
        /* A class's colour, shared by its ascendancies, as poe2db.tw colours them (poe2db.tw/us/Ascendancy_class):
       strength red-brown, dexterity green, intelligence pale blue, and the three hybrids. "" when unknown. */
    clsColor(cls, asc) {
      const C = { Marauder: "#af5a32", Warrior: "#af5a32", Ranger: "#7cb376", Huntress: "#7cb376", Witch: "#9ac3c9", Sorceress: "#9ac3c9",
        Duelist: "#96afc8", Mercenary: "#96afc8", Templar: "#cfbd8a", Druid: "#cfbd8a", Shadow: "#72818d", Monk: "#72818d" };
      const OF = { Deadeye: "Ranger", Pathfinder: "Ranger", Amazon: "Huntress", "Spirit Walker": "Huntress", Ritualist: "Huntress", Assassin: "Shadow", Infiltrator: "Shadow",
        "Martial Artist": "Monk", Invoker: "Monk", "Acolyte of Chayula": "Monk", Infernalist: "Witch", "Blood Mage": "Witch", Lich: "Witch", "Abyssal Lich": "Witch",
        Stormweaver: "Sorceress", Chronomancer: "Sorceress", "Disciple of Varashta": "Sorceress", Titan: "Warrior", Warbringer: "Warrior", "Smith of Kitava": "Warrior",
        "Master at Arms": "Duelist", Knight: "Duelist", Tactician: "Mercenary", Witchhunter: "Mercenary", "Gemling Legionnaire": "Mercenary", Oracle: "Druid", Shaman: "Druid" };
      return C[OF[asc] || cls] || C[asc] || ""; },
    /* Browsers that can't run the helper: every iPhone and iPad browser (Apple allows no extensions there, Chrome
       included), and Android ones other than Firefox. They are told so, with no store buttons to tap in vain. */
    noExt: (() => { const u = navigator.userAgent || ""; return /iPhone|iPad|iPod/.test(u) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) || (/Android/.test(u) && !/Firefox/.test(u)); })(),
    // what to show where the helper is needed and missing
    helperNeed() { return this.noExt ? `Needs the CostofExile.com Helper, which runs on desktop browsers (not on this phone or tablet). Open this page on a computer.`
      : `Needs the CostofExile.com Helper: <a href="${this.stores.chrome}" target="_blank" rel="noopener">Add to Chrome ↗</a> · <a href="${this.stores.firefox}" target="_blank" rel="noopener">Add to Firefox ↗</a> · <a href="pricing#helper">other browsers</a>`; },
    stores: { chrome: "https://chromewebstore.google.com/detail/costofexile-helper/cbjomphigacplcjfgnppegdnbmmnffaf", firefox: "https://addons.mozilla.org/firefox/addon/costofexile-helper/" },
    /* An item's lines above its explicit mods, as the game orders them: enchantments (a corruption's added line
       is one), socketed rune lines, then implicits. [[text, "en" | "rn" | "im"]]. Characters imported before
       enchantments were named show them among the implicits. */
    /* A mod's tier as a small tag after its line: "T2" (1 is the best, as the trade site counts). x = { t: "P2",
       m: the range(s) it rolls in, l: the item level it needs }; several mods on one line read "T3+T2". */
    tierTag(x) {
      if (!x || !/^[PS]\d{1,2}(\+[PS]\d{1,2})*$/.test(x.t || "")) return "";
      const parts = x.t.split("+"), kind = (c) => (c === "P" ? "Prefix" : "Suffix");
      const tip = parts.map((p) => `${kind(p[0])}, tier ${p.slice(1)}`).join(" + ") + (parts.length === 1 && Array.isArray(x.m) ? ` · rolls ${x.m.map(([a, b]) => (a === b ? a : `${a}–${b}`)).join(" to ")}` : "")
        + (parts.length === 1 && x.l ? ` · item level ${x.l}+` : "") + " · tier 1 is the best";
      return ` <span class="tier${parts.some((p) => +p.slice(1) === 1) ? " t1" : ""}" title="${tip}">${parts.map((p) => "T" + p.slice(1)).join("+")}</span>`;
    },
    sideMods(it) { const en = new Set(it.ench || []);
      return [...(it.imp || []).filter((m) => en.has(m)).map((m) => [m, "en"]), ...(it.rmods || []).map((m) => [m, "rn"]), ...(it.imp || []).filter((m) => !en.has(m)).map((m) => [m, "im"])]; },
    esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); },

    /* The saved characters, newest first, and the list to switch between them. The list hangs off a button on the
       character page ("Switch character", where "Import another" sits when there is only one): under the top bar it
       covered the character's name. `btn` sits in a position:relative wrapper; the page re-renders, so this is
       called again for each new button and the document listeners are added once. */
    savedChars() { const out = [];
      for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (!k.startsWith("cost.char.")) continue;
        try { out.push({ id: k.slice(10), ...JSON.parse(localStorage.getItem(k)) }); } catch {} }
      return out.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0)); },
    charMenu(btn, here) {
      const menu = document.createElement("div"); menu.className = "charmenu"; menu.id = "charmenu"; menu.hidden = true; btn.after(menu);
      btn.setAttribute("aria-haspopup", "true"); btn.setAttribute("aria-expanded", "false");
      btn.addEventListener("click", () => {
        if (!menu.hidden) { menu.hidden = true; btn.setAttribute("aria-expanded", "false"); return; }
        const lg = this.snap?.league;
        menu.innerHTML = this.savedChars().map((c) => { let last = null; try { last = (JSON.parse(localStorage.getItem("cost.last." + c.id) || "null") || {})[lg] || null; } catch {}
          const hc = (c.league || "").startsWith("HC ");
          return `<a href="character.html?c=${encodeURIComponent(c.id)}"${c.id === here ? ' aria-current="true"' : ""}><span class="cm-n">${(col => col ? `<i class="cm-dot" style="background:${col}" title="${this.esc(c.cls || "")}"></i>` : "")(this.clsColor(c.cls, c.asc))}${this.esc(c.name || "Unnamed")}</span><span class="cm-v">${last && last.priced ? this.price(last.div) : ""}</span>
            <small>${[c.level ? "Lv " + c.level : "", c.asc && c.asc !== "—" ? c.asc : c.cls].filter(Boolean).map((x) => this.esc(x)).concat(c.league ? [`<b class="${hc ? "hc" : "sc"}">${hc ? "HC" : "SC"}</b>`] : []).join(" · ")}</small></a>`; }).join("")
          + `<a class="cm-add" href="./#import">+ Import another</a>`;
        menu.style.right = "0px"; menu.hidden = false; btn.setAttribute("aria-expanded", "true");
        const left = menu.getBoundingClientRect().left; if (left < 8) menu.style.right = left - 8 + "px";      // a narrow screen: keep it on the page
      });
      if (this._cmDoc) return; this._cmDoc = true;
      const shut = (focus) => { const m = document.querySelector("#charmenu"); if (!m || m.hidden) return; m.hidden = true;
        const b = m.previousElementSibling; b?.setAttribute("aria-expanded", "false"); if (focus) b?.focus(); };
      document.addEventListener("click", (e) => { const m = document.querySelector("#charmenu"); if (m && !m.parentElement.contains(e.target)) shut(); });
      document.addEventListener("keydown", (e) => { if (e.key === "Escape") shut(true); });
    },

    chrome(active) {
      const pages = [["index.html", "Import"], ["character.html", "Characters"], ["market.html", "Market"], ["graveyard.html", 'Graveyard<span class="hc-tag" title="Hardcore characters">HC</span>']];
      const bar = document.createElement("header");
      bar.className = "bar";
      bar.innerHTML = `<div class="wrap">
        <a class="brand" href="./" aria-label="CostofExile home">${SIGIL}<span class="wm">Cost<i>of</i>Exile</span></a>
        <nav class="nav" aria-label="Main">${pages.map(([h, t]) => `<a href="${h === "index.html" ? "./#import" : /^(graveyard|market)\.html$/.test(h) ? h.slice(0, -5) : h}" ${h === active ? 'aria-current="page"' : ""}${h === "graveyard.html" ? ' class="gy-nav"' : ""}${h === "character.html" ? ' id="navchars"' : ""}>${t}</a>`).join("")}</nav>
        <div class="lg"><span id="lgname" class="lgname" title="League"></span><div class="seg league" id="seg-league" role="group" aria-label="League"></div></div>
        <div class="unit"><span class="lab">Show in</span><div class="seg" id="seg-unit" role="group" aria-label="Currency">
          ${["auto", "ex", "chaos", "div"].map((u) => `<button data-u="${u}" aria-pressed="${u === this.unit}" title="${{ auto: "Pick the unit per price", ex: "Exalted Orbs", chaos: "Chaos Orbs", div: "Divine Orbs" }[u]}">${{ auto: "auto", ex: "ex", chaos: "c", div: "div" }[u]}</button>`).join("")}</div></div>
      </div>`;
      document.body.prepend(bar);
      const foot = document.createElement("footer");
      foot.className = "foot";
      foot.innerHTML = `<div class="wrap">
        <span>Prices from <a href="https://poe.ninja/poe2/economy">poe.ninja</a> · <span id="stamp" class="stamp"></span></span>
        <span><a href="pricing">How pricing works</a> · <a href="privacy">Privacy</a> · <button class="lnk" data-feedback>Feedback</button>${BETA_HOST ? " · " + (DEV_HOST ? "Dev site" : "Beta site") : ""}</span>
        <span title="CostofExile is a fan-made tool. It isn't affiliated with or endorsed by Grinding Gear Games in any way. Path of Exile 2 is a trademark of Grinding Gear Games.">Fan-made, not affiliated with GGG</span>
        <span class="built">${skull()} Built by <a href="https://r3lik.com" target="_blank" rel="noopener">r3lik</a></span></div>`;
      document.body.append(foot);
      document.querySelectorAll("[data-feedback]").forEach((b) => b.addEventListener("click", () => this.feedback()));
      if (BETA_HOST) {   // the testing site says what it is on every page
        const note = document.createElement("div"); note.className = "betabar";
        note.innerHTML = DEV_HOST
          ? `<div class="wrap"><b>Dev</b> Work in progress, not public: things here may be broken. The live site is on <a href="https://costofexile.com">costofexile.com</a>.</div>`
          : `<div class="wrap"><b>Beta</b> Features here are still being tested: prices and results may be off. The live site is on <a href="https://costofexile.com">costofexile.com</a>.</div>`;
        bar.after(note);
      }
      bar.querySelector("#seg-unit").addEventListener("click", (e) => {
        const b = e.target.closest("button"); if (!b) return;
        this.unit = b.dataset.u; localStorage.setItem(LS.unit, this.unit);
        bar.querySelectorAll("#seg-unit button").forEach((x) => x.setAttribute("aria-pressed", x === b));
        this.emit();
      });
    },
    /* The league mark as an inline icon: skull on Hardcore, ankh on Softcore. */
    mark(hc = this.hc) { return `<svg class="skull" viewBox="0 0 64 64" aria-hidden="true">${markInner(hc)}</svg>`; },
    /* Wax seal for a league: scalloped disc, skull + HC (red) or ankh + SC (deep teal). */
    seal(hc, size) {
      const n = 22, c = 50, pts = [];
      for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * Math.PI * 2, r = i % 2 ? 44 : 48; pts.push(`${(c + r * Math.cos(a)).toFixed(1)} ${(c + r * Math.sin(a)).toFixed(1)}`); }
      const [fill, rim] = hc ? ["#6e1219", "#a8242e"] : ["#202a3d", "#2d456d"], id = "sg" + (hc ? "h" : "s");
      return `<span class="seal ${hc ? "hc" : "sc"}" role="img" aria-label="${hc ? "Hardcore" : "Softcore"}"${size ? ` style="--s:${size}px"` : ""}><svg viewBox="0 0 100 100" aria-hidden="true"><defs><radialGradient id="${id}" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="${rim}"/><stop offset="1" stop-color="${fill}"/></radialGradient></defs>
        <path d="M${pts.join(" L")}Z" fill="url(#${id})"/><circle cx="50" cy="50" r="35" fill="none" stroke="#00000055" stroke-width="2"/><circle cx="50" cy="50" r="38" fill="none" stroke="#ffffff22" stroke-width="1"/></svg>
        <span class="t"><svg class="mk" viewBox="0 0 64 64" aria-hidden="true">${markInner(hc)}</svg>${hc ? "HC" : "SC"}</span></span>`;
    },
    /* The large ritual circle (rings, rune band, heptagram {7/3}, skulls) for the home-page masthead. */
    heroSigil(el) {
      const R = "ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊᛏᛒᛖᛗᛚᛜᛞᛟ", c = 200, pt = (r, a) => [c + r * Math.sin(a), c - r * Math.cos(a)].map((v) => v.toFixed(1)).join(" ");
      const star = [...Array(7)].map((_, i) => pt(138, (i * 3 * 2 * Math.PI) / 7)).join(" L");
      const ticks = [...Array(72)].map((_, i) => { const a = (i * Math.PI) / 36, l = i % 6 ? 6 : 14; return `<path d="M${pt(196, a)} L${pt(196 - l, a)}"/>`; }).join("");
      const runes = [...R + R.slice(0, 10)].map((g, i, all) => { const a = (i * 2 * Math.PI) / all.length, [x, y] = pt(166, a).split(" ");
        return `<text x="${x}" y="${y}" transform="rotate(${(a * 180) / Math.PI} ${x} ${y})" text-anchor="middle" dominant-baseline="central">${g}</text>`; }).join("");
      el.setAttribute("viewBox", "0 0 400 400");
      el.innerHTML = `<g fill="none" stroke="currentColor" stroke-width="1">
        <g class="spin"><circle cx="200" cy="200" r="197"/>${ticks}<circle cx="200" cy="200" r="182"/></g>
        <g class="spin rev"><g fill="currentColor" stroke="none" font-size="15" font-family="serif" opacity=".9">${runes}</g><circle cx="200" cy="200" r="150"/></g>
        <path d="M${star} Z" stroke-linejoin="round"/>
        <circle cx="200" cy="200" r="62"/><circle cx="200" cy="200" r="54" stroke-dasharray="2 4"/>
        <g data-mark transform="translate(171 169) scale(.9)">${markInner(true)}</g>
        ${[...Array(7)].map((_, i) => { const [x, y] = pt(138, (i * 2 * Math.PI) / 7).split(" "); return `<g transform="translate(${x - 7} ${y - 7}) scale(.22)"><path fill="currentColor" stroke="none" fill-rule="evenodd" d="${SKULL_D}"/></g>`; }).join("")}</g>`;
    },
    paintLeague() {
      const seg = document.querySelector("#seg-league");
      seg.innerHTML = this.index.leagues.map((l, i) =>
        `<button class="${l.hardcore ? "hc" : "sc"}" data-i="${i}" aria-pressed="${i === this.leagueIdx}" title="${this.esc(l.id)}">${l.hardcore ? "HC" : "SC"}</button>`).join("");
      seg.onclick = async (e) => {
        const b = e.target.closest("button"); if (!b) return;
        this.leagueIdx = +b.dataset.i; sessionStorage.setItem(LS.league, this.leagueIdx);
        try { localStorage.setItem(LS.pick, this.index.leagues[this.leagueIdx].id); } catch {}   // remembered for the next visit
        await this.load(); this.paintLeague(); this.emit();
      };
      // The Graveyard lists Hardcore deaths; it shows in both navs, with a small HC tag while Softcore is selected
      // the live league's name (the softcore id; the HC league is the same name with "HC " in front)
      const lgName = this.snap.league.replace(/^HC /, "");
      const ln = document.querySelector("#lgname"); ln.textContent = lgName; ln.title = lgName;
      // the logo follows the league: skull for Hardcore, ankh for Softcore
      const brand = document.querySelector(".brand");
      brand.querySelector("svg").outerHTML = sigil(this.hc);
      document.querySelectorAll("[data-mark]").forEach((g) => { g.innerHTML = markInner(this.hc); });
      document.querySelectorAll("[data-seal]").forEach((s) => { s.innerHTML = this.seal(s.dataset.seal === "league" ? this.hc : s.dataset.seal === "hc", +s.dataset.size || 0); });
      const r = this.snap.rates;
      document.querySelector("#stamp").textContent =
        `updated ${this.ago(this.snap.fetched)}`;
      document.querySelector("#stamp").title = `${this.snap.league} · 1 div = ${this.fmtN(r.exalted)} ex = ${this.fmtN(r.chaos)} c`;
    },
    async boot(active, render) {
      this.chrome(active);
      await this.load(); this.paintLeague();
      this.onChange(render); render(this);
      this.sectionLinks();
    },
    /* Every heading with an id gets a small link icon: click copies a direct link to that section (for sending to
       friends), and a page opened with #section scrolls to it once the page has rendered. */
    sectionLinks() {
      document.querySelectorAll("main h2[id], main h3[id]").forEach((h) => {
        if (h.querySelector(".sec-link")) return;
        const a = document.createElement("a");
        a.className = "sec-link"; a.href = "#" + h.id; a.title = "Copy a link to this section"; a.setAttribute("aria-label", "Copy a link to this section");
        a.textContent = "#";
        a.onclick = async (e) => {
          e.preventDefault(); history.replaceState(null, "", "#" + h.id); h.scrollIntoView({ behavior: "smooth", block: "start" });
          try { await navigator.clipboard.writeText(location.href); a.textContent = "link copied"; a.classList.add("ok"); setTimeout(() => { a.textContent = "#"; a.classList.remove("ok"); }, 1600); } catch {}
        };
        h.append(a);
      });
      const t = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
      if (t && t.matches("h2, h3, span")) requestAnimationFrame(() => t.scrollIntoView({ block: "start" }));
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
// public pages have clean addresses (costofexile.com/graveyard): tidy an old ".html" link in the address bar
// (not on this Mac's preview server, which needs the file name)
if (!/^(127\.0\.0\.1|localhost)$/.test(location.hostname) && /\/(graveyard|market|pricing|privacy|confidence)\.html$/.test(location.pathname))
  history.replaceState(null, "", location.pathname.replace(/\.html$/, "") + location.search + location.hash);

/* Chrome (and Brave, Edge) doesn't start a newly installed extension in tabs that are already open, so a visitor who
   went to the store and came back still saw "install the helper" until they refreshed. After a click on a store
   link, coming back to this tab without the helper reloads the page: a few times at most, for 15 minutes, and never
   over something typed into a form. */
(() => {
  const K = "cost.await", has = () => !!document.documentElement.dataset.coeHelper;
  const get = () => { try { return JSON.parse(sessionStorage.getItem(K)); } catch { return null; } };
  document.addEventListener("click", (e) => {
    const a = e.target.closest?.('a[href*="chromewebstore.google.com"], a[href*="addons.mozilla.org"]');
    if (a && !has() && !window.Cost?.noExt) sessionStorage.setItem(K, JSON.stringify({ at: Date.now(), n: 0 }));
  }, true);
  const back = () => {
    const w = get();
    if (!w || document.visibilityState !== "visible") return;
    if (has() || Date.now() - w.at > 15 * 60e3 || w.n >= 4) return sessionStorage.removeItem(K);
    if ([...document.querySelectorAll("textarea, input[type=text], input:not([type])")].some((x) => x.value.trim())) return;
    sessionStorage.setItem(K, JSON.stringify({ at: w.at, n: w.n + 1 }));
    location.reload();
  };
  document.addEventListener("visibilitychange", back);
  window.addEventListener("focus", back);
  if (has() || window.Cost?.noExt) sessionStorage.removeItem(K);
  if (window.Cost?.noExt) document.documentElement.classList.add("noext");
})();
