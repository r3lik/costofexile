/* SAMPLE characters for the templates. Uniques are priced live from the poe.ninja snapshot;
   rare estimates (est, in divine) and every "paid" figure are MOCK values until the trade
   comparables worker exists. Markers drive the crafting-footprint estimate. */
window.TITHE_SAMPLES = {
  novice: {
    name: "AshenNovice", cls: "Mercenary", asc: "—", level: 58, stage: "Campaign · Act III",
    items: [
      { slot: "weapon", rarity: "rare", name: "Gloom Thirst", base: "Bombard Crossbow", est: 0.012, listings: 22,
        mods: ["+38% Physical Damage", "Adds 9 to 17 Physical Damage", "+11% Attack Speed", "+14 to Dexterity"] },
      { slot: "offhand", rarity: "magic", name: "Steady Quiver of Fletching", base: "Fire Quiver", est: 0.0035, listings: 40, mods: ["+1 to Level of all Projectile Skills"] },
      { slot: "helmet", rarity: "unique", name: "Wings of Caelyn", base: "Rusted Greathelm" },
      { slot: "body", rarity: "unique", name: "Bristleboar", base: "Leather Vest" },
      { slot: "gloves", rarity: "rare", name: "Rune Grip", base: "Stocky Mitts", est: 0.006, listings: 31, mods: ["+42 to maximum Life", "+22% Fire Resistance"] },
      { slot: "boots", rarity: "rare", name: "Storm Stride", base: "Laced Boots", est: 0.04, listings: 9,
        mods: ["25% increased Movement Speed", "+51 to maximum Life", "+27% Cold Resistance"], paid: { amount: 15, cur: "exalted", rateEx: 290 } },
      { slot: "amulet", rarity: "unique", name: "Choir of the Storm", base: "Jade Amulet" },
      { slot: "ring1", rarity: "unique", name: "Prized Pain", base: "Iron Ring" },
      { slot: "ring2", rarity: "rare", name: "Brood Band", base: "Iron Ring", est: 0.004, listings: 18, mods: ["+31% Lightning Resistance", "+8 to Dexterity"] },
      { slot: "belt", rarity: "unique", name: "Goregirdle", base: "Plate Belt" },
    ],
  },
  vigil: {
    name: "VigilOfTheBlackStar", cls: "Monk", asc: "Acolyte of Chayula", level: 94, stage: "Endgame · Tier 16 waystones", twoHanded: true,
    items: [
      { slot: "weapon", rarity: "rare", name: "Doom Spine", base: "Striking Quarterstaff", est: 12, listings: 6,
        mods: ["+3 to Level of all Melee Skills", "+168% Physical Damage", "+19% Attack Speed", "Fractured: +31% Critical Damage Bonus"],
        markers: ["fractured", "corrupted"], paid: { amount: 9, cur: "divine", rateEx: 340 } },
      { slot: "helmet", rarity: "unique", name: "The Vertex", base: "Tribal Mask", markers: ["corrupted"] },
      { slot: "body", rarity: "rare", name: "Shadow Shroud", base: "Sleek Jacket", est: 3.2, listings: 11,
        mods: ["+148 to maximum Energy Shield", "+112 to maximum Life", "+44% Cold Resistance", "Desecrated: +20% to Chaos Resistance"], markers: ["desecrated", "runes2"] },
      { slot: "gloves", rarity: "unique", name: "The Master's Reach", base: "Tethering Bands" },
      { slot: "boots", rarity: "rare", name: "Gale Tread", base: "Sandsworn Sandals", est: 0.6, listings: 14,
        mods: ["35% increased Movement Speed", "+104 to maximum Life", "+40% Fire Resistance", "+38% Lightning Resistance"], markers: ["perfectEx"] },
      { slot: "amulet", rarity: "unique", name: "Astramentis", base: "Stellar Amulet" },
      { slot: "ring1", rarity: "unique", name: "Kalandra's Touch", base: "Ring" },
      { slot: "ring2", rarity: "rare", name: "Corpse Loop", base: "Prismatic Ring", est: 0.25, listings: 27,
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
window.TITHE_MARKERS = {
  fractured: { label: "Fractured mod", ids: ["fracturing-orb"], note: "one Fracturing Orb, at least" },
  corrupted: { label: "Corrupted", ids: ["vaal"], note: "one Vaal Orb (could be a drop)" },
  desecrated: { label: "Desecrated mod", ids: [], note: "an Abyssal Bone: priced once the Abyss feed is added" },
  perfectEx: { label: "Tier-1 mod, high ilvl", ids: ["perfect-exalted-orb"], note: "likely a Perfect Exalted Orb (inferred)" },
  runes2: { label: "2 augment sockets", ids: ["artificers", "artificers"], note: "two Artificer's Orbs" },
};
