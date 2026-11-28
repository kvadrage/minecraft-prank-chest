// Downgrade scheme — pure data plus a table builder, no Minecraft imports (unit-testable).
//
// Rules:
//  1. Every step is worse in both value and usefulness, so a prank chest can never be used
//     as a converter: nothing ever turns INTO gold from a cheaper item.
//  2. An item stays the same kind: ingot → ingot, ore → ore, pickaxe → pickaxe.
//  3. The bottom of every ladder is junk of the same kind (brick, stone, stick, leather, …),
//     not dirt.
//  4. Resources are ranked by rarity (gold sits above iron). Gear is ranked by quality:
//     golden tools and armor are poor, so they are never a target — their gilding just
//     peels off (golden → wooden / leather; golden sword/spear → stick, because a wooden one
//     would hit as hard and last longer). Horse armor is the exception, because in the
//     game golden horse armor really is better than iron (7 vs 5 armor points).
//  5. Steps whose items don't exist in the running game version are skipped
//     (e.g. copper tools/armor before 1.21.11x, spears before 1.21.130).
//  6. No step may make an item worth more in villager trades (an emerald converter): raw
//     copper is the bottom of the raw ores, not clay, which stone masons buy. A step into
//     something villagers buy is fine when the source is worth more (wooden sword → stick).
// Gear also never gains remaining durability (main.js makeDowngraded), so "golden → wooden"
// can't turn 32 uses into 59.
//
// Untouched on purpose: coal, redstone, quartz, amethyst, lapis (no cheaper twin of the same
// kind), unique items without tiers (elytra, totem, trident, mace, bows, shield, books),
// other food, potions and ordinary blocks.

/** Resources, ranked by rarity. Each ladder lists one kind of item, best first. */
export const RESOURCE_LADDERS = [
    // ingots / gems
    ["netherite_ingot", "diamond", "gold_ingot", "iron_ingot", "copper_ingot", "brick"],
    ["netherite_scrap", "diamond"],
    // ores
    ["ancient_debris", "diamond_ore", "gold_ore", "iron_ore", "copper_ore", "coal_ore", "stone"],
    ["deepslate_diamond_ore", "deepslate_gold_ore", "deepslate_iron_ore", "deepslate_copper_ore",
        "deepslate_coal_ore", "deepslate"],
    ["nether_gold_ore", "quartz_ore", "netherrack"],
    // raw ores (raw copper is the bottom: clay would sell to stone masons for emeralds)
    ["raw_gold", "raw_iron", "raw_copper"],
    ["raw_gold_block", "raw_iron_block", "raw_copper_block"],
    // storage blocks
    ["netherite_block", "diamond_block", "gold_block", "iron_block", "copper_block", "brick_block"],
    // nuggets
    ["gold_nugget", "iron_nugget", "copper_nugget"],
    // emerald fades to lapis
    ["emerald", "lapis_lazuli"],
    ["emerald_ore", "lapis_ore"],
    ["deepslate_emerald_ore", "deepslate_lapis_ore"],
    ["emerald_block", "lapis_block"],
    // golden food: the gold peels off
    ["enchanted_golden_apple", "golden_apple", "apple"],
    ["golden_carrot", "carrot"],
    ["glistering_melon_slice", "melon_slice"],
];

/** Tools and weapons, ranked by quality (durability 2031 → 1561 → 250 → 190 → 131 → 59). */
export const TOOL_TYPES = ["sword", "pickaxe", "axe", "shovel", "hoe", "spear"];
export const TOOL_TIERS = ["netherite", "diamond", "iron", "copper", "stone", "wooden"];
export const TOOL_JUNK = "stick";
/** A wooden sword/spear hits as hard as a golden one and lasts longer, so those go to junk. */
export const GOLDEN_TO_JUNK = ["sword", "spear"];

