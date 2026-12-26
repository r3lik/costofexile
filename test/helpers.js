// Loads the site's browser scripts into node with just enough of a page around them for unit tests.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function site(files, { rates = { exalted: 320, chaos: 26 }, unit = "auto" } = {}) {
  const store = new Map();
  const win = { addEventListener() {}, removeEventListener() {}, postMessage() {} };
  const ctx = { window: win, console, setTimeout, clearTimeout, Date, Math, JSON, Map, Set, Promise, URL, AbortSignal, isFinite, parseFloat,
    document: { documentElement: { dataset: {} }, querySelector: () => null, querySelectorAll: () => [] },
    location: { hostname: "costofexile.com", origin: "https://costofexile.com" },
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), key: (i) => [...store.keys()][i], get length() { return store.size; } },
    fetch: async () => ({ ok: false, status: 0, json: async () => ({}) }) };
  ctx.globalThis = ctx; win.window = win;
  // the parts of cost.js these files use: units and number formatting
  win.Cost = { snap: { rates, currency: [], uniques: [] }, unit,
    toUnits(div) { return { div, chaos: div * this.snap.rates.chaos, ex: div * this.snap.rates.exalted }; },
    pickUnit(div) { if (this.unit !== "auto") return this.unit; const u = this.toUnits(div); return u.chaos < 1 ? "ex" : div < 1 ? "chaos" : "div"; },
    fmtN(n) { if (n == null || !isFinite(n)) return "—"; const a = Math.abs(n);
      if (a >= 1000) return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "\u202F");
      if (a >= 100) return n.toFixed(0); if (a >= 10) return n.toFixed(1).replace(/\.0$/, "");
      if (a >= 1) return n.toFixed(2).replace(/0$/, "").replace(/\.0$/, ""); return n.toFixed(2); },
    price(div) { return `${this.fmtN(div)} div`; }, esc: (s) => String(s), skull: () => "" };
  vm.createContext(ctx);
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(__dirname, "../assets", f), "utf8"), ctx, { filename: f });
  return { T: win.Cost, win, ctx, store };
}
module.exports = { site };
