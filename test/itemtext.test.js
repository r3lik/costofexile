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

// PoB codes store mods as tier ranges + roll position; the importer must resolve them to numbers
test("PoB item: (min-max) ranges resolve to the rolled value", () => {
  const raw = `Rarity: RARE
Empyrean Strap
Fine Belt
Charm Slots: 2
Prefix: {range:0}IncreasedLife6
Item Level: 81
Implicits: 2
{tags:charm}Has 2 Charm Slots
{range:1}Flasks gain (0.25-0.33) charges per Second
{tags:resource,mana}{prefix}{fractured}{range:0.210526}+(105-124) to maximum Mana
{tags:resource,life}{prefix}{range:0}+(80-99) to maximum Life
{tags:elemental_resistance}{suffix}{range:0.75}+(36-40)% to Lightning Resistance
{tags:charm}{prefix}{desecrated}{custom}{range:0}(10-18)% chance for Charms you use to not consume Charges
Adds (4-6) to (10-12) Fire Damage`;
  const it = P._parseItem(raw);
  assert.deepStrictEqual(it.mods, [
    "Fractured: +109 to maximum Mana",
    "+80 to maximum Life",
    "+39% to Lightning Resistance",
    "Desecrated: 10% chance for Charms you use to not consume Charges",
    "Adds 5 to 11 Fire Damage",
  ]);
});

test("pasted text keeps implicit lines apart for upgrade comparisons", () => {
  const r = P.parseItemText(RING).items[0];
  assert.deepStrictEqual(r.imp, ["+12 to maximum Life"]);
  assert.deepStrictEqual(r.mods, ["Adds 1 to 30 Lightning Damage to Attacks"]);
  assert.deepStrictEqual(P.parseItemText(BOW).items[0].imp, ["Bolts Pierce 1 additional target"]);
});
