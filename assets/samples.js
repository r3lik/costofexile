/* SAMPLE characters for the templates. Uniques are priced live from the poe.ninja snapshot;
   rare estimates (est, in divine; comps = asking prices as multiples of est; match = share of key mods matched) and every "paid" figure are MOCK values until the trade
   comparables worker exists. Markers drive the crafting-footprint estimate. */
window.COST_SAMPLES = {
  novice: {
    name: "AshenNovice", league: "Conquerors of Wraeclast", cls: "Mercenary", asc: "—", level: 58, stage: "Campaign · Act III",
    items: [
      { slot: "weapon", rarity: "rare", name: "Gloom Thirst", comps: [0.9, 0.95, 1, 1, 1.1, 1.2], match: 0.9, base: "Bombard Crossbow", est: 0.012, listings: 22,
        mods: ["+38% Physical Damage", "Adds 9 to 17 Physical Damage", "+11% Attack Speed", "+14 to Dexterity"] },
      { slot: "offhand", rarity: "magic", name: "Steady Quiver of Fletching", comps: [0.8, 1, 1, 1.2], match: 1, base: "Fire Quiver", est: 0.0035, listings: 40, mods: ["+1 to Level of all Projectile Skills"] },
      { slot: "helmet", rarity: "unique", name: "Wings of Caelyn", base: "Rusted Greathelm" },
      { slot: "body", rarity: "unique", name: "Bristleboar", base: "Leather Vest" },
      { slot: "gloves", rarity: "rare", name: "Rune Grip", comps: [0.7, 1, 1, 1.3, 1.5], match: 0.8, base: "Stocky Mitts", est: 0.006, listings: 31, mods: ["+42 to maximum Life", "+22% Fire Resistance"] },
      { slot: "boots", rarity: "rare", name: "Storm Stride", comps: [0.6, 0.9, 1, 1.4, 2], match: 0.67, base: "Laced Boots", est: 0.04, listings: 9,
        mods: ["25% increased Movement Speed", "+51 to maximum Life", "+27% Cold Resistance"], paid: { amount: 15, cur: "exalted", rateEx: 290 } },
      { slot: "amulet", rarity: "unique", name: "Choir of the Storm", base: "Jade Amulet" },
      { slot: "ring1", rarity: "unique", name: "Prized Pain", base: "Iron Ring" },
      { slot: "ring2", rarity: "rare", name: "Brood Band", comps: [0.9, 1, 1, 1.1], match: 1, base: "Iron Ring", est: 0.004, listings: 18, mods: ["+31% Lightning Resistance", "+8 to Dexterity"] },
      { slot: "belt", rarity: "unique", name: "Goregirdle", base: "Plate Belt" },
    ],
  },
  vigil: {
    name: "VigilOfTheBlackStar", league: "Conquerors of Wraeclast", diedInHC: true, playedMin: 4870, rip: { date: "2026-12-19", cause: "a Rare Abyssal monster", src: "typed" }, cls: "Monk", asc: "Acolyte of Chayula", level: 94, stage: "Endgame · Tier 16 waystones", twoHanded: true,
    items: [
      { slot: "weapon", rarity: "rare", name: "Doom Spine", comps: [0.7, 0.9, 1, 1.3, 1.6, 2.1], match: 0.5, base: "Striking Quarterstaff", est: 12, listings: 6,
        mods: ["+3 to Level of all Melee Skills", "+168% Physical Damage", "+19% Attack Speed", "Fractured: +31% Critical Damage Bonus"],
        markers: ["fractured", "corrupted"], paid: { amount: 9, cur: "divine", rateEx: 340 } },
      { slot: "helmet", rarity: "unique", name: "The Vertex", base: "Tribal Mask", markers: ["corrupted"] },
      { slot: "body", rarity: "rare", name: "Shadow Shroud", comps: [0.85, 0.95, 1, 1.05, 1.2], match: 0.8, base: "Sleek Jacket", est: 3.2, listings: 11,
        mods: ["+148 to maximum Energy Shield", "+112 to maximum Life", "+44% Cold Resistance", "Desecrated: +20% to Chaos Resistance"], markers: ["desecrated", "runes2"] },
      { slot: "gloves", rarity: "unique", name: "The Master's Reach", base: "Tethering Bands" },
      { slot: "boots", rarity: "rare", name: "Gale Tread", comps: [0.9, 1, 1, 1.1, 1.15], match: 0.9, base: "Sandsworn Sandals", est: 0.6, listings: 14,
        mods: ["35% increased Movement Speed", "+104 to maximum Life", "+40% Fire Resistance", "+38% Lightning Resistance"], markers: ["perfectEx"] },
      { slot: "amulet", rarity: "unique", name: "Astramentis", base: "Stellar Amulet" },
      { slot: "ring1", rarity: "unique", name: "Kalandra's Touch", base: "Ring" },
      { slot: "ring2", rarity: "rare", name: "Corpse Loop", comps: [0.8, 0.9, 1, 1, 1.1, 1.3], match: 0.67, base: "Prismatic Ring", est: 0.25, listings: 27,
        mods: ["+19% to all Elemental Resistances", "+77 to maximum Life", "Adds 8 to 14 Cold Damage to Attacks"], paid: { amount: 70, cur: "exalted", rateEx: 330 } },
      { slot: "belt", rarity: "unique", name: "Mageblood", base: "Utility Belt" },
      { slot: "charm", rarity: "unique", name: "The Fall of the Axe", base: "Silver Charm" },
      { slot: "flask", rarity: "unique", name: "Cradle of Blood", base: "Anemic Flask" },
      { slot: "jewel1", rarity: "unique", name: "Megalomaniac", base: "Diamond" },
      { slot: "jewel2", rarity: "unique", name: "Controlled Metamorphosis", base: "Diamond" },
    ],
  },
};
/* Visible craft markers -> the cheapest currency that must have been spent (lower bound, not a cost). */
window.COST_MARKERS = {
  fractured: { label: "Fractured mod", ids: ["fracturing-orb"], note: "one Fracturing Orb, at least" },
  corrupted: { label: "Corrupted", ids: ["vaal"], note: "one Vaal Orb (could be a drop)" },
  desecrated: { label: "Desecrated mod", ids: [], note: "an Abyssal Bone: priced once the Abyss feed is added" },
  perfectEx: { label: "Tier-1 mod, high ilvl", ids: ["perfect-exalted-orb"], note: "likely a Perfect Exalted Orb (inferred)" },
  runes1: { label: "1 augment socket", ids: ["artificers"], note: "one Artificer's Orb (or it dropped with one)" },
  runes2: { label: "2 augment sockets", ids: ["artificers", "artificers"], note: "two Artificer's Orbs" },
  runes3: { label: "3 augment sockets", ids: ["artificers", "artificers", "artificers"], note: "three Artificer's Orbs" },
};