/** Armor, ranked by quality (set defense 20+12 → 20+8 → 15 → 12 → 10 → 7). */
export const ARMOR_TYPES = ["helmet", "chestplate", "leggings", "boots"];
export const ARMOR_TIERS = ["netherite", "diamond", "iron", "chainmail", "copper", "leather"];
export const ARMOR_JUNK = "leather";
/** Iron and chainmail helmets are identical (2 armor, same durability): iron skips chainmail. */
export const SKIP_CHAINMAIL = ["helmet"];

/** Horse armor, ranked by protection (19 → 11 → 7 → 5 → 4 → 3). */
export const HORSE_ARMOR_TIERS = ["netherite", "diamond", "golden", "iron", "copper", "leather"];

/** Every ladder of the scheme as full item ids, best first, before skipping missing items. */
export function allLadders() {
    const ladders = RESOURCE_LADDERS.map((l) => [...l]);
    for (const type of TOOL_TYPES) {
        ladders.push([...TOOL_TIERS.map((t) => `${t}_${type}`), TOOL_JUNK]);
        ladders.push(GOLDEN_TO_JUNK.includes(type) ? [`golden_${type}`, TOOL_JUNK] : [`golden_${type}`, `wooden_${type}`]);
    }
    for (const type of ARMOR_TYPES) {
        if (SKIP_CHAINMAIL.includes(type)) {
            const below = ARMOR_TIERS.slice(ARMOR_TIERS.indexOf("chainmail") + 1).map((t) => `${t}_${type}`);
            ladders.push([...ARMOR_TIERS.filter((t) => t !== "chainmail").map((t) => `${t}_${type}`), ARMOR_JUNK]);
            ladders.push([`chainmail_${type}`, ...below, ARMOR_JUNK]); // only adds chainmail → copper (or leather)
        } else {
            ladders.push([...ARMOR_TIERS.map((t) => `${t}_${type}`), ARMOR_JUNK]);
        }
        ladders.push([`golden_${type}`, `leather_${type}`]);
    }
    ladders.push([...HORSE_ARMOR_TIERS.map((t) => `${t}_horse_armor`), ARMOR_JUNK]);
    return ladders.map((l) => l.map((n) => `minecraft:${n}`));
}

/**
 * Builds the downgrade table for the running game.
 * @param {(typeId: string) => boolean} exists whether an item exists in this game version
 * @returns {{ table: Map<string, string>, skipped: string[] }} typeId → next typeId, and the
 *   item ids of the scheme that don't exist here (their steps are skipped)
 */
export function buildTable(exists) {
    const known = new Map();
    const has = (id) => {
        if (!known.has(id)) known.set(id, !!exists(id));
        return known.get(id);
    };
    const table = new Map();
    const skipped = new Set();
    for (const ladder of allLadders()) {
        for (const id of ladder) if (!has(id)) skipped.add(id);
        const present = ladder.filter(has);
        for (let i = 0; i + 1 < present.length; i++) {
            if (!table.has(present[i])) table.set(present[i], present[i + 1]);
        }
    }
    return { table, skipped: [...skipped] };
}

/**
 * Short signature of the set of downgradable items (and of TRACKING_VERSION), stored with every
 * chest's state. When it changes (addon update, or a game update that adds a tier) items
 * already in a chest that aren't tracked yet are protected once instead of pranked
 * (see prank_logic.js).
 * @param {Map<string, string>} table
 */
/** Bumped when the way items are tracked changes (v0.3.3: fingerprints for renamed stacks). */
export const TRACKING_VERSION = 2;

export function schemeSignature(table) {
    let h = 0x811c9dc5; // FNV-1a, 32 bit
    for (const id of [...table.keys(), `#tracking${TRACKING_VERSION}`].sort()) {
        for (let i = 0; i < id.length; i++) {
            h ^= id.charCodeAt(i);
            h = Math.imul(h, 0x01000193) >>> 0;
        }
        h ^= 0x7c; // separator
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(36);
}
