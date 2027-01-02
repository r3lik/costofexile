// Test data for the browser tests: a made-up character as a Path of Building code, pasted item text, canned
// answers from our API, and a stand-in for the helper extension. Nothing here is a real player's character.
const zlib = require("node:zlib");
// what the canned API remembers within a test: the last shared character, and (when a test sets it) a cached price
const SHARES = { last: null, cached: null };

const item = (id, text) => `<Item id="${id}">\n${text}\n</Item>`;
const ITEMS = [
  ["Weapon 1", `Rarity: RARE\nDoom Core\nPiercing Crossbow\nItem Level: 80\nQuality: 20\nSockets: S\nRune: Greater Iron Rune\nLevelReq: 65\nImplicits: 2\n{enchant}{rune}36% increased Physical Damage\nBolts Pierce 1 additional target\n{prefix}{range:0.5}(100-120)% increased Physical Damage\n{suffix}+3 to Level of all Projectile Skills\n{suffix}19% increased Attack Speed`],
  ["Helmet", `Rarity: RARE\nBeast Dome\nWoven Cap\nItem Level: 74\nQuality: 20\nSockets: S\nRune: Greater Glacial Rune\nLevelReq: 65\nImplicits: 1\n{enchant}{rune}+18% to Cold Resistance\n{prefix}54% increased Evasion Rating\n{prefix}+120 to maximum Life\n{suffix}+38% to Fire Resistance\n{suffix}{fractured}+37% to Lightning Resistance`],
  ["Body Armour", `Rarity: RARE\nOblivion Shell\nWyrmscale Coat\nItem Level: 80\nQuality: 20\nLevelReq: 75\nImplicits: 0\n{prefix}+151 to maximum Life\n{prefix}66% increased Evasion Rating\n{suffix}+37% to Lightning Resistance`],
  ["Boots", `Rarity: RARE\nSorrow Spur\nDrakeskin Boots\nItem Level: 82\nLevelReq: 80\nImplicits: 0\n{prefix}35% increased Movement Speed\n{prefix}{desecrated}+94 to maximum Life\n{suffix}+29% to Cold Resistance`],
  ["Ring 1", `Rarity: RARE\nSkull Finger\nSapphire Ring\nItem Level: 77\nLevelReq: 60\nImplicits: 2\n{enchant}+1 to Maximum Frenzy Charges\n{range:0.4}+(20-30)% to Cold Resistance\n{prefix}+60 to maximum Life\n{suffix}+31% to Lightning Resistance\nCorrupted`],
  ["Charm 1", `Rarity: UNIQUE\nThe Black Cat\nGrounding Charm\nItem Level: 66\nLevelReq: 32\nImplicits: 1\nUsed when you become Shocked\n{range:0.9}(10-20)% increased Duration`],
];
const XML = `<?xml version="1.0" encoding="UTF-8"?>
<PathOfBuilding2>
<Build level="88" className="Mercenary" ascendClassName="Witchhunter" targetVersion="0_1">
<PlayerStat stat="Life" value="2381"/><PlayerStat stat="EnergyShield" value="52"/><PlayerStat stat="Mana" value="738"/><PlayerStat stat="Spirit" value="100"/>
<PlayerStat stat="FireResist" value="75"/><PlayerStat stat="FireResistOverCap" value="5"/>
<PlayerStat stat="ColdResist" value="75"/><PlayerStat stat="ColdResistOverCap" value="6"/>
<PlayerStat stat="LightningResist" value="75"/><PlayerStat stat="LightningResistOverCap" value="24"/>
<PlayerStat stat="ChaosResist" value="40"/><PlayerStat stat="ChaosResistOverCap" value="0"/>
</Build>
<Items activeItemSet="1">
${ITEMS.map(([, t], i) => item(i + 1, t)).join("\n")}
<ItemSet id="1">
${ITEMS.map(([slot], i) => `<Slot name="${slot}" itemId="${i + 1}"/>`).join("\n")}
</ItemSet>
</Items>
<Tree activeSpec="1"><Spec><Sockets></Sockets></Spec></Tree>
</PathOfBuilding2>`;
const pack = (xml) => zlib.deflateSync(Buffer.from(xml)).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const POB_CODE = pack(XML);
// the same character two levels later with one item swapped, and somebody else's character (another class)
// the same build with a magic life flask on the belt (flasks and charms are left out of the automatic pricing run)
const POB_CODE_FLASK = pack(XML.replace("<ItemSet id=\"1\">", item(7, "Rarity: MAGIC\nSeething Ultimate Life Flask of the Abundant\nUltimate Life Flask\nItem Level: 80\nLevelReq: 60\nImplicits: 0\n{prefix}55% increased Amount Recovered\n{suffix}32% increased Charges") + "\n<ItemSet id=\"1\">\n<Slot name=\"Flask 1\" itemId=\"7\"/>"));
const POB_CODE_LATER = pack(XML.replace('level="88"', 'level="90"').replace("The Black Cat", "The Black Dog"));
const POB_CODE_OTHER = pack(XML.replace('className="Mercenary"', 'className="Witch"'));

