// Confidence for rare prices (assets/score.js scoreLive). confidence.html describes these rules: keep them in step.
const { test } = require("node:test");
const assert = require("node:assert");
const { site } = require("./helpers");
const { T } = site(["score.js"]);
const base = { source: "you", div: 1, at: Date.now(), listings: 400, total: 400, seen: 10, wall: 5, close: 1, prices: [1, 1, 1.1, 1.2, 1.3, 2, 3, 4, 5, 6] };
const s = (o) => T.scoreLive({ ...base, ...o });
const says = (r, re) => r.why.some(([t]) => re.test(t));

test("a deep market with a wall of close comparables is as sure as a rare gets: 3 bars, never 4", () => {
  const r = s({});
  assert.equal(r.score, 74); assert.equal(T.bars(r.score), 3); assert.equal(r.flag, null);
  assert.ok(says(r, /deep market/) && says(r, /5 listings at about this price/));
});

test("one lone cheap listing, weak comparables or a thin market each cost confidence", () => {
  const full = s({ total: 60, listings: 60 }).score;
  assert.ok(s({ total: 60, listings: 60, wall: 1 }).score < full - 15);
  assert.ok(s({ total: 60, listings: 60, close: 0.5 }).score < full - 8);
  assert.ok(s({ total: 8, listings: 8 }).score < full - 8);
  assert.ok(says(s({ wall: 1 }), /Only one listing this cheap/));
  assert.ok(says(s({ close: 0.5 }), /about 50% of this item's life and resistances/));
});

test("fewer than 6 listings to go on: one bar, flagged", () => {
  const r = s({ seen: 4, prices: [1, 2, 3, 4], total: 4, listings: 4, wall: 1 });
  assert.equal(T.bars(r.score), 1); assert.equal(r.flag, "weak");
});

test("the as-good-as-yours search: near the price raises confidence, far above lowers it, nothing found says floor", () => {
  const mid = s({ total: 40, listings: 40 }).score;
  assert.ok(s({ total: 40, listings: 40, ceil: { div: 1.6, total: 3 } }).score > mid);
  assert.ok(s({ total: 40, listings: 40, ceil: { div: 12, total: 1 } }).score < mid);
  const none = s({ total: 40, listings: 40, ceil: { div: null, total: 0 } });
  assert.equal(none.score, mid); assert.ok(says(none, /price is a floor/));
});

test("similar listings that left near the price raise confidence; ones that left far from it don't", () => {
  const mid = s({ total: 40, listings: 40 }).score;
  assert.ok(s({ total: 40, listings: 40, left: { n: 3, div: 1.1 } }).score > mid);
  assert.equal(s({ total: 40, listings: 40, left: { n: 3, div: 9 } }).score, mid);
  assert.equal(s({ total: 40, listings: 40, left: { n: 1, div: 1 } }).score, mid);
});

test("at the price floor with a deep market it's cheap for sure, even with few listings fetched", () => {
  const r = s({ div: 2 / 320, total: 7000, listings: 7000, seen: 3, wall: 3, close: 0.4 });
  assert.ok(r.score >= 66 && r.flag === null); assert.ok(says(r, /price floor/));
  assert.equal(T.bars(s({ div: 2 / 320, total: 4, listings: 4, seen: 3, wall: 1 }).score), 1);       // a thin market at the floor is still a guess
});

test("widest search and old searches are capped or marked down; shared prices without evidence still score", () => {
  assert.ok(s({ mode: "widest" }).score <= 49);
  assert.ok(s({ total: 40, listings: 40, at: Date.now() - 20 * 3600e3 }).score < s({ total: 40, listings: 40 }).score);
  const shared = T.scoreLive({ source: "shared", contributors: 2, div: 1, listings: 20, spread: 0.2, at: Date.now() });   // an older site's shared price
  assert.ok(shared.score > 25 && shared.score <= 74);
});

test("a price from the tighter search says so", () => {
  const r = s({ mode: "tight", total: 40, listings: 40 });
  assert.ok(says(r, /Close matches only/)); assert.ok(r.score >= s({ total: 40, listings: 40 }).score);
});

test("a shared link rates a price as its owner's page did", () => {
  const mine = { source: "you", div: 20, listings: 6, total: 6, wall: 1, seen: 5, close: 0.8, ceil: { div: 90, total: 2 }, at: Date.now() };
  const linked = { ...mine, source: "shared", by: "you" };                       // what a visitor's page holds
  assert.equal(T.scoreLive(linked).score, T.scoreLive(mine).score);
  assert.ok(!T.scoreLive(linked).why.some((w) => /trade search/.test(w[0])));       // and doesn't say whose search it was
  const cached = { source: "shared", contributors: 1, div: 1, listings: 20, total: 20, wall: 3, seen: 10, at: Date.now() };
  assert.equal(T.scoreLive({ ...cached, by: "shared" }).score, T.scoreLive(cached).score);   // a price the owner got from other players keeps its discount
});


test("few listings that agree on the price rate fair, not a rough guess; one or two listings never do", () => {
  const few = { seen: 4, prices: [4, 4, 4.2, 6], total: 4, listings: 4, div: 4 };
  const three = s({ ...few, wall: 3 });
  assert.equal(T.confWord(three.score), "fair"); assert.equal(three.flag, null); assert.ok(says(three, /Only 4 listings to go on, but 3 of them agree/));
  assert.equal(T.bars(s({ ...few, wall: 2 }).score), 1);                                    // Softcore: two agreeing isn't enough
  assert.equal(T.bars(s({ ...few, wall: 3, seen: 2, prices: [4, 4] }).score), 1);          // under 3 listings: always a rough guess
  assert.ok(three.score <= 49);
});

test("Hardcore is read on its own scale: a smaller market counts as deep, and two sellers agreeing is a price", () => {
  const hc = (o) => T.scoreLive({ ...base, ...o }, true), sc = (o) => T.scoreLive({ ...base, ...o }, false);
  assert.ok(hc({ total: 20, listings: 20, wall: 3 }).score > sc({ total: 20, listings: 20, wall: 3 }).score + 5);
  assert.ok(says(hc({ total: 60, listings: 60 }), /deep market for Hardcore/) && !says(sc({ total: 60, listings: 60 }), /deep market/));
  assert.equal(hc({}).score, sc({}).score);                                                 // a deep market is as sure in either
  const few = { seen: 5, prices: [1, 1, 6, 9, 9], total: 6, listings: 6, wall: 2, close: undefined };
  assert.equal(T.confWord(hc(few).score), "fair"); assert.equal(T.confWord(sc(few).score), "low");
  assert.ok(says(hc({ total: 4, listings: 4 }), /4 matching listings on the trade site$/) && says(sc({ total: 4, listings: 4 }), /thin market/));
  assert.equal(T.scoreLive({ ...base, hc: true, total: 60, listings: 60 }).score, hc({ total: 60, listings: 60 }).score);   // a price can carry its league
});


test("a character's overall word: mostly-low value is low, and high needs half the value rated high", () => {
  assert.equal(T.overallWord(52, 0.25, 0), "fair");        // just over 50 on mostly fair prices
  assert.equal(T.overallWord(52, 0.5, 0.1), "high");
  assert.equal(T.overallWord(80, 0.4, 0), "fair");
  assert.equal(T.overallWord(80, 0.9, 0, 0.6), "very high"); assert.equal(T.overallWord(80, 0.9, 0, 0.4), "high"); assert.equal(T.overallWord(80, 0.9, 0), "high");
  assert.equal(T.confWord(80), "very high"); assert.equal(T.confWord(60), "high"); assert.equal(T.confVar("very high"), "ok2"); assert.equal(T.confVar("high"), "ok");
  assert.equal(T.overallWord(60, 0.45, 0.51), "low");
  assert.equal(T.overallWord(37, 0.2, 0.3), "fair"); assert.equal(T.overallWord(10, 0, 0.4), "low");
});


test("jewels: never better than fair, three sellers must agree even in Hardcore, and a search that dropped a mod is a rough guess", () => {
  const j = (o, hc = false) => T.scoreLive({ ...base, mode: "strict", ...o }, hc, true);
  assert.equal(j({}).score, 49); assert.ok(says(j({}), /never better than fair/));          // a deep, agreeing market: still fair
  assert.equal(s({ mode: "strict" }).score, 74);                                             // gear with the same evidence
  const few = { seen: 5, total: 6, listings: 6, wall: 2, close: undefined };
  assert.equal(T.confWord(j(few, true).score), "low");                                       // two agreeing isn't enough for a jewel
  assert.equal(T.confWord(j({ ...few, wall: 3 }, true).score), "fair");
  const loose = j({ mode: "loose" });
  assert.equal(T.bars(loose.score), 1); assert.equal(loose.flag, "weak"); assert.ok(says(loose, /lack one of its mods/));
  assert.ok(j({ div: 2 / 320, total: 7000, listings: 7000, mode: "loose" }).score >= 66);    // at the floor of a deep market: cheap for sure
  assert.equal(T.scoreLive({ ...base, jewel: true }).score, 49);
});


test("an endgame weapon with 3 to 5 listings rates fair: few sellers is that market, not a bad search", () => {
  // the reported dagger: 4 listings in Hardcore, one alone at the price, priced from a search that dropped a mod
  const dagger = { source: "you", div: 42, listings: 4, total: 4, seen: 4, wall: 1, spread: 1.62, mode: "loose", ceil: { div: null, total: 0 }, at: Date.now() };
  const plain = T.scoreLive(dagger, true), end = T.scoreLive(dagger, true, false, true);
  assert.equal(T.confWord(plain.score), "low"); assert.equal(plain.flag, "weak");             // any other item: a rough guess
  assert.equal(T.confWord(end.score), "fair"); assert.equal(end.flag, null);
  assert.match(end.why[0][0], /^Only 4 listings to go on: normal for an endgame weapon$/);
  assert.ok(!end.why.some((w) => /rough guess/.test(w[0])));
  assert.equal(T.confWord(T.scoreLive({ ...dagger, wall: 4, close: 1 }, true, false, true).score), "fair");     // never better than fair on so few
  assert.equal(T.confWord(T.scoreLive({ ...dagger, seen: 2, listings: 2, total: 2 }, true, false, true).score), "low");   // under 3: still a rough guess
  assert.equal(T.confWord(T.scoreLive({ ...dagger, seen: 3, listings: 3, total: 3 }, false, false, true).score), "fair"); // Softcore too
  // from 6 listings up nothing changes
  const six = { ...dagger, seen: 6, listings: 6, total: 6 };
  assert.equal(T.scoreLive(six, true, false, true).score, T.scoreLive(six, true).score);
});

test("appraise tells an endgame weapon from other gear by its base and level requirement", () => {
  const W = site(["score.js", "weapons.js"]).T;
  const price = { source: "you", div: 42, listings: 4, total: 4, seen: 4, wall: 1, mode: "loose", at: Date.now(), hc: true };
  const word = (it) => W.confWord(W.appraise({ rarity: "rare", mods: [], _live: { price }, ...it }).conf.score);
  assert.equal(word({ slot: "weapon", base: "Heavy Bow", req: 72 }), "fair");
  assert.equal(word({ slot: "weapon", base: "Heavy Bow", req: 40 }), "low");            // a levelling weapon
  assert.equal(word({ slot: "gloves", base: "Utility Wraps", req: 72 }), "low");        // not a weapon
});
