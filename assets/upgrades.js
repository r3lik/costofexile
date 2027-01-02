/* CostofExile — Upgrades (character page, right-hand column).
   For each equipped item, the helper (1.0+) runs one trade search our API builds: the strongest items of the same
   kind (and the same armour type) within a budget, at least +X% better at the chosen goal, keeping resistances if
   asked. Our API scores what comes back against the equipped item. Numbers are the ITEM's (what it adds): whole-character damage needs Path of Building.
   Results are kept per character in this browser (cost.up.<character id>). */
(() => {
  const GOALS = [
    ["all", "Life + Res + ES", "All"], ["life", "Life", "Life"], ["res", "Resistances", "Res"], ["es", "Energy Shield", "ES"],
    ["ar", "Armour", "Armour"], ["ev", "Evasion", "Evasion"], ["dps", "Weapon DPS", "Wpn DPS"], ["ms", "Movement speed", "Speed"], ["spirit", "Spirit", "Spirit"],
  ];
  const UNIT = { spirit: "spirit", all: "pts", life: "life", res: "% res", es: "ES", ar: "armour", ev: "evasion", dps: "pDPS", ms: "% speed" };
  const DIFF = { spirit: "spirit", all: "pts", life: "life", res: "res", fire: "fire res", cold: "cold res", lightning: "light. res", chaos: "chaos res",
                 es: "ES", ar: "armour", ev: "evasion", dps: "pDPS", ms: "% speed" };
  const GEAR = ["weapon", "offhand", "helmet", "body", "gloves", "boots", "amulet", "ring1", "ring2", "belt"];
  const ARM = ["offhand", "helmet", "body", "gloves", "boots"];
  const LBL = { weapon: "Weapon", offhand: "Off-hand", helmet: "Helmet", body: "Body", gloves: "Gloves", boots: "Boots",
                amulet: "Amulet", ring1: "Ring", ring2: "Ring 2", belt: "Belt" };
  const FRAME = ["n", "magic", "rare", "unique"];
  // trade listings tag mods: "+30% to [Resistances|Fire Resistance]" -> "+30% to Fire Resistance"
  // a mod type as the server names it ("# to Level of all Projectile Skills") -> how a chip says it; and a mod line -> its type
  const modName = (m) => String(m).replace(/^# to /, "+").replace(/^#% to /, "").replace(/^#% /, "").replace(/#%? ?/g, "").trim();
  const modType = (line) => String(line).replace(/^(?:Fractured|Desecrated):\s*/, "").replace(/[+-]?\d+(?:\.\d+)?/g, "#").replace("+#", "#").trim();
  const WHO = (s) => (s.group === "asc" || s.group === "cls" ? `worn by ${s.who}s` : s.group === "wcat" ? "worn with your weapon type" : "all players wear");
  const plain = (s) => String(s).replace(/\[[^\]|]*\|([^\]]*)\]/g, "$1").replace(/\[([^\]|]*)\]/g, "$1");
  // what an upgrade adds, in real stats: "+30 life, +25% res" (the combined goal's sum is never shown as a number)
  const parts = (d, T) => [["life", "life"], ["res", "% res"], [d.esp != null ? "esp" : "esm", "ES"]].filter(([k]) => d[k] > 0)   // esp: an armour piece's whole ES
    .map(([k, u]) => `+${T.fmtN(Math.round(d[k]))}${u.startsWith("%") ? "" : " "}${u}`).join(", ");
  const vNum = (v) => (Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 10) / 10);

  const eligible = (goal, it, now) => {
    if (goal === "dps") return it.slot === "weapon" && (!now || now.dps > 0);   // a wand or staff has no physical DPS to beat
    if (goal === "ms") return it.slot === "boots";
    if (goal === "spirit") return ["body", "amulet", "weapon", "offhand", "helmet"].includes(it.slot) || (now?.spirit || 0) > 0;
    if (["es", "ar", "ev"].includes(goal)) return ARM.includes(it.slot) && (now?.[goal] || 0) > 0;
    return it.slot !== "weapon";
  };

  const UP = { busy: false, open: null, sort: "value", impOk: {}, sug: {} };

  window.CostUpgrades = {
    /* The last scan, cut down to travel in a share link: per slot, the `per` best buys for the chosen goal (name,
       price, mods, what each adds) and the search they came from. null when there is nothing to show. */
    forShare(key, league, per = 6) {
      let st = null; try { st = JSON.parse(localStorage.getItem("cost.up." + key) || "null"); } catch {}
      if (!st || !st.res) return null;
      const goal = st.goal || "all", res = {}, cut = (m) => (m || []).slice(0, 8).map((x) => String(x).slice(0, 110));
      const worth = (x) => x.s.gain / Math.max(x.l.div ?? 1e9, (st.budget || 5) / 100);
      for (const [k, r] of Object.entries(st.res)) {
        const i = k.indexOf("|"), slot = k.slice(0, i);
        if (k.slice(i + 1) !== league || !r || r.goal !== goal || !GEAR.includes(slot)) continue;
        const top = (r.scores || []).map((s, n) => ({ s, l: (r.listings || [])[n] }))
          .filter((x) => x.l && (x.s.gain > 0 || r.want?.length) && !(st.nouniq && x.l.frame === 3) && (!st.budget || (x.l.div != null && x.l.div <= st.budget)))
          .sort((a, b) => worth(b) - worth(a)).slice(0, per);
        res[slot] = { goal, at: r.at, total: r.total, searchId: r.searchId, now: r.now, cfg: r.cfg, mode: r.mode, err: r.err || undefined, want: r.want?.length ? r.want : undefined,
          listings: top.map(({ l }) => ({ name: l.name, base: l.base, frame: l.frame, div: l.div, amount: l.amount, currency: l.currency, ilvl: l.ilvl, req: l.req, quality: l.quality, sockets: l.sockets, iid: l.iid,
            mods: { i: cut(l.mods?.i), e: cut(l.mods?.e), f: cut(l.mods?.f), d: cut(l.mods?.d), r: cut(l.mods?.r) } })),
          scores: top.map(({ s }) => ({ gain: s.gain, pct: s.pct, diff: s.diff, defs: s.defs })) };
      }
      const all = Object.values(res);
      if (!all.some((r) => r.listings.length)) return null;
      return { goal, gain: st.gain, budget: st.budget, keep: st.keep, nouniq: st.nouniq || undefined, safe: st.safe, at: Math.min(...all.map((r) => r.at || Date.now())), res };
    },
    /* ctx: {T, key, items (equipped gear), league, RO, rerender()} */
    render(box, ctx) {
      const { T, key, league } = ctx;
      const SK = "cost.up." + key;
      // a first budget in line with what the character wears: 5 div per slot is no use to a 2 div character
      const worthAll = ctx.total || 0, firstBudget = worthAll <= 0 ? 5 : worthAll < 1.5 ? 0.2 : worthAll < 12 ? 1 : worthAll < 80 ? 5 : 20;
      // SH: a scan that came with a share link (see forShare). Shown as it was, read-only: nothing is saved or searched.
      const SH = ctx.shared || null;
      const st = Object.assign({ goal: "all", gain: 0.05, budget: firstBudget, keep: true, res: {} },
        SH ? { ...SH, res: Object.fromEntries(Object.entries(SH.res || {}).map(([s, r]) => [s + "|" + league, r])) } : JSON.parse(localStorage.getItem(SK) || "{}"));
      const save = () => { if (!SH) localStorage.setItem(SK, JSON.stringify(st)); };
      const items = ctx.items.filter((it) => GEAR.includes(it.slot));
      const hv = T.live.helper.version, ok = hv && parseFloat(hv) >= 1;
      const R = (slot) => st.res[slot + "|" + league];
      // Path of Building's totals for this character (kept at import): a gain as a share of its life, and which
      // resistance a swap would take below its cap. res[k] = [resistance now, how far over the cap].
      const CS = ctx.stats || null, ELE = ["fire", "cold", "lightning"];
      const resAfter = (k, d) => { const r = CS?.res?.[k]; if (!r || !(d < 0)) return null;
        const now = r[0], after = Math.min(now, now + r[1] + d); return after < now ? [now, Math.round(after)] : false; };   // false = still capped
      const uncaps = (x) => ELE.some((k) => resAfter(k, x.diff[k]));
      const safeOnly = CS?.res && st.safe !== false;
      // (a search that required a suggested mod: every result has it, and that is the upgrade, whatever the goal's gain)
      const better = (r) => (r?.scores || []).map((s, i) => ({ ...s, l: r.listings[i], want: r.want?.length ? r.want : undefined }))
        .filter((x) => x.l && (x.gain > 0 || x.want) && !(st.nouniq && x.l.frame === 3) && (!st.budget || (x.l.div != null && x.l.div <= st.budget)));
      const shown = (r) => better(r).filter((x) => !(safeOnly && uncaps(x)));
      // Best value = gain for the price. Prices under 1% of the budget count as that much, or a 1 ex item with a
      // sliver of gain would outrank a far better one for a few exalts more.
      const worth = (x) => x.gain / Math.max(x.l.div ?? 1e9, (st.budget || 5) / 100);
      const sorted = (arr) => [...arr].sort(arr.some((x) => x.want) && UP.sort !== "gain" ? (a, b) => (a.l.div ?? 1e9) - (b.l.div ?? 1e9) : UP.sort === "gain" ? (a, b) => b.gain - a.gain : UP.sort === "cheap" ? (a, b) => (a.l.div ?? 1e9) - (b.l.div ?? 1e9)
        : (a, b) => worth(b) - worth(a));
      // what a search was run with: results found with other settings (or by the old cheapest-first search) are due again
      // how far above the character's level gear may be: 5 levels (a session's worth) or 0, "wearable now"
      const ahead = () => (st.wear === 0 ? 0 : 5);
      // "Keep implicit on": chosen per item (an Unset Ring's skill slot matters, a Sapphire Ring's resistance may
      // not). An upgrade for a chosen slot must carry that item's implicits (a corruption's enchantment is not
      // one). Only implicits the trade site can search for are offered: our API says which (asked once per line).
      const impOf = (it) => (it.imp || []).filter((m) => !(it.ench || []).includes(m)).slice(0, 6);
      const impS = (it) => impOf(it).filter((l) => UP.impOk[l]);
      const impItems = items.filter((it) => impS(it).length);
      // Suggested mods: what players like this one wear in a slot and this item lacks (our API counts worn gear;
      // asked once per character and league). Choosing one requires it in that slot's search.
      const SGK = key + "|" + league;
      if (!UP.sug[SGK] && !SH && !ctx.RO) { UP.sug[SGK] = {};
        const ask = items.filter((it) => it.rarity !== "unique" && (it.mods || []).length);
        T.live.upSuggest(league, ctx.cls, ctx.asc, items.find((it) => it.slot === "weapon")?.base, ask).then((rows) => {
          ask.forEach((it, n) => { if ((rows[n] || []).length) UP.sug[SGK][it.slot] = rows[n]; }); if (Object.keys(UP.sug[SGK]).length) CostUpgrades.render(box, ctx); }).catch(() => { delete UP.sug[SGK]; }); }
      const sugs = SH || ctx.RO ? [] : items.flatMap((it) => (UP.sug[SGK]?.[it.slot] || []).map((s) => ({ ...s, slot: it.slot })));
      const slotWant = (slot) => (st.want?.[slot] || []).filter((m) => sugs.some((s) => s.slot === slot && s.mod === m)).slice(0, 3);
      const slotImp = (slot) => { const it = items.find((x) => x.slot === slot); return st.impKeep?.[slot] && it ? impS(it) : []; };
      { const ask = [...new Set(items.flatMap(impOf))].filter((l) => !(l in UP.impOk));
        if (ask.length && !SH && !ctx.RO) { ask.forEach((l) => { UP.impOk[l] = false; });
          T.live.upImps(ask).then((ok) => { ask.forEach((l, i) => { UP.impOk[l] = !!ok[i]; }); if (ok.some(Boolean)) CostUpgrades.render(box, ctx); }).catch(() => {}); } }
      const cfg = (g = st.goal, slot = "") => [st.gain, st.budget, st.keep && g !== "all" && g !== "res" ? 1 : 0, st.nouniq ? 1 : 0, ahead()].join("|") + (slotImp(slot).length ? "|imp" : "") + (slotWant(slot).length ? "|want:" + slotWant(slot).join(",") : "");   // (a slot's own choice: changing it leaves the other slots' results current)
      // A weapon has no life or resistance to beat. Under those goals it is searched by its own physical DPS, so
      // one Scan covers every slot (a wand or staff has none to beat and gets a plain note instead).
      const hasPhys = (it) => it.slot === "weapon" && !SH && !ctx.RO && T.weapon && T.weapon(it)?.pdps > 0;
      const G = (it) => (["all", "life", "res"].includes(st.goal) && hasPhys(it) ? "dps" : st.goal);
      const nShown = (slot) => (UP.more && UP.more.slot === slot ? UP.more.n : 4);   // cards shown in an open slot: "Show more" adds eight
      const due = (r, g = st.goal, slot = "") => !r || r.goal !== g || r.rescored || r.cfg !== cfg(g, slot);
      const goalName = (g) => GOALS.find((x) => x[0] === g)[1];
      // "+30 life, +25% res" for the combined goal; "+41 life (+59%)" for one stat
      // one stat: with the character's totals, a life or ES gain reads as a share of the character's own ("+197 life,
      // +8% of yours"); otherwise against the item ("+59%" = this helmet's life, not the character's)
      const mine = { life: CS?.life, es: CS?.es }[st.goal];
      const gainTxt = (x, g = x.g || st.goal) => x.want ? wantTxt(x, g) : g === "all" ? (parts(x.diff, T) || "better overall")
        : `+${T.fmtN(vNum(x.gain))} ${UNIT[g]}${mine && g === st.goal ? ` (+${T.fmtN(Math.round(x.gain / mine * 1000) / 10)}% of yours)` : x.pct != null ? ` (+${x.pct}% of this item's)` : ""}`;
      // a result of a search that required a suggested mod: the mod is the headline, the goal's change comes after
      const wantTxt = (x, g) => { const all = ["e", "f", "d", "c", "i"].flatMap((k) => x.l.mods?.[k] || []).map(plain);
        const got = x.want.map((m) => all.find((l) => modType(l) === m)).filter(Boolean);
        const d = g === "all" ? "" : ` · ${x.gain >= 0 ? "+" : "−"}${T.fmtN(vNum(Math.abs(x.gain)))} ${UNIT[g]}`;
        return (got.length ? got.join(", ") : x.want.map(modName).join(", ")) + d; };
      const nowTxt = (now, g = st.goal) => g === "all"
        ? `now ${T.fmtN(Math.round(now.life || 0))} life, ${T.fmtN(Math.round(now.res || 0))}% res${(now.esp ?? now.esm) ? `, ${T.fmtN(Math.round(now.esp ?? now.esm))} ES` : ""}`
        : `now ${T.fmtN(vNum(now[g] || 0))} ${UNIT[g]}`;
      const rows = items.map((it) => {
        const r = R(it.slot), now = r?.now, g = G(it);
        const can = eligible(g, it, now || (["es", "ar", "ev"].includes(g) ? { [g]: 1 } : null));
        // an equipped unique is worn for what it does, not its life: left out of "Scan", searched only on request
        // ...except the weapon under Weapon DPS: that goal is about nothing else, so "Scan" must search it
        return { it, r, g, can, skip: it.rarity === "unique" && !r && g !== "dps", list: r && r.goal === g ? sorted(shown(r)).map((c) => ({ ...c, g })) : [] };
      }).filter((x) => x.can);
      // a weapon has no life or resistance to beat: under those goals it gets a row that leads to its own goal,
      // rather than being left out without a word
      const wit = !ctx.RO && ["all", "life", "res"].includes(st.goal) && items.find((it) => it.slot === "weapon");
      const wpn = !wit || hasPhys(wit) ? "" : `<li class="urow uother"><span class="us">Weapon</span><span class="ut muted">no physical damage to compare</span></li>`;
      const best = (x) => x.list.length ? [...x.list].sort((a, b) => worth(b) - worth(a))[0] : null;
      // doll: a small ▲ +N% on slots with an upgrade for this goal
      document.querySelectorAll("#dollbox .upmark").forEach((e) => e.remove());
      rows.forEach((x) => { const b = best(x); if (!b) return;
        const el = document.querySelector(`#dollbox .slot[data-slot="${CSS.escape(x.it.slot)}"] .cw`);
        if (el) el.insertAdjacentHTML("beforeend", `<span class="upmark" title="Upgrade found: ${T.esc(gainTxt(b))}">▲${st.goal === "all" || x.g !== st.goal ? "" : mine ? " +" + T.fmtN(Math.round(b.gain / mine * 1000) / 10) + "%" : b.pct != null ? " +" + b.pct + "%" : ""}</span>`); });

      const seg = GOALS.map(([g, full, short]) => `<button aria-pressed="${st.goal === g}" data-goal="${g}" title="${full}"><span class="lg">${full}</span><span class="sh">${short}</span></button>`).join("");
      const chips = (name, list, cur, fmt) => `<span class="seg useg">${list.map((v) => `<button aria-pressed="${cur === v}" data-${name}="${v}">${fmt(v)}</button>`).join("")}</span>`;
      // the listing's own armour / evasion / energy shield next to the equipped item's (both at 20% quality, as the trade site lists them)
      const DEFN = { ar: "armour", ev: "evasion", es: "ES" };
      const defLine = (x, it) => { const now = R(it.slot)?.now || {};
        const parts = Object.keys(DEFN).filter((k) => x.defs?.[k] > 0 || now[k] > 0).map((k) => { const a = Math.round(x.defs?.[k] || 0), b = Math.round(now[k] || 0);
          // the change itself, coloured: "832 evasion −32 (−4%) from 864". A defence is what an armour piece is for.
          const d = a - b, pct = b ? Math.round(Math.abs(d) / b * 100) : 0;
          return `<b class="num">${T.fmtN(a)}</b> ${DEFN[k]}${b && d ? ` <b class="${d < 0 ? "dn" : "up"}">${d < 0 ? "−" : "+"}${T.fmtN(Math.abs(d))}${pct ? ` (${d < 0 ? "−" : "+"}${pct}%)` : ""}</b> <span class="fr">from ${T.fmtN(b)}</span>` : b ? " (same as yours)" : !b && a ? ` <b class="up">new</b>` : ""}`; });
        return x.defs && parts.length ? `<div class="udef">${parts.join(" · ")}</div>` : ""; };
      // the listing drawn like an item on the character sheet: name, what it is, defences or damage, then its mods
      const itemCard = (l, s, slot) => {
        const rar = FRAME[l.frame] || "rare", m = l.mods || {}, own = [...(m.e || []), ...(m.c || [])];
        // (the trade site tags words in mods, "[Physical] Damage": read them plain, or no mod counts)
        const as = { base: l.base, mods: [...own, ...(m.f || []), ...(m.d || [])].map(plain), rmods: (m.r || []).map(plain), imp: (m.i || []).map(plain) };
        // quality isn't in a listing: read it off the trade site's own physical DPS, so the range matches the game's
        let w = T.weapon ? T.weapon(as) : null; const q = w?.pdps > 0 && l.ext?.pdps > 0 ? Math.round((l.ext.pdps / w.pdps - 1) * 100) : 0;
        if (l.quality > 0) as.quality = l.quality; else if (q > 0 && q <= 40) as.quality = q;   // helper 1.0.8+ sends quality and sockets
        const line = ([n, v, c]) => `<div class="tt-def"><span class="k">${n}: </span><span class="w num ${c || ""}">${v}</span></div>`;
        const defs = Object.entries({ ar: "Armour", ev: "Evasion Rating", es: "Energy Shield" }).filter(([k]) => (s?.defs?.[k] ?? l.ext?.[k]) > 0).map(([k, n]) => [n, T.fmtN(Math.round(s?.defs?.[k] ?? l.ext[k]))]);   // the figure the card compares with yours
        const side = [...(m.n || []).map((t) => [t, "en"]), ...(m.r || []).map((t) => [t, "rn"]), ...(m.i || []).map((t) => [t, "im"])];
        const div = (t, c) => `<div class="${c}">${T.esc(plain(t))}</div>`;
        const TG = ["e", "f", "d"].some((k) => (l.tm?.[k] || []).some(Boolean));   // helper 1.0.12+ sends tiers: then every line gets the tier gutter
        const tdiv = (t, c, k, i) => (TG ? T.tierRow(c, T.esc(plain(t)), l.tm?.[k]?.[i], plain(t)) : div(t, c));
        return { rarity: rar, html: `<div class="tt-h"><div class="nm">${T.esc(l.name || l.base)}</div>${l.name && l.base !== l.name ? `<div class="bs">${T.esc(l.base)}</div>` : ""}</div>
          <div class="tt-b"><div><span class="k">${rar[0].toUpperCase() + rar.slice(1)} · </span><span class="w">${LBL[slot] || ""}</span>${l.ilvl ? `<span class="k"> · item level ${l.ilvl}</span>` : ""}</div>
          ${defs.map(line).join("")}${(T.gearLines ? T.gearLines(as) : []).map(line).join("")}${l.sockets > 0 ? line(["Sockets", l.sockets]) : ""}${l.req ? `<div class="tt-def"><span class="k">Requires: </span><span class="w">Level <span class="num"${ctx.level && l.req > ctx.level ? ' style="color:var(--neg)"' : ""}>${l.req}</span></span></div>` : ""}<hr>
          ${side.length ? `<div class="tt-mods tt-side">${side.map(([t, c]) => div(t, c)).join("")}</div><hr>` : ""}
          <div class="tt-mods${TG ? " tg" : ""}">${(m.e || []).map((t, i) => tdiv(t, "", "e", i)).join("")}${(m.c || []).map((t) => tdiv(t, "", "c", -1)).join("")}${(m.f || []).map((t, i) => tdiv(t, "fr", "f", i)).join("")}${(m.d || []).map((t, i) => tdiv(t, "ds", "d", i)).join("")}${l.corrupted ? (TG ? T.tierRow("cor", "Corrupted") : '<div class="cor">Corrupted</div>') : ""}</div><hr>
          <div class="big">${l.div != null ? T.price(l.div) : `${T.esc(String(l.amount))} ${T.esc(l.currency || "")}`}</div></div>` };
      };
      const card = (x, it) => {
        const l = x.l, rar = FRAME[l.frame] || "rare";
        // as on the item card: enchantments, runes and implicits first, a rule, then the item's own mods
        const sideM = [...(l.mods.n || []).map((t) => [t, "en"]), ...(l.mods.r || []).map((t) => [t, "rn"]), ...(l.mods.i || []).map((t) => [t, "im"])];
        const mods = ["e", "c", "f", "d"].flatMap((k) => (l.mods[k] || []).map((m, i) => [m, l.tm?.[k]?.[i]]));   // [line, its tier]
        // what drops: shown in red so a trade-off is obvious; gains beyond the headline are left out (less to read)
        // a resistance that stays at its cap after the swap is no loss: shown grey. One that drops below it: red, with the new figure.
        const dl = defLine(x, it);   // says what armour, evasion and ES do: those aren't repeated among the losses
        const losses = Object.entries(x.diff).filter(([k, v]) => v < 0 && k !== "all" && k !== "esm" && DIFF[k] && !(k === "res" && CS?.res) && !(dl && ["ar", "ev", "es", "esp"].includes(k)))
          .slice(0, 4).map(([k, v]) => { const ra = resAfter(k, v);
            return ra === false ? `<span class="okd">−${T.fmtN(vNum(Math.abs(v)))} ${DIFF[k]}, still capped</span>`
              : ra ? `<span class="dn">${DIFF[k]} ${ra[0]}% → ${ra[1]}%</span>` : `<span class="dn">−${T.fmtN(vNum(Math.abs(v)))} ${DIFF[k]}</span>`; }).join("");
        const you = CS?.life && x.diff.life && st.goal !== "life" ? `Your life ${T.fmtN(CS.life)} → ${T.fmtN(Math.round(CS.life + x.diff.life))} (${x.diff.life > 0 ? "+" : "−"}${T.fmtN(Math.abs(Math.round(x.diff.life / CS.life * 1000) / 10))}%)` : "";
        return `<li class="ucard">
          <div class="uh" data-tip="${T.esc(it.slot)}|${T.esc(l.iid || "")}"><span class="unm r-${rar}">${T.esc(l.name || l.base)}${l.name && l.base && l.base !== l.name ? ` <small class="ubase">${T.esc(l.base)}</small>` : ""}</span><span class="upx">${l.div != null ? T.price(l.div) : `${T.esc(String(l.amount))} ${T.esc(l.currency || "")}`}</span></div>
          <div class="ugain">${gainTxt(x)}</div>
          ${dl}
          ${losses ? `<div class="uloss">${losses}</div>` : ""}
          ${you ? `<div class="uyou">${you}</div>` : ""}
          <div class="ufoot"><details class="umods"><summary>Mods</summary>${sideM.length ? `<ul class="uside">${sideM.map(([m, c]) => `<li class="${c}">${T.esc(plain(m))}</li>`).join("")}</ul>` : ""}${mods.some(([, t]) => t) ? `<ul class="utl">${mods.map(([m, t]) => `<li>${T.tierTag(t, plain(m)) || "<i></i>"}<span>${T.esc(plain(m))}</span></li>`).join("")}</ul>` : `<ul>${mods.map(([m]) => `<li>${T.esc(plain(m))}</li>`).join("")}</ul>`}</details>
            ${SH ? "" : l.instant ? `<span class="uinst" title="Bought on the spot through the trade site; the seller need not be online">Instant buyout${l.fee > 0 ? ` · <b class="num">${T.fmtN(l.fee)}</b> gold` : ""}</span>`
              : `<span class="${l.online ? "on" : "off"}" title="${l.online ? "Seller online" : "Seller offline"} (an in-person trade)">${l.online ? "●" : "○"}</span>`}
            <a class="btn sm utr" href="https://www.pathofexile.com/trade2/search/poe2/${encodeURIComponent(league)}/${encodeURIComponent(R(it.slot).searchId)}" target="_blank" rel="noopener" data-one="${T.esc(it.slot)}" data-iid="${T.esc(l.iid || "")}">Trade ↗</a></div>
        </li>`;
      };
      const row = (x) => {
        const r = x.r, b = best(x), open = UP.open === x.it.slot && x.list.length;
        const stale = r && r.goal !== x.g;
        const old = r && !stale && due(r, x.g, x.it.slot);     // same goal, other settings
        const st2 = UP.busy && UP.state?.[x.it.slot];
        const hid = r && !stale ? better(r).length - x.list.length : 0;     // better, but would uncap a resistance
        const why = r && !stale && !x.list.length ? (r.err ? "couldn't read the results" : !r.total ? "nothing better listed"
          : hid ? `${hid} better, but each would uncap a resistance`
          : (r.scores || []).some((s) => s.gain > 0) ? `nothing under ${st.budget} div` : "nothing better found") : "";
        return `<li class="urow${open ? " open" : ""}${b ? " has" : ""}" data-slot="${T.esc(x.it.slot)}">
          <button class="uhead" data-open="${T.esc(x.it.slot)}"${x.list.length ? "" : " disabled"} aria-expanded="${!!open}">
            <span class="us">${LBL[x.it.slot]}</span>
            <span class="ut">${st2 === "searching" ? '<span class="spin">⧗</span> searching…' : st2 === "queued" ? '<span class="muted">queued</span>'
              : b ? `<span class="ubest">${gainTxt(b)}</span>`
              : why ? `<span class="muted">${why}</span>`
              : stale ? `<span class="muted">found for ${T.esc(goalName(r.goal))}</span>`
              : x.skip ? `<span class="muted">your unique: skipped by Scan</span>` : `<span class="muted">not searched yet</span>`}</span>
            ${b ? `<span class="upx">${T.price(b.l.div)}</span>` : ""}
            ${x.list.length ? `<span class="chev" aria-hidden="true">›</span>` : ""}</button>
          ${!UP.busy && ok && !ctx.RO ? `<button data-go="${T.esc(x.it.slot)}" class="ugo${old ? " due" : ""}" title="${old ? "Settings changed since this search: search again" : r && !stale ? "Search again" : "Find upgrades for this slot"}" aria-label="${r && !stale ? "Search again" : "Find upgrades"}">${r && !stale ? "↻" : "Search"}</button>` : ""}
          ${open ? `<div class="unow">${r?.now ? T.esc(nowTxt(r.now, x.g)) : ""} · ${x.list.length} better found${r.mode === "cheap" ? " (cheapest first)" : ""}${hid ? ` · ${hid} more would uncap a resistance` : ""}</div>
            <div class="usort"><span class="seg useg">${[["value", "Best value", "Most gained for the price"], ["gain", "Biggest gain", ""], ["cheap", "Cheapest", ""]].map(([k, t, tip]) => `<button aria-pressed="${UP.sort === k}" data-sort="${k}"${tip ? ` title="${tip}"` : ""}>${t}</button>`).join("")}</span></div>
            <ul class="ucards">${x.list.slice(0, nShown(x.it.slot)).map((c) => card(c, x.it)).join("")}</ul>
            ${x.list.length > nShown(x.it.slot) ? `<button class="lnk umore" data-all="${T.esc(x.it.slot)}">Show ${Math.min(8, x.list.length - nShown(x.it.slot))} more</button><span class="muted umoreof"> of ${x.list.length - nShown(x.it.slot)}</span>` : ""}` : ""}
        </li>`;
      };
      // across slots: the three best buys for this goal, and what taking every slot's best would add
      const buys = rows.filter((x) => x.g === st.goal).map((x) => ({ x, b: best(x) })).filter((y) => y.b).sort((p, q) => worth(q.b) - worth(p.b));
      const sumGain = buys.reduce((a, y) => a + y.b.gain, 0), sumDiv = buys.reduce((a, y) => a + (y.b.l.div || 0), 0);
      const buysHtml = buys.length >= 2 ? `<div class="ubuys"><div class="ubh">Best buys</div>
        ${buys.slice(0, 3).map((y) => `<button class="ubuy" data-buy="${T.esc(y.x.it.slot)}"><span class="us">${LBL[y.x.it.slot]}</span><span class="ubest">${gainTxt(y.b)}</span><span class="upx">${T.price(y.b.l.div)}</span></button>`).join("")}
        ${st.goal !== "all" && buys.length > 1 ? `<div class="ubsum">All ${buys.length} slots: +${T.fmtN(vNum(sumGain))} ${UNIT[st.goal]}${mine ? ` (+${T.fmtN(Math.round(sumGain / mine * 1000) / 10)}% of yours)` : ""} for ${T.price(sumDiv)}</div>` : ""}</div>` : "";
      // a resistance under its cap matters more than anything this panel can add: say so
      const low = CS?.res ? ELE.filter((k) => CS.res[k] && CS.res[k][0] < 75 && !CS.res[k][1]).map((k) => `${k} ${CS.res[k][0]}%`) : [];
      const lowHtml = low.length && st.goal !== "res" ? `<p class="unote ulow">Your ${low.join(", ")} resistance is under the 75% cap. <button class="lnk" data-goal="res">Search for resistances</button></p>` : "";
      const todo = rows.filter((x) => !x.skip && due(x.r, x.g, x.it.slot));
      const n = todo.length || rows.filter((x) => !x.skip).length;
      const olds = rows.some((x) => x.r && x.r.goal === x.g && due(x.r, x.g, x.it.slot));
      const gl = GOALS.find((g) => g[0] === st.goal)[1];
      const summary = `${gl} · best up to ${st.budget} div each · at least +${Math.round(st.gain * 100)}%${st.keep && st.goal !== "all" && st.goal !== "res" ? " · keeps your res" : ""}${st.nouniq ? " · no uniques" : ""}${((k) => (k.length ? ` · keeps ${k.map((it) => LBL[it.slot]).join(", ")} implicit${k.length > 1 ? "s" : ""}` : ""))(impItems.filter((it) => st.impKeep?.[it.slot]))}${ctx.level && !ahead() ? " · wearable now" : ""}`;
      // each setting stays whole: the line breaks between settings, never inside one ("no / uniques")
      const sumHtml = summary.split(" · ").map((s, i, all) => `<span style="white-space:nowrap">${T.esc(s)}${i < all.length - 1 ? " ·" : ""}</span>`).join(" ");
      const keeps = [st.goal !== "all" && st.goal !== "life" && "at least half an item's life",
        items.some((it) => it.slot === "boots") && "movement speed on boots",
        items.some((it) => (R(it.slot)?.now?.spirit || 0) > 0 || [...(it.mods || []), ...(it.imp || [])].some((m) => /to Spirit/i.test(m))) && "spirit",
        items.some((it) => (it.mods || []).some((m) => /to Level of/i.test(m))) && "+skill levels"].filter(Boolean);
      box.innerHTML = SH ? `
        <p class="unote ushared"><b>${sumHtml}</b><br>Scanned ${T.ago(SH.at)}. Listings sell, so check each one on the trade site before buying.</p>
        ${buysHtml}
        <ul class="urows">${wpn}${rows.map(row).join("") || `<li class="empty">No upgrades were found.</li>`}</ul>` : `
        <div class="ugoal seg" role="group" aria-label="Goal">${seg}</div>
        <label class="ugoalsel"><span class="ul">Goal</span><select id="ugoalsel">${GOALS.map(([g, full]) => `<option value="${g}"${st.goal === g ? " selected" : ""}>${full}</option>`).join("")}</select></label>
        <details class="uset"${UP.setOpen ? " open" : ""}><summary><span>${sumHtml}</span><span class="uedit">Change</span></summary>
          <div class="uopt"><span class="ul">At least</span>${chips("gain", [0.05, 0.1, 0.2, 0.3], st.gain, (v) => `+${Math.round(v * 100)}%`)}</div>
          <div class="uopt"><span class="ul">Price up to</span>${chips("budget", [0.2, 1, 5, 20, 50], st.budget, (v) => `${v} div`)}<span class="muted ueach">each</span></div>
          ${ctx.level ? `<div class="uopt"><span class="ul">Wearable</span>${chips("wear", [0, 5], ahead(), (v) => (v ? "within 5 levels" : "now"))}</div>` : ""}
          ${st.goal !== "all" && st.goal !== "res" ? `<label class="ukeep"><input type="checkbox" id="ukeep"${st.keep ? " checked" : ""}> Keep my resistances</label>` : ""}
          <label class="ukeep"><input type="checkbox" id="unouniq"${st.nouniq ? " checked" : ""}> Don't suggest uniques</label>
          ${sugs.length ? `<div class="uopt uimps usug"><span class="ul" title="Mods that other players wear in that slot and your item lacks. Choose one and upgrades for that slot must have it.">Suggested mods</span><span class="uchips">${sugs.map((s) =>
            `<button class="uchip" aria-pressed="${slotWant(s.slot).includes(s.mod)}" data-want="${T.esc(s.slot)}|${T.esc(s.mod)}" title="On ${s.n} of ${s.of} ${LBL[s.slot].toLowerCase().replace(/ \d$/, "")} items ${WHO(s).replace(/^all players wear$/, "that players wear")}. Click to require it: upgrades for this slot must then have it, and may give less of your goal.">${LBL[s.slot]} · ${T.esc(modName(s.mod))} <small>${Math.round(s.share * 100)}%</small></button>`).join("")}</span></div>` : ""}
          ${impItems.length ? `<div class="uopt uimps"><span class="ul">Keep implicit on</span><span class="uchips">${impItems.map((it) =>
            `<button class="uchip" aria-pressed="${!!st.impKeep?.[it.slot]}" data-imp="${T.esc(it.slot)}" title="Upgrades for this slot must have this implicit, at your roll or better">${LBL[it.slot]} · ${T.esc(impS(it).map(plain).join(", "))}</button>`).join("")}</span></div>` : ""}
          ${CS?.res ? `<label class="ukeep" title="Uses the resistances PoB worked out for this character"><input type="checkbox" id="usafe"${safeOnly ? " checked" : ""}> Hide items that would uncap a resistance</label>` : ""}
          ${items.some((it) => !Array.isArray(it.imp)) || (!CS && !ctx.paste) ? `<ul class="unote ubul">
            ${items.some((it) => !Array.isArray(it.imp)) ? "<li>Imported before implicits were kept: import this character again to count them.</li>" : ""}
            ${!CS && !ctx.paste ? "<li>Import this character again to see gains as a share of its life and which swaps would uncap a resistance.</li>" : ""}
          </ul>` : ""}
          <details class="uhow"><summary>How upgrades are picked</summary>
          <ul class="unote ubul">
            <li>Shows the strongest items within your price, of the same armour type as yours${ctx.level ? `, wearable ${ahead() ? "by level " + Math.min(100, ctx.level + ahead()) : "now (level " + ctx.level + ")"}` : ""}.</li>
            ${st.goal === "all" ? "<li>Life, resistance and energy shield count together, so one may drop a little. Armour counts all its energy shield, not just the mod.</li>" : ""}${st.goal === "dps" ? "<li>The weapon's own physical DPS, not your skills' damage.</li>" : ""}
            <li>Life and resistance from runes isn't counted, yours or theirs: you socket your own.</li>
            ${keeps.length ? `<li>Always kept: ${keeps.join(", ")}.</li>` : ""}
            <li>Listings sell and change: check an item on the trade site before buying.</li>
          </ul>
          </details>
        </details>
        ${ctx.RO ? `<p class="unote">Upgrades search with your own trade login: import the character to use them.</p>`
          : !hv ? `<p class="unote">${T.helperNeed()}</p>`
          : !ok ? `<p class="unote">Upgrades need helper 1.0 (you have ${T.esc(hv)}). Your browser updates it on its own within a day, or reinstall it from the store.</p>`
          : UP.busy ? `<p class="ubusy"><span class="spin">⧗</span> ${T.esc(UP.msg || "Searching…")} <button class="lnk" id="ustop">Stop</button></p>`
          : `<div class="uscanrow"><button class="btn${todo.length ? " primary" : ""}" id="uscan">${todo.length ? `Scan ${n} slot${n === 1 ? "" : "s"}` : "Scan again"}</button><span class="muted">${olds && todo.length ? "settings changed · " : ""}about ${Math.max(1, Math.round(n * 8 / 60))} min</span></div>`}
        ${lowHtml}${buysHtml}
        <ul class="urows">${wpn}${rows.map(row).join("") || `<li class="empty">No equipped item fits this goal.</li>`}</ul>`;
      box.querySelector(".uset")?.addEventListener("toggle", (e) => { UP.setOpen = e.target.open; });

      const rer = () => CostUpgrades.render(box, ctx);
      // phones: the goal is a dropdown (nine buttons don't fit on one line)
      box.querySelector("#ugoalsel")?.addEventListener("change", (e) => { const b = box.querySelector(`[data-goal="${e.target.value}"]`); b && b.click(); });
      box.querySelectorAll("[data-goal]").forEach((b) => b.onclick = async () => {
        st.goal = b.dataset.goal; UP.open = null; save(); rer();
        // listings found for another goal: score them for this one too (no new search needed to compare)
        for (const x of items) { const r = R(x.slot), g = G(x); if (!r || r.goal === g || !r.listings?.length) continue;
          if (!eligible(g, x, r.now)) continue;
          try { const sc = await T.live.upScore(x, g, r.listings); st.res[x.slot + "|" + league] = { ...r, goal: g, scores: sc, rescored: true }; save(); rer(); } catch {} }
      });
      box.querySelectorAll("[data-wear]").forEach((b) => b.onclick = () => { st.wear = +b.dataset.wear; save(); rer(); });
      box.querySelectorAll("[data-gain]").forEach((b) => b.onclick = () => { st.gain = +b.dataset.gain; save(); rer(); });
      box.querySelector("#ukeep")?.addEventListener("change", rer);
      box.querySelectorAll("[data-budget]").forEach((b) => b.onclick = () => { st.budget = +b.dataset.budget; save(); rer(); });
      box.querySelector("#ukeep")?.addEventListener("change", (e) => { st.keep = e.target.checked; save(); });
      // excluding uniques: hide them from results already found now; new searches leave them out entirely
      box.querySelector("#usafe")?.addEventListener("change", (e) => { st.safe = e.target.checked; save(); rer(); });
      box.querySelector("#unouniq")?.addEventListener("change", (e) => { st.nouniq = e.target.checked; save(); rer(); });
      box.querySelectorAll("[data-want]").forEach((b) => b.onclick = () => { const [slot, mod] = [b.dataset.want.slice(0, b.dataset.want.indexOf("|")), b.dataset.want.slice(b.dataset.want.indexOf("|") + 1)];
        const cur = st.want?.[slot] || []; st.want = { ...(st.want || {}), [slot]: cur.includes(mod) ? cur.filter((m) => m !== mod) : [...cur, mod].slice(-3) }; save(); rer(); });
      box.querySelectorAll("[data-imp]").forEach((b) => b.onclick = () => { st.impKeep = { ...(st.impKeep || {}), [b.dataset.imp]: !st.impKeep?.[b.dataset.imp] }; save(); rer(); });
      box.querySelectorAll("[data-open]").forEach((b) => b.onclick = () => { UP.open = UP.open === b.dataset.open ? null : b.dataset.open; rer(); });
      box.querySelectorAll("[data-all]").forEach((b) => b.onclick = () => { UP.more = { slot: b.dataset.all, n: nShown(b.dataset.all) + 8 }; rer(); });
      box.querySelectorAll("[data-buy]").forEach((b) => b.onclick = () => { UP.open = b.dataset.buy; UP.more = null; rer();
        box.querySelector(`.urow[data-slot="${CSS.escape(b.dataset.buy)}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" }); });
      // pointing at an upgrade's name shows the item as the character sheet shows yours (phones keep the mod list)
      box.querySelectorAll("[data-tip]").forEach((h) => { if (!ctx.tip) return;
        h.addEventListener("mouseenter", () => { const [slot, iid] = h.dataset.tip.split("|"), r = R(slot), i = (r?.listings || []).findIndex((l) => (l.iid || "") === iid);
          if (i >= 0) ctx.tip.show(h, itemCard(r.listings[i], r.scores?.[i], slot), slot); });
        h.addEventListener("mouseleave", () => ctx.tip.hide()); });
      box.querySelectorAll("[data-sort]").forEach((b) => b.onclick = () => { UP.sort = b.dataset.sort; rer(); });
      // "Trade": the trade site has no link to one listing, so search for exactly it: its base type, rarity, item level,
      // name (uniques) and exact asking price, plus the scan's own filters when we have them. That leaves that listing.
      box.querySelectorAll("[data-one]").forEach((a) => a.onclick = async (e) => {
        const r = R(a.dataset.one), l = r?.listings?.find((x) => x.iid === a.dataset.iid);
        if (!l || !(l.amount > 0) || !l.currency) return;   // nothing to pin it down by: open the whole search (the link)
        e.preventDefault();
        const q = r.query ? JSON.parse(JSON.stringify(r.query)) : { query: { status: { option: "available" }, stats: [] }, sort: { price: "asc" } };
        const f = q.query.filters = q.query.filters || {};
        q.query.type = l.base;
        if (l.frame === 3 && l.name) q.query.name = l.name;
        f.type_filters = { filters: { ...(f.type_filters?.filters || {}), rarity: { option: l.frame === 3 ? "unique" : l.frame === 1 ? "magic" : "rare" } } };
        if (l.ilvl) f.misc_filters = { filters: { ...(f.misc_filters?.filters || {}), ilvl: { min: l.ilvl, max: l.ilvl } } };
        f.trade_filters = { filters: { price: { option: l.currency, min: l.amount, max: l.amount } } };
        const link = () => `https://www.pathofexile.com/trade2/search/poe2/${encodeURIComponent(league)}?q=${encodeURIComponent(JSON.stringify(q))}`;
        // without the helper the tab must open on the click itself (a later window.open is blocked as a pop-up)
        if (!T.live.helper.version) return void T.live.openTrade({ key: "up-" + a.dataset.one, strict: q }, league, link());
        // Same base, level and price still left several rings to look through: also require the listing's own mods
        // at its own rolls (our API's "as good as this one" search for it), which leaves that listing.
        const own = [...(l.mods?.e || []), ...(l.mods?.c || []), ...(l.mods?.f || []), ...(l.mods?.d || [])].map(plain).slice(0, 20);
        if (own.length && l.frame !== 3) {
          try {
            const res = await fetch(`${T.live.api}/v1/query`, { method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(2500),
              body: JSON.stringify({ league, peek: true, item: { base: l.base, rarity: l.frame === 1 ? "magic" : "rare", mods: own } }) });
            const exact = res.ok ? (await res.json()).ceil?.query?.stats : null;
            if (Array.isArray(exact) && exact.length) q.query.stats = [...(q.query.stats || []), ...exact];
          } catch { /* our API didn't answer in time: the search by base, level and price opens as before */ }
        }
        T.live.openTrade({ key: "up-" + a.dataset.one, strict: q }, league, link());
      });
      box.querySelector("#ustop")?.addEventListener("click", () => window.postMessage({ source: "coe-page", type: "stop" }, location.origin));

      // Our API sends each search in up to three forms, best first (strongest first without runes, strongest first
      // by the trade site's totals, cheapest first). lvl = how many forms the trade site has refused in this browser:
      // a refusal (HTTP 400) moves the rest of the scan, and later scans, to the next form.
      const scan = async (slots, lvl = +(sessionStorage.getItem("cost.uplvl") || 0)) => {
        const jobs = [];
        const form = (q) => (q.alts && q.alts[Math.min(lvl, q.alts.length - 1)]) || { mode: "best", query: q.query };
        UP.busy = true; UP.state = {}; UP.msg = "Building searches…"; rer();
        for (const s of slots) {
          const it = items.find((x) => x.slot === s), g = G(it);
          try { const q = await T.live.upQuery(it, league, g, st.gain, st.budget, st.keep, st.nouniq, ahead(), slotImp(s), slotWant(s));
            const f = form(q);
            jobs.push({ key: s, goal: g, ran: cfg(g, s), want: slotWant(s), base: it.base, query: f.query, mode: f.mode, more: (q.alts || []).length - 1 > lvl, meta: q }); UP.state[s] = "queued"; }
          catch { /* API didn't answer for this one: skip it */ }
        }
        // nothing to search (no slot, or our API refused every item): say so rather than doing nothing
        if (!jobs.length) { UP.busy = false; UP.msg = ""; rer();
          return document.querySelector("#upg")?.insertAdjacentHTML("afterbegin", `<p class="unote neg">${slots.length ? "Couldn't build a search for " + slots.map((s) => LBL[s].toLowerCase()).join(", ") + ". Try again in a minute." : "Nothing here to search for this goal."}</p>`); }
        UP.msg = `Searching 1 of ${jobs.length}…`; rer();
        window.CoeCard?.start(jobs.map((x) => LBL[x.key]));        // the same progress card as a pricing run
        T.live.upgrade(jobs, league, async (ev) => {
          const j = jobs[ev.index];
          if (!(ev.type === "stopped" && ev.code === "http" && jobs[ev.index || 0]?.more)) window.CoeCard?.event(ev);   // (a refused form is retried below)
          if (ev.type === "progress" && j) { UP.state[j.key] = "searching"; UP.msg = `Searching ${LBL[j.key]} (${ev.index + 1} of ${jobs.length})…`; rer(); }
          if (ev.type === "waiting") { UP.msg = `Waiting ${ev.seconds} s for the trade site's limit…`; rer(); }
          if (ev.type === "result" && j) {
            const it = items.find((x) => x.slot === j.key);
            // a currency the helper couldn't convert: use the site's rates
            const rate = Object.fromEntries(T.snap.currency.map((c) => [c.id, c.div])); rate.divine = 1;
            (ev.listings || []).forEach((l) => { if (l.div == null && l.amount > 0 && rate[l.currency] > 0) l.div = Math.round(l.amount * rate[l.currency] * 1000) / 1000; });
            let scores = [], err = null;
            try { scores = await T.live.upScore(it, j.goal, ev.listings || []); } catch (e) { err = String(e.message || e); }
            st.res[j.key + "|" + league] = { goal: j.goal, at: Date.now(), total: ev.total, searchId: ev.searchId, listings: ev.listings || [],
              scores, err, now: j.meta.now, target: j.meta.target, query: j.query, cfg: j.ran, mode: j.mode, want: j.want?.length ? j.want : undefined };
            UP.state[j.key] = "done"; save(); rer();
          }
          if (ev.type === "stopped" && ev.code === "http" && jobs[ev.index || 0]?.more) {
            sessionStorage.setItem("cost.uplvl", lvl + 1);
            UP.busy = false; return scan(jobs.slice(ev.index || 0).map((x) => x.key), lvl + 1);
          }
          if (ev.type === "stopped" || ev.type === "done") {
            UP.busy = false; UP.msg = ""; rer();
            if (ev.type === "stopped" && ev.code && ev.code !== "user") box.insertAdjacentHTML("afterbegin", `<p class="unote neg">${T.esc(ev.message || "Stopped.")}</p>`);
          }
        });
      };
      box.querySelector("#uscan")?.addEventListener("click", () => scan((todo.length ? todo : rows.filter((x) => !x.skip)).map((x) => x.it.slot)));
      box.querySelectorAll("[data-go]").forEach((b) => b.onclick = () => scan([b.dataset.go]));
    },
  };
})();
