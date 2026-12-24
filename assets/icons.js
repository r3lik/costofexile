/* CostofExile item icons.
   Uniques use their real in-game art (poe.ninja ships the icon URL with each unique). Everything else gets a
   line drawing of its item class (helmet, bow, ring...), tinted with its rarity colour, so a gear list can be
   read at a glance. Item class comes from the slot plus keywords in the base type. */
(() => {
  const P = {  // 24x24, stroke-only paths
    helmet: "M5 14c0-5 3-9 7-9s7 4 7 9v3h-4v-3h-6v3H5zM9 14v-3m6 3v-3M12 5v4",
    body: "M8 4l4 2 4-2 4 3-2 4-2-1v10H8V10l-2 1-2-4zM12 6v5",
    gloves: "M7 21v-7L5 10l1-1 3 3V5a1 1 0 012 0v6V4a1 1 0 012 0v7V5a1 1 0 012 0v7l1-2a1 1 0 012 1l-2 6v4z",
    boots: "M8 3h5v9l6 3c1 .5 1.5 1.5 1.5 2.5V20H5v-4l3-2zM5 17h15.5",
    belt: "M3 10h18v4H3zM10 9h4v6h-4zM12 11v2",
    amulet: "M6 3c0 6 3 9 6 9s6-3 6-9M12 12v2M12 14l3 3-3 4-3-4z",
    ring: "M12 21a6 6 0 100-12 6 6 0 000 12zM10 9l2-5 2 5",
    jewel: "M7 4h10l3 5-8 11L4 9zM4 9h16M9 4l3 5 3-5M12 9v11",
    charm: "M12 3l2 3h3l-1 3 2 3-3 1-1 3-2-2-2 2-1-3-3-1 2-3-1-3h3zM12 15v6",
    lifeflask: "M10 3h4v4l3 4v8a2 2 0 01-2 2H9a2 2 0 01-2-2v-8l3-4zM7 14h10M10 3h4",
    manaflask: "M10 3h4v5l4 5v6a2 2 0 01-2 2H8a2 2 0 01-2-2v-6l4-5zM6 15h12",
    flask: "M10 3h4v4l3 4v8a2 2 0 01-2 2H9a2 2 0 01-2-2v-8l3-4z",
    bow: "M7 3c7 3 7 15 0 18M7 3v18M7 12h13M17 9l3 3-3 3",
    crossbow: "M4 7c4-3 12-3 16 0M12 5v16M4 7l8 6 8-6M10 18h4",
    staff: "M7 21L17 5M17 5a2 2 0 103-3 2 2 0 00-3 3zM9 17l2 2",
    wand: "M5 19L16 8M16 8l2-5 1 4 4 1-5 2zM5 19l2 2",
    sceptre: "M6 20l9-9M15 11a3 3 0 104-4 3 3 0 00-4 4zM17 6v-3M20 9h3M8 16l2 2",
    mace: "M5 19l8-8M13 11l2-6 4 4-6 2zM15 5l4 4M18 4l2 2M5 19l1 1",
    sword: "M5 19l3-3M8 16l9-9 2-3-3 2-9 9M6 13l5 5M4 21l2-2",
    axe: "M6 20L18 6M14 4c4 0 6 2 6 6l-4-1-3-3z",
    dagger: "M8 16l8-8 2-4-4 2-8 8M7 13l4 4M5 19l2-2",
    spear: "M4 20L17 7M17 7l1-4 3-0-0 3-4 1zM15 5l4 4",
    claw: "M6 20c2-5 2-10 0-15M10 20c2-5 3-10 4-16M14 20c3-4 5-8 7-12M5 20h10",
    flail: "M4 20l6-6M10 14l2-2M15 9a3 3 0 104-4 3 3 0 00-4 4zM12 12l3-3",
    shield: "M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM12 3v18M4 10h16",
    buckler: "M12 20a8 8 0 100-16 8 8 0 000 16zM12 15a3 3 0 100-6 3 3 0 000 6z",
    focus: "M12 3l6 9-6 9-6-9zM12 3v18M6 12h12",
    quiver: "M8 8h8l-1 13H9zM10 8V3m2 5V2m2 6V3M9 3l1-1 1 1m1-1l1-1 1 1",
    talisman: "M12 3l3 5 5 1-4 4 1 5-5-2-5 2 1-5-4-4 5-1z",
    weapon: "M5 19l3-3M8 16l9-9 2-3-3 2-9 9M6 13l5 5",
    item: "M5 5h14v14H5z",
  };
  const W = [  // base-type keywords -> class, checked in order
    [/crossbow/i, "crossbow"], [/\bbow\b/i, "bow"], [/quarterstaff|\bstaff\b|longstaff/i, "staff"], [/\bwand\b/i, "wand"],
    [/sceptre/i, "sceptre"], [/flail/i, "flail"], [/mace|maul|hammer|club|pick|morning star|totem|anvil|smasher/i, "mace"],
    [/spear|harpoon|pike/i, "spear"], [/claw|talon|gouger/i, "claw"], [/dagger|knife|stiletto|kris|dirk|blade\b(?=.*\bdagger)/i, "dagger"],
    [/\baxe\b|cleaver|chopper|hatchet|splitter|reaver|labrys/i, "axe"], [/sword|sabre|saber|blade|rapier|falchion|scimitar|cutlass/i, "sword"],
    [/talisman/i, "talisman"], [/buckler/i, "buckler"], [/shield|kite|pavise|targe|tower/i, "shield"], [/focus/i, "focus"], [/quiver/i, "quiver"],
  ];
  function kind(it) {
    const s = String(it.slot || ""), b = String(it.base || it.name || "");
    if (/^flask/.test(s)) return /life/i.test(b) ? "lifeflask" : /mana/i.test(b) ? "manaflask" : "flask";
    if (/^charm/.test(s)) return "charm";
    if (/^jewel/.test(s)) return "jewel";
    if (/^ring/.test(s)) return "ring";
    if (["helmet", "body", "gloves", "boots", "belt", "amulet"].includes(s)) return s;
    if (s === "weapon" || s === "offhand") { for (const [re, k] of W) if (re.test(b)) return k; return s === "offhand" ? "shield" : "weapon"; }
    for (const [re, k] of W) if (re.test(b)) return k;
    return "item";
  }
  const LABEL = { lifeflask: "life flask", manaflask: "mana flask", body: "body armour" };
  /* Base-type art (assets/bases/*.webp, listed in assets/bases.json: name -> [file, width, height]).
     Loaded once, synchronously from the browser cache after the first visit; pages render icons after it's in. */
  let BASES = null;
  const basesReady = fetch("assets/bases.json").then(r => r.ok ? r.json() : {}).catch(() => ({})).then(m => (BASES = m));
  /* HTML for one icon. T = the Cost app (for unique art lookups); size in px. */
  function itemIcon(it, T, size = 40, inv = false) {
    const k = kind(it), u = it.rarity === "unique" && T && T.unique ? T.unique(it.name, it.base) : null;
    const title = (LABEL[k] || k).replace(/^./, c => c.toUpperCase());
    const b = BASES && BASES[it.base];
    const src = u && u.icon && /^https:\/\/web\.poecdn\.com\//.test(u.icon) ? u.icon : b ? `assets/bases/${b[0]}.webp` : null;
    // inv: size the box like the item's inventory footprint (a 2x4 crossbow is tall), for the big item-page picture
    let box = `--ii:${size}px`;
    if (inv && src) {
      let w = b ? b[1] : 1, h = b ? b[2] : 1;
      if (u && !b) try { const j = JSON.parse(atob(u.icon.split("/gen/image/")[1].split("/")[0]))[2]; w = j.w || 1; h = j.h || 1; } catch {}
      const cell = size / 2;
      box = `--ii:${size}px;width:${Math.max(w, 2) * cell}px;height:${Math.max(h, 2) * cell}px`;
    }
    if (src)
      return `<span class="ii ii-art" style="${box}" title="${title}"><img src="${src}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.parentNode.classList.add('ii-fail')"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${P[k] || P.item}"/></svg></span>`;
    return `<span class="ii" style="--ii:${size}px" title="${title}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${P[k] || P.item}"/></svg></span>`;
  }
  /* Art URL for an item: poe.ninja's unique art (GGG's CDN only), else the self-hosted base-type picture. */
  function src(it, T) {
    const u = it.rarity === "unique" && T && T.unique ? T.unique(it.name, it.base) : null, b = BASES && BASES[it.base];
    return u && u.icon && /^https:\/\/web\.poecdn\.com\//.test(u.icon) ? u.icon : b ? `assets/bases/${b[0]}.webp` : null;
  }
  /* Inventory footprint [w, h] in cells (a 2x4 crossbow, a 1x2 flask). */
  function size(it, T) {
    const b = BASES && BASES[it.base];
    if (b) return [b[1] || 1, b[2] || 1];
    const u = it.rarity === "unique" && T && T.unique ? T.unique(it.name, it.base) : null;
    if (u && u.icon) try { const j = JSON.parse(atob(u.icon.split("/gen/image/")[1].split("/")[0]))[2]; return [j.w || 1, j.h || 1]; } catch {}
    return null;
  }
  /* The item's art inside an inventory cell (the doll and the value lists); a class glyph if there's no art. */
  function cell(it, T) {
    const s = src(it, T), k = kind(it);
    return `<span class="cellbox r-${it.rarity}${s ? "" : " noart"}">${s ? `<img src="${s}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.parentNode.classList.add('fail')">` : ""}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${P[k] || P.item}"/></svg></span>`;
  }
  window.CostIcons = { itemIcon, kind, paths: P, ready: basesReady, src, size, cell };
})();
