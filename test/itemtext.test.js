// node test/itemtext.test.js — parser for in-game Ctrl+C item text
const { test } = require("node:test");
const assert = require("node:assert");
global.window = {}; global.localStorage = { length: 0, key: () => null, getItem: () => null, setItem() {} };
global.DOMParser = class {}; global.pako = undefined;
require("../assets/pob.js");
const P = window.CostPoB;

const BOW = `Item Class: Crossbows
Rarity: Rare
Apocalypse Core
Piercing Crossbow
--------
Physical Damage: 40-158 (augmented)
Critical Hit Chance: 18.00% (augmented)
Attacks per Second: 1.85 (augmented)
--------
Requires: Level 79, 112 Dex
--------
Item Level: 81
--------
Bolts Pierce 1 additional target (implicit)
--------
106% increased Physical Damage
+109 to Accuracy Rating
19% increased Attack Speed
+3 to Level of all Projectile Skills
13% increased Critical Hit Chance (fractured)
Adds 6 to 89 Lightning Damage (desecrated)
`;
const RING = `Item Class: Rings
Rarity: Unique
Prized Pain
Iron Ring
--------
Requires: Level 30
--------
Item Level: 70
--------
+12 to maximum Life (implicit)
--------
Adds 1 to 30 Lightning Damage to Attacks
--------
"Pain is a gift"
--------
Corrupted
`;

test("rare crossbow: name, base, explicit mods only, fractured/desecrated prefixes", () => {
  const c = P.parseItemText(BOW);
  assert.strictEqual(c.items.length, 1);
  const it = c.items[0];
  assert.deepStrictEqual([it.slot, it.rarity, it.name, it.base], ["weapon", "rare", "Apocalypse Core", "Piercing Crossbow"]);
  assert.deepStrictEqual(it.mods, ["106% increased Physical Damage", "+109 to Accuracy Rating", "19% increased Attack Speed",
    "+3 to Level of all Projectile Skills", "Fractured: 13% increased Critical Hit Chance", "Desecrated: Adds 6 to 89 Lightning Damage"]);
});

test("several items in one paste, rings numbered, flavour text and Corrupted skipped", () => {
  const c = P.parseItemText(BOW + "\n" + RING + "\n" + RING);
  assert.deepStrictEqual(c.items.map((i) => i.slot), ["weapon", "ring1", "ring2"]);
  assert.strictEqual(c.items[1].name, "Prized Pain");
  assert.deepStrictEqual(c.items[1].mods, ["Adds 1 to 30 Lightning Damage to Attacks"]);
  assert.deepStrictEqual(c.items[1].markers, ["corrupted"]);
  assert.strictEqual(c.name, "3 pasted items");
});

test("not item text -> clear error", () => {
  assert.throws(() => P.parseItemText("hello"), /doesn't look like item text/);
});
