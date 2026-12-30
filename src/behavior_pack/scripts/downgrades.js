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
// v0.4 (decided by the user, 2026-11-28) adds rules for everything the ladders don't cover:
//  • netherite (ingot, scrap, block, tools, weapons, armor, horse armor) → diamond OR gold,
//    picked at random (the equivalent item);
//  • buckets without a creature (empty, water, lava, milk, powder snow) → stick;
//  • stone blocks → a random log; wood blocks (logs, wood, stems, planks…) → a random dirt;
//  • any other block (mods included) → grass block;
//  • any other item (mods included) → vanishes;
//  • never touched: buckets with a creature, spawn eggs, shulker boxes (with their contents),
//    the grass block itself and the prank chest item.
// Ladder ends keep going under these rules on the next placement (stone → log → dirt → grass;
// stick, brick, leather, apple … vanish).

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

/** Netherite: the equivalent diamond OR gold item, at random. */
export const NETHERITE_CHOICES = [
    ["netherite_ingot", "diamond", "gold_ingot"],
    ["netherite_scrap", "diamond", "gold_ingot"],
    ["netherite_block", "diamond_block", "gold_block"],
    ["netherite_horse_armor", "diamond_horse_armor", "golden_horse_armor"],
    ["netherite_nautilus_armor", "diamond_nautilus_armor", "golden_nautilus_armor"],
];

/** Buckets without a creature → stick. (Buckets with fish, axolotls, tadpoles stay.) */
export const EMPTY_BUCKETS = ["bucket", "water_bucket", "lava_bucket", "milk_bucket", "powder_snow_bucket"];

/** Stone blocks → a random log. (The last two lines are younger than 1.26.13; the worked calcite and the soulshale are from 1.26.70.) */
export const STONE_BLOCKS = [
    "stone", "cobblestone", "mossy_cobblestone", "smooth_stone", "stone_bricks", "mossy_stone_bricks",
    "cracked_stone_bricks", "chiseled_stone_bricks", "granite", "polished_granite", "diorite", "polished_diorite",
    "andesite", "polished_andesite", "deepslate", "cobbled_deepslate", "polished_deepslate", "deepslate_bricks",
    "cracked_deepslate_bricks", "deepslate_tiles", "cracked_deepslate_tiles", "chiseled_deepslate", "tuff",
    "polished_tuff", "tuff_bricks", "chiseled_tuff", "chiseled_tuff_bricks", "calcite", "dripstone_block",
    "blackstone", "polished_blackstone", "polished_blackstone_bricks", "cracked_polished_blackstone_bricks",
    "chiseled_polished_blackstone", "gilded_blackstone", "basalt", "polished_basalt", "smooth_basalt", "sandstone",
    "cut_sandstone", "chiseled_sandstone", "smooth_sandstone", "red_sandstone", "cut_red_sandstone",
    "chiseled_red_sandstone", "smooth_red_sandstone", "end_stone", "end_bricks", "netherrack", "obsidian",
    "crying_obsidian",
    "polished_calcite", "polished_calcite_bricks", "calcite_pillar", "chiseled_soulshale", "cinnabar", "polished_cinnabar",
    "cinnabar_bricks", "chiseled_cinnabar", "sulfur", "potent_sulfur", "polished_sulfur", "sulfur_bricks", "chiseled_sulfur",
];
export const LOGS = ["oak_log", "spruce_log", "birch_log", "jungle_log", "acacia_log", "dark_oak_log", "mangrove_log",
    "cherry_log", "pale_oak_log", "poplar_log"];

/** Wood blocks → a random dirt. */
const WOODS = ["oak", "spruce", "birch", "jungle", "acacia", "dark_oak", "mangrove", "cherry", "pale_oak", "poplar"];
export const WOOD_BLOCKS = [
    ...WOODS.flatMap((w) => [`${w}_log`, `${w}_wood`, `stripped_${w}_log`, `stripped_${w}_wood`, `${w}_planks`]),
    ...["crimson", "warped"].flatMap((w) => [`${w}_stem`, `${w}_hyphae`, `stripped_${w}_stem`, `stripped_${w}_hyphae`, `${w}_planks`]),
    "bamboo_block", "stripped_bamboo_block", "bamboo_planks",
];
export const DIRTS = ["dirt", "coarse_dirt", "dirt_with_roots", "podzol", "mud", "mycelium"];

