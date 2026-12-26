// The price rule and the evidence behind a price (assets/pricing.js). The same rule lives in our API
// (app/cache.py cheap_end / wall): change both together.
const { test } = require("node:test");
const assert = require("node:assert");
const { site } = require("./helpers");
const { T } = site(["pricing.js"]);
const { CoeCheapEnd, wallOf, closeness, lifeRes, byTrial, sharedWins } = T.live._test;

test("price = the cheapest real listing; one bait listing far under the next is skipped", () => {
  assert.equal(CoeCheapEnd([1, 1.2, 2, 5]), 1);
  assert.equal(CoeCheapEnd([0.257, 1, 12, 30]), 1);          // 0.257 is under 40% of the next: bait or already sold
  assert.equal(CoeCheapEnd([0.5, 1, 12]), 0.5);              // half the next is a real price
  assert.equal(CoeCheapEnd([0.1, 1]), 0.1);                  // two listings: nothing to judge bait by
  assert.equal(CoeCheapEnd([3, 0, 2]), 2);
  assert.equal(CoeCheapEnd([]), null);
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
});

test("a share link's price replaces nothing newer and never the visitor's own search", () => {
  const px = { div: 1, at: 2000 };
  assert.equal(sharedWins(null, px), true);                                    // nothing here: use the sharer's
  assert.equal(sharedWins({ source: "shared", at: 1000, div: 6 }, px), true);  // our cache is older than what the sharer saw
  assert.equal(sharedWins({ source: "shared", at: 3000, div: 2 }, px), false); // a newer search: today's price
  assert.equal(sharedWins({ source: "you", at: 1000, div: 3 }, px), false);
  assert.equal(sharedWins({ source: "shared", at: 1000 }, null), false);
  assert.equal(sharedWins({ source: "shared", at: 1000 }, { div: 1 }), false);  // an old link without times: fills gaps only
});
