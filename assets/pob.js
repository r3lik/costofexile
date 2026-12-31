/* CostofExile — Path of Building (PoB2) import, entirely in the browser.
   Code = base64url( zlib( XML ) ). We decode it, read the active item set + tree jewel sockets,
   and turn each item's text into { slot, rarity, name, base, mods, markers, runes }.
   A pobb.in link works too: a browser page can't read pobb.in (no CORS), so our service fetches the code behind
   it. Links from other sites are not read: we ask for the code. */
(() => {
  const SLOT = { "Weapon 1": "weapon", "Weapon 2": "offhand", Helmet: "helmet", "Body Armour": "body", Gloves: "gloves",
    Boots: "boots", Amulet: "amulet", "Ring 1": "ring1", "Ring 2": "ring2", "Ring 3": "ring3", Belt: "belt",
    "Charm 1": "charm1", "Charm 2": "charm2", "Charm 3": "charm3", "Flask 1": "flask1", "Flask 2": "flask2" };

  async function inflate(code) {
    let s = code.trim().replace(/\s+/g, "");
    if (/^(https?:\/\/)?(www\.)?pobb\.in\//i.test(s)) {
      const local = ["127.0.0.1", "localhost"].includes(location.hostname);
      const api = window.COST_API || (local ? "http://127.0.0.1:8080" : "https://api.costofexile.com");
      let r;
      try { r = await fetch(`${api}/v1/pob?u=${encodeURIComponent(s)}`, { signal: AbortSignal.timeout(15000) }); }
      catch { throw new Error("Couldn't reach pobb.in just now. Try again, or open the link and paste the build code."); }
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.code) throw new Error(j.detail || "Couldn't read that pobb.in link. Open it and paste the build code.");
      s = j.code;
    }
    if (/^https?:\/\//i.test(s)) throw new Error("Only pobb.in links can be read. Open that link, use its \"Copy\" / \"Export\" button to copy the build code, and paste the code here.");
    s = s.replace(/-/g, "+").replace(/_/g, "/");
    s += "=".repeat((4 - (s.length % 4)) % 4);
    let bytes;
    try { bytes = Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); }
    catch { throw new Error("That doesn't look like a PoB code."); }
    try {
      const out = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
      return await new Response(out).text();
    } catch { throw new Error("Couldn't unpack that code. Copy it again from PoB (Import/Export Build → Generate)."); }
  }

  // Magic names wrap the base in one prefix word and an "of ..." suffix. No base list ships with the site,
  // so strip by shape: flasks keep 3 words, jewellery/charms 2, else drop a leading prefix word.
  function magicBase(n) {
    let b = n.replace(/&apos;/g, "'").replace(/\s+of\s+.*$/i, "").trim();
    const w = b.split(/\s+/);
    if (/Flask$/.test(b)) return w.slice(-3).join(" ");
    if (/(Charm|Ring|Amulet|Belt|Jewel|Quiver)$/.test(b)) return w.slice(-2).join(" ");
    return w.length >= 3 || /'s$/.test(w[0]) ? w.slice(1).join(" ") : b;
  }
  /* Newer PoB exports write mods as ranges plus where the roll sits: "{range:0.21}+(105-124) to maximum Mana".
     Turn that into the rolled value ("+109 to maximum Mana") the way PoB does: min + (max - min) * range, rounded
     to the precision of the range bounds. Several ranges in one line use the listed positions in order. */
  function rolled(text, pos) {
    let k = 0;
    return text.replace(/\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)/g, (_, a, b) => {
      const lo = +a, hi = +b, r = pos ? (pos[Math.min(k, pos.length - 1)] ?? 0.5) : 0.5; k++;
      const dec = Math.max((a.split(".")[1] || "").length, (b.split(".")[1] || "").length);
      const v = lo + (hi - lo) * r;
      return dec ? (+v.toFixed(dec)).toString() : String(Math.round(v));
    });
  }
  function parseItem(raw) {
    const lines = raw.split("\n").map((l) => l.trim()).filter(Boolean);
    const it = { mods: [], markers: [], runes: [], imp: [], rmods: [] };
    let i = 0;
    const r = (lines[i] || "").match(/^Rarity:\s*(\w+)/i);
    it.rarity = r ? r[1].toLowerCase() : "normal"; if (r) i++;
    if (it.rarity === "unique" || it.rarity === "rare") { it.name = lines[i++]; it.base = lines[i++]; }
    else { it.name = lines[i++]; it.base = it.rarity === "magic" ? magicBase(it.name) : it.name; }
    let implicits = null, inMods = false;
    for (; i < lines.length; i++) {
      const l = lines[i];
      if (/^Rune:\s*/i.test(l)) { it.runes.push(l.replace(/^Rune:\s*/i, "")); continue; }
      if (/^Sockets:/i.test(l)) { const n = (l.replace(/^Sockets:/i, "").match(/S/g) || []).length;   // after the colon: the S of "Sockets" was once counted too
        if (n) { it.sockets = n; it.markers.push("runes" + n); } continue; }
      if (/^Item Level:\s*(\d+)/i.test(l)) { it.ilvl = +l.match(/\d+/)[0]; continue; }
      if (/^LevelReq:\s*(\d+)/i.test(l)) { it.req = +l.match(/\d+/)[0]; continue; }   // level requirement (twink gear)
      if (/^Quality:\s*(\d+)/i.test(l)) { it.quality = +l.match(/\d+/)[0]; continue; }
      if (/^Implicits:\s*(\d+)/i.test(l)) { implicits = +l.match(/\d+/)[0]; inMods = true; continue; }
      if (/^Corrupted$/i.test(l)) { it.markers.push("corrupted"); continue; }
      if (!inMods) continue;
      const tags = [...l.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
      const rng = (l.match(/\{range:([\d.,]+)\}/) || [])[1];
      const text = rolled(l.replace(/\{[^}]*\}/g, "").trim(), rng ? rng.split(",").map(Number) : null);
      if (!text) continue;
      // socketed rune lines and implicits aren't searched as mods, but they're part of what the item gives (its
      // resistances, a weapon's damage): kept apart for weapon DPS and upgrade comparisons. "Bonded:" lines only
      // work for one ascendancy and are left out.
      if (tags.includes("rune")) { implicits--; if (!/^Bonded:/i.test(text)) it.rmods.push(text); continue; }
      // an enchantment is the item's own (a corruption's added line is one): counted with the implicits, and named
      // in `ench` so the item can show it as an enchantment
      if (tags.includes("enchant")) { implicits--; it.imp.push(text); (it.ench = it.ench || []).push(text); continue; }
      if (implicits > 0) { implicits--; it.imp.push(text); continue; }
      if (tags.includes("fractured")) it.markers.push("fractured");
      if (tags.includes("desecrated")) it.markers.push("desecrated");
      it.mods.push({ text: (tags.includes("fractured") ? "Fractured: " : tags.includes("desecrated") ? "Desecrated: " : "") + text, kind: "explicit" });
    }
    it.mods = it.mods.map((m) => m.text);
    it.markers = [...new Set(it.markers)];
    it.name = it.name?.replace(/&apos;/g, "'"); it.base = it.base?.replace(/&apos;/g, "'");
    return it;
  }

  async function parse(code) {
    const xml = await inflate(code);
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    const build = doc.querySelector("Build");
    if (!build) throw new Error("Unpacked, but there's no build inside. Is this a PoE2 PoB code?");
    const items = new Map([...doc.querySelectorAll("Items > Item")].map((n) => [n.getAttribute("id"), n.textContent]));
    const itemsEl = doc.querySelector("Items");
    const setId = itemsEl?.getAttribute("activeItemSet") || "1";
    const set = doc.querySelector(`ItemSet[id="${setId}"]`) || doc.querySelector("ItemSet");
    const slots = [...(set ? set.querySelectorAll("Slot") : doc.querySelectorAll("Items > Slot"))];
    const out = [];
    for (const s of slots) {
      const id = s.getAttribute("itemId"), slot = SLOT[s.getAttribute("name")];
      if (!slot || !id || id === "0" || !items.has(id)) continue;
      out.push({ slot, ...parseItem(items.get(id)) });
    }
    const spec = doc.querySelector(`Tree > Spec:nth-of-type(${doc.querySelector("Tree")?.getAttribute("activeSpec") || 1})`) || doc.querySelector("Spec");
    let j = 0;
    for (const s of doc.querySelectorAll("Sockets > Socket")) {
      if (spec && !spec.contains(s)) continue;
      const id = s.getAttribute("itemId");
      if (id && id !== "0" && items.has(id)) out.push({ slot: "jewel" + ++j, ...parseItem(items.get(id)) });
    }
    if (!out.length) throw new Error("This build has no equipped items.");
    const level = +build.getAttribute("level") || null, cls = build.getAttribute("className") || "", asc = build.getAttribute("ascendClassName") || "";
    // Path of Building's own totals for the character (life, energy shield, each resistance and how far it is
    // over its cap): Upgrades uses them to show a gain as a share of the character's life and to warn when a
    // swap would drop a resistance below its cap.
    const ps = (n) => { const e = doc.querySelector(`PlayerStat[stat="${n}"]`), v = e ? parseFloat(e.getAttribute("value")) : NaN; return isFinite(v) ? Math.round(v) : null; };
    const stats = { life: ps("Life"), es: ps("EnergyShield"), mana: ps("Mana"), spirit: ps("Spirit"), res: {} };
    for (const [k, n] of [["fire", "Fire"], ["cold", "Cold"], ["lightning", "Lightning"], ["chaos", "Chaos"]]) {
      const r = ps(n + "Resist"); if (r != null) stats.res[k] = [r, ps(n + "ResistOverCap") || 0]; }
    return {
      name: `${asc && asc !== "None" ? asc : cls}${level ? " · Lv " + level : ""}`, cls, asc: asc && asc !== "None" ? asc : "—", level,
      stage: level >= 90 ? "Endgame" : level >= 80 ? "Maps" : level >= 65 ? "Early maps" : "Campaign", items: out, imported: true,
      stats: stats.life ? stats : undefined,
    };
  }

  // short stable id so each imported build keeps its own played/RIP notes
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };

  /* In-game item text (hover an item, Ctrl+C). One or many items; each starts with "Item Class:".
     Sections are separated by "--------". Mods = the sections after the "Item Level" one, minus implicits,
     runes, enchants and status lines. "(fractured)"/"(desecrated)" suffixes become the "Fractured: " prefix
     the stat matcher expects. */
  const CLASS_SLOT = { "Body Armours": "body", Helmets: "helmet", Gloves: "gloves", Boots: "boots", Belts: "belt",
    Amulets: "amulet", Rings: "ring", Quivers: "offhand", Shields: "offhand", Bucklers: "offhand", Foci: "offhand",
    Jewels: "jewel", Charms: "charm", "Life Flasks": "flask", "Mana Flasks": "flask" };
  function parseItemText(text) {
    const blocks = String(text).replace(/\r/g, "").split(/^(?=Item Class:)/m).map(b => b.trim()).filter(b => b.startsWith("Item Class:"));
    if (!blocks.length) throw new Error("That doesn't look like item text. In game, hover an item and press Ctrl+C, then paste here.");
    const used = {}, items = [];
    for (const b of blocks) {
      const secs = b.split(/\n-{4,}\n?/).map(x => x.split("\n").map(l => l.trim()).filter(Boolean));
      const head = secs[0], cls = (head[0].match(/^Item Class:\s*(.+)$/) || [])[1] || "";
      const rarity = ((head.find(l => l.startsWith("Rarity:")) || "").split(":")[1] || "normal").trim().toLowerCase();
      const names = head.filter(l => !/^(Item Class|Rarity):/.test(l));
      const name = names[0] || cls, base = names[1] || names[0] || cls;
      const lvl = secs.findIndex(x => x.some(l => /^Item Level:/.test(l)));
      const mods = [], imp = [], rmods = [], ench = [];
      for (const sec of secs.slice(lvl < 0 ? secs.length : lvl + 1)) for (let l of sec) {
        const side = l.match(/^(.*\S)\s*\((implicit|rune|enchant)\)$/);   // kept apart, like a build code's (see parseItem)
        if (side && !/^Bonded:/i.test(side[1])) { (side[2] === "rune" ? rmods : imp).push(side[1]); if (side[2] === "enchant") ench.push(side[1]); }
        if (/\((implicit|rune|enchant|crafted)\)$/.test(l) || /^(Corrupted|Unidentified|Mirrored|Sanctified|Note:|Unmodifiable)/.test(l) || /^".*"$/.test(l)) continue;
        if (/:\s/.test(l) && !/^(Fractured|Desecrated):/.test(l)) continue; // property lines like "Quality: +20%"
        const fr = / \(fractured\)$/.test(l), ds = / \(desecrated\)$/.test(l);
        l = l.replace(/ \((fractured|desecrated)\)$/, "");
        mods.push(fr ? "Fractured: " + l : ds ? "Desecrated: " + l : l);
      }
      let slot = CLASS_SLOT[cls] || (/Flask/.test(cls) ? "flask" : "weapon");
      if (slot === "weapon" && used.weapon) slot = "offhand";
      if (["ring", "jewel", "charm", "flask"].includes(slot)) slot += (used[slot] = (used[slot] || 0) + 1);
      else used[slot] = 1;
      const it = { slot, rarity: ["unique", "rare", "magic"].includes(rarity) ? rarity : "normal", name: rarity === "unique" || rarity === "rare" ? name : base, base, mods, imp, rmods };
      const rq = b.match(/^Requires:?\s*Level\s*(\d+)/mi) || b.match(/^Level:\s*(\d+)\s*$/m);   // "Requires: Level 33, 51 Dex"
      if (rq) it.req = +rq[1];
      if (b.includes("\nCorrupted")) it.markers = ["corrupted"];
      if (ench.length) it.ench = ench;
      items.push(it);
    }
    return { name: items.length === 1 ? items[0].name : `${items.length} pasted items`, cls: "", asc: "—", level: null,
      stage: "", items, imported: true, source: "paste" };
  }

  // same character? (see save)
  const apart = (x, y) => JSON.parse(localStorage.getItem("cost.apart") || "[]").some(p => p.includes(x) && p.includes(y));
  // Ascending doesn't make a new character: one side may have no ascendancy yet, when it is the lower-level one.
  const NOASC = (c) => !c.asc || c.asc === "—";
  const ascFits = (a, b) => a.asc === b.asc || (NOASC(a) !== NOASC(b) && (() => { const [lo, hi] = NOASC(a) ? [a, b] : [b, a];
    return !lo.level || !hi.level || lo.level <= hi.level; })());
  function sameChar(a, b) {
    if ((a.id && b.id && apart(a.id, b.id)) || a.source === "paste" || b.source === "paste" || a.league !== b.league || a.cls !== b.cls || !ascFits(a, b)) return false;
    if (a.named && b.named) return a.name.trim().toLowerCase() === b.name.trim().toLowerCase();
    const names = c => new Set((c.items || []).filter(i => i.rarity === "rare" || i.rarity === "unique").map(i => i.name));
    const x = names(a), y = names(b); if (!x.size || !y.size) return false;
    let n = 0; for (const v of x) if (y.has(v)) n++;
    return n / Math.min(x.size, y.size) >= 0.5;
  }

  // What changed between two versions of a character: level, ascendancy, and how many gear slots hold a different
  // item (or a changed one). Kept per character (cost.changes.<id>, newest last, at most 60) so the value chart
  // can say why the value moved; `was` is the gear value on record just before, per league.
  const itemSig = (it) => [it.name, it.base, (it.mods || []).join("|")].join("~");
  function diffChars(old, now) {
    const a = new Map((old.items || []).map(i => [i.slot, itemSig(i)])), b = new Map((now.items || []).map(i => [i.slot, itemSig(i)]));
    // sw: which slots changed and what was worn before and after (names only), for the chart's "what changed" line
    const nm = (list, s) => { const i = (list || []).find(x => x.slot === s); return i ? String(i.name || i.base || "").slice(0, 40) : ""; };
    let items = 0; const sw = [];
    for (const s of new Set([...a.keys(), ...b.keys()])) if (a.get(s) !== b.get(s)) { items++; if (sw.length < 20) sw.push({ s, a: nm(old.items, s), b: nm(now.items, s) }); }
    return { sw, lv: [old.level || null, now.level || null], asc: NOASC(old) === NOASC(now) && old.asc === now.asc ? null : [NOASC(old) ? null : old.asc, NOASC(now) ? null : now.asc], items };
  }
  function logChange(id, old, now) {
    const c = diffChars(old, now);
    if (!c.items && c.lv[0] === c.lv[1] && !c.asc) return null;           // the same code again: nothing to note
    let was = {};
    try { const h = JSON.parse(localStorage.getItem("cost.hist." + id) || "{}") || {}; for (const lg in h) if (h[lg].length) was[lg] = h[lg].at(-1).t; } catch {}
    const e = { at: Date.now(), d: typeof CostHistory !== "undefined" ? CostHistory.day() : new Date().toISOString().slice(0, 10), ...c, was };
    try { const k = "cost.changes." + id, list = JSON.parse(localStorage.getItem(k) || "[]"); list.push(e); localStorage.setItem(k, JSON.stringify(list.slice(-60))); } catch {}
    return e;
  }

  window.CostPoB = {
    diffChars, changes(id) { try { return JSON.parse(localStorage.getItem("cost.changes." + id) || "[]"); } catch { return []; } },
    /* "Update this character": put a newer build code into a character already saved here. Nothing is matched or
       guessed: the id stays, so its value history, notes, share link and what was paid all carry over. The league
       stays the character's own. Refuses another class (that is a different character: import it as one). */
    update(id, char) {
      const old = this.load(id);
      if (!old) throw new Error("This character isn't saved in this browser.");
      if (old.cls && char.cls && old.cls !== char.cls) throw new Error(`That code is a ${char.cls}; this character is a ${old.cls}. To add it as its own character, use Import another.`);
      char.league = old.league; char.savedAt = Date.now();
      if (old.named) { char.name = old.name; char.named = true; }
      if (old.diedInHC) char.diedInHC = old.diedInHC;
      const change = logChange(id, old, char);
      localStorage.setItem("cost.char." + id, JSON.stringify(char));
      return change;
    },
    parse, hash, parseItemText, _parseItem: parseItem,
    /* Saving a build code for a character that's already saved updates it instead of adding a second copy.
       Build codes carry no name and change with every export, so "the same character" means: same league,
       class and ascendancy, and either the same name or at least half of the named gear (rare names are random,
       so sharing them is a strong match). The previous version is kept for this tab so the page can offer "keep both". */
    save(char, code) {
      const id = "pob-" + hash(code.trim()); char.savedAt = Date.now();
      const twin = char.source === "paste" ? null : this.list().find(c => c.id !== id && sameChar(c, { ...char, id }));
      if (twin) {
        const prev = localStorage.getItem("cost.char." + twin.id);
        let fallback = null;
        if (!char.named && twin.named) { fallback = char.name; char.name = twin.name; char.named = true; }
        if (twin.diedInHC) char.diedInHC = twin.diedInHC;
        logChange(twin.id, twin, char);
        localStorage.setItem("cost.char." + twin.id, JSON.stringify(char));
        sessionStorage.setItem("cost.updated", JSON.stringify({ id: twin.id, newId: id, prev, fallback }));
        return twin.id;
      }
      localStorage.setItem("cost.char." + id, JSON.stringify(char)); return id;
    },
    /* "keep both": put the old version back and save the new code as its own character */
    keepBoth() {
      const u = JSON.parse(sessionStorage.getItem("cost.updated") || "null"); if (!u) return null;
      const now = JSON.parse(localStorage.getItem("cost.char." + u.id));
      if (u.fallback) { now.name = u.fallback; now.named = false; }   // it borrowed the other character's name
      localStorage.setItem("cost.char." + u.newId, JSON.stringify(now)); if (u.prev) localStorage.setItem("cost.char." + u.id, u.prev);
      // remember these two are different characters, so neither save() nor dedupe() merges them again
      const ap = JSON.parse(localStorage.getItem("cost.apart") || "[]"); ap.push([u.id, u.newId]); localStorage.setItem("cost.apart", JSON.stringify(ap));
      sessionStorage.removeItem("cost.updated"); return u.newId;
    },
    /* one-time tidy-up of copies saved before the rule above: keep the newest, carry over its notes */
    dedupe() {
      const all = this.list(), gone = new Set();
      for (const a of all) for (const b of all) {
        if (a === b || gone.has(a.id) || gone.has(b.id) || (a.savedAt || 0) < (b.savedAt || 0) || !sameChar(a, b)) continue;
        for (const k of ["died", "share", "played", "rip", "grave"]) { const v = localStorage.getItem(`cost.${k}.${b.id}`); if (v != null && localStorage.getItem(`cost.${k}.${a.id}`) == null) localStorage.setItem(`cost.${k}.${a.id}`, v); localStorage.removeItem(`cost.${k}.${b.id}`); }
        if (!a.named && b.named) { a.name = b.name; a.named = true; const { id, ...c } = a; localStorage.setItem("cost.char." + a.id, JSON.stringify(c)); }
        localStorage.removeItem("cost.char." + b.id); gone.add(b.id);
      }
      return gone.size;
    },
    // saved characters live in localStorage; a character opened from a share link lives in this tab only (sessionStorage)
    load(id) { try { return JSON.parse(localStorage.getItem("cost.char." + id) || sessionStorage.getItem("cost.char." + id)); } catch { return null; } },
    /* Share links carry the whole character in the part of the URL after "#", which browsers never send to any
       server: JSON -> deflate -> base64url. Nothing is uploaded; whoever opens the link decodes it locally. */
    async encodeShare(payload) {
      const bytes = new Uint8Array(await new Response(new Blob([JSON.stringify(payload)]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());
      let bin = ""; for (const b of bytes) bin += String.fromCharCode(b);
      return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    },
    async decodeShare(str) {
      const bin = atob(str.replace(/-/g, "+").replace(/_/g, "/")), bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
      const p = JSON.parse(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text());
      if (p.v !== 1 || !p.char || !Array.isArray(p.char.items)) throw new Error("bad share link");
      return p;
    },
    openShared(id, char) { sessionStorage.setItem("cost.char." + id, JSON.stringify(char)); },
    keepShared(id) { const c = this.load(id); if (!c) return; c.savedAt = Date.now(); localStorage.setItem("cost.char." + id, JSON.stringify(c)); sessionStorage.removeItem("cost.char." + id); },
    /* characters saved in this browser, newest first */
    list() {
      const out = [];
      for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (!k.startsWith("cost.char.")) continue;
        try { const c = JSON.parse(localStorage.getItem(k)); out.push({ id: k.slice(10), ...c }); } catch {} }
      return out.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
    },
    remove(id) { localStorage.removeItem("cost.char." + id); },
    // remove a saved character and everything this browser kept about it (last value, history, played, death…)
    forget(id) {
      for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i);
        if (k && k.startsWith("cost.") && k.endsWith("." + id)) localStorage.removeItem(k); }
    },
    rename(id, name) { const c = this.load(id); if (!c) return; c.name = name; c.named = true; localStorage.setItem("cost.char." + id, JSON.stringify(c)); },
  };
})();
