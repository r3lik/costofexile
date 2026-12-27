// Browser tests of the real pages: import a character, price it through a stand-in helper, scan for upgrades,
// and open every page at desktop and phone width. Our API and the helper are replaced by canned answers
// (fixtures.js); nothing leaves the machine. Run: npm run e2e  (first time: npx playwright install chromium)
const { test, before, after } = require("node:test");
const assert = require("node:assert");
const { chromium } = require("playwright");
const { start } = require("./server");
const F = require("./fixtures");

let server, browser;
before(async () => {
  server = await start();
  browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
});
after(async () => { await browser?.close(); server?.close(); });

// a fresh browser profile with our API mocked; helper = pretend the extension is installed
async function open({ helper = false, width = 1300, height = 900 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  const errors = [], calls = [];
  if (helper) await ctx.addInitScript(F.HELPER);
  await ctx.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.origin === server.url) return route.continue();
    if (u.host === "127.0.0.1:8080") return F.api(route, calls);
    return route.abort();                      // item art, anything else off-site
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(String(e.message)));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });
  return { ctx, page, errors, calls };
}
const importPob = async (page) => {
  await page.goto(server.url + "/");
  await page.fill("textarea[name=code]", F.POB_CODE);
  await page.fill("input[name=cname]", "Test Exile");
  await page.selectOption("#pobform [name=league]", "Conquerors of Wraeclast");
  await page.click("#pobform button[type=submit], #pobform .btn.primary");
  await page.waitForURL(/character\.html\?c=pob-/);
  await page.waitForSelector("#cname");
};