const ITEM_TEXT = `Item Class: Rings
Rarity: Rare
Wrath Loop
Gold Ring
--------
Requires: Level 40
--------
Item Level: 70
--------
12% increased Rarity of Items found (implicit)
--------
+120 to maximum Life
+27% to Cold Resistance
`;

// one trade listing as the helper hands it to the page (sellers already left out)
const listing = (i, div, life, res, extra = {}) => ({ iid: "id" + i, name: "Test Item " + i, base: "Woven Cap", frame: 2, ilvl: 80, req: 54, quality: 12, sockets: 2, corrupted: false,
  mods: { e: [`+${life} to maximum [Life]`, `+${res}% to [Resistances|Fire Resistance]`, "60% increased [Evasion|Evasion] Rating"], i: ["+20% to Maximum [Quality]"], r: ["+12% to [Resistances|Cold Resistance]"] }, ext: { ev: 700 }, tm: { e: [{ t: "P2", h: "stat_1", l: 60, m: [[175, 199]] }, { t: "S1+S3" }, null] },   // helper 1.0.12+
  amount: Math.round(div * 300), currency: "exalted", div, online: i % 2 === 0, instant: i % 2 === 1 || undefined, fee: i % 2 === 1 ? 27180 : undefined, ...extra });   // odd rows: instant buyout (helper 1.0.11+)
const COMPS = [listing(1, 0.6, 118, 40), listing(2, 0.62, 125, 36), listing(3, 0.65, 110, 44), listing(4, 0.7, 130, 38), listing(5, 0.8, 121, 41),
  listing(6, 1.1, 140, 45), listing(7, 1.5, 150, 40), listing(8, 2, 160, 44)];
const UPGRADES = [listing(11, 0.4, 190, 40), listing(12, 1, 230, 20), listing(13, 2.5, 260, 45), listing(14, 0.2, 100, 10)];
// a longer result, for "Show more" (used when the page sets window.__moreUp)
const MORE_UP = Array.from({ length: 16 }, (_, i) => listing(30 + i, 0.3 + i / 100, 200 + i, 40));