/** Any other block becomes this; it is itself never touched. */
export const GRASS = "minecraft:grass_block";

/**
 * Items whose id is also a block id but which players see as items (a crop's harvest):
 * they vanish like other items instead of becoming grass.
 */
export const NOT_BLOCKS = ["wheat", "beetroot", "nether_wart"].map((n) => `minecraft:${n}`);

/**
 * Items that place a block under another id (the sign item places a standing/wall sign, …):
 * players see them as blocks, so they become grass too.
 */
export function isBlockItem(id) {
    return id.startsWith("minecraft:") && (id.endsWith("_sign") || ["minecraft:banner", "minecraft:repeater", "minecraft:comparator"].includes(id));
}

/** Never touched (not even tracked). */
export function isExempt(id) {
    if (id === GRASS || id === "minecraft:air" || id.startsWith("prankchest:")) return true;
    if (id.endsWith("spawn_egg") || id.endsWith("shulker_box")) return true;
    // a bucket that holds a creature (fish, axolotl, tadpole, or a mod's) stays as it is
    return id.endsWith("_bucket") && !EMPTY_BUCKETS.includes(id.replace(/^minecraft:/, ""));
}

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
 * Builds the explicit part of the downgrade table for the running game: the ladders, with
 * netherite going to diamond or gold at random, empty buckets, stone and wood blocks.
 * @param {(typeId: string) => boolean} exists whether an item exists in this game version
 * @returns {{ table: Map<string, string[]>, skipped: string[] }} typeId → the possible next
 *   typeIds (one is picked at random), and the item ids of the scheme that don't exist here
 *   (their steps are skipped)
 */
export function buildTable(exists) {
    const known = new Map();
    const has = (id) => {
        if (!known.has(id)) known.set(id, !!exists(id));
        return known.get(id);
    };
    const table = new Map();
    const skipped = new Set();
    const mc = (n) => `minecraft:${n}`;
    const present = (ids) => {
        for (const id of ids) if (!has(id)) skipped.add(id);
        return ids.filter(has);
    };
    // netherite first: diamond or gold (the ladders below would say diamond only)
    const choices = [...NETHERITE_CHOICES];
    for (const type of TOOL_TYPES) choices.push([`netherite_${type}`, `diamond_${type}`, `golden_${type}`]);
    for (const type of ARMOR_TYPES) choices.push([`netherite_${type}`, `diamond_${type}`, `golden_${type}`]);
    for (const [from, ...to] of choices) {
        const tos = present(to.map(mc));
        if (has(mc(from)) && tos.length) table.set(mc(from), tos);
        else skipped.add(mc(from));
    }
    for (const ladder of allLadders()) {
        const ids = present(ladder);
        for (let i = 0; i + 1 < ids.length; i++) {
            if (!table.has(ids[i])) table.set(ids[i], [ids[i + 1]]);
        }
    }
    const many = (froms, tos) => {
        const t = present(tos.map(mc));
        if (!t.length) return;
        for (const id of present(froms.map(mc))) if (!table.has(id)) table.set(id, t);
    };
    many(EMPTY_BUCKETS, ["stick"]);
    many(STONE_BLOCKS, LOGS);
    many(WOOD_BLOCKS, DIRTS);
    return { table, skipped: [...skipped] };
}

/**
 * What an item becomes: the possible next typeIds ([] = it vanishes), or undefined if it is
 * never touched. Explicit table first, then "any other block → grass", "anything else vanishes".
 * @param {string} id
 * @param {Map<string, string[]>} table
 * @param {(typeId: string) => boolean} isBlock whether there is a block with this id
 * @returns {string[] | undefined}
 */
export function targetsFor(id, table, isBlock) {
    if (isExempt(id)) return undefined;
    const t = table.get(id);
    if (t) return t;
    return (isBlock(id) && !NOT_BLOCKS.includes(id)) || isBlockItem(id) ? [GRASS] : [];
}

/**
 * Short signature of the set of downgradable items (and of TRACKING_VERSION), stored with every
 * chest's state. When it changes (addon update, or a game update that adds a tier) items
 * already in a chest that aren't tracked yet are protected once instead of pranked
 * (see prank_logic.js).
 * @param {Map<string, string[]>} table
 */
/**
 * Bumped when the way items are tracked changes (v0.3.3: fingerprints for renamed stacks;
 * v0.4: every item that isn't exempt is downgradable, by the default rules).
 */
export const TRACKING_VERSION = 3;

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
