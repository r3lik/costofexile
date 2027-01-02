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
  // the stand-in addresses for the live and beta sites (the shared-characters test) always point at this machine
  const args = ["--host-resolver-rules=MAP coe.localhost 127.0.0.1, MAP *.coe.localhost 127.0.0.1"];
  browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args } : { args });
});
after(async () => { await browser?.close(); server?.close(); });

// a fresh browser profile with our API mocked; helper = pretend the extension is installed
async function open({ helper = false, width = 1300, height = 900, ua } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, ...(ua ? { userAgent: ua } : {}) });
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
const importPob = async (page, league = "Conquerors of Wraeclast") => {
  await page.goto(server.url + "/");
  await page.fill("textarea[name=code]", F.POB_CODE);
  await page.fill("input[name=cname]", "Test Exile");
  await page.selectOption("#pobform [name=league]", league);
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
  assert.deepEqual(c.items.find((i) => i.slot === "ring1").imp, ["+1 to Maximum Frenzy Charges", "+24% to Cold Resistance"]);
  assert.deepEqual(c.items.find((i) => i.slot === "ring1").ench, ["+1 to Maximum Frenzy Charges"]);   // the corruption's line, named as an enchantment
  const batch = calls.find((x) => x.path === "/v1/query/batch");
  assert.equal(batch.body.items.length, 5);                                     // every non-unique asks our API for its search
  assert.match(await page.textContent("#band"), /1 of 6 items priced/);          // the unique charm, from the snapshot
  assert.match(await page.textContent("#h-todo"), /^Prices\s*5 to do$/);         // the tab keeps its name; the status is a tag
  // Upgrades is there for everyone: no Beta switch, no Beta label, and ?beta=0 hides nothing
  assert.equal(await page.locator("#h-up").isVisible(), true);
  assert.equal(await page.locator("[data-betasw], .betapill").count(), 0);
  assert.doesNotMatch(await page.innerText("body"), /\bBeta\b/);
  await page.click("#h-up");
  assert.equal(await page.getAttribute("#h-up", "aria-selected"), "true");
  assert.equal(await page.locator("#upg").isVisible(), true);
  await page.goto(page.url().replace("character.html?", "character.html?beta=0&"));
  await page.waitForSelector("#cname");
  assert.equal(await page.locator("#h-up").isVisible(), true);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("a character's address works as a link with no switch to set; Share copies the short link and says so", async () => {
  const { ctx, page, errors, calls } = await open();
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
  await importPob(page);
  await page.waitForFunction(() => /#s=TESTshare/.test(location.hash), null, { timeout: 10000 });   // saved for linking on its own
  assert.match(await page.evaluate(() => location.search), /&lg=(sc|hc)$/);   // the league is named in the address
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
  assert.match(sent[1].context, /^Conquerors of Wraeclast · helper none · \d+x\d+/);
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
  const confs = () => [...document.querySelectorAll(".conf")].filter((x) => !x.closest("#confbox") && /Rare item/.test(x.title || "")).map((x) => x.className + "|" + (x.title || "").split("\n")[0]).sort();
  const ownConf = await own.page.evaluate(confs);
  assert.equal(await own.page.locator(".ap-overall .conf i.on").count(), ["low", "fair", "high", "very high"].indexOf(await own.page.textContent(".ap-overall b")) + 1, "the overall rating shows its bars");
  assert.match(await own.page.textContent("#mixkey"), /By value: .*high [\d.]+% \(\d+ items?\).*low [\d.]+% \(\d+ items?\)/);
  await own.page.click("#share");                                                // shares the character as it looks now, prices included
  await own.page.waitForFunction(() => /Link copied/.test(document.querySelector("#share")?.textContent || ""));
  await own.ctx.close();
  // the link carries the unique's price of that day too, and a visitor sees that, not today's
  { const zlib = require("node:zlib"), p = JSON.parse(zlib.inflateRawSync(Buffer.from(F.SHARES.last, "base64url")));
    const u = p.char.items.findIndex((it) => it.rarity === "unique");
    assert.ok(p.upx[u] > 0 && p.upx.filter((x) => x != null).length === 1, "upx: " + JSON.stringify(p.upx));
    assert.ok(p.conf.score > 0 && /^(low|fair|high|very high)$/.test(p.conf.word) && Math.abs(p.conf.mix.reduce((a, b) => a + b, 0) - 100) < 0.5, "conf for the preview card: " + JSON.stringify(p.conf));
    p.upx[u] += 100; p.total += 100; F.SHARES.bumped = true;
    F.SHARES.last = zlib.deflateRawSync(Buffer.from(JSON.stringify(p))).toString("base64url"); }
  // a visitor, in a browser that has never seen the character; our cache holds a different, newer price for every rare
  F.SHARES.cached = { div: 9, contributors: 1, listings: 3, spread: null, updated: Date.now() / 1000 + 60, wall: 1, seen: 3, total: 3 };
  const { ctx, page, errors } = await open();
  try {
    await page.goto(server.url + "/character.html#s=TESTshr1");               // real ids are 8 characters
    await page.waitForSelector("#shareclose", { timeout: 6000 }).catch(async () => { console.log("DEBUG", JSON.stringify({ last: (F.SHARES.last || "").length, url: page.url(), errors, text: (await page.textContent("body")).replace(/\s+/g, " ").slice(0, 400) })); throw new Error("no share notice"); });
    assert.match(await page.textContent("#notes"), /Shared character/);
    assert.match(await page.textContent("#notes .ap-shared"), /worth .+ on \d+ \w+ \d{4} · /);   // one short line
    assert.doesNotMatch(await page.textContent("#notes"), /today's prices/);
    assert.ok(ownConf.length >= 5, "confidence marks found: " + ownConf.length);
    assert.deepEqual(await page.evaluate(confs), ownConf);                       // and the same confidence, item by item
    assert.ok(parseFloat(await page.textContent("#band .cell.tot .big")) > 100, "the unique shows the price it was shared at");
    assert.ok(Math.abs(parseFloat(await page.textContent("#band .cell.tot .big")) - (parseFloat(total) + 100)) < 1);   // the owner's total (plus the 100 added above), not 5 x 9 div
    assert.doesNotMatch(await page.textContent("#band"), /45/);
    // an item's own page shows the price the link carried too, not our cache's 9 div and not "Not priced yet"
    const href = await page.evaluate(() => [...document.querySelectorAll("#priced li")].find((l) => l.classList.contains("r-rare")).querySelector("a").getAttribute("href"));
    await page.goto(server.url + "/" + href);
    await page.waitForSelector(".it-card");
    assert.doesNotMatch(await page.textContent("#root"), /Not priced yet/);
    const got = await page.evaluate(() => ({ source: IT._live.price.source, div: IT._live.price.div }));
    assert.equal(got.source, "shared"); assert.notEqual(got.div, 9);
    await page.goto(server.url + "/character.html#s=TESTshr1"); await page.waitForSelector("#shareclose");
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
  assert.equal(await page.evaluate(() => [".cl > span", ".cl small"].map((s) => getComputedStyle(document.querySelector("#head .build " + s)).color).join(" | ")), "rgb(150, 175, 200) | rgb(213, 210, 203)");   // the ascendancy in a Mercenary's colour, the class a step dimmer than the name
  const st = await page.evaluate((id) => ({ chars: Object.keys(localStorage).filter((k) => k.startsWith("cost.char.")).length,
    hist: Object.values(JSON.parse(localStorage.getItem("cost.hist." + id)))[0].map((p) => p.d).length, level: JSON.parse(localStorage.getItem("cost.char." + id)).level }), id);
  assert.deepEqual(st, { chars: 1, hist: 2, level: 90 });                       // last week's point is still there
  assert.equal(await page.locator("#vot-log").count(), 0);                     // no separate Updates list: the chart's step says it
  await page.waitForSelector("#vot-chart text[data-upd]");
  assert.match(await page.textContent("#vot-chart"), /Lv 88 → 90/);    // the marker on the chart says what changed
  await page.click("#vot-chart text[data-upd]");                               // ...and pointing at it names the slot and both items
  await page.waitForSelector("#vot-tip:not([hidden])");                        // in a box at the point, not in a line below
  assert.match(await page.textContent("#vot-tip"), /Updated · level 88 → 90 · .+ → .+Charm.+ → .+uniques/s);
  const tb = await page.evaluate(() => { const t = document.querySelector("#vot-tip").getBoundingClientRect(), b = document.querySelector(".vot-box").getBoundingClientRect(); return t.left >= b.left && t.right <= b.right; });
  assert.equal(tb, true);                                                       // the box stays inside the chart panel
  assert.doesNotMatch(await page.textContent("#vot-read"), /Updated/);
  await page.click("#h-vot");                                                   // a tap elsewhere puts it away
  assert.equal(await page.isHidden("#vot-tip"), true);
  // "Start over from today": the earlier day and the update's step go, today's point stays
  page.once("dialog", (d) => d.accept());
  await page.click("#vot-reset");
  await page.waitForFunction(() => !document.querySelector("#vot-chart text[data-upd]") && !document.querySelector("#vot-reset"));
  assert.equal(await page.evaluate((id) => Object.values(JSON.parse(localStorage.getItem("cost.hist." + id)))[0].length, id), 1);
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
  assert.match(await page.evaluate(() => document.querySelector("#plog").textContent), /done in \d+ s/);   // Details say how long the run took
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

test("one league control: the note about a league mismatch only says where you are", async () => {
  const { ctx, page, errors } = await open();
  await importPob(page);                                                         // imported as Conquerors of Wraeclast (softcore)
  assert.equal(await page.locator("#lgpick, #movelg").count(), 0);
  await page.evaluate(() => { const i = Cost.index.leagues.findIndex((l) => l.id === "HC Conquerors of Wraeclast"); document.querySelector(`#seg-league button[data-i="${i}"]`).click(); });
  await page.waitForSelector(".lgnote");
  assert.match(await page.textContent(".lgnote"), /Lives in Softcore.*back to SC/s);
  assert.equal(await page.locator("#lgpick, #movelg").count(), 0);
  await page.click("#backlg");
  await page.waitForFunction(() => !document.querySelector(".lgnote"));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("marking a Hardcore character dead shows and prices it in Softcore", async () => {
  const { ctx, page, errors } = await open({ helper: true });
  await importPob(page);
  const id = new URL(page.url()).searchParams.get("c");
  await page.waitForFunction(() => (window.__helperJobs || []).length >= 5, null, { timeout: 15000 });
  await page.waitForSelector("#repriceall");
  await page.evaluate((id) => { const c = JSON.parse(localStorage.getItem("cost.char." + id)); c.league = "HC Conquerors of Wraeclast"; localStorage.setItem("cost.char." + id, JSON.stringify(c));
    sessionStorage.setItem("cost.league", Cost.index.leagues.findIndex((l) => l.id === "HC Conquerors of Wraeclast")); }, id);
  await page.reload(); await page.waitForSelector("#died");                      // a living Hardcore character, at Hardcore prices
  await page.waitForFunction(() => !document.querySelector("#pricer:not([hidden]) .spin"), null, { timeout: 15000 }).catch(() => {});
  await page.check("#died").catch(() => {});                                     // opens the dialog; the box ticks on confirm
  await page.waitForSelector("#ripdlg[open]");
  await page.uncheck("#rd-pub");                                                 // not to the Graveyard
  await Promise.all([page.waitForEvent("load"), page.click('#ripdlg button[value="ok"]')]);
  await page.waitForSelector("#cname");
  assert.match(await page.textContent("#band .tot .lab"), /SC/);                 // softcore prices now
  assert.equal(await page.locator(".lgnote").count(), 0);                        // and that is where it lives
  assert.equal(await page.evaluate((id) => localStorage.getItem("cost.died." + id), id), "1");
  assert.equal(await page.evaluate(() => sessionStorage.getItem("cost.fresh")), null);   // the automatic pricing was picked up
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("a dead character can be added to the Graveyard from the Softcore view: it goes to HC prices, prices there, then sends", async () => {
  const { ctx, page, errors } = await open({ helper: true });
  F.SHARES.grave = 0;
  // a character imported as Softcore can't be marked dead at all: nobody lists an SC character by accident
  await importPob(page);
  assert.equal(await page.locator("#died").count(), 0);
  await importPob(page, "HC Conquerors of Wraeclast");                           // a Hardcore one, looked at in the Softcore view
  await page.waitForFunction(() => (window.__helperJobs || []).filter((j) => j.league === "HC Conquerors of Wraeclast").length >= 5, null, { timeout: 15000 });   // priced in Hardcore
  await page.evaluate(() => { const i = Cost.index.leagues.findIndex((l) => l.id === "Conquerors of Wraeclast"); document.querySelector(`#seg-league button[data-i="${i}"]`).click(); });
  await page.waitForSelector(".lgnote");
  await page.check("#died").catch(() => {});
  await page.waitForSelector("#ripdlg[open]");
  assert.equal(await page.isDisabled("#rd-pub"), false);                         // it used to be greyed out here
  assert.match(await page.textContent("#rd-pubtxt"), /switches to HC prices/);
  await page.check("#rd-pub");
  await Promise.all([page.waitForEvent("load"), page.click('#ripdlg button[value="ok"]')]);
  await page.waitForSelector("#cname");
  assert.match(await page.textContent("#band .tot .lab"), /HC/);
  const t0 = Date.now(); while (!F.SHARES.grave && Date.now() - t0 < 15000) await page.waitForTimeout(200);
  assert.equal(F.SHARES.grave, 1, "the entry was sent, once");
  await page.waitForFunction(() => /In the Graveyard\s+at 9\.9.*\(priced when listed\)/.test(document.querySelector("#gyst")?.textContent || ""), null, { timeout: 10000 });   // its frozen value, said on the page
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("beta and live share one set of saved characters (not prices or settings); other sites share nothing", async () => {
  const port = new URL(server.url).port, LIVE = `http://coe.localhost:${port}`, BETA = `http://beta.coe.localhost:${port}`, DEV = `http://dev.coe.localhost:${port}`;
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 900 } });
  const errors = [];
  await ctx.route("**/*", (route) => { const u = new URL(route.request().url());
    if (u.port === port) return route.continue();
    if (u.host === "api.costofexile.com") return F.api(route, []);
    return route.abort(); });
  const page = await ctx.newPage();
  page.on("pageerror", (x) => errors.push(String(x.message) + " @ " + page.url() + " :: " + String(x.stack).split("\n").slice(1, 3).join(" | ")));
  // the beta page reloads itself when the live copy differs, so every look at the page is a retried one
  const until = async (fn, arg, what) => { const t0 = Date.now(); let last;
    while (Date.now() - t0 < 20000) { try { last = await page.evaluate(fn, arg); if (last) return last; } catch {} await new Promise((r) => setTimeout(r, 150)); }
    throw new Error("timed out waiting for " + what + " (last: " + JSON.stringify(last) + ") at " + page.url()); };
  const names = () => Object.keys(localStorage).filter((k) => k.startsWith("cost.char.")).map((k) => JSON.parse(localStorage.getItem(k)).name).sort().join(",") || "none";
  const settle = () => until(() => !!localStorage.getItem("cost.sync.on") && !JSON.parse(localStorage.getItem("cost.sync.dirty") || "[]").length && document.readyState === "complete", null, "beta and live to agree");
  // saved on beta before the two were joined
  await page.goto(BETA + "/404.html");
  await page.evaluate(() => { Storage.prototype.setItem.call(localStorage, "cost.char.pob-old", JSON.stringify({ name: "Old Beta Exile", items: [], league: "Conquerors of Wraeclast" })); localStorage.removeItem("cost.sync.on"); localStorage.removeItem("cost.sync.dirty"); });
  // a character imported on the live site...
  await page.goto(LIVE + "/");
  assert.equal(await page.locator("#coe-bridge").count(), 0);                    // the live site needs no frame
  await page.fill("textarea[name=code]", F.POB_CODE); await page.fill("input[name=cname]", "Test Exile");
  await page.click("#pobform .btn.primary"); await page.waitForURL(/character\.html\?c=pob-/); await page.waitForSelector("#cname");
  const id = new URL(page.url()).searchParams.get("c");
  await page.evaluate((id) => { localStorage.setItem("cost.died." + id, "1"); localStorage.setItem("cost.px.X.abc", "{}"); localStorage.setItem("cost.theme", "x"); }, id);
  // ...shows on beta, death mark included; prices and settings stay behind; beta's older character goes across
  await page.goto(BETA + "/character.html?c=" + id);
  await until(() => /Test Exile/.test(document.querySelector("#cname")?.textContent || ""), null, "the live character on beta");
  await settle();
  assert.equal(await until(names, null, "names"), "Old Beta Exile,Test Exile");
  assert.deepEqual(await page.evaluate((id) => [localStorage.getItem("cost.died." + id), localStorage.getItem("cost.px.X.abc"), localStorage.getItem("cost.theme")], id), ["1", null, null]);
  // a change and a removal made on beta reach the live site
  await page.evaluate((id) => { CostPoB.rename(id, "Renamed On Beta"); CostPoB.forget("pob-old"); localStorage.setItem("cost.px.Y.def", "{}"); }, id);
  await settle();
  await page.goto(LIVE + "/character.html?c=" + id);
  await until(() => /Renamed On Beta/.test(document.querySelector("#cname")?.textContent || ""), null, "beta's rename on live");
  assert.equal(await until(names, null, "names"), "Renamed On Beta");
  assert.equal(await page.evaluate(() => localStorage.getItem("cost.px.Y.def")), null);
  // ...even when the beta page is left before it could send: the next beta page sends it
  await page.goto(BETA + "/404.html"); await settle();
  await page.evaluate((id) => { const c = JSON.parse(localStorage.getItem("cost.char." + id)); c.name = "Renamed Twice"; localStorage.setItem("cost.char." + id, JSON.stringify(c)); document.querySelector("#coe-bridge").remove(); }, id);   // the frame is gone before anything is sent, as when a tab closes
  await page.goto(BETA + "/404.html"); await settle();
  await page.goto(LIVE + "/character.html?c=" + id);
  await until(() => /Renamed Twice/.test(document.querySelector("#cname")?.textContent || ""), null, "the late rename on live");
  // removed on the live site: gone from beta on its next page
  await page.evaluate((id) => CostPoB.forget(id), id);
  await page.goto(BETA + "/");
  await until(() => !Object.keys(localStorage).some((k) => k.startsWith("cost.char.")) && !!localStorage.getItem("cost.sync.on"), null, "the removal on beta");
  // the dev site is on its own
  await page.goto(DEV + "/404.html");
  assert.equal(await page.locator("#coe-bridge").count(), 0);
  // and the bridge answers nobody else
  await page.goto(DEV + "/404.html");
  const heard = await page.evaluate((LIVE) => new Promise((res) => { const f = document.createElement("iframe"); let got = 0; addEventListener("message", () => got++);
    f.onload = () => { f.contentWindow.postMessage({ coeSync: 1, op: "dump" }, "*"); setTimeout(() => res(got), 500); }; f.src = LIVE + "/bridge.html"; document.body.append(f); }), LIVE);
  assert.equal(heard, 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("the Graveyard names each top item's type (nobody knows what an 'Empyrean Strap' is)", async () => {
  const { ctx, page, errors } = await open();
  await page.goto(server.url + "/graveyard");
  await page.waitForSelector("#tb tr.row");
  await page.waitForSelector("#tb tr.det li");                                 // the week's costliest opens by itself
  assert.deepEqual(await page.$$eval("#tb tr.det li .inm", (l) => l.map((x) => x.textContent.replace(/\s+/g, " ").trim())),
    ["Empyrean Strap Fine Belt", "Soul Grasp Unset Ring", "Seething Ultimate Life Flask"]);   // no type where the name already says it
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("a first visit starts on Softcore; the league picked with the switch is remembered on the next visit", async () => {
  const { ctx, page, errors } = await open();
  await page.goto(server.url + "/");
  await page.waitForSelector("#seg-league button");
  assert.equal(await page.evaluate(() => Cost.hc), false);
  assert.equal(await page.getAttribute('#seg-league button[aria-pressed="true"]', "title"), "Conquerors of Wraeclast");
  await page.click("#seg-league button.hc");
  await page.waitForFunction(() => Cost.hc === true);
  assert.equal(await page.evaluate(() => localStorage.getItem("cost.league.pick")), "HC Conquerors of Wraeclast");
  const again = await ctx.newPage();                                              // a new tab is a new visit: no tab state
  await again.route("**/data/index.json", (r) => setTimeout(() => r.continue(), 700));   // hold the league list back: the page must already be in Hardcore red
  await again.goto(server.url + "/market.html", { waitUntil: "domcontentloaded" });
  assert.equal(await again.evaluate(() => [document.documentElement.className.match(/lg-\w+/)[0], getComputedStyle(document.body).getPropertyValue("--acc").trim(), !!window.Cost?.snap].join()), "lg-hc,#e0303c,false");
  await again.unroute("**/data/index.json");
  await again.goto(server.url + "/market.html");
  await again.waitForSelector("#seg-league button");
  assert.equal(await again.evaluate(() => [Cost.hc, sessionStorage.getItem("cost.league")].join()), "true,");
  await again.evaluate(() => localStorage.setItem("cost.league.pick", "A league that ended"));   // a pick that no longer exists: Softcore
  await again.reload(); await again.waitForSelector("#seg-league button");
  assert.equal(await again.evaluate(() => Cost.hc), false);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("on a phone the share sheet is handed the link alone: no text, no markup in front of it", async () => {
  const { ctx, page, errors } = await open();
  await page.addInitScript(() => {
    const mm = window.matchMedia.bind(window);
    window.matchMedia = (q) => (/pointer:\s*coarse/.test(q) ? { matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } : mm(q));
    navigator.share = async (d) => { window.__shared = d; };
  });
  await importPob(page);
  await page.waitForFunction(() => /#s=TESTshare/.test(location.hash), null, { timeout: 10000 });
  await page.click("#share");
  await page.waitForFunction(() => window.__shared);
  const d = await page.evaluate(() => window.__shared);
  assert.deepEqual(Object.keys(d), ["url"]);
  assert.match(d.url, /^https?:\/\/[^\s<]+$/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("a Graveyard link can point at one entry: it is opened and marked, and each entry offers its link", async () => {
  const { ctx, page, errors } = await open();
  await page.goto(server.url + "/graveyard#g1");
  await page.waitForSelector("#tb tr.row.linked");
  assert.match(await page.textContent("#tb tr.row.linked"), /Fallen Exile/);
  assert.equal(await page.getAttribute("#tb tr.row.linked", "aria-expanded"), "true");
  assert.equal(await page.getAttribute("#tb tr.det [data-link]", "data-link"), "g1");
  // switching SC / HC shows the same Hardcore list: no "Loading…" flash, no second fetch
  await page.evaluate(() => { window.__notes = []; new MutationObserver(() => window.__notes.push(document.querySelector("#note").textContent)).observe(document.querySelector("#note"), { childList: true, characterData: true, subtree: true }); });
  const before = await page.evaluate(() => performance.getEntriesByType("resource").filter((r) => r.name.includes("/v1/graveyard")).length);
  const wasHC = await page.evaluate(() => Cost.hc);
  await page.click('button[data-i][aria-pressed="false"]');
  await page.waitForFunction((w) => Cost.hc !== w, wasHC);
  await page.waitForTimeout(400);
  assert.deepEqual(await page.evaluate(() => window.__notes), []);
  assert.equal(await page.evaluate(() => performance.getEntriesByType("resource").filter((r) => r.name.includes("/v1/graveyard")).length), before);
  await page.goto(server.url + "/graveyard#TESTgrave"); await page.reload();          // the character's share id works too
  await page.waitForSelector("#tb tr.row.linked");
  await page.goto(server.url + "/graveyard#nothere"); await page.reload();
  await page.waitForSelector("#tb tr.row");
  assert.match(await page.textContent("#note"), /isn't in this league's Graveyard/);
  assert.equal(await page.locator("#tb tr.row.linked").count(), 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("back from the extension store without the helper running in this tab, the page reloads by itself", async () => {
  const { ctx, page, errors } = await open();
  await ctx.route(/chromewebstore\.google\.com|addons\.mozilla\.org/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "store" }));
  await page.goto(server.url + "/pricing.html");
  assert.deepEqual(await page.$$eval("table.bars tr", (rs) => rs.map((r) => r.querySelectorAll(".conf i.on").length + " " + r.cells[0].textContent.trim())), ["4 Very high", "3 High", "2 Fair", "1 Low"]);   // what the bars mean, on the pricing page too
  // no store link clicked: coming back to the tab does nothing
  await page.evaluate(() => { window.__sameTab = true; window.dispatchEvent(new Event("focus")); });
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => window.__sameTab), true);
  // clicked through to the store, then back: Chrome hasn't started the helper in this tab, so the page reloads
  const [store] = await Promise.all([ctx.waitForEvent("page"), page.evaluate(() => { const a = document.querySelector('a[href*="chromewebstore"]'); a.target = "_blank"; a.click(); })]);
  await store.close();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForFunction(() => !window.__sameTab, null, { timeout: 10000 });
  assert.equal(JSON.parse(await page.evaluate(() => sessionStorage.getItem("cost.await"))).n, 1);
  // once the helper is there, it stops
  await page.evaluate(() => { window.__sameTab = true; document.documentElement.dataset.coeHelper = "1.0.5"; window.dispatchEvent(new Event("focus")); });
  await page.waitForTimeout(300);
  assert.deepEqual(await page.evaluate(() => [window.__sameTab, sessionStorage.getItem("cost.await")]), [true, null]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("a pobb.in link imports like a build code; a dead link and another site's link say what to do", async () => {
  const { ctx, page, errors } = await open();
  await page.goto(server.url + "/");
  const go = async (v) => { await page.fill("textarea[name=code]", v); await page.fill("input[name=cname]", "Linked Exile"); await page.click("#pobform button[type=submit], #pobform .btn.primary"); };
  await go("https://pobb.in/nothere12345");
  await page.waitForFunction(() => /pobb\.in has no build at that link/.test(document.querySelector("#pobform").innerText));
  await go("https://pob.codes/b/abcdefgh");
  await page.waitForFunction(() => /Only pobb\.in links can be read/.test(document.querySelector("#pobform").innerText));
  await go("https://pobb.in/TESTlink1234");
  await page.waitForURL(/character\.html\?c=pob-/);
  await page.waitForSelector("#cname");
  assert.match(await page.textContent("#head"), /Linked Exile.*Level\s*88/s);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("on an iPhone the helper is explained, not offered: no store buttons, no reload after a store visit", async () => {
  const { ctx, page, errors } = await open({ width: 390, height: 800, ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1" });
  await importPob(page);
  await page.waitForSelector("#autoprice");
  await page.click("#autoprice");
  await page.waitForSelector("dialog[open] .noext-only");
  assert.equal(await page.isVisible("dialog[open] .noext-only"), true);
  assert.equal(await page.locator('dialog[open] a[href*="chromewebstore"]:visible, dialog[open] a[href*="addons.mozilla"]:visible').count(), 0);
  assert.match(await page.innerText("dialog[open]"), /Use a computer for rare prices/);
  // a store link elsewhere (the pricing page) doesn't arm the reload either
  await page.goto(server.url + "/pricing.html");
  await page.evaluate(() => { const a = document.querySelector('a[href*="chromewebstore"]'); a.addEventListener("click", (e) => e.preventDefault()); a.click(); });
  assert.equal(await page.evaluate(() => sessionStorage.getItem("cost.await")), null);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("on a phone the summary band shows its lines whole (nothing cut off by its fixed height)", async () => {
  const { ctx, page, errors } = await open({ helper: true, width: 390, height: 800 });
  await importPob(page);
  await page.waitForFunction(() => /6 of 6/.test(document.querySelector("#band")?.innerText || ""), null, { timeout: 15000 });
  await page.evaluate(() => document.fonts.ready);
  const r = await page.evaluate(() => { const b = document.querySelector("#band").getBoundingClientRect();
    return [...document.querySelectorAll("#band .cell")].filter((c) => c.offsetParent).flatMap((c) => [...c.children]).filter((x) => x.offsetParent && x.getBoundingClientRect().height)
      .map((x) => { const q = x.getBoundingClientRect(); return { c: x.className, top: Math.round(q.top - b.top), bottom: Math.round(b.bottom - q.bottom), right: Math.round(innerWidth - q.right) }; }); });
  assert.ok(r.length >= 4 && r.every((x) => x.top >= 0 && x.bottom >= 0 && x.right >= 0), JSON.stringify(r));
  assert.match(await page.textContent("#band .prog .psub"), /Rares priced/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("the character strip: one row of the saved characters, 'All N' for the rest; 'Characters' opens the one last looked at", async () => {
  const { ctx, page, errors } = await open();
  await importPob(page);
  const id = new URL(page.url()).searchParams.get("c");
  assert.equal(await page.isVisible("#cstrip"), false);                           // one character: no strip, "Import another" stays
  assert.match(await page.textContent(".acts .pick"), /Import another/);
  const add = (n) => page.evaluate(([id, n]) => { const c = JSON.parse(localStorage.getItem("cost.char." + id));
    for (let i = 0; i < n; i++) localStorage.setItem("cost.char.pob-x" + i, JSON.stringify({ ...c, name: i ? "Exile Number " + i : "Second Exile", level: 12 + i, savedAt: 100 - i })); }, [id, n]);
  await add(1);
  await page.setViewportSize({ width: 1300, height: 900 });
  await page.reload(); await page.waitForSelector("#cname"); await page.evaluate(() => document.fonts.ready);
  // two characters fit: both on show, no "All" button, no dropdown
  assert.equal(await page.locator("#swchar, #charmenu").count(), 0);
  assert.deepEqual(await page.$$eval("#cstrip .cs-row a[data-c]:not([hidden]) .cs-n", (els) => els.map((x) => x.textContent)), ["Test Exile", "Second Exile"]);
  assert.equal(await page.isVisible("#csall"), false);
  assert.equal(await page.$eval("#cstrip .cs-row a[aria-current] .cs-dot", (d) => getComputedStyle(d).backgroundColor + " " + d.offsetWidth), "rgb(150, 175, 200) 8");   // a dot in the class's colour
  assert.match(await page.textContent("#cstrip .cs-row a:last-child"), /Import another/);
  assert.equal(await page.locator(".acts .pick a[href='./#import']").count(), 0);   // said once, in the strip
  // twelve: the row stays one row with no sideways scrolling; the rest are behind "All 13"
  await add(12);
  for (const [w, h] of [[1300, 900], [390, 800]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.reload(); await page.waitForSelector("#cname"); await page.evaluate(() => document.fonts.ready);
    const row = await page.$eval("#cstrip .cs-row", (r) => ({ h: r.offsetHeight, over: r.scrollWidth - r.clientWidth, ox: getComputedStyle(r).overflowX,
      shown: [...r.querySelectorAll("a[data-c]:not([hidden])")].length, cur: !r.querySelector("a[aria-current]").hidden, sw: document.documentElement.scrollWidth, iw: innerWidth }));
    assert.ok(row.h < 60 && row.over <= 1 && row.ox === "hidden" && row.sw <= row.iw, `one row, nothing to scroll at ${w}px: ${JSON.stringify(row)}`);
    assert.ok(row.shown >= 1 && row.shown < 13 && row.cur, `some fit, the open one always: ${JSON.stringify(row)}`);
    assert.match(await page.textContent("#csall"), /^All 13/);
    await page.click("#csall");
    assert.equal(await page.isVisible("#cspanel"), true);
    assert.equal(await page.locator("#cspanel a:not(.cs-add)").count(), 13);
    assert.equal(await page.$eval("#cspanel a[aria-current] .cs-n", (a) => a.textContent), "Test Exile");
    const box = await page.$eval("#cspanel", (p) => { const r = p.getBoundingClientRect(); return { l: r.left, r: r.right, iw: innerWidth, sw: document.documentElement.scrollWidth }; });
    assert.ok(box.l >= 0 && box.r <= box.iw && box.sw <= box.iw, `the panel fits at ${w}px: ${JSON.stringify(box)}`);
    if (process.env.COE_SHOT3) await page.screenshot({ path: process.env.COE_SHOT3.replace(".png", `-${w}.png`), clip: { x: 0, y: 0, width: w, height: 640 } });
    await page.keyboard.press("Escape");
    assert.equal(await page.isVisible("#cspanel"), false);
  }
  await page.setViewportSize({ width: 1300, height: 900 });
  await page.click("#csall");
  await page.click('#cspanel a[href*="pob-x0"]');
  await page.waitForURL(/c=pob-x0/); await page.waitForSelector("#cname");
  assert.match(await page.textContent("#cname"), /Second Exile/);
  // "Characters" with no character named opens the one last looked at, not the newest import
  await page.goto(new URL("character.html", page.url()).href); await page.waitForSelector("#cname");
  assert.match(await page.textContent("#cname"), /Second Exile/);
  // ... and the newest import once that one is gone
  await page.evaluate(() => localStorage.removeItem("cost.char.pob-x0"));
  await page.goto(new URL("character.html", page.url()).href); await page.waitForSelector("#cname");
  assert.match(await page.textContent("#cname"), /Test Exile/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("the crafting section is switched off", async () => {
  const { ctx, page, errors } = await open();
  await importPob(page);
  await page.waitForSelector("#band");
  assert.equal(await page.isVisible("#craftfold"), false);
  assert.doesNotMatch(await page.innerText("main"), /craft(ing)? (spend|marks?)/i);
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
  assert.match(await page.evaluate(() => TIP.html("helmet").html), /Evasion Rating: <\/span><span class="w num">678</);   // and on the hover card
  // a unique gets no search: its figures are asked for on their own
  assert.match(await page.evaluate(() => TIP.html(JSON.parse(localStorage.getItem("cost.char." + new URL(location.href).searchParams.get("c"))).items.find((i) => i.rarity === "unique").slot).html), /Armour: <\/span><span class="w num">321</);
  // the item page explains the price
  await page.goto(server.url + "/item.html?c=" + new URL(page.url()).searchParams.get("c") + "&s=helmet");
  await page.waitForSelector(".it-rng");
  assert.match(await page.textContent(".it-rng"), /Price range/);
  assert.match(await page.textContent(".it-card .def"), /^Evasion Rating: 678$/);   // the item's own defence, as the game writes it
  assert.match(await page.textContent(".why"), /listings at about this price/);
  assert.match(await page.textContent(".why"), /240 matching listings/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("the two trial layouts for the page's main actions: A keeps them in their tabs, B keeps one bar button", async () => {
  const { ctx, page, errors } = await open({ helper: true });
  await page.goto(server.url + "/");
  await page.fill("textarea[name=code]", F.POB_CODE_FLASK);
  await page.fill("input[name=cname]", "Flask Exile");
  await page.click("#pobform .btn.primary");
  await page.waitForURL(/character\.html\?c=pob-/);
  await page.waitForFunction(() => /6 of 7 items priced/.test(document.querySelector("#band")?.innerText || ""), null, { timeout: 15000 });
  await page.waitForSelector("#repriceall");
  assert.equal(await page.locator(".band .cell.go button").count(), 2);          // today's layout: Re-price all and Find upgrades
  const to = async (v, tab) => { await page.evaluate(([v, tab]) => { localStorage.setItem("cost.layout", v); localStorage.setItem("cost.sidetab", tab); }, [v, tab]);
    await page.reload(); await page.waitForFunction(() => /6 of 7 items priced/.test(document.querySelector("#band")?.innerText || "")); };
  // A: nothing to press in the bar; re-price sits with the prices, Scan with the upgrade settings
  await to("A", "todo");
  assert.equal(await page.locator(".band .cell.go").count(), 0);
  assert.match(await page.innerText("#repriceall3"), /Re-price all 5/);
  if (process.env.COE_SHOT4) await page.screenshot({ path: process.env.COE_SHOT4.replace(".png", "-A-prices.png"), clip: { x: 0, y: 150, width: 1300, height: 520 } });
  await page.click("#repriceall3");
  await page.waitForFunction(() => window.__helperJobs.length >= 5, null, { timeout: 15000 });   // (the count starts again with each page load)
  await page.waitForFunction(() => !document.querySelector("#pricer .spin, .band .spin"), null, { timeout: 15000 });
  await to("A", "up");
  assert.equal(await page.locator(".band .cell.go").count(), 0);
  assert.equal(await page.isVisible("#uscan"), true);
  if (process.env.COE_SHOT4) await page.screenshot({ path: process.env.COE_SHOT4.replace(".png", "-A-up.png"), clip: { x: 0, y: 150, width: 1300, height: 520 } });
  // B: one button in the bar, which follows the open tab; re-price is a link beside "Rares priced"
  await to("B", "todo");
  assert.deepEqual(await page.$$eval(".band .cell.go button", (l) => l.map((b) => b.querySelector(".l").textContent)), ["Find upgrades"]);
  assert.match(await page.innerText(".band .pstamp #repriceall"), /Re-price all 5/);
  if (process.env.COE_SHOT4) await page.screenshot({ path: process.env.COE_SHOT4.replace(".png", "-B-prices.png"), clip: { x: 0, y: 150, width: 1300, height: 520 } });
  await page.click(".band .upgo");
  await page.waitForFunction(() => document.querySelector("#h-up")?.getAttribute("aria-selected") === "true");
  assert.deepEqual(await page.$$eval(".band .cell.go button", (l) => l.map((b) => b.querySelector(".l").textContent)), ["Scan for upgrades"]);
  if (process.env.COE_SHOT4) await page.screenshot({ path: process.env.COE_SHOT4.replace(".png", "-B-up.png"), clip: { x: 0, y: 150, width: 1300, height: 520 } });
  await page.click(".band .upgo");                                               // ...and there it runs the scan
  await page.waitForFunction(() => document.querySelectorAll("#upg .urow.has").length >= 1, null, { timeout: 15000 });
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("flasks and charms stay out of the automatic run and of Re-price all; their own button prices them", async () => {
  const { ctx, page, errors } = await open({ helper: true });
  await page.goto(server.url + "/");
  await page.fill("textarea[name=code]", F.POB_CODE_FLASK);
  await page.fill("input[name=cname]", "Flask Exile");
  await page.click("#pobform .btn.primary");
  await page.waitForURL(/character\.html\?c=pob-/);
  await page.waitForFunction(() => /6 of 7 items priced/.test(document.querySelector("#band")?.innerText || ""), null, { timeout: 15000 });
  await page.waitForSelector("#repriceall");                                   // the main button has moved on: nothing "left to price"
  assert.equal(await page.evaluate(() => window.__helperJobs.length), 5);      // the five rares; the flask was not searched
  assert.match(await page.innerText("#repriceall"), /Re-price all 5/);
  assert.match(await page.innerText("#todo [data-fc]"), /Price flasks & charms \(1\)/);
  await page.click("#todo [data-fc]");
  await page.waitForFunction(() => /7 of 7 items priced/.test(document.querySelector("#band")?.innerText || ""), null, { timeout: 15000 });
  assert.equal(await page.evaluate(() => window.__helperJobs.length), 6);
  assert.equal(await page.evaluate(() => window.__helperJobs[5].force), false);
  await page.waitForSelector("#priced .ig-h [data-fc]");                       // priced: a quiet re-price link on the group's heading
  assert.match(await page.innerText("#todo .allp"), /Re-price all\s*\n\s*Flasks & charms priced .+\. Re-price/);   // and on its own line under "Re-price all"
  await page.click("#priced .ig-h [data-fc]");
  await page.waitForFunction(() => window.__helperJobs.length === 7);
  assert.equal(await page.evaluate(() => window.__helperJobs[6].force), true);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("Recently priced: the home page lists characters; 'Don't list this character' keeps one off", async () => {
  const { ctx, page, errors, calls } = await open();
  await page.goto(server.url + "/");
  await page.waitForSelector("#recent:not([hidden]) #rclist li");
  assert.equal(await page.locator("#rclist li").count(), 12);
  assert.equal(await page.locator("#rclist li:visible").count(), 8);                       // eight on a desktop, the rest behind "Show more"
  assert.match(await page.innerText("#rclist li:first-child"), /SC\s*W{23}\s*Lv 80 Pathfinder\s*Ranger\s*1\.5\s*div/i);   // the ascendancy, then its class in small
  assert.match(await page.getAttribute("#rclist li:nth-child(2) a", "href"), /^character\.html\?lg=hc#s=TESTrc01$/);
  assert.equal(await page.locator("#rclist [data-hide]").count(), 0);                        // no remove buttons for visitors
  await page.click("#rcmore");
  assert.equal(await page.locator("#rclist li:visible").count(), 12);
  // a short list has no "Show more" (a hidden button must really be hidden: .lnk sets its own display)
  assert.equal(await page.evaluate(() => { const b = document.querySelector("#rcmore"); b.hidden = true; return getComputedStyle(b).display; }), "none");
  // importing: listed unless the box is ticked
  const listFlags = () => calls.filter((c) => c.path === "/v1/share").map((c) => c.body.list);
  const sent = async (n) => { for (let i = 0; i < 100 && listFlags().length < n; i++) await page.waitForTimeout(100); return listFlags(); };
  await importPob(page);
  assert.deepEqual((await sent(1)).slice(0, 1), [true]);
  const before = listFlags().length;
  await page.goto(server.url + "/");
  await page.fill("textarea[name=code]", F.POB_CODE_LATER);
  await page.fill("input[name=cname]", "Quiet One");
  assert.equal(await page.getAttribute("input[name=cname]", "maxlength"), "23");           // the game's own name limit
  await page.check("#pobform [name=nolist]");
  await page.click("#pobform .btn.primary");
  await page.waitForURL(/character\.html\?c=pob-/);
  assert.equal((await sent(before + 1))[before], false);
  // the operator: #mod shows a token box and a remove button per row
  await page.goto(server.url + "/#mod");
  await page.waitForSelector("#rclist [data-hide]");
  await page.click("#rclist li:first-child [data-hide]");                                   // no token yet: nothing is sent
  assert.equal(await page.locator("#rclist li").count(), 12);
  await page.fill("#rctok", "good");
  await page.click("#rclist li:first-child [data-hide]");
  await page.waitForFunction(() => document.querySelectorAll("#rclist li").length === 11);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("Upgrades: 'Wearable now' searches gear at the character's level, the default five levels above", async () => {
  const { ctx, page, errors, calls } = await open({ helper: true });
  await page.addInitScript(() => { localStorage.setItem("cost.sidetab", "up"); localStorage.setItem("cost.beta", "1"); });
  await importPob(page);
  await page.waitForFunction(() => /6 of 6 items priced/.test(document.querySelector("#band")?.innerText || ""), null, { timeout: 15000 });
  const reqs = () => calls.filter((x) => x.path === "/v1/upgrades/query").map((x) => x.body.item.req);
  const scanned = async (n) => { for (let i = 0; i < 150 && reqs().length < n; i++) await page.waitForTimeout(100); return reqs(); };
  await page.click("[data-go]");                                   // one slot, default setting
  assert.deepEqual(await scanned(1), [93]);                         // level 88 + 5
  await page.waitForSelector("#upg .uset summary");
  await page.click("#upg .uset summary");
  await page.click('#upg [data-wear="0"]');
  assert.match(await page.textContent("#upg .uset summary"), /wearable now/);
  await page.waitForSelector("[data-go]");
  await page.click("[data-go]");
  assert.deepEqual((await scanned(2)).slice(1), [88]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("Upgrades: a suggested mod (what similar players wear) can be required for its slot", async () => {
  const { ctx, page, calls, errors } = await open({ helper: true });
  await page.addInitScript(() => { localStorage.setItem("cost.sidetab", "up"); });
  await importPob(page);
  await page.waitForFunction(() => /6 of 6 items priced/.test(document.querySelector("#band")?.innerText || ""), null, { timeout: 15000 });
  await page.waitForSelector("#uscan");
  // pricing sent the class along (for the counts), and the page asked what similar players wear
  assert.ok(calls.some((c) => c.path === "/v1/query/batch" && c.body.cls), "the class goes with the pricing request");
  const asked = calls.find((c) => c.path === "/v1/upgrades/suggest");
  assert.ok(asked && asked.body.items.length >= 4 && asked.body.weapon, JSON.stringify(asked?.body).slice(0, 200));
  await page.click("#upg .uset summary");
  await page.waitForSelector("#upg [data-want]");
  assert.deepEqual(await page.$$eval("#upg [data-want]", (l) => l.map((b) => [b.textContent.replace(/\s+/g, " ").trim(), b.getAttribute("aria-pressed")])), [["Helmet · +Level of all Projectile Skills 60%", "false"]]);
  assert.match(await page.getAttribute("#upg [data-want]", "title"), /^On 6 of 10 helmet items worn by Pathfinders\. Click to require it/);
  await page.click("#upg [data-want]");
  assert.equal(await page.getAttribute("#upg [data-want]", "aria-pressed"), "true");
  await page.click("#uscan");
  await page.waitForFunction(() => document.querySelectorAll("#upg .urow.has").length >= 4, null, { timeout: 15000 });
  const qs = calls.filter((c) => c.path === "/v1/upgrades/query"), wanted = qs.filter((c) => (c.body.want || []).length);
  assert.equal(wanted.length, 1, "only the helmet's search requires the mod");
  assert.deepEqual(wanted[0].body.want, ["# to Level of all Projectile Skills"]);
  // the helmet's results lead with the mod, not with a gain
  const helm = page.locator("#upg .urow", { has: page.locator(".us", { hasText: /^Helmet$/ }) });
  assert.match(await helm.locator(".ubest").textContent(), /^\+Level of all Projectile Skills/);
  if (process.env.COE_SHOT6) { await helm.locator(".uhead").click().catch(() => {}); await page.locator("#upg").screenshot({ path: process.env.COE_SHOT6 }); }
  // un-choosing it marks that one slot for a new search
  await page.click("#upg [data-want]");
  assert.equal(await page.locator("#upg .ugo.due").count(), 1);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("Upgrades: 'Show more' reveals everything found, and an implicit can be kept per item", async () => {
  const { page, calls } = await open({ helper: true });
  await page.addInitScript(() => { localStorage.setItem("cost.sidetab", "up"); window.__moreUp = true; });
  await importPob(page);
  await page.waitForFunction(() => /6 of 6 items priced/.test(document.querySelector("#band")?.innerText || ""), null, { timeout: 15000 });
  await page.waitForSelector("#uscan");
  // "Keep implicit on": one chip per item with a searchable implicit, none chosen at first; choosing one sends
  // that item's implicits with its search only, and the summary names it
  await page.click("#upg .uset summary");
  await page.waitForSelector("#upg .uchip[data-imp]");
  const chips = await page.$$eval("#upg .uchip[data-imp]", (l) => l.map((b) => [b.dataset.imp, b.getAttribute("aria-pressed"), b.textContent]));
  assert.ok(chips.length >= 1 && chips.every((c) => c[1] === "false"), JSON.stringify(chips));
  assert.ok(!chips.some((c) => /Frenzy Charges/.test(c[2])), "a corruption's enchantment is not an implicit");
  const pick = chips[0][0];
  await page.click(`#upg .uchip[data-imp="${pick}"]`);
  assert.equal(await page.getAttribute(`#upg .uchip[data-imp="${pick}"]`, "aria-pressed"), "true");
  assert.match(await page.textContent("#upg .uset summary"), /keeps \w[\w ]* implicit/);
  if (process.env.COE_SHOT2) await page.locator("#upg .uset").screenshot({ path: process.env.COE_SHOT2 });
  await page.click("#uscan");
  await page.waitForFunction(() => document.querySelectorAll("#upg .urow.has").length >= 4, null, { timeout: 15000 });
  const qs = calls.filter((x) => x.path === "/v1/upgrades/query"), kept = qs.filter((x) => (x.body.keep_imp || []).length);
  assert.equal(kept.length, 1, "only the chosen item's search keeps its implicit");
  for (const l of kept[0].body.keep_imp) assert.ok(kept[0].body.item.imp.includes(l), l);
  // un-choosing marks that one slot as needing a new search, not the others
  await page.click(`#upg .uchip[data-imp="${pick}"]`);
  assert.equal(await page.locator("#upg .ugo.due").count(), 1);
  await page.click(`#upg .uchip[data-imp="${pick}"]`);
  assert.equal(await page.locator("#upg .ugo.due").count(), 0);
  // four cards, then eight more at a time until all that were found are shown
  await page.click("#upg .urow.has .uhead");
  await page.waitForSelector("#upg .ucard");
  const found = +/(\d+) better found/.exec(await page.textContent("#upg .unow"))[1];
  assert.ok(found > 12, "enough found to page through twice: " + found);
  assert.equal(await page.locator("#upg .ucard").count(), 4);
  assert.match(await page.textContent("#upg .umore"), /^Show 8 more$/);
  await page.click("#upg .umore");
  assert.equal(await page.locator("#upg .ucard").count(), Math.min(12, found));
  while (await page.locator("#upg .umore").count()) await page.click("#upg .umore");
  assert.equal(await page.locator("#upg .ucard").count(), found);
});

test("Upgrades: a scan lists better items, with the gain against the character and resistance warnings", async (t) => {
  const { ctx, page, errors, calls } = await open({ helper: true });
  await page.addInitScript(() => { localStorage.setItem("cost.sidetab", "up"); localStorage.setItem("cost.beta", "1"); });
  await importPob(page);
  await page.waitForFunction(() => /6 of 6 items priced/.test(document.querySelector("#band")?.innerText || ""), null, { timeout: 15000 });
  await page.waitForSelector("#uscan");
  await page.click("#uscan");
  await page.waitForFunction(() => document.querySelectorAll("#upg .urow.has").length >= 4, null, { timeout: 15000 });
  const qs = calls.filter((x) => x.path === "/v1/upgrades/query"), q = qs.find((x) => x.body.item.base !== "Piercing Crossbow");
  assert.equal(q.body.goal, "all");
  // the weapon has no life to beat: the same Scan searches it by its own damage
  assert.deepEqual(qs.filter((x) => x.body.item.base === "Piercing Crossbow").map((x) => x.body.goal), ["dps"]);
  assert.match(await page.textContent('#upg .urow[data-slot="weapon"]'), /pDPS/);
  assert.ok(Array.isArray(q.body.item.imp) && Array.isArray(q.body.item.rmods), "implicit and rune lines are sent");
  const sorts = await page.evaluate(() => window.__helperJobs.filter((j) => j.query).map((j) => Object.keys(j.query.sort)[0]));
  assert.ok(sorts.length && sorts.every((s) => s === "statgroup.0"), "searches ask for the strongest first");
  await page.click("#upg .urow.has .uhead");
  await page.waitForSelector("#upg .ucard");
  // pointing at an upgrade's name shows it as an item card, like the character sheet's
  await page.hover("#upg .ucard .uh");
  await page.waitForSelector("#tip:not([hidden]) .tt-mods");
  // the item worn in that slot is drawn beside it, to read one against the other
  await page.waitForSelector(".tip.cmp:not([hidden])");
  assert.match(await page.textContent(".tip.cmp"), /^Equipped/);
  assert.equal(await page.locator(".tip.cmp :is(.acts, .x)").count(), 0);
  assert.ok(await page.evaluate(() => { const a = document.querySelector("#tip").getBoundingClientRect(), b = document.querySelector(".tip.cmp").getBoundingClientRect();
    return (b.right <= a.left || b.left >= a.right || b.top >= a.bottom || b.bottom <= a.top) && b.left >= 0 && b.right <= innerWidth; }), "the two cards don't overlap");
  if (process.env.COE_SHOT) await page.screenshot({ path: process.env.COE_SHOT });
  const tipName = await page.textContent("#tip .tt-h .nm"), cardName = await page.textContent("#upg .ucard .unm");
  assert.equal(cardName, tipName + " Woven Cap");                             // the row names the base type beside the item's name
  assert.equal(await page.textContent("#upg .ucard .umods summary"), "Mods");
  // each rolled mod ends with its tier, in the fold and on the item card (tier 1 marked; no tag where none is known)
  assert.deepEqual(await page.$$eval("#upg .ucard:first-child .umods ul:not(.uside) li", (l) => l.map((x) => [x.querySelector(".tier")?.textContent || "", x.querySelector(".tier")?.className || ""])),
    [["P2", "tier pre"], ["S1+S3", "tier suf t1"], ["", ""]]);
  assert.deepEqual(await page.$$eval("#tip .tt-mods:not(.tt-side) .tier", (l) => l.map((x) => x.textContent)), ["P2", "S1+S3"]);   // prefix or suffix, and the tier
  if (process.env.COE_SHOT5) await page.screenshot({ path: process.env.COE_SHOT5 });
  assert.match(await page.getAttribute("#tip .tier", "title"), /^Prefix, tier 2 · rolls 175–199 · item level 60\+ · this roll is 63% of the way up the tier/);
  assert.equal(await page.$eval("#tip .tier .tb i", (i) => i.style.width), "63%");                 // 190 in 175–199: the bar under the label
  assert.equal(await page.locator("#tip .tier.suf .tb").count(), 0);                               // two mods on one line: no single range, no bar
  // the labels sit in a gutter left of the mods, which stay centred
  assert.ok(await page.$eval("#tip .tt-mods.tg", (b) => [...b.children].every((d) => getComputedStyle(d).display === "grid" && d.children.length === 2)));
  // ... and so do the mods of the item worn there, from the tiers our API has learned
  assert.ok((await page.$$eval(".tip.cmp .tt-mods:not(.tt-side) .tier", (l) => l.map((x) => x.textContent))).includes("P3"));
  // Trade opens a search for exactly that listing: its base, level and price, plus its own mods at their rolls
  await page.evaluate(() => { window.__opens = []; window.addEventListener("message", (e) => { if (e.data?.source === "coe-page" && e.data.type === "open") window.__opens.push(e.data.job); }); });
  await page.click("#upg .ucard .utr");
  await page.waitForFunction(() => window.__opens.length === 1);
  const oq = await page.evaluate(() => window.__opens[0].strict.query);
  assert.ok(oq.stats.some((g) => g.filters.some((f) => f.id === "pseudo.test_exact")), "the listing's own mods are required");
  assert.ok(oq.filters.trade_filters.filters.price.min > 0 && oq.type === "Woven Cap");
  const peek = calls.filter((c) => c.path === "/v1/query").at(-1).body;
  assert.equal(peek.peek, true); assert.deepEqual(peek.item.mods.slice(0, 1), ["+190 to maximum Life"]);   // read plain, and not counted as worn gear
  // an instant buyout says so and shows no seller dot; an in-person listing keeps the dot
  assert.ok(await page.locator("#upg .ucard .uinst").count() > 0);
  assert.match(await page.locator("#upg .ucard .uinst").first().textContent(), /^Instant buyout · 27[\u202f,. ]?180 gold$/);   // with its gold fee (helper 1.0.13+)
  assert.equal(await page.locator("#upg .ucard:has(.uinst) .ufoot :is(.on, .off)").count(), 0);
  assert.ok(await page.evaluate(() => [...document.querySelectorAll("#upg .ucard .ufoot")].every((f) => f.querySelectorAll(".uinst, .on, .off").length === 1)));
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("#upg .ucard .umods ul")].slice(0, 2).map((u) => u.className + ":" + [...u.children].map((l) => l.textContent).join("|"))),
    ["uside:+12% to Cold Resistance|+20% to Maximum Quality", "utl:P2+190 to maximum Life|S1+S3+40% to Fire Resistance|60% increased Evasion Rating"]);   // rune and implicit lines first, then the item's own mods
  assert.match(await page.textContent("#tip .tt-b"), /to maximum Life/);
  assert.match(await page.textContent("#tip .tt-b"), /Requires: Level 54/);
  assert.match(await page.textContent("#tip .tt-b"), /Quality: \+12%\s*Sockets: 2/);   // helper 1.0.8 and later           // sent by helper 1.0.7 and later
  await page.mouse.move(2, 2);
  await page.waitForSelector("#tip", { state: "hidden" });
  await page.waitForSelector(".tip.cmp", { state: "hidden" });
  const cards = await page.textContent("#upg .ucards");
  assert.match(cards, /Your life 2.381 → /);
  assert.match(cards, /still capped/);                                           // −10 lightning with 24 to spare
  if (process.env.COE_SHOT3) await page.locator("#upg .ucard").first().screenshot({ path: process.env.COE_SHOT3.replace(".png", "-card.png") });
  assert.match(await page.textContent("#upg .ucard .udef"), /^\d[\d\u202f,. ]* evasion [+−]\d[\d\u202f,. ]* \([+−]\d+%\) from 678$/);   // the listing's own evasion, and what that is against the equipped item's
  assert.match(await page.textContent("#upg .unow"), /1 more would uncap a resistance/);   // −18 fire with 5 to spare: hidden by default
  assert.match(await page.textContent("#upg .uset summary"), /up to 1 div each/);    // first budget follows what the gear is worth (about 3 div)
  assert.match(await page.textContent("#upg .ubuys"), /Best buys/);
  assert.match(cards, /Trade/);
  assert.doesNotMatch(cards, /NaN|undefined|\[object/);
  assert.doesNotMatch(await page.textContent("#upg"), /per div|pts\b/);           // no made-up units
  // Share, from the Upgrades tab: the link carries the scan, and a visitor without Beta or the helper lands on it
  const mine = await page.$$eval('#upg .urow:not(.uother):not([data-slot="weapon"])', (l) => l.map((x) => x.querySelector(".us").textContent + "|" + (x.querySelector(".ubest")?.textContent || "")));
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.click("#share");
  await page.waitForFunction(() => /Link copied/.test(document.querySelector("#share")?.textContent || ""));
  // The copy the Share click sent, not "the last one the server got": the page also keeps a plain copy of the
  // character there (so its address works as a link), sent on its own timer, and that one can arrive later.
  const unpack = (p) => JSON.parse(require("node:zlib").inflateRawSync(Buffer.from(p, "base64url")));
  const link = [...F.SHARES.all].reverse().find((p) => unpack(p).tab === "up");
  assert.ok(link, "the Share click sent a copy with the scan");
  assert.ok(link.length <= 24000, "the link fits: " + link.length);
  const sent = unpack(link);
  assert.ok(sent.tab === "up" && Object.keys(sent.up.res).length >= 4 && !JSON.stringify(sent.up).includes('"query"'), "the scan is in the link, without its searches");
  // ...and the visitor is served exactly that link (with the plain copy as "the last share", the visitor got a
  // character with no scan: this test timed out on GitHub, and failed here once)
  F.SHARES.pin = link; t.after(() => { F.SHARES.pin = null; });
  const v = await open();
  await v.page.goto(server.url + "/character.html?lg=hc#s=TESTshr1");   // a link with the league label opens like any other
  await v.page.waitForSelector("#upg .urow.has");
  assert.equal(await v.page.getAttribute("#h-up", "aria-selected"), "true");
  assert.deepEqual(await v.page.$$eval("#upg .urow", (l) => l.map((x) => x.querySelector(".us").textContent + "|" + (x.querySelector(".ubest")?.textContent || ""))), mine);
  assert.match(await v.page.textContent("#upg .ushared"), /Scanned (just now|\d+ min ago)\. Listings sell/);
  assert.equal(await v.page.locator("#uscan, #upg .ugo, #upg .uset, #upg [data-goal]").count(), 0);   // read-only: nothing to search or change
  await v.page.click("#upg .urow.has .uhead");
  assert.match(await v.page.textContent("#upg .ucards"), /Trade/);
  await v.page.click("#h-todo");                                                 // the Prices tab still works, and sticks
  await v.page.waitForFunction(() => document.querySelector("#h-todo").getAttribute("aria-selected") === "true");
  assert.deepEqual(v.errors, []);
  await v.ctx.close();
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("a share link that no longer exists says so and leaves the address alone", async () => {
  const { ctx, page, errors } = await open();
  await importPob(page);                                                    // this browser has a character of its own, already shared
  await page.waitForFunction(() => /#s=TESTshare/.test(location.hash), null, { timeout: 10000 });
  await page.goto(server.url + "/character.html#s=TESTgone");
  await page.waitForFunction(() => /share link is broken/.test(document.querySelector("h1")?.textContent || ""), null, { timeout: 8000 });
  await page.waitForTimeout(400);
  assert.match(page.url(), /character(\.html)?#s=TESTgone$/);                // not rewritten to the visitor's own character
  await ctx.close();
});

test("switching league while rares are being priced: the other league shows no progress marks from that run", async () => {
  const keep = F.HELPER; F.HELPER = keep.replace("setTimeout(r, 30));\n        // the second", "setTimeout(r, 500));\n        // the second");
  const { ctx, page, errors } = await open({ helper: true }); F.HELPER = keep;
  await importPob(page);
  await page.waitForFunction(() => /Pricing \d of/.test(document.querySelector("#band")?.innerText || ""), null, { timeout: 10000 });
  await page.click('#seg-league button[aria-pressed="false"]');               // to Hardcore, mid-run
  await page.waitForFunction(() => /^HC /.test(Cost.snap.league) && /in SC/.test(document.querySelector("#band")?.innerText || ""), null, { timeout: 8000 });
  const hc = await page.evaluate(() => ({ marks: document.querySelectorAll("#todo .st, .tag.q.run, .tag.q.qd").length, todo: document.querySelectorAll("#todo li").length }));
  assert.equal(hc.marks, 0, "no searching / queued marks on items the run is not pricing in this league");
  assert.equal(hc.todo, 5);
  await page.click('#seg-league button[aria-pressed="false"]');               // back to Softcore: the run's prices are there
  await page.waitForFunction(() => /6 of 6 items priced/.test(document.querySelector("#band")?.innerText || ""), null, { timeout: 15000 });
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("Update prices in the character's own league, whichever league is on screen", async () => {
  const { ctx, page, errors } = await open();
  await importPob(page, "HC Conquerors of Wraeclast");
  await page.click('#seg-league button[aria-pressed="false"]');               // look at Softcore prices
  await page.waitForFunction(() => !/^HC /.test(Cost.snap.league));
  await page.click("#updchar");
  await page.waitForSelector("#upddlg[open]");
  await page.fill("#upddlg textarea", F.POB_CODE_LATER);
  await page.click("#upddlg button[value=go]");
  await page.waitForFunction(() => /Updated/.test(document.querySelector("#notes")?.textContent || "") && /^HC /.test(Cost.snap.league), null, { timeout: 10000 });
  assert.match(await page.textContent("#band"), /Gear value · HC/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("an item shows its enchantment (a corruption's added line), rune lines and implicits, not only its explicit mods", async () => {
  const { ctx, page, errors } = await open();
  await importPob(page);
  const tip = await page.evaluate(() => TIP.html("ring1").html);
  assert.match(tip, /<div class="en">\+1 to Maximum Frenzy Charges<\/div><div class="im">\+24% to Cold Resistance<\/div><\/div><hr>/);
  assert.match(tip, /<div class="cor">(<i><\/i><span>)?Corrupted(<\/span>)?<\/div>/);
  assert.match(await page.evaluate(() => TIP.html("weapon").html), /<div class="rn">36% increased Physical Damage<\/div><div class="im">Bolts Pierce 1 additional target<\/div>/);
  await page.goto(server.url + "/item.html?c=" + new URL(page.url()).searchParams.get("c") + "&s=ring1");
  await page.waitForSelector(".it-card .mod.en");
  assert.deepEqual(await page.$$eval(".it-card .mod", (els) => els.map((e) => e.className.replace("mod", "").trim() + "|" + e.textContent)),
    ["en|+1 to Maximum Frenzy Charges", "im|+24% to Cold Resistance", "|+60 to maximum Life", "|+31% to Lightning Resistance"]);
  assert.match(await page.textContent(".it-card"), /Corrupted/);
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
