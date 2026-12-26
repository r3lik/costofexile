// node test/pob.test.js — PoB item parsing, including the newer "{range:x}+(a-b)" mod format
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
global.window = {}; global.localStorage = { length: 0, key: () => null, getItem: () => null, setItem() {} };
require("../assets/pob.js");

// item text in the shape PoB exports it (newer format: tags + range + bounds)
const BELT = `Rarity: RARE
Empyrean Strap
Fine Belt
Charm Slots: 2
Unique ID: x
Crafted: true
Prefix: {range:0}IncreasedLife6
Item Level: 81
LevelReq: 64
Implicits: 2
{tags:charm}Has 2 Charm Slots
{range:1}Flasks gain (0.25-0.33) charges per Second
{tags:resource,mana}{prefix}{fractured}{range:0.210526}+(105-124) to maximum Mana
{tags:resource,life}{prefix}{range:0}+(80-99) to maximum Life
{tags:attribute}{suffix}{range:0}+(34-36) to Strength
{tags:elemental_resistance,lightning_resistance,elemental,lightning,resistance}{suffix}{range:0.75}+(36-40)% to Lightning Resistance
{tags:chaos_resistance,chaos,resistance}{suffix}{range:0}+(16-19)% to Chaos Resistance
{tags:charm,unveiled_mod,amanamu_mod}{prefix}{desecrated}{custom}{range:0}(10-18)% chance for Charms you use to not consume Charges`;

const RING = `Rarity: RARE
Skull Finger
Sapphire Ring
Item Level: 77
Implicits: 1
{tags:cold_resistance}{range:0.4}+(20-30)% to Cold Resistance
{tags:physical_damage}{prefix}Adds 12 to 20 Physical Damage to Attacks
{tags:elemental_damage}{prefix}{range:0,1}Adds (21-25) to (33-37) Cold damage to Attacks
{tags:defences,evasion}{prefix}{range:0.7}+(203-233) to Evasion Rating`;

const parseItem = (raw) => {
  // reach parseItem through parse()'s internals: build a tiny XML-free shim via the exported test hook
  return window.CostPoB._parseItem(raw);
};

test("ranges become rolled values; implicits skipped; fractured/desecrated prefixed", () => {
  const it = parseItem(BELT);
  assert.deepStrictEqual(it.mods, [
    "Fractured: +109 to maximum Mana",
    "+80 to maximum Life",
    "+34 to Strength",
    "+39% to Lightning Resistance",
    "+16% to Chaos Resistance",
    "Desecrated: 10% chance for Charms you use to not consume Charges",
  ]);
  assert.strictEqual(it.base, "Fine Belt");
});

test("two ranges in one line use the listed positions in order; plain values pass through", () => {
  const it = parseItem(RING);
  assert.deepStrictEqual(it.mods, ["Adds 12 to 20 Physical Damage to Attacks", "Adds 21 to 37 Cold damage to Attacks", "+224 to Evasion Rating"]);
});

test("implicit and rune lines are kept apart from the mods (Bonded rune lines dropped)", () => {
  const cap = parseItem(`Rarity: RARE
Beast Salvation
Woven Cap
Item Level: 74
Quality: 20
Sockets: S
Rune: Greater Glacial Rune
LevelReq: 65
Implicits: 3
{enchant}{rune}Bonded: +20 to maximum Life
{enchant}{rune}Bonded: +20 to maximum Mana
{enchant}{rune}+18% to Cold Resistance
{tags:defences,evasion}{prefix}{range:0.916667}(43-55)% increased Evasion Rating
{tags:resource,life}{prefix}+120 to maximum Life`);
  assert.deepStrictEqual(cap.rmods, ["+18% to Cold Resistance"]);
  assert.deepStrictEqual(cap.imp, []);
  assert.deepStrictEqual(cap.mods, ["54% increased Evasion Rating", "+120 to maximum Life"]);
  const ring = parseItem(`Rarity: RARE
Skull Finger
Sapphire Ring
Item Level: 77
Implicits: 1
{tags:cold_resistance}{range:0.4}+(20-30)% to Cold Resistance
{tags:defences,evasion}{prefix}{range:0.7}+(203-233) to Evasion Rating`);
  assert.deepStrictEqual(ring.imp, ["+24% to Cold Resistance"]);
  assert.deepStrictEqual(ring.mods, ["+224 to Evasion Rating"]);
});
