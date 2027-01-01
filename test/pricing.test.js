// The price rule and the evidence behind a price (assets/pricing.js). The same rule lives in our API
// (app/cache.py cheap_end / wall): change both together.
const { test } = require("node:test");
const assert = require("node:assert");
const { site } = require("./helpers");
const { T } = site(["pricing.js"]);
test("the trade link opens the search the price came from", () => {
  const live = { strict: { tag: "strict" }, tight: { tag: "tight" }, mid: { tag: "mid" }, url: "https://x/strict", price: { mode: "tight" } };
  assert.deepEqual(T.live.pricedBy(live), { tag: "tight" });
  assert.match(T.live.pricedUrl(live, "HC League"), /search\/poe2\/HC%20League\?q=%7B%22tag%22%3A%22tight%22%7D$/);
  assert.deepEqual(T.live.pricedBy({ ...live, price: { mode: "mid" } }), { tag: "mid" });
  assert.deepEqual(T.live.pricedBy({ ...live, price: { mode: "strict" } }), { tag: "strict" });
  assert.equal(T.live.pricedUrl({ ...live, price: null }, "X"), "https://x/strict");          // no price, or one from the main search: the main link
  assert.deepEqual(T.live.pricedBy({ ...live, mid: null, price: { mode: "mid" } }), { tag: "strict" });   // an answer without that search
});

const { CoeCheapEnd, wallOf, closeness, lifeRes, byTrial, sharedWins, runOrder } = T.live._test;

test("price = the cheapest real listing; one bait listing far under the next is skipped", () => {
  assert.equal(CoeCheapEnd([1, 1.2, 2, 5]), 1);
  assert.equal(CoeCheapEnd([0.257, 1, 12, 30]), 1);          // 0.257 is under 40% of the next: bait or already sold
  assert.equal(CoeCheapEnd([0.5, 1, 12]), 0.5);              // half the next is a real price
  assert.equal(CoeCheapEnd([0.1, 1]), 0.1);                  // two listings: nothing to judge bait by
  assert.equal(CoeCheapEnd([3, 0, 2]), 2);
  assert.equal(CoeCheapEnd([]), null);
  // a handful of asks that don't agree: the cheapest stands (three tight matches at 3, 15, 30 div were priced 15)
  assert.equal(CoeCheapEnd([3, 15, 30], "agree"), 3); assert.equal(CoeCheapEnd([1, 6, 20], "agree"), 1);
  assert.equal(CoeCheapEnd([0.03, 1, 6, 20], "agree"), 1);        // ...unless it is under a tenth of the next
  assert.equal(CoeCheapEnd([1, 10, 11, 40], "agree"), 10);        // two that agree still win
  assert.equal(CoeCheapEnd([1, 10, 20, 40, 80], "agree"), 20);    // five or more: the median, as before
});

test("wall = listings within 1.5x of the cheapest real one", () => {
  assert.equal(wallOf([1, 1.2, 1.5, 1.6, 4]), 3);
  assert.equal(wallOf([0.2, 1, 1, 1.2, 1.4, 3, 5]), 4);      // the bait listing isn't part of the wall
  assert.equal(wallOf([1, 9, 20]), 1);
  assert.equal(wallOf([]), 0);
});

test("life and resistance totals read trade tags, hybrid and all-elemental mods; runes are the caller's to leave out", () => {
  assert.deepEqual(lifeRes(["+120 to maximum [Life]", "+30% to [Resistances|Fire Resistance]", "Desecrated: +16% to Cold and Chaos Resistances", "+10% to all Elemental Resistances", "+40 to maximum Mana"]),
    { life: 120, res: 30 + 32 + 30 });
  assert.deepEqual(lifeRes([{ description: "+88 to maximum [Life]" }, "Fractured: +25% to Lightning Resistance"]), { life: 88, res: 25 });
});

test("closeness: how much of the item's life and resistance the three cheapest comparables have", () => {
  const mine = ["+100 to maximum Life", "+50% to Fire Resistance"];
  const l = (div, life, res, r) => ({ div, mods: { e: [`+${life} to maximum [Life]`, `+${res}% to [Resistances|Cold Resistance]`], r: r || [] } });
  assert.equal(closeness(mine, [l(1, 100, 50), l(2, 150, 80)]), 1);
  assert.equal(closeness(mine, [l(1, 50, 50)]), 0.75);
  assert.equal(closeness(mine, [l(1, 50, 25, ["+75 to maximum [Life]"])]), 0.5);      // a life rune doesn't make it closer
  assert.equal(closeness(["19% increased Attack Speed"], [l(1, 50, 25)]), null);       // nothing to compare on
  assert.equal(closeness(mine, []), null);
});

test("a result counts as a trial's only when a trial rule decided it", () => {
  assert.equal(byTrial({ mode: "strict", tried: { strict: 240 } }), false);
  assert.equal(byTrial({ mode: "tight", tried: { strict: 900, tight: 40 } }), true);
  assert.equal(byTrial({ mode: "loose", tried: { strict: 5, loose: 40 } }), true);      // widened where the live site wouldn't
  assert.equal(byTrial({ mode: "loose", tried: { strict: 1, loose: 40 } }), false);     // under 3: every site widens
  assert.equal(byTrial({ mode: "loose" }), false);                                      // an older helper: no counts, so the live rule
  assert.equal(byTrial({ mode: "widest", tried: { strict: 0, loose: 1, widest: 9 } }), false);
  // the widen trial is on for this item: its wider search is not the live site's, so nothing but the main search is shared
  const w = { widen_below: 8 };
  assert.equal(byTrial({ mode: "strict", tried: { strict: 40 } }, w), false);
  assert.equal(byTrial({ mode: "loose", tried: { strict: 1, loose: 40 } }, w), true);
  assert.equal(byTrial({ mode: "widest", tried: { strict: 0, loose: 1, widest: 9 } }, w), true);
});

