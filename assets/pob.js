/* CostofExile — Path of Building (PoB2) import, entirely in the browser.
   Code = base64url( zlib( XML ) ). We decode it, read the active item set + tree jewel sockets,
   and turn each item's text into { slot, rarity, name, base, mods, markers, runes }.
   pobb.in / pob.codes links can't be fetched from a browser page (no CORS), so we ask for the code. */
(() => {
  const SLOT = { "Weapon 1": "weapon", "Weapon 2": "offhand", Helmet: "helmet", "Body Armour": "body", Gloves: "gloves",
    Boots: "boots", Amulet: "amulet", "Ring 1": "ring1", "Ring 2": "ring2", "Ring 3": "ring3", Belt: "belt",
    "Charm 1": "charm1", "Charm 2": "charm2", "Charm 3": "charm3", "Flask 1": "flask1", "Flask 2": "flask2" };

  async function inflate(code) {
    let s = code.trim().replace(/\s+/g, "");
    if (/^https?:\/\//i.test(s)) throw new Error("That's a link. Open it, use its \"Copy\" / \"Export\" button to copy the build code, and paste the code here.");
    s = s.replace(/-/g, "+").replace(/_/g, "/");
    s += "=".repeat((4 - (s.length % 4)) % 4);
    let bytes;
    try { bytes = Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); }
    catch { throw new Error("That doesn't look like a Path of Building code."); }
    try {
      const out = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
      return await new Response(out).text();
    } catch { throw new Error("Couldn't unpack that code. Copy it again from Path of Building (Import/Export Build → Generate)."); }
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
  function parseItem(raw) {
    const lines = raw.split("\n").map((l) => l.trim()).filter(Boolean);
    const it = { mods: [], markers: [], runes: [] };
    let i = 0;
    const r = (lines[i] || "").match(/^Rarity:\s*(\w+)/i);
    it.rarity = r ? r[1].toLowerCase() : "normal"; if (r) i++;
    if (it.rarity === "unique" || it.rarity === "rare") { it.name = lines[i++]; it.base = lines[i++]; }
    else { it.name = lines[i++]; it.base = it.rarity === "magic" ? magicBase(it.name) : it.name; }
    let implicits = null, inMods = false;
    for (; i < lines.length; i++) {
      const l = lines[i];
      if (/^Rune:\s*/i.test(l)) { it.runes.push(l.replace(/^Rune:\s*/i, "")); continue; }
      if (/^Sockets:/i.test(l)) { const n = (l.match(/S/g) || []).length; if (n) it.markers.push("runes" + n); continue; }
      if (/^Item Level:\s*(\d+)/i.test(l)) { it.ilvl = +l.match(/\d+/)[0]; continue; }
      if (/^Quality:\s*(\d+)/i.test(l)) { it.quality = +l.match(/\d+/)[0]; continue; }
      if (/^Implicits:\s*(\d+)/i.test(l)) { implicits = +l.match(/\d+/)[0]; inMods = true; continue; }
      if (/^Corrupted$/i.test(l)) { it.markers.push("corrupted"); continue; }
      if (!inMods) continue;
      const tags = [...l.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
      const text = l.replace(/\{[^}]*\}/g, "").trim();
      if (!text) continue;
      if (tags.includes("rune") || tags.includes("enchant")) { implicits--; continue; } // socketed rune lines, not item mods
      if (implicits > 0) { implicits--; it.mods.push({ text, kind: "implicit" }); continue; }
      if (tags.includes("fractured")) it.markers.push("fractured");
      if (tags.includes("desecrated")) it.markers.push("desecrated");
      it.mods.push({ text: (tags.includes("fractured") ? "Fractured: " : tags.includes("desecrated") ? "Desecrated: " : "") + text, kind: "explicit" });
    }
    it.mods = it.mods.filter((m) => m.kind === "explicit").map((m) => m.text).concat();
    it.markers = [...new Set(it.markers)];
    it.name = it.name?.replace(/&apos;/g, "'"); it.base = it.base?.replace(/&apos;/g, "'");
    return it;
  }

  async function parse(code) {
    const xml = await inflate(code);
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    const build = doc.querySelector("Build");
    if (!build) throw new Error("Unpacked, but there's no build inside. Is this a PoE2 Path of Building code?");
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
    return {
      name: `${asc && asc !== "None" ? asc : cls} build`, cls, asc: asc && asc !== "None" ? asc : "—", level,
      stage: level >= 90 ? "Endgame" : level >= 65 ? "Early maps" : "Campaign", items: out, imported: true,
    };
  }

  // short stable id so each imported build keeps its own played/RIP notes
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };

  window.CostPoB = {
    parse, hash,
    save(char, code) { const id = "pob-" + hash(code.trim()); localStorage.setItem("cost.char." + id, JSON.stringify(char)); return id; },
    load(id) { try { return JSON.parse(localStorage.getItem("cost.char." + id)); } catch { return null; } },
  };
})();
