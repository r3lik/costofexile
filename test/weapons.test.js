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
  assert.deepEqual(T.weaponLines({ base: "Zealot Bow" }), [["Physical Damage", "31–47", ""], ["Attacks per Second", "1.20", ""], ["DPS", "47", ""]]);
  assert.match(T.weaponLines({ base: "Zealot Bow", mods: ["Adds 5 to 9 Cold Damage"] }).map((l) => l.join("|")).join(" / "), /Cold Damage\|5–9\|el-cold \/ Attacks per Second\|1\.20\| \/ DPS\|55 \(47 physical\)/);
});

test("only weapons get damage lines, and a mod that isn't the weapon's own is left out", () => {
  assert.equal(T.weapon({ base: "Topaz Ring", mods: ["Adds 8 to 14 Physical Damage to Attacks"] }), null);
  assert.deepEqual(T.weaponLines({ base: "No Such Base" }), []);
  assert.deepEqual(T.weapon({ base: "Zealot Bow", mods: ["Adds 8 to 14 Fire Damage to Attacks", "30% increased Elemental Damage with Attacks"] }).ele, []);
});
