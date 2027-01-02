/* Cost — price confidence scoring.
   A score (0-100) says how much to trust a price, and every point lost comes with a reason.
   Bars: 1 = 1-24, 2 = 25-49, 3 = 50-74, 4 = 75+. 0 bars = no price at all.

   Sources and their ceilings:
     paid     what the user logged             100  (it is the real price)
     ninja    poe.ninja unique price            95
     comps    trade comparables for a rare      70  (never 4 bars: rares are guesses)
   Signals:
     listings   more listings = a real market. log scale, 1 -> 0, 200+ -> 1
     trend      7-day move. >25% = moving, >100% = unstable
     outlier    unique priced >10x anything else in its slot on <100 listings, and no other
                variant of it agrees -> likely price-fixed
     floor      at poe.ninja's ~1 ex floor: price is "almost nothing", not a precise number
     spread     comps only: how far apart the comparable asking prices are
     match      comps only: share of the item's key mods the comparables matched            */
(() => {
  const T = window.Cost;
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const liquidity = (n) => clamp(Math.log10(Math.max(n || 0, 1)) / Math.log10(200));
  const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))]; };

  function peers() { // top two well-listed uniques per category, cached per snapshot
    if (T._peerSnap === T.snap) return T._peers;
    const top = {};
    for (const u of T.snap.uniques) {
      if ((u.listingCount || 0) < 10) continue;
      const t = (top[u.category] ||= []);
      if (!t.some((x) => x.name === u.name)) t.push(u);
      t.sort((a, b) => b.primaryValue - a.primaryValue); t.length = Math.min(t.length, 2);
    }
    T._peerSnap = T.snap; T._peers = top;
    return top;
  }

  function trendFactor(tr, why) {
    const a = Math.abs(tr ?? 0);
    if (a > 100) { why.push([`Price moved ${T.fmtN(tr)}% this week: unstable`, -1]); return 0.55; }
    if (a > 25) { why.push([`Price moved ${T.fmtN(tr)}% this week`, -1]); return 0.8; }
    if (tr != null) why.push([`Steady price this week (${tr > 0 ? "+" : ""}${T.fmtN(tr)}%)`, 1]);
    return 1;
  }

  T.scoreUnique = (u) => {
    const why = [];
    if (!u || u.primaryValue == null) return { score: 0, why: [["No price for this item in this league", -1]] };
    const n = u.listingCount || 0, L = liquidity(n);
    why.push([`${n} listing${n === 1 ? "" : "s"}${n < 5 ? ": thin market" : n >= 200 ? ": deep market" : ""}`, n >= 50 ? 1 : n < 5 ? -1 : 0]);
    let f = trendFactor(u.trend, why);
    const top = peers()[u.category] || [], peer = top.find((x) => x.name !== u.name);
    const ratio = peer ? u.primaryValue / peer.primaryValue : 0;
    const twin = T.snap.uniques.find((x) => x.name === u.name && x !== u && (x.listingCount || 0) >= 3 &&
      Math.abs(x.primaryValue / u.primaryValue - 1) < 0.3);
    let flag = null;
    if (ratio > 10 && n < 100 && !twin) {
      flag = "outlier";
      why.push([`${T.fmtN(ratio)}× the next ${u.category.replace(/[\[\]]/g, "").split("|").pop()} (${peer.name}) on only ${n} listings: may be price-fixed`, -1]);
      f *= 0.35;
    } else if (ratio > 10 && twin) why.push([`High for its slot, but the ${twin.baseType} version agrees`, 1]);
    if (T.toUnits(u.primaryValue).ex < 1.5) why.push(["At the ~1 ex price floor: worth almost nothing", 0]);
    return { score: Math.round(95 * (0.15 + 0.85 * L) * f), why, flag };
  };

  T.scoreComps = (it) => {
    const why = [], c = it.comps || [], n = it.listings || c.length;
    if (!c.length) return { score: 0, why: [["No comparable listings found", -1]] };
    const L = liquidity(n), med = median(c), spread = (q(c, 0.75) - q(c, 0.25)) / med, m = it.match ?? 0.5;
    why.push([`${n} comparable listing${n === 1 ? "" : "s"}`, n >= 15 ? 1 : n < 5 ? -1 : 0]);
    why.push([spread < 0.25 ? "Comparable prices agree closely" : spread < 0.6 ? `Comparable prices spread ±${T.fmtN(spread * 50)}%` : "Comparable prices disagree a lot", spread < 0.25 ? 1 : spread < 0.6 ? 0 : -1]);
    why.push([`Comparables match ${Math.round(m * 100)}% of this item's key mods`, m >= 0.75 ? 1 : m < 0.5 ? -1 : 0]);
    why.push(["Rare item: an estimate, never certain", 0]);
    const score = 70 * (0.25 + 0.75 * L) * (1 - 0.5 * clamp(spread)) * (0.5 + 0.5 * m);
    return { score: Math.round(score), why, flag: spread >= 0.6 || m < 0.5 ? "weak" : null };
  };

  /* Live rare price: from the player's own helper search ("you") or other players' searches ("shared").
     What makes a rare's price trustworthy is not how many listings were counted but what they say:
       depth   how many listings the search matched in all (7 000 = a real market, 4 = thin)
       wall    how many stand at about the cheapest price (one lone cheap listing is a seller's guess)
       close   how like the item the cheapest comparables are (their life and resistances against its own)
       ceil    what the cheapest item AT LEAST as good costs: near the price = a tight range
       left    similar listings that recently left the market near this price: someone paid about that
     An item at the price floor with a deep market is a sure thing too: sure to be cheap. */
  const ptxt = (d) => { const u = T.pickUnit(d); return `${T.fmtN(T.toUnits(d)[u])} ${{ ex: "exalted", chaos: "chaos", div: "divine" }[u]}`; };
  /* Few listings to go on (under FEW) is a rough guess, unless they agree: three sellers at about the same price is
     a price, however small the market, and rates up to fair. Hardcore is its own, much smaller market, so it is read
     on its own scale: a market counts as deep from 60 listings (200 in Softcore), thin under 3 (5), and two sellers
     agreeing already lift a few-listings price to fair. Under 3 listings is a rough guess in any league.
     Jewels (jewel = true) are the hardest thing to price: no base or defences to anchor on, a value that depends on
     the build, often one mod carrying it all. So a jewel never rates better than fair, needs three agreeing sellers
     in any league, and is a rough guess when its search had to drop one of its mods (mode other than "strict").
     The exception is a jewel at the price floor of a deep market: that is cheap for sure. */
  const FEW = 6;
  /* An endgame weapon (endW: a weapon that needs level 65 or more) is rare by nature: three to five listings is
     what that market looks like, not a sign of a bad search. Such a price rates fair: never a rough guess, and
     never better than fair either, since a handful of sellers is still a handful. Under 3 stays a rough guess. */
  T.scoreLive = (p, hc = p.hc ?? (T.snap?.league || "").startsWith("HC "), jewel = !!p.jewel, endW = !!p.endW) => {
    const DEEP = hc ? 60 : 200, THIN = hc ? 3 : 5, AGREE = hc && !jewel ? 2 : 3;
    const why = [], priced = p.seen ?? p.prices?.length ?? p.listings ?? 0;
    // p.by: on a shared link, where the sharer's price came from. The sharer's own search rates the same for a visitor as it did for them.
    const own = p.source === "you" || p.by === "you";
    const total = p.total ?? (own ? p.listings : null), n = total ?? p.listings ?? 0;
    // (a shared link says nothing about whose search it was: that isn't the visitor's question)
    if (p.source === "you" || !p.by) why.push([p.source === "you" ? "From your own trade search" : `Shared by ${p.contributors || 1} player${(p.contributors || 1) === 1 ? "" : "s"}' trade searches`, 1]);
    if (total != null) why.push([`${T.fmtN(total)}${total >= 10000 ? "+" : ""} matching listing${total === 1 ? "" : "s"} on the trade site${total >= DEEP ? `: a deep market${hc ? " for Hardcore" : ""}` : total < THIN ? ": a thin market" : ""}`, total >= (hc ? 10 : 30) ? 1 : total < THIN ? -1 : 0]);
    const L = clamp(Math.log10(Math.max(n, 1)) / Math.log10(DEEP));
    let f = 0.45 + 0.55 * L;
    if (p.wall != null && priced > 1) {
      why.push([p.wall >= 4 ? `${p.wall} listings at about this price` : p.wall >= 2 ? `${p.wall} listings at about this price, the rest cost more` : "Only one listing this cheap: the next costs a good deal more", p.wall >= 4 ? 1 : p.wall >= 2 ? 0 : -1]);
      f *= p.wall >= 4 ? 1 : p.wall === 3 ? 0.9 : p.wall === 2 ? 0.78 : 0.6;
    } else if (p.spread != null) {    // prices saved before the listings were kept: how far apart they were
      why.push([p.spread < 0.5 ? "The cheapest listings agree closely" : p.spread < 1.5 ? "The cheapest listings vary" : "The cheapest listings disagree a lot", p.spread < 0.5 ? 1 : p.spread < 1.5 ? 0 : -1]);
      f *= 1 - 0.4 * clamp(p.spread / 2);
    } else f *= 0.85;
    if (p.close != null) {
      why.push([p.close >= 0.9 ? "The cheapest comparables are as good as this item on life and resistances" : `The cheapest comparables have about ${Math.round(p.close * 100)}% of this item's life and resistances`, p.close >= 0.9 ? 1 : p.close < 0.7 ? -1 : 0]);
      f *= 0.6 + 0.4 * p.close;
    } else f *= 0.92;
    if (p.ceil) {
      const r = p.ceil.div ? p.ceil.div / p.div : null;
      if (r == null) why.push(["Nothing at least as good is for sale: the price is a floor, it may be worth more", 0]);
      else if (r <= 2) { why.push([`An item at least as good costs ${ptxt(p.ceil.div)}: a tight range`, 1]); f *= 1.12; }
      else if (r <= 5) why.push([`An item at least as good costs ${T.fmtN(Math.round(r * 10) / 10)}× this price`, 0]);
      else { why.push([`An item at least as good costs ${T.fmtN(Math.round(r))}× this price: a wide range`, -1]); f *= 0.88; }
    }
    if (p.left && p.left.n >= 2 && p.left.div > p.div * 0.5 && p.left.div < p.div * 2) {
      why.push([`${p.left.n} similar listings left the market near this price in the last two weeks`, 1]); f *= 1.1;
    }
    const ageH = (Date.now() - (p.at || Date.now())) / 3600e3;
    if (ageH > 12) { why.push([`Searched ${Math.round(ageH)} h ago: prices may have moved since`, -1]); f *= 0.85; }
    else if (ageH > 2) why.push([`Searched ${Math.round(ageH)} h ago`, 0]);
    if (p.source === "shared" && !own) f *= Math.min(1, 0.8 + 0.07 * (p.contributors || 1));
    why.push(["Rare item: similar listings, not this exact item", 0]);
    let score = Math.min(74, Math.round(84 * f));   // rares top out at 3 bars
    // at the price floor with a deep market: whatever its exact price, it is cheap
    const floor = T.toUnits(p.div).ex < 3 && n >= 50;
    if (floor) { why.unshift(["Dozens of similar items at the price floor: it's worth very little, for sure", 1]); score = Math.max(score, 66); }
    if (p.mode === "mid") why.splice(1, 0, ["Every searched mod required: few close matches, so the price comes from a slightly wider search", 0]);
    if (p.mode === "tight") why.splice(1, 0, ["Close matches only: every searched mod at 90% of this item's roll or better", 1]);
    if (p.mode === "widest") {
      why.unshift(["Few close matches: priced from items that share only its key mods", -1]);
      score = Math.min(score, 49);
    }
    const few = priced < FEW && !floor, agreed = few && priced >= 3 && (p.wall || 0) >= AGREE;
    const scarce = few && endW && priced >= 3;
    if (agreed) {
      why.unshift([`Only ${priced} listings to go on, but ${p.wall} of them agree on the price`, 0]);
      score = Math.min(score, 49);
      if (scarce) score = Math.max(score, 25);
    } else if (scarce) {
      why.unshift([`Only ${priced} listings to go on: normal for an endgame weapon`, 0]);
      score = Math.max(25, Math.min(score, 49));
    } else if (few) {
      why.unshift([`Only ${priced} listing${priced === 1 ? "" : "s"} to go on: a rough guess`, -1]);
      score = Math.min(score, 24);
    }
    const missed = jewel && !floor && p.mode && p.mode !== "strict";
    if (missed) { why.unshift(["Priced from jewels that lack one of its mods: that mod may be the valuable one", -1]); score = Math.min(score, 24); }
    else if (jewel && !floor && score > 49) { why.push(["A jewel's value depends on the build: never better than fair", 0]); score = 49; }
    return { score, why, flag: (few && !agreed && !scarce) || missed ? "weak" : null };
  };
  const END_LEVEL = 65;   // the level from which gear counts as endgame (as in the searches: implicits are required from there)

  T.scorePaid = () => ({ score: 100, why: [["You logged what you paid: the real price", 1]] });

  T.bars = (s) => (s >= 75 ? 4 : s >= 50 ? 3 : s >= 25 ? 2 : s > 0 ? 1 : 0);
  T.confWord = (s) => ["none", "low", "fair", "high", "very high"][T.bars(s)];   // one word per bar count
  T.confVar = (w) => ({ low: "neg", fair: "div", "very high": "ok2" })[w] || "ok";    // the CSS colour of a confidence word
  /* The word for a whole character, from its value-weighted score and the shares of value rated good / fair / low
     (fractions of the total). More than half the value on low-confidence prices is "low" whatever the score, and it
     is only "high" when at least half the value is rated high: a score that just clears 50 on mostly
     fair prices reads "fair". */
  /* `high` counts everything rated high or better; `top` is the share rated very high. "very high" needs the score
     and at least half the value rated very high, else it reads "high". */
  T.overallWord = (score, high, low, top = 0) => { const w = T.confWord(score);
    return low > 0.5 ? "low" : w !== "high" && w !== "very high" ? w : high < 0.5 ? "fair" : w === "very high" && top >= 0.5 ? "very high" : "high"; };
  // the bars for a confidence word (a character's overall rating), 1 to 4 like an item's
  T.wordBars = (w) => { const on = ["low", "fair", "high", "very high"].indexOf(w) + 1;
    return `<span class="conf l${on}" style="cursor:default">${[0, 1, 2, 3].map((i) => `<i class="${i < on ? "on" : ""}"></i>`).join("")}</span>`; };
  T.confHtml = (r) => {
    const on = T.bars(r.score), tip = `Confidence ${r.score}/100 (${T.confWord(r.score)})\n` + r.why.map(([t, d]) => (d > 0 ? "+ " : d < 0 ? "− " : "· ") + t).join("\n");
    return `<span class="conf l${on}${r.flag === "outlier" ? " warn" : ""}" title="${T.esc(tip)}" tabindex="0">${[0, 1, 2, 3].map((i) => `<i class="${i < on ? "on" : ""}"></i>`).join("")}${r.flag === "outlier" ? T.skull("flag") : ""}</span>`;
  };
  T.whyHtml = (r) => `<div class="why"><div class="why-h"><span class="num">${r.score}</span>/100 · ${T.confWord(r.score)} ${T.confHtml(r)}</div>
    <ul>${r.why.map(([t, d]) => `<li class="${d > 0 ? "up" : d < 0 ? "down" : "muted"}">${d > 0 ? "+" : d < 0 ? "−" : "·"} ${T.esc(t)}</li>`).join("")}</ul></div>`;

  // one entry point for an equipped item. Confidence is for the MARKET value; a logged paid price is shown beside it at 100
  T.appraise = (it) => {
    if (it.rarity === "unique") {
      const u = T.unique(it.name, it.base), r = T.scoreUnique(u);
      return { div: u?.primaryValue ?? null, src: "ninja", n: u?.listingCount, conf: r, u };
    }
    if (it._live?.price) return { div: it._live.price.div, src: "live", n: it._live.price.listings, conf: T.scoreLive(it._live.price, undefined, /^jewel/.test(it.slot || ""), (it.req || 0) >= END_LEVEL && !!T.weapon?.(it)) };
    if (!it.est && !(it.comps || []).length) return { div: null, src: "none", n: 0,
      conf: { score: 0, why: [[`${it.rarity === "magic" ? "Magic" : it.rarity === "normal" ? "Normal" : "Rare"} items are priced from trade listings: no search has been run for this one yet`, -1]] } };
    const c = (it.comps || []).map((f) => f * it.est), r = T.scoreComps({ ...it, comps: c });
    return { div: c.length ? median(c) : it.est, src: "est", n: it.listings, conf: r, comps: c };
  };
})();
/* Craft marks: what a visible mark proves was spent at least (currency ids from the poe.ninja snapshot).
   Used by the character page's "Crafting spend" floor. */
window.COST_MARKERS = {
  fractured: { label: "Fractured mod", ids: ["fracturing-orb"], note: "one Fracturing Orb, at least" },
  corrupted: { label: "Corrupted", ids: ["vaal"], note: "one Vaal Orb (could be a drop)", maybe: true },
  desecrated: { label: "Desecrated mod", ids: [], note: "an Abyssal Bone: not priced yet" },
  perfectEx: { label: "Tier-1 mod, high ilvl", ids: ["perfect-exalted-orb"], note: "likely a Perfect Exalted Orb (inferred)" },
  runes1: { label: "1 augment socket", ids: ["artificers"], note: "one Artificer's Orb (or it dropped with one)", maybe: true },
  runes2: { label: "2 augment sockets", ids: ["artificers", "artificers"], note: "two Artificer's Orbs" },
  runes3: { label: "3 augment sockets", ids: ["artificers", "artificers", "artificers"], note: "three Artificer's Orbs" },
};
