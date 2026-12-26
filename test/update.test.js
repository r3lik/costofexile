// node test/update.test.js — a leveling character keeps its identity (and so its value history) across imports
const { test, beforeEach } = require("node:test");
const assert = require("node:assert");
const store = new Map(), sess = new Map();
const mk = (m) => ({ getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i], get length() { return m.size; } });
global.window = {}; global.localStorage = mk(store); global.sessionStorage = mk(sess);
require("../assets/pob.js");
require("../assets/history.js");
const P = window.CostPoB, H = window.CostHistory;
beforeEach(() => { store.clear(); sess.clear(); });

const item = (slot, name, mods = ["+50 to maximum Life"]) => ({ slot, name, base: "Base", rarity: "rare", mods });
const ranger = (over = {}) => ({ name: "Ranger · Lv 20", cls: "Ranger", asc: "—", level: 20, league: "HC", source: "pob",
  items: [item("helmet", "Old Cap"), item("boots", "Old Boots"), item("ring1", "Old Ring")], ...over });

test("ascending and replacing most gear is still the same character when it has a name", () => {
  const id = P.save(ranger({ name: "Demon", named: true }), "code-1");
  store.set("cost.hist." + id, JSON.stringify({ HC: [{ d: "2026-12-20", t: 1.5 }] }));
  const id2 = P.save(ranger({ name: "Demon", named: true, asc: "Pathfinder", level: 48,
    items: [item("helmet", "New Cap"), item("boots", "New Boots"), item("ring1", "Old Ring"), item("belt", "New Belt")] }), "code-2");
  assert.equal(id2, id);                                              // same id: the history under it carries over
  assert.equal(P.list().length, 1);
  const [c] = P.changes(id);
  assert.deepEqual([c.lv, c.asc, c.items, c.was], [[20, 48], [null, "Pathfinder"], 3, { HC: 1.5 }]);
  assert.equal(H.changeText(c), "level 20 → 48 · ascended to Pathfinder · 3 items changed");
  assert.equal(H.changeText(c, true), "Lv 20 → 48 · Pathfinder · 3 items");
});

test("without a name, ascending still matches when half the gear is the same; a lower-level ascended build doesn't", () => {
  const id = P.save(ranger(), "code-1");
  assert.equal(P.save(ranger({ asc: "Pathfinder", level: 30, items: [item("helmet", "Old Cap"), item("boots", "Old Boots"), item("ring1", "New Ring")] }), "code-2"), id);
  store.clear();
  const high = P.save(ranger({ level: 60 }), "code-3");                // level 60, never ascended
  assert.notEqual(P.save(ranger({ asc: "Deadeye", level: 12 }), "code-4"), high);   // an ascended level 12 is not that character's future
  store.clear();
  const a = P.save(ranger({ asc: "Deadeye", level: 50 }), "code-5");
  assert.notEqual(P.save(ranger({ asc: "Pathfinder", level: 55 }), "code-6"), a);   // two different ascendancies: two characters
  assert.notEqual(P.save(ranger({ cls: "Witch" }), "code-7"), a);
});

test("Update puts a new code into the character it is used on: name, league and death carry over; another class is refused", () => {
  const id = P.save(ranger({ name: "Demon", named: true, diedInHC: true }), "code-1");
  const next = ranger({ name: "Pathfinder · Lv 62", asc: "Pathfinder", level: 62, league: "SC", items: [item("helmet", "Totally"), item("boots", "Different"), item("amulet", "Gear")] });
  const change = P.update(id, next);
  const c = P.load(id);
  assert.deepEqual([c.name, c.named, c.league, c.diedInHC, c.level, c.asc], ["Demon", true, "HC", true, 62, "Pathfinder"]);
  assert.equal(change.items, 4);                                       // helmet, boots, the ring that's gone, the amulet that's new
  assert.equal(P.list().length, 1);
  assert.throws(() => P.update(id, ranger({ cls: "Witch" })), /That code is a Witch; this character is a Ranger/);
  assert.throws(() => P.update("pob-nope", ranger()), /isn't saved in this browser/);
  assert.equal(P.update(id, { ...P.load(id) }), null);                 // the same build again: nothing to note
  assert.equal(P.changes(id).length, 1);
});