// our API, as the pages use it (shapes as in costofexile-api app/main.py)
function api(route, calls) {
  const req = route.request(), url = new URL(req.url()), body = req.postData() ? JSON.parse(req.postData()) : null;
  calls.push({ path: url.pathname, body });
  const json = (o, status = 200) => route.fulfill({ status, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(o) });
  if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Allow-Methods": "GET,POST" } });
  const q = (tag) => ({ query: { status: { option: "available" }, filters: {}, stats: [], tag }, sort: { price: "asc" } });
  if (url.pathname === "/v1/query/batch") return json({ items: body.items.map((it, i) => ({ key: ("k" + it.base.replace(/\W/g, "") + it.mods.length).padEnd(24, "0").slice(0, 24), matched: it.mods.length, unmatched: [],
    category: "armour.helmet", filters: [{ text: "+120 total maximum Life", min: 96, pseudo: true, level: false }], strict: q("strict"), loose: q("loose"), widest: null, ceil: q("ceil"), tight: q("tight"), tight_from: 300, widen_below: 8, widen_max: 300,
    key_trial: ("t" + it.base.replace(/\W/g, "") + it.mods.length).padEnd(24, "0").slice(0, 24), url: "https://www.pathofexile.com/trade2/search/poe2/x", cached: SHARES.cached || null, left: null, own: { ev: 678 } })) });
  if (url.pathname === "/v1/query") return json({ key: "kpeek", ceil: { query: { stats: [{ type: "and", filters: [{ id: "pseudo.test_exact", value: { min: 190 } }] }] } } });
  if (url.pathname === "/v1/own") return json({ own: body.items.map(() => ({ ar: 321 })) });
  if (url.pathname === "/v1/pob") return url.searchParams.get("u") === "https://pobb.in/TESTlink1234" ? json({ code: POB_CODE }) : json({ detail: "pobb.in has no build at that link." }, 404);
  if (url.pathname === "/v1/upgrades/query") { const alt = (mode) => ({ mode, query: { query: { status: { option: "available" }, filters: {}, stats: [] }, sort: mode === "cheap" ? { price: "asc" } : { "statgroup.0": "desc" } } });
    return json({ goal: body.goal, label: "x", unit: "life", current: 120, target: 126, now: { dps: 250, life: 120, res: 75, esm: 0, all: 195, ev: 678, spirit: 0, fire: 38, cold: 0, lightning: 37, chaos: 0 }, kept: ["ev"], whole: true, query: alt("bare").query, alts: [alt("bare"), alt("best"), alt("cheap")], url: "" }); }
  if (url.pathname === "/v1/tiers") return json({ tiers: body.items.map((it) => it.mods.map((m) => (/maximum Life/.test(m) ? { t: "S1", m: [[120, 139]], l: 65 } : /Resistance/.test(m) ? { t: "S4", m: [[21, 25]], l: 30 } : /increased Physical Damage/.test(m) ? { t: "P3", m: [[110, 134]], l: 46 } : null))) });
  if (url.pathname === "/v1/upgrades/suggest") return json({ items: body.items.map((it) => (/Cap$/.test(it.base) ? [{ mod: "# to Level of all Projectile Skills", n: 6, of: 10, share: 0.6, group: "asc", who: "Pathfinder" }] : [])) });
  if (url.pathname === "/v1/upgrades/implicits") return json({ ok: body.lines.map((l) => !/Limit/.test(l)) });
  if (url.pathname === "/v1/upgrades/score") return json({ scores: body.listings.map((l) => { const life = +/\+(\d+) to maximum/.exec(l.mods.e[0])[1], res = +/\+(\d+)%/.exec(l.mods.e[1])[1];
    return { iid: l.iid, value: life, gain: life - 120, pct: Math.round((life - 120) / 120 * 100), per_div: l.div ? (life - 120) / l.div : null, diff: { life: life - 120, res: res - 75, fire: res - 38, lightning: l.iid === "id13" ? -37 : -10, all: life - 120 + res - 75 }, defs: { ev: 700 + life } }; }) });
  if (url.pathname === "/v1/share") { SHARES.last = body.payload; (SHARES.all = SHARES.all || []).push(body.payload); if (SHARES.all.length > 30) SHARES.all.shift(); return json({ id: "TESTshare" }); }
  if (url.pathname === "/v1/recent") return json({ rows: Array.from({ length: 12 }, (_, i) => ({ id: "TESTrc" + String(i).padStart(2, "0"), name: i ? "Exile " + i : "W".repeat(23), cls: "Pathfinder", base: "Ranger", level: 80 + i,
    league: i % 2 ? "HC Conquerors of Wraeclast" : "Conquerors of Wraeclast", hc: i % 2 === 1, died: false, total: 1.5 + i, conf: { word: "high", score: 60 }, at: Date.now() - i * 3600e3 })) });
  if (/^\/v1\/recent\/\w+\/hide$/.test(url.pathname)) return route.request().headers().authorization === "Bearer good" ? json({ ok: true }) : json({ detail: "Not Found" }, 404);
  if (url.pathname === "/v1/feedback") return body.message.includes("FAIL") ? json({ detail: "That doesn't look like an email address. Leave it empty if you don't want a reply." }, 400) : json({ ok: true });
  if (url.pathname === "/v1/share/TESTgone") return json({ detail: "No such share." }, 404);
  if (url.pathname.startsWith("/v1/share/")) return json({ views: 3, payload: SHARES.pin || SHARES.last || undefined });   // the view count redraws the header; a visitor gets the character
  if (url.pathname === "/v1/market") return json({ stored: body.listings.length, gone: 0 });
  if (url.pathname === "/v1/prices") return route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": "*" } });
  if (url.pathname === "/v1/history") return json({ days: [], series: {} });
  if (url.pathname === "/v1/graveyard" && route.request().method() === "POST") { SHARES.grave = (SHARES.grave || 0) + 1; SHARES.gravePayload = body.payload; return json({ id: "g1", share: "TESTgrave", token: "tok" }); }
  if (url.pathname === "/v1/graveyard") return json({ league: url.searchParams.get("league"), count: 1, lost: 9.9, maxLevel: 88, entries: [
    { id: "g1", share: "TESTgrave", name: "Fallen Exile", level: 88, asc: "Witchhunter", cls: "Mercenary", value: 9.9, died: new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10), killer: "Ritual", epitaph: "gg", played: 600, added: Math.floor(Date.now() / 1000) - 2 * 86400,   // two days ago: a fixed date fell out of "this week" and failed the suite
      priced: 3, nitems: 3, lag: 0, today: 9.9,
      items: [["Empyrean Strap", "r", 5, "Fine Belt"], ["Soul Grasp", "r", 2, "Unset Ring"], ["Seething Ultimate Life Flask", "r", 1, null]] }] });
  return json({}, 404);
}

