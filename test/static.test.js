// Checks that need no browser: every script parses, every local link and file reference exists, every page
// carries its preview tags, and a few mistakes that have bitten before can't come back unnoticed.
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const pages = fs.readdirSync(ROOT).filter((f) => f.endsWith(".html"));
const scripts = fs.readdirSync(path.join(ROOT, "assets")).filter((f) => f.endsWith(".js"));
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const PUBLIC = ["index.html", "market.html", "graveyard.html", "pricing.html", "confidence.html", "privacy.html"];

test("every script file and every inline script parses", () => {
  for (const f of scripts) assert.doesNotThrow(() => new vm.Script(read("assets/" + f), { filename: f }), f);
  for (const p of pages) {
    const inline = [...read(p).matchAll(/<script(?![^>]*\bsrc=)(?![^>]*application\/ld\+json)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    inline.forEach((code, i) => assert.doesNotThrow(() => new vm.Script(`(async () => {${code}\n})`, { filename: `${p}#${i}` }), `${p} inline script ${i}`));
  }
});

test("local links, scripts, styles and images point at files that exist", () => {
  for (const p of pages) {
    const html = read(p).replace(/<script(?![^>]*\bsrc=)[\s\S]*?<\/script>/g, "");      // template strings inside scripts aren't links
    for (const m of html.matchAll(/\b(?:href|src)="([^"#?$]+)(?:[?#][^"]*)?"/g)) {
      const ref = m[1];
      if (/^(https?:|mailto:|data:|\/\/)/.test(ref) || ref === "./" || ref === "/") continue;
      const file = path.join(ROOT, ref.replace(/^\.?\//, ""));
      assert.ok(fs.existsSync(file) || fs.existsSync(file + ".html"), `${p}: ${ref} doesn't exist`);
    }
  }
});

test("public pages carry a title, description, canonical address and preview tags", () => {
  for (const p of PUBLIC) {
    const h = read(p);
    for (const need of ["<title>", 'name="description"', 'rel="canonical"', 'property="og:title"', 'property="og:description"', 'property="og:image"', 'name="twitter:title"', 'name="twitter:image"'])
      assert.ok(h.includes(need), `${p} lacks ${need}`);
    const img = /property="og:image" content="https:\/\/costofexile\.com\/([^"?]+)/.exec(h);
    assert.ok(img && fs.existsSync(path.join(ROOT, img[1])), `${p}: preview image missing`);
  }
  const map = read("sitemap.xml");
  for (const p of PUBLIC.filter((x) => x !== "index.html")) assert.ok(map.includes("/" + p.replace(".html", "")), `sitemap lacks ${p}`);
});

test("CostPoB.save is called the way it's defined", () => {
  // save(char, code): a stray third argument once put the character where the code belongs and broke every import
  const arity = /\bsave\(([^)]*)\)\s*\{/.exec(read("assets/pob.js"))[1].split(",").length;
  for (const p of pages) for (const m of read(p).matchAll(/CostPoB\.save\(([^)]*)\)/g))
    assert.equal(m[1].split(",").length, arity, `${p}: CostPoB.save(${m[1]})`);
});

test("the price rule constants match the ones our API documents", () => {
  const js = read("assets/pricing.js");
  assert.match(js, /s\[0\] < 0\.4 \* s\[1\]/);        // bait: under 40% of the next (app/cache.py cheap_end)
  assert.match(js, /const WALL = 1\.5;/);            // app/cache.py WALL
  assert.match(read("assets/score.js"), /const FEW = 6;/);
});

test("no sample data, no comma-grouped numbers, no made-up units in the pages", () => {
  for (const p of pages) {
    const h = read(p);
    assert.doesNotMatch(h, /COST_SAMPLES|lorem ipsum/i, p);
    assert.doesNotMatch(h.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " "), /\b\d{1,3},\d{3}\b/, `${p}: use a thin space, not a comma, in numbers`);
  }
  assert.doesNotMatch(read("assets/upgrades.js").replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, ""), /per div"|gain per div|" pts"/);
});

test("the helper downloads the site links to are in the repo", () => {
  for (const f of ["downloads/costofexile-helper-chrome.zip", "downloads/costofexile-helper-firefox.zip"]) assert.ok(fs.statSync(path.join(ROOT, f)).size > 5000, f);
});
