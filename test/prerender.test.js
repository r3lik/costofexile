// scripts/prerender.py fills the Market and Graveyard tables at deploy time, so search engines read real rows.
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { execFileSync } = require("node:child_process");
const ROOT = path.join(__dirname, "..");

test("prerender writes escaped rows into both pages and leaves everything else as it was", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "coe-pre-"));
  fs.mkdirSync(path.join(dir, "data"));
  for (const f of ["market.html", "graveyard.html"]) fs.copyFileSync(path.join(ROOT, f), path.join(dir, f));
  fs.writeFileSync(path.join(dir, "data", "index.json"), JSON.stringify({ leagues: [{ id: "HC L", file: "data/hc.json", hardcore: true }, { id: "L", file: "data/sc.json", hardcore: false }] }));
  fs.writeFileSync(path.join(dir, "data", "hc.json"), JSON.stringify({ rates: { chaos: 10 }, currency: [], uniques: [] }));
  fs.writeFileSync(path.join(dir, "data", "sc.json"), JSON.stringify({ rates: { chaos: 20, exalted: 300 },
    currency: [{ name: "Mirror <b>", div: 2054 }, { name: "Free", div: 0 }],
    uniques: [{ name: "Slivertongue", baseType: "Zealot Bow", primaryValue: 0.06 }, { name: "Temporalis", baseType: "Silk Robe", primaryValue: 2190.4 }] }));
  const gy = path.join(dir, "gy.json");
  fs.writeFileSync(gy, JSON.stringify({ entries: [{ name: "<img src=x onerror=1>", level: 64, asc: "Pathfinder", value: 9.504, killer: "A & B", died: "2026-12-28" }] }));
  const out = execFileSync("python3", [path.join(ROOT, "scripts", "prerender.py")], { env: { ...process.env, COST_ROOT: dir, COST_GY_FILE: gy }, encoding: "utf8" });
  assert.match(out, /market: L: 1 currency rows, 2 unique rows/);   // the Softcore league, nothing priced at zero
  const m = fs.readFileSync(path.join(dir, "market.html"), "utf8"), g = fs.readFileSync(path.join(dir, "graveyard.html"), "utf8");
  assert.match(m, /<tbody id="cur"><tr><td>Mirror &lt;b&gt;<\/td><td class="r">2\u202f054 div<\/td>/);
  assert.match(m, /Slivertongue<small>Zealot Bow<\/small>.*?<td class="r">1\.2 c<\/td>/);
  assert.match(m, /Temporalis<small>Silk Robe<\/small>.*?<td class="r">2\u202f190 div<\/td>/);
  assert.match(g, /<tbody id="tb"><tr>.*?&lt;img src=x onerror=1&gt;.*?Pathfinder.*?9\.5 div.*?A &amp; B.*?2026-12-28/);
  assert.ok(!g.includes("<img src=x"));
  // only the table bodies changed
  const strip = (s) => s.replace(/<tbody id="(cur|uni|tb)">.*?<\/tbody>/gs, '<tbody id="$1"></tbody>');
  assert.equal(strip(m), fs.readFileSync(path.join(ROOT, "market.html"), "utf8"));
  assert.equal(strip(g), fs.readFileSync(path.join(ROOT, "graveyard.html"), "utf8"));
  fs.rmSync(dir, { recursive: true });
});
