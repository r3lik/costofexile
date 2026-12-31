// A weapon's damage lines (assets/weapons.js). The base table is our API's app/assets/weapons.json.
const { test } = require("node:test");
const assert = require("node:assert");
const { site } = require("./helpers");
const { T } = site(["weapons.js"]);

test("a weapon's damage is worked out the way the game shows it", () => {
  const w = T.weapon({ base: "Zealot Bow", mods: ["Adds 10 to 20 Physical Damage", "Fractured: 100% increased Physical Damage", "Adds 5 to 9 Fire Damage", "Adds 1 to 40 lightning damage", "10% increased Attack Speed"], rmods: ["20% increased Physical Damage"], quality: 20 });
  assert.deepEqual(w.phys, [Math.round(41 * 2.2 * 1.2), Math.round(67 * 2.2 * 1.2)]);          // (31+10) and (47+20), x 2.2, x 1.2 quality
  assert.deepEqual(w.ele, [["Fire", 5, 9], ["Lightning", 1, 40]]);                              // quality and % physical leave these alone
  assert.equal(w.aps.toFixed(3), (1000 / 833 * 1.1).toFixed(3));
  assert.ok(Math.abs(w.dps - (w.pdps + (7 + 20.5) * w.aps)) < 1e-9);
  assert.deepEqual(T.weaponLines({ base: "Zealot Bow" }), [["Physical Damage", "31–47", ""], ["Critical Hit Chance", "5.00%", ""], ["Attacks per Second", "1.20", ""], ["DPS", "47", ""]]);
  assert.match(T.weaponLines({ base: "Zealot Bow", mods: ["Adds 5 to 9 Cold Damage"] }).map((l) => l.join("|")).join(" / "), /Cold Damage\|5–9\|el-cold \/ Critical Hit Chance\|5\.00%\| \/ Attacks per Second\|1\.20\| \/ DPS\|55 \(47 physical\)/);
});

test("a real bow reads as the game shows it (Slivertongue: 116-186, 11.23% critical, 1.20 attacks)", () => {
  const it = { base: "Zealot Bow", quality: 20, rmods: ["36% increased Physical Damage"], mods: ["Adds 40 to 67 Physical Damage", "+6.23% to Critical Hit Chance", "45% increased Critical Hit Chance"] };
  assert.deepEqual(T.weaponLines(it).slice(0, 4), [["Quality", "+20%", ""], ["Physical Damage", "116–186", ""], ["Critical Hit Chance", "11.23%", ""], ["Attacks per Second", "1.20", ""]]);
});

test("only weapons get damage lines, and a mod that isn't the weapon's own is left out", () => {
  assert.equal(T.weapon({ base: "Topaz Ring", mods: ["Adds 8 to 14 Physical Damage to Attacks"] }), null);
  assert.deepEqual(T.weaponLines({ base: "No Such Base" }), []);
  assert.deepEqual(T.weapon({ base: "Zealot Bow", mods: ["Adds 8 to 14 Fire Damage to Attacks", "30% increased Elemental Damage with Attacks"] }).ele, []);
});

test("quality and rune sockets show on any item", () => {
  assert.deepEqual(T.gearLines({ base: "Woven Cap", quality: 15, sockets: 2 }), [["Quality", "+15%", ""]]);        // sockets are drawn on the item, not listed
  assert.deepEqual(T.sockets({ sockets: 2, runes: ["Iron Rune"] }), { n: 2, filled: 1 });
  assert.deepEqual(T.sockets({ markers: ["runes3"], runes: ["a", "b"] }), { n: 2, filled: 2 });                  // an older import: its marker counted one too many
  assert.match(T.socketDots({ sockets: 2, runes: ["Iron Rune"] }), /<i class="on"><\/i><i><\/i>/);
  assert.equal(T.socketDots({ base: "Woven Cap" }), "");
  assert.deepEqual(T.gearLines({ base: "Woven Cap" }), []);
  assert.deepEqual(T.gearLines({ base: "Zealot Bow", quality: 20, sockets: 1 }).map((l) => l[0]), ["Quality", "Physical Damage", "Critical Hit Chance", "Attacks per Second", "DPS"]);
});