test("a share link shows the prices its owner saw; only the visitor's own search replaces one", () => {
  const px = { div: 1, at: 2000 };
  assert.equal(sharedWins(null, px), true);
  assert.equal(sharedWins({ source: "shared", at: 1000, div: 6 }, px), true);   // our cache, older
  assert.equal(sharedWins({ source: "shared", at: 3000, div: 6 }, px), true);   // our cache, newer: still "an item like this", not this item
  assert.equal(sharedWins({ source: "you", at: 1000, div: 3 }, px), false);     // the visitor searched for it themselves
  assert.equal(sharedWins({ source: "shared", at: 1000 }, null), false);        // the sharer had no price: ours fills the gap
});

test("trial price rule: the cheapest when it sits within the market, the median when it is far below", () => {
  assert.equal(CoeCheapEnd([0.0346, 1, 6, 9]), 1);               // proven rule: skips one bait listing
  assert.equal(CoeCheapEnd([0.0346, 1, 6, 9], true), 3.5);
  assert.equal(CoeCheapEnd([1, 6, 9], true), 6);
  assert.equal(CoeCheapEnd([2, 2, 15], true), 2);
  assert.equal(CoeCheapEnd([0.0085, 0.0085, 0.0141, 0.0141, 0.0141, 0.0254], true), 0.0085);   // a deep market's floor stays
  assert.equal(CoeCheapEnd([0.007, 0.03], true), 0.007);
  assert.equal(CoeCheapEnd([1, 1.2, 6, 9, 10], true), 1);        // two agreeing cheap listings are the market
  assert.equal(CoeCheapEnd([1, 1.6, 6, 9, 10], true), 6);
  assert.equal(CoeCheapEnd([0.03, 1, 1.1, 6, 9], true), 1.1);
  // trial "agree": the same cases as the API's test_agree_rule_takes_the_first_price_two_listings_share
  for (const [p, fair, agree] of [[[1, 2, 2, 6, 7, 9, 9, 10], 6.5, 2], [[6, 10, 10, 12, 13, 19, 19, 20, 20, 20], 16, 10], [[0.4155, 0.6784, 0.6784, 1, 1, 1.3569, 2, 2, 3], 1, 0.6784],
    [[0.0346, 1, 6, 9], 3.5, 3.5], [[1, 2, 4, 8, 8], 4, 4], [[1, 1.2, 6, 9, 10], 1, 1], [[2, 2.5, 3], 2, 2], [[0.1, 1], 0.1, 0.1]]) {
    assert.equal(CoeCheapEnd(p, true), fair, "fair " + p); assert.equal(CoeCheapEnd(p, "agree"), agree, "agree " + p); }
});

test("a character's rares are searched most valuable first, flasks and charms last", () => {
  const o = (l) => runOrder(l).map((x) => x.slot).join(" ");
  // nothing priced yet: by where the value usually sits
  assert.equal(o([{ slot: "flask1" }, { slot: "boots" }, { slot: "charm1" }, { slot: "ring2" }, { slot: "weapon" }, { slot: "jewel1" }, { slot: "offhand" }]),
    "weapon offhand ring2 boots jewel1 flask1 charm1");
  // a re-price: by what each is worth now; a flask stays last even when it has a price
  assert.equal(o([{ slot: "weapon", div: 0.02 }, { slot: "flask1", div: 0.5 }, { slot: "offhand", div: 25 }, { slot: "ring1", div: 3 }, { slot: "helmet" }]),
    "offhand ring1 weapon helmet flask1");
});

test("an item's implicits and its wearer's level go with its pricing request; a corruption's enchantment stays out", async () => {
  const s = site(["pricing.js"]); let sent = null;
  s.ctx.fetch = async (url, o) => { if (/query\/batch/.test(url)) sent = JSON.parse(o.body); return { ok: false, status: 0, json: async () => ({}) }; };
  await s.T.live.load("pob-t", [
    { base: "Ornate Belt", rarity: "rare", mods: ["+166 to maximum Life"], imp: ["Has 2 Charm Slots", "10% reduced Charm Charges used"], _reqcap: 90 },
    { base: "Heavy Bow", rarity: "rare", mods: ["+27 to Dexterity"], imp: ["Mark Skills have +1 to Limit"], ench: ["Mark Skills have +1 to Limit"], _reqcap: 90 },
    { base: "Amethyst Ring", rarity: "rare", mods: ["+50 to maximum Life"], imp: ["+8% to Chaos Resistance"] }], "HC L");
  assert.deepEqual(sent.items.map((i) => i.imp), [["Has 2 Charm Slots", "10% reduced Charm Charges used"], undefined, ["+8% to Chaos Resistance"]]);
  assert.deepEqual(sent.items.map((i) => i.clvl), [90, 90, undefined]);
});
