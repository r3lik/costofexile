// Value-over-time snapshots (assets/history.js): one point per character, league and day.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const store = {};
global.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
global.window = global;
eval(fs.readFileSync(path.join(__dirname, "..", "assets", "history.js"), "utf8"));
const H = global.CostHistory;

const uni = { it: { slot: "amulet", rarity: "unique", name: "Ungil's Harmony", base: "Turquoise Amulet" }, div: 2, src: "ninja" };
const rare = at => ({ it: { slot: "ring1", rarity: "rare", name: "Doom Loop", base: "Gold Ring", mods: ["+60 to maximum Life"], _live: { price: { at } } }, div: 1.5, src: "live" });
const D1 = new Date(2026, 11, 20, 12).getTime(), D2 = new Date(2026, 11, 21, 9).getTime();   // the visitor's own days

test("records one point per day, splits uniques and rares, keeps unique keys for backfill", () => {
  const p = H.record("pob-x", "HC L", [uni, rare(D1 - 3600e3), { it: { slot: "belt", rarity: "rare" }, div: null, src: "none" }], D1);
  assert.deepStrictEqual([p.d, p.t, p.u, p.r, p.n, p.m, p.ra], ["2026-12-20", 3.5, 2, 1.5, 2, 1, D1 - 3600e3]);
  assert.deepStrictEqual(p.k, ["u:Ungil's Harmony|Turquoise Amulet"]);
  const belt = { it: { slot: "belt", rarity: "rare" }, div: null, src: "none" };
  H.record("pob-x", "HC L", [uni, rare(D1), belt], D1 + 3600e3);    // same day again: replaced
  assert.strictEqual(H.get("pob-x", "HC L").length, 1);
  const q = H.record("pob-x", "HC L", [uni, rare(D1), belt], D2);          // next day, same gear: no unique keys again
  assert.strictEqual(H.get("pob-x", "HC L").length, 2);
  assert.strictEqual(q.k, undefined);
  assert.strictEqual(q.g, p.g);
});

test("new gear changes the signature and stores keys; nothing priced saves nothing", () => {
  const swapped = { ...uni, it: { ...uni.it, name: "Astramentis", base: "Stellar Amulet" } };
  const p = H.record("pob-x", "HC L", [swapped, rare(D1)], D2 + 86400e3);
  assert.deepStrictEqual(p.k, ["u:Astramentis|Stellar Amulet"]);
  assert.strictEqual(H.record("pob-y", "HC L", [{ it: { slot: "belt" }, div: null }], D1), null);
  assert.deepStrictEqual(H.get("pob-x", "SC L"), []);
});

test("days are the visitor's own: an evening is still today, and an older UTC-dated point a day ahead gives way to today's", () => {
  const eve = new Date(2026, 11, 28, 21, 0).getTime();                      // 9 PM on the visitor's clock, whatever the zone
  assert.strictEqual(H.day(eve), "2026-12-28");
  assert.strictEqual(H.day(new Date(2026, 11, 28, 0, 5).getTime()), "2026-12-28");
  store["cost.hist.pob-tz"] = JSON.stringify({ "HC L": [{ d: "2026-12-27", t: 1, g: "a" }, { d: "2026-12-28", t: 2, g: "a" }, { d: "2026-12-29", t: 3, g: "a" }] });
  H.record("pob-tz", "HC L", [uni], eve);
  assert.deepStrictEqual(H.get("pob-tz", "HC L").map(p => [p.d, p.t]), [["2026-12-27", 1], ["2026-12-28", 2]]);
});

test("restart keeps only today's point in each league", () => {
  const now = new Date(2026, 11, 31, 12).getTime(), d = (n) => H.day(now - n * 864e5);
  store["cost.hist.rs"] = JSON.stringify({ A: [{ d: d(2), t: 90 }, { d: d(1), t: 80 }, { d: d(0), t: 13 }], B: [{ d: d(3), t: 5 }] });
  H.restart("rs", now);
  assert.deepEqual(H.get("rs", "A"), [{ d: d(0), t: 13 }]);
  assert.deepEqual(H.get("rs", "B"), []);
});