test("importing a Path of Building code opens the character, at its own league's prices", async () => {
  const { ctx, page, errors, calls } = await open();
  await importPob(page);
  assert.match(await page.textContent("#cname"), /Test Exile/);
  assert.equal(await page.evaluate(() => Cost.snap.league), "Conquerors of Wraeclast");
  const c = await page.evaluate(() => CostPoB.load(new URL(location.href).searchParams.get("c")));
  assert.equal(c.items.length, 6);
  assert.equal(c.level, 88);
  assert.deepEqual(c.stats.res.fire, [75, 5]);                                  // Path of Building's totals are kept
  const helm = c.items.find((i) => i.slot === "helmet");
  assert.deepEqual(helm.rmods, ["+18% to Cold Resistance"]);                    // rune lines apart from the mods
  assert.deepEqual(c.items.find((i) => i.slot === "ring1").imp, ["+24% to Cold Resistance"]);
  const batch = calls.find((x) => x.path === "/v1/query/batch");
  assert.equal(batch.body.items.length, 5);                                     // every non-unique asks our API for its search
  assert.match(await page.textContent("#band"), /1 of 6 items priced/);          // the unique charm, from the snapshot
  assert.match(await page.textContent("#h-todo"), /^Prices\s*5 to do$/);         // the tab keeps its name; the status is a tag
  // Upgrades is a beta feature: hidden until Beta is switched on (the footer switch, or ?beta=1)
  assert.equal(await page.locator("#h-up").isVisible(), false);
  assert.equal(await page.locator("[data-goup]").count(), 0);
  assert.match(await page.textContent("#betasw"), /Beta features: off/);
  assert.equal(await page.getAttribute(".bar .betanav", "aria-checked"), "false");   // the switch in the top bar
  await page.click(".bar .betanav");
  await page.waitForSelector("#h-up", { state: "visible" });
  assert.equal(await page.getAttribute(".bar .betanav", "aria-checked"), "true");
  assert.match(await page.textContent("#betasw"), /Beta features: on/);            // the footer link says the same
  await page.click("#h-up");
  assert.equal(await page.getAttribute("#h-up", "aria-selected"), "true");
  assert.equal(await page.locator("#upg").isVisible(), true);
  await page.goto(page.url().replace("character.html?", "character.html?beta=0&"));
  await page.waitForSelector("#cname");
  assert.equal(await page.locator("#h-up").isVisible(), false);                  // ?beta=0 switches it off again
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("a character's address works as a link with no switch to set; Share copies the short link and says so", async () => {
  const { ctx, page, errors, calls } = await open();
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
  await importPob(page);
  await page.waitForFunction(() => /#s=TESTshare/.test(location.hash), null, { timeout: 10000 });   // saved for linking on its own
  assert.equal(calls.filter((x) => x.path === "/v1/share").length, 1);
  assert.equal(await page.locator("#autolink").count(), 0);
  assert.equal(await page.locator("details.more").count(), 0);                   // just Share and Import another, side by side
  assert.match(await page.textContent(".acts .pick"), /Share.*Import another/s);
  await page.click("#share");
  await page.waitForSelector(".ap-views");                                       // the header was redrawn by the view count...
  assert.match(await page.textContent("#share"), /Link copied/);                 // ...and still says so
  assert.equal(await page.locator(".sharepop").count(), 0);                      // no panel when copying worked
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /#s=TESTshare$/);
  await page.waitForFunction(() => /Share/.test(document.querySelector("#share").textContent), null, { timeout: 5000 });
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("when the browser won't copy, Share shows the link to copy by hand", async () => {
  const { ctx, page, errors } = await open();
  await page.addInitScript(() => { Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("blocked")) } }); });
  await importPob(page);
  await page.waitForFunction(() => /#s=TESTshare/.test(location.hash), null, { timeout: 10000 });
  await page.click("#share");
  await page.waitForSelector(".sharepop");
  await page.waitForSelector(".ap-views");                                       // the header was redrawn; the panel stays
  assert.match(await page.inputValue(".sharepop input"), /#s=TESTshare$/);
  await page.click("h1");                                                        // a click elsewhere closes it
  assert.equal(await page.locator(".sharepop").count(), 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("the 'updated your saved character' notice can be closed", async () => {
  const { ctx, page, errors } = await open();
  await importPob(page);
  // as after importing a newer code for a character already saved here
  await page.evaluate(() => sessionStorage.setItem("cost.updated", JSON.stringify({ id: new URL(location.href).searchParams.get("c"), newId: "pob-other", prev: null })));
  await page.reload(); await page.waitForSelector("#keepboth");
  assert.match(await page.textContent("#notes"), /Updated your saved Test Exile/);
  await page.click("#updclose");
  await page.waitForSelector("#keepboth", { state: "detached" });
  assert.doesNotMatch(await page.textContent("#notes"), /Updated your saved/);
  assert.match(await page.textContent("#cname"), /Test Exile/);                  // the character itself is untouched
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("the Feedback form sends the message, the page and the setup; errors are shown; Cancel sends nothing", async () => {
  const { ctx, page, errors, calls } = await open();
  await page.goto(server.url + "/market");
  await page.click("footer [data-feedback]");
  await page.waitForSelector("#fbdlg[open]");
  await page.click("#fbdlg button[value=cancel]");
  await page.waitForSelector("#fbdlg[open]", { state: "detached", timeout: 3000 }).catch(() => assert.fail("Cancel didn't close the form"));
  await page.click("footer [data-feedback]");
  await page.click("#fbdlg button[value=send]");                                  // nothing typed
  assert.match(await page.textContent("#fbdlg .fberr"), /few words/);
  await page.fill("#fbdlg textarea", "FAIL please");
  await page.click("#fbdlg button[value=send]");
  await page.waitForFunction(() => /email address/.test(document.querySelector("#fbdlg .fberr")?.textContent || ""));   // our API's own words
  await page.fill("#fbdlg textarea", "The boots price looks far too high.");
  await page.fill("#fbdlg input[name=contact]", "player@example.com");
  await page.click("#fbdlg button[value=send]");
  await page.waitForFunction(() => /Thank you/.test(document.querySelector("#fbdlg")?.textContent || ""));
  const sent = calls.filter((x) => x.path === "/v1/feedback").map((x) => x.body);
  assert.equal(sent.length, 2);
  assert.equal(sent[1].message, "The boots price looks far too high.");
  assert.equal(sent[1].contact, "player@example.com");
  assert.equal(sent[1].page, "/market");
  assert.equal(sent[1].website, "");
  assert.match(sent[1].context, /HC Conquerors of Wraeclast · helper none · beta off · \d+x\d+/);
  await page.click("#fbdlg button[value=cancel]");
  await page.waitForSelector("#fbdlg", { state: "detached", timeout: 3000 }).catch(() => assert.fail("Close didn't remove the form"));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("a share link shows the prices its owner saw, not our cache's; its notice can be closed", async () => {
  const own = await open({ helper: true });
  await own.ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
  await importPob(own.page);
  await own.page.waitForFunction(() => /6 of 6 items priced/.test(document.querySelector("#band")?.innerText || ""), null, { timeout: 15000 });
  const total = await own.page.textContent("#band .cell.tot .big");
  await own.page.click("#share");                                                // shares the character as it looks now, prices included
  await own.page.waitForFunction(() => /Link copied/.test(document.querySelector("#share")?.textContent || ""));
  await own.ctx.close();
  // a visitor, in a browser that has never seen the character; our cache holds a different, newer price for every rare
  F.SHARES.cached = { div: 9, contributors: 1, listings: 3, spread: null, updated: Date.now() / 1000 + 60, wall: 1, seen: 3, total: 3 };
  const { ctx, page, errors } = await open();
  try {
    await page.goto(server.url + "/character.html#s=TESTshr1");               // real ids are 8 characters
    await page.waitForSelector("#shareclose", { timeout: 6000 }).catch(async () => { console.log("DEBUG", JSON.stringify({ last: (F.SHARES.last || "").length, url: page.url(), errors, text: (await page.textContent("body")).replace(/\s+/g, " ").slice(0, 400) })); throw new Error("no share notice"); });
    assert.match(await page.textContent("#notes"), /Shared character/);
    assert.equal(await page.textContent("#band .cell.tot .big"), total);   // the owner's total, not 5 x 9 div
    assert.doesNotMatch(await page.textContent("#band"), /45/);
    await page.click("#shareclose");
    assert.equal(await page.locator("#notes .ap-shared").count(), 0);
    await page.reload(); await page.waitForSelector("#band .cell");
    assert.equal(await page.locator("#shareclose").count(), 0);                        // stays closed for this visit
    assert.deepEqual(errors, []);
  } finally { F.SHARES.cached = null; await ctx.close(); }
});

test("Update: a newer build code goes into the same character and its value history carries over", async () => {
  const { ctx, page, errors } = await open();
  await importPob(page);
  const url = page.url(), id = new URL(url).searchParams.get("c");
  // a point from last week, as if the character had been opened then
  await page.evaluate((id) => { const k = "cost.hist." + id, h = JSON.parse(localStorage.getItem(k) || "{}"), lg = Object.keys(h)[0];
    h[lg].unshift({ ...h[lg][0], d: new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10), t: 1, u: 1, r: 0, g: "old" }); localStorage.setItem(k, JSON.stringify(h)); }, id);
  await page.click("#updchar");
  await page.waitForSelector("#upddlg[open]");
  await page.fill("#upddlg textarea", F.POB_CODE_OTHER);                       // somebody else's character: refused, nothing changes
  await page.click("#upddlg button[value=go]");
  await page.waitForFunction(() => /That code is a Witch; this character is a Mercenary/.test(document.querySelector("#upddlg .fberr")?.textContent || ""));
  await page.fill("#upddlg textarea", "not a code");
  await page.click("#upddlg button[value=go]");
  await page.waitForFunction(() => { const t = document.querySelector("#upddlg .fberr")?.textContent || ""; return t && !/Witch/.test(t); });
  await page.fill("#upddlg textarea", F.POB_CODE_LATER);
  await page.click("#upddlg button[value=go]");
  await page.waitForSelector("#updnoteclose");
  assert.equal(new URL(page.url()).searchParams.get("c"), id);                 // the same character, not a second one
  assert.match(await page.textContent("#notes"), /Updated: level 88 → 90 · 1 item changed\. Value history, notes and share link carried over/);
  assert.match(await page.textContent("#cname"), /Test Exile/);
  assert.match(await page.textContent("#head"), /Level\s*90/);
  const st = await page.evaluate((id) => ({ chars: Object.keys(localStorage).filter((k) => k.startsWith("cost.char.")).length,
    hist: Object.values(JSON.parse(localStorage.getItem("cost.hist." + id)))[0].map((p) => p.d).length, level: JSON.parse(localStorage.getItem("cost.char." + id)).level }), id);
  assert.deepEqual(st, { chars: 1, hist: 2, level: 90 });                       // last week's point is still there
  await page.waitForSelector("#vot-log li");
  assert.match(await page.textContent("#vot-log"), /level 88 → 90 · 1 item changed/);
  assert.match(await page.textContent("#vot-chart"), /Lv 88 → 90 · 1 item/);    // the marker on the chart says what changed
  await page.click("#updnoteclose");
  assert.equal(await page.locator("#updnoteclose").count(), 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("re-pricing from a tab left open reloads first, so it runs today's searches, then carries on", async () => {
  const { ctx, page, errors } = await open({ helper: true });
  await importPob(page);
  await page.waitForFunction(() => /6 of 6 items priced/.test(document.querySelector("#band")?.innerText || ""), null, { timeout: 15000 });
  await page.waitForSelector("#repriceall");
  const first = await page.evaluate(() => { window.__sameTab = true; const n = window.__helperJobs.length; window.__loadedAt = Date.now() - 11 * 60e3; return n; });   // as if opened 11 minutes ago
  await page.click("#repriceall");
  await page.waitForFunction(() => !window.__sameTab && (window.__helperJobs || []).length >= 5, null, { timeout: 15000 });   // reloaded, then all five ran
  const jobs = await page.evaluate(() => window.__helperJobs);
  assert.equal(first, 5); assert.equal(jobs.length, 5);
  assert.ok(jobs.every((j) => j.force), "it is still a re-price");
  assert.equal(await page.evaluate(() => sessionStorage.getItem("cost.resume")), null);
  // a tab opened just now runs straight away, without a reload
  await page.waitForSelector("#repriceall");
  await page.evaluate(() => { window.__sameTab = true; });
  await page.click("#repriceall");
  await page.waitForFunction(() => window.__helperJobs.length >= 10, null, { timeout: 15000 });
  assert.equal(await page.evaluate(() => window.__sameTab), true);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("a Hardcore character can be moved to Softcore from the note about the mismatch, never the other way", async () => {
  const { ctx, page, errors } = await open();
  await importPob(page);                                                         // imported as Conquerors of Wraeclast (softcore)
  const id = new URL(page.url()).searchParams.get("c");
  assert.equal(await page.locator("#lgpick").count(), 0);                        // one league control: the SC/HC switch
  await page.evaluate(() => { const i = Cost.index.leagues.findIndex((l) => l.id === "HC Conquerors of Wraeclast"); document.querySelector(`#seg-league button[data-i="${i}"]`).click(); });
  await page.waitForSelector(".lgnote");
  assert.match(await page.textContent(".lgnote"), /Lives in Softcore/);
  assert.equal(await page.locator("#movelg").count(), 0);                        // softcore characters never become Hardcore
  await page.evaluate((id) => { CostPoB.setLeague(id, "HC Conquerors of Wraeclast"); sessionStorage.setItem("cost.league", Cost.index.leagues.findIndex((l) => l.id === "Conquerors of Wraeclast")); }, new URL(page.url()).searchParams.get("c"));
  await page.reload(); await page.waitForSelector("#movelg");                    // a Hardcore character, viewed at Softcore prices
  assert.match(await page.textContent(".lgnote"), /Lives in Hardcore/);
  await Promise.all([page.waitForEvent("load"), page.click("#movelg")]);
  await page.waitForSelector("#cname");
  assert.equal(await page.evaluate((id) => JSON.parse(localStorage.getItem("cost.char." + id)).league, id), "Conquerors of Wraeclast");
  assert.equal(await page.locator(".lgnote").count(), 0);                        // it lives where we're looking now
  assert.match(await page.textContent("#band .tot .lab"), /SC/);
  assert.equal(new URL(page.url()).searchParams.get("c"), id);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("'Characters' lists the saved characters to switch between, once there are two", async () => {
  const { ctx, page, errors } = await open();
  await importPob(page);
  const id = new URL(page.url()).searchParams.get("c");
  assert.equal(await page.locator("#charmenu").count(), 0);                      // one character: a plain link
  await page.evaluate((id) => { const c = JSON.parse(localStorage.getItem("cost.char." + id)); localStorage.setItem("cost.char.pob-second", JSON.stringify({ ...c, name: "Second Exile", level: 12, savedAt: 1 })); }, id);
  for (const [w, h] of [[1300, 900], [390, 800]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.reload(); await page.waitForSelector("#cname");
    assert.equal(await page.isVisible("#charmenu"), false);
    await page.click("#navchars");
    assert.equal(await page.isVisible("#charmenu"), true);
    assert.deepEqual(await page.$$eval("#charmenu .cm-n", (els) => els.map((x) => x.textContent)), ["Test Exile", "Second Exile"]);
    assert.equal(await page.$eval("#charmenu a[aria-current]", (a) => a.querySelector(".cm-n").textContent), "Test Exile");
    const box = await page.$eval("#charmenu", (m) => { const r = m.getBoundingClientRect(); return [r.left, r.right, innerWidth, document.documentElement.scrollWidth]; });
    assert.ok(box[0] >= 0 && box[1] <= box[2] && box[3] <= box[2], `menu fits at ${w}px: ${box}`);
    await page.keyboard.press("Escape");
    assert.equal(await page.isVisible("#charmenu"), false);
  }
  await page.click("#navchars");
  await page.click("#charmenu a:nth-child(2)");
  await page.waitForURL(/c=pob-second/); await page.waitForSelector("#cname");
  assert.match(await page.textContent("#cname"), /Second Exile/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("moving a Hardcore character to Softcore prices it there straight away", async () => {
  const { ctx, page, errors } = await open({ helper: true });
  await importPob(page);
  await page.waitForFunction(() => (window.__helperJobs || []).length >= 5, null, { timeout: 15000 });
  await page.waitForSelector("#repriceall");
  // make it a Hardcore character with no Softcore prices of its own, then look at it in Softcore
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (/^cost\.(live|px|price)/.test(k)) localStorage.removeItem(k); window.__helperJobs.length = 0; });
  await page.evaluate((id) => { CostPoB.setLeague(id, "HC Conquerors of Wraeclast"); sessionStorage.setItem("cost.league", Cost.index.leagues.findIndex((l) => l.id === "Conquerors of Wraeclast")); }, new URL(page.url()).searchParams.get("c"));
  await page.reload(); await page.waitForSelector("#movelg");                    // a Hardcore character, viewed at Softcore prices
  await Promise.all([page.waitForEvent("load"), page.click("#movelg")]);
  await page.waitForSelector("#cname");
  await page.waitForFunction(() => (window.__helperJobs || []).length >= 1, null, { timeout: 15000 });
  const jobs = await page.evaluate(() => (window.__helperJobs || []).map((j) => [j.league, !!j.force]));
  assert.ok(jobs.length >= 1, "it priced without a click");
  assert.ok(jobs.every(([lg, force]) => lg === "Conquerors of Wraeclast" && !force), JSON.stringify(jobs));   // only Softcore, only what has no price
  assert.equal(await page.evaluate(() => sessionStorage.getItem("cost.fresh")), null);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("crafting spend is one line until opened", async () => {
  const { ctx, page, errors } = await open();
  await importPob(page);
  await page.waitForSelector("#craftsum");
  assert.equal(await page.evaluate(() => document.querySelector("#craftfold").open), false);
  assert.equal(await page.isVisible("#craft"), false);
  assert.match(await page.textContent("#craftsum"), /not part of gear value|no crafting we can see/);
  await page.click("#craftfold > summary");
  assert.equal(await page.isVisible("#craft"), true);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("a bad code says so and stays on the page; pasted item text imports", async () => {
  const { ctx, page, errors } = await open();
  await page.goto(server.url + "/");
  await page.fill("textarea[name=code]", "not-a-code!!");
  await page.click("#pobform button[type=submit], #pobform .btn.primary");
  await page.waitForSelector("#poberr:not([hidden])");
  assert.doesNotMatch(await page.textContent("#poberr"), /is not a function|undefined|TypeError/);
  await page.click(".tabs button:nth-child(2)");
  await page.fill("#itemform textarea", F.ITEM_TEXT);
  await page.click("#itemform button[type=submit], #itemform .btn.primary");
  await page.waitForURL(/character\.html\?c=/);
  await page.waitForSelector("#cname");
  assert.match(await page.textContent("#cname"), /Wrath Loop/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("with the helper, a fresh import prices its rares; prices carry their evidence", async () => {
  const { ctx, page, errors, calls } = await open({ helper: true });
  await importPob(page);
  await page.waitForFunction(() => /6 of 6 items priced/.test(document.querySelector("#band")?.innerText || ""), null, { timeout: 15000 });
  const jobs = await page.evaluate(() => window.__helperJobs);
  assert.equal(jobs.length, 5);
  assert.ok(jobs.every((j) => j.strict && j.ceil && j.ceilFrom === 0.5), "each job carries the as-good-as-yours search");
  assert.ok(jobs.every((j) => j.tight && j.tightFrom === 300), "and the tighter search with the count to use it from, when our API offers one");
  const sent = calls.filter((x) => x.path === "/v1/prices");
  assert.equal(sent.length, 5);
  assert.ok(jobs.every((j) => j.widenBelow === 8 && j.widenMax === 300), "and when to try the wider search (helper 1.0.5+)");
  assert.equal(sent[0].body.total, 240);
  // a price the main search decided is shared under the item's key; one a trial rule decided goes under key_trial
  assert.deepEqual([sent[0].body.key, sent[0].body.mode, sent[0].body.first, sent[0].body.trial], [jobs[0].key, "strict", 240, undefined]);
  assert.deepEqual([sent[1].body.key[0], sent[1].body.mode, sent[1].body.first, sent[1].body.trial], ["t", "tight", 900, true]);
  assert.notEqual(sent[1].body.key, jobs[1].key);
  assert.deepEqual(sent[0].body.ceil, [1.4, 2.2]);
  const seen = calls.find((x) => x.path === "/v1/market");
  assert.ok(seen.body.key && seen.body.mode === "strict" && !("online" in seen.body.listings[0]), "listings go to market data with the price key, without seller status");
  const px = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("cost.px.")).map((k) => JSON.parse(localStorage.getItem(k))));
  assert.equal(px[0].div, 0.6);                                                  // the cheapest real listing
  assert.equal(px[0].ceil.div, 1.4);
  assert.match(await page.textContent("#confbox"), /Overall:.*weighted by value/s);
  assert.match(await page.textContent(".sideconf .rule"), /Price confidence/);
  assert.match(await page.textContent(".ap-heavy"), /Beast Dome\s*Helmet|Doom Core\s*Weapon|Oblivion Shell\s*Body armour|Sorrow Spur\s*Boots|Skull Finger\s*Ring/);   // the kind of item beside a rare's name
  // the item page explains the price
  await page.goto(server.url + "/item.html?c=" + new URL(page.url()).searchParams.get("c") + "&s=helmet");
  await page.waitForSelector(".it-rng");
  assert.match(await page.textContent(".it-rng"), /Price range/);
  assert.match(await page.textContent(".why"), /listings at about this price/);
  assert.match(await page.textContent(".why"), /240 matching listings/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("Upgrades: a scan lists better items, with the gain against the character and resistance warnings", async () => {
  const { ctx, page, errors, calls } = await open({ helper: true });
  await page.addInitScript(() => { localStorage.setItem("cost.sidetab", "up"); localStorage.setItem("cost.beta", "1"); });
  await importPob(page);
  await page.waitForFunction(() => /6 of 6 items priced/.test(document.querySelector("#band")?.innerText || ""), null, { timeout: 15000 });
  await page.waitForSelector("#uscan");
  await page.click("#uscan");
  await page.waitForFunction(() => document.querySelectorAll("#upg .urow.has").length >= 4, null, { timeout: 15000 });
  const q = calls.find((x) => x.path === "/v1/upgrades/query");
  assert.equal(q.body.goal, "all");
  assert.ok(Array.isArray(q.body.item.imp) && Array.isArray(q.body.item.rmods), "implicit and rune lines are sent");
  const sorts = await page.evaluate(() => window.__helperJobs.filter((j) => j.query).map((j) => Object.keys(j.query.sort)[0]));
  assert.ok(sorts.length && sorts.every((s) => s === "statgroup.0"), "searches ask for the strongest first");
  await page.click("#upg .urow.has .uhead");
  await page.waitForSelector("#upg .ucard");
  const cards = await page.textContent("#upg .ucards");
  assert.match(cards, /Your life 2.381 → /);
  assert.match(cards, /still capped/);                                           // −10 lightning with 24 to spare
  assert.match(await page.textContent("#upg .unow"), /1 more would uncap a resistance/);   // −18 fire with 5 to spare: hidden by default
  assert.match(await page.textContent("#upg .uset summary"), /up to 1 div each/);    // first budget follows what the gear is worth (about 3 div)
  assert.match(await page.textContent("#upg .ubuys"), /Best buys/);
  assert.match(cards, /Trade/);
  assert.doesNotMatch(cards, /NaN|undefined|\[object/);
  assert.doesNotMatch(await page.textContent("#upg"), /per div|pts\b/);           // no made-up units
  assert.deepEqual(errors, []);
  await ctx.close();
});

const PAGES = ["/", "/market", "/graveyard", "/pricing", "/confidence", "/privacy", "/ledger.html", "/character.html", "/item.html", "/no-such-page"];
for (const [w, h] of [[1300, 900], [1000, 800], [861, 800], [390, 800]]) {   // 861-1100: the top bar is at its tightest
  test(`every page loads without script errors or sideways scrolling at ${w}px`, async () => {
    const { ctx, page, errors } = await open({ width: w, height: h });
    for (const p of PAGES) {
      await page.goto(server.url + p);
      await page.waitForSelector("h1", { state: "attached", timeout: 10000 }).catch(() => assert.fail(`${p} never showed a heading`));
      await page.waitForTimeout(150);
      const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, h1: document.querySelector("h1").innerText,
        desc: !!document.querySelector("meta[name=description]"), text: document.body.innerText }));
      assert.ok(m.sw <= m.iw + 1, `${p} scrolls sideways at ${w}px (${m.sw} > ${m.iw})`);
      assert.ok(m.h1.trim().length > 2, `${p} has a heading`);
      assert.ok(m.desc, `${p} has a description`);
      assert.doesNotMatch(m.text, /\bNaN\b|\bundefined\b|\[object Object\]/, `${p} shows a broken value`);
    }
    assert.deepEqual(errors, []);
    await ctx.close();
  });
}