// the helper extension's side of the page protocol (content.js + background.js), answering from the lists above
const HELPER = `(() => {
  const set = () => { if (document.documentElement) document.documentElement.dataset.coeHelper = "1.0.3"; else setTimeout(set, 0); }; set();
  const COMPS = ${JSON.stringify(COMPS)}, UPGRADES = ${JSON.stringify(UPGRADES)}, MORE_UP = ${JSON.stringify(MORE_UP)};
  window.__helperJobs = [];
  addEventListener("message", async (e) => {
    const m = e.data; if (e.source !== window || !m || m.source !== "coe-page") return;
    const send = (x) => window.postMessage({ source: "coe-helper", ...x }, location.origin);
    if (m.type === "hello") return send({ type: "hello", version: "1.0.5" });
    if (m.type === "price") {
      for (let i = 0; i < m.jobs.length; i++) { const j = m.jobs[i]; window.__helperJobs.push(j);
        send({ type: "progress", key: j.key, index: i, count: m.jobs.length, state: "searching" });
        await new Promise((r) => setTimeout(r, 30));
        // the second item has hundreds of look-alikes: the tighter search decides its price (helper 1.0.4+); the counts in tried are 1.0.5+
        const r = { type: "result", key: j.key, index: i, prices: COMPS.map((l) => l.div), total: 240, mode: i === 1 ? "tight" : "strict", searchId: "S" + i, listings: COMPS,
          tried: i === 1 ? { strict: 900, tight: 240 } : { strict: 240 } };
        if (j.ceil && r.prices[0] >= j.ceilFrom) r.ceil = { prices: [1.4, 2.2], total: 2, searchId: "C" + i };
        send(r); }
      return send({ type: "done" });
    }
    if (m.type === "upgrade") {
      for (let i = 0; i < m.jobs.length; i++) { const j = m.jobs[i]; window.__helperJobs.push(j);
        send({ type: "up-progress", key: j.key, index: i, count: m.jobs.length, state: "searching" });
        await new Promise((r) => setTimeout(r, 30));
        send({ type: "up-result", key: j.key, index: i, listings: window.__moreUp ? MORE_UP : UPGRADES, total: 500, searchId: "U" + i }); }
      send({ type: "up-done" });
    }
  });
})();`;

module.exports = { POB_CODE, POB_CODE_LATER, POB_CODE_FLASK, POB_CODE_OTHER, ITEM_TEXT, api, HELPER, COMPS, UPGRADES, SHARES };
