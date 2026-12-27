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
  assert.equal(T.bars(s({ div: 2 / 320, total: 4, listings: 4, seen: 3 }).score), 1);       // a thin market at the floor is still a guess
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
