// Unit tests for src/behavior_pack/scripts/downgrades.js (the downgrade scheme).
// Run: node --test tests/unit
import { test } from "node:test";
import assert from "node:assert/strict";
import {
    buildTable, allLadders, schemeSignature, targetsFor, isExempt, GRASS, LOGS, DIRTS, STONE_BLOCKS, WOOD_BLOCKS,
    EMPTY_BUCKETS,
} from "../../src/behavior_pack/scripts/downgrades.js";

const mc = (n) => `minecraft:${n}`;
const bare = (id) => id.replace("minecraft:", "");
const all = buildTable(() => true);
const T = all.table;
/** The single next item of a ladder step. */
const next = (n) => {
    const t = T.get(mc(n));
    if (!t) return undefined;
    assert.equal(t.length, 1, `${n} has ${t.length} choices`);
    return bare(t[0]);
};
/** Follows a ladder from `n` while each step has a single next item. */
function chain(n, table = T) {
    const out = [n];
    let id = mc(n);
    while (table.has(id) && table.get(id).length === 1) {
        id = table.get(id)[0];
        out.push(bare(id));
        assert.ok(out.length < 12, `chain from ${n} does not end: ${out.join(" → ")}`);
    }
    return out;
}
// a fake "is there a block with this id" for the default rules
const BLOCKS = new Set([...STONE_BLOCKS, ...WOOD_BLOCKS, ...LOGS, ...DIRTS, "grass_block", "chest", "glass", "wheat",
    "netherite_block", "diamond_block", "gold_block", "iron_block", "copper_block", "brick_block", "lapis_block",
    "raw_copper_block", "lapis_ore", "deepslate_lapis_ore", "coal_ore", "red_shulker_box"].map(mc));
const isBlock = (id) => BLOCKS.has(id) || id === "mod:block";
const resolve = (n) => targetsFor(n.includes(":") ? n : mc(n), T, isBlock);

test("resource ladders (by rarity)", () => {
    assert.deepEqual(chain("diamond"), ["diamond", "gold_ingot", "iron_ingot", "copper_ingot", "brick"]);
    assert.deepEqual(chain("ancient_debris"), ["ancient_debris", "diamond_ore", "gold_ore", "iron_ore", "copper_ore", "coal_ore", "stone"]);
    assert.deepEqual(chain("deepslate_diamond_ore"),
        ["deepslate_diamond_ore", "deepslate_gold_ore", "deepslate_iron_ore", "deepslate_copper_ore", "deepslate_coal_ore", "deepslate"]);
    assert.deepEqual(chain("nether_gold_ore"), ["nether_gold_ore", "quartz_ore", "netherrack"]);
    // raw copper is the bottom: clay would sell to stone masons (10 clay balls = 1 emerald)
    assert.deepEqual(chain("raw_gold"), ["raw_gold", "raw_iron", "raw_copper"]);
    assert.deepEqual(chain("raw_gold_block"), ["raw_gold_block", "raw_iron_block", "raw_copper_block"]);
    assert.deepEqual(chain("diamond_block"), ["diamond_block", "gold_block", "iron_block", "copper_block", "brick_block"]);
    assert.deepEqual(chain("gold_nugget"), ["gold_nugget", "iron_nugget", "copper_nugget"]);
    assert.equal(next("emerald"), "lapis_lazuli");
    assert.equal(next("emerald_ore"), "lapis_ore");
    assert.equal(next("deepslate_emerald_ore"), "deepslate_lapis_ore");
    assert.equal(next("emerald_block"), "lapis_block");
    assert.deepEqual(chain("enchanted_golden_apple"), ["enchanted_golden_apple", "golden_apple", "apple"]);
    assert.equal(next("golden_carrot"), "carrot");
    assert.equal(next("glistering_melon_slice"), "melon_slice");
});

test("netherite → diamond or gold, the equivalent item, at random", () => {
    const two = (n, a, b) => assert.deepEqual(T.get(mc(n)).map(bare).sort(), [a, b].sort(), n);
    two("netherite_ingot", "diamond", "gold_ingot");
    two("netherite_scrap", "diamond", "gold_ingot");
    two("netherite_block", "diamond_block", "gold_block");
    two("netherite_horse_armor", "diamond_horse_armor", "golden_horse_armor");
    two("netherite_nautilus_armor", "diamond_nautilus_armor", "golden_nautilus_armor");
    for (const k of ["sword", "pickaxe", "axe", "shovel", "hoe", "spear", "helmet", "chestplate", "leggings", "boots"]) {
        two(`netherite_${k}`, `diamond_${k}`, `golden_${k}`);
    }
    assert.equal(next("ancient_debris"), "diamond_ore", "the ore keeps its ladder");
});

test("gear ladders (by quality), junk of the same kind at the bottom", () => {
    for (const k of ["sword", "pickaxe", "axe", "shovel", "hoe", "spear"]) {
        assert.deepEqual(chain(`diamond_${k}`), [`diamond_${k}`, `iron_${k}`, `copper_${k}`, `stone_${k}`, `wooden_${k}`, "stick"]);
    }
    // gilding peels off; a wooden sword/spear would hit as hard and last longer → stick
    for (const k of ["pickaxe", "axe", "shovel", "hoe"]) assert.equal(next(`golden_${k}`), `wooden_${k}`, k);
    for (const k of ["sword", "spear"]) assert.equal(next(`golden_${k}`), "stick", k);
    for (const k of ["chestplate", "leggings", "boots"]) {
        assert.deepEqual(chain(`diamond_${k}`), [`diamond_${k}`, `iron_${k}`, `chainmail_${k}`, `copper_${k}`, `leather_${k}`, "leather"]);
    }
    // iron and chainmail helmets are identical → the iron helmet skips chainmail
    assert.deepEqual(chain("diamond_helmet"), ["diamond_helmet", "iron_helmet", "copper_helmet", "leather_helmet", "leather"]);
    assert.equal(next("chainmail_helmet"), "copper_helmet");
    for (const k of ["helmet", "chestplate", "leggings", "boots"]) assert.equal(next(`golden_${k}`), `leather_${k}`, k);
    assert.deepEqual(chain("diamond_horse_armor"),
        ["diamond_horse_armor", "golden_horse_armor", "iron_horse_armor", "copper_horse_armor", "leather_horse_armor", "leather"]);
});

test("buckets without a creature → stick; with a creature → untouched", () => {
    for (const n of EMPTY_BUCKETS) assert.deepEqual(resolve(n), [mc("stick")], n);
    for (const n of ["cod_bucket", "salmon_bucket", "tropical_fish_bucket", "pufferfish_bucket", "axolotl_bucket", "tadpole_bucket"]) {
        assert.equal(resolve(n), undefined, n);
    }
    assert.equal(resolve("mod:frog_bucket"), undefined, "a mod's creature bucket too");
});

test("stone blocks → a random log; wood blocks → a random dirt; then grass", () => {
    for (const n of STONE_BLOCKS) assert.deepEqual(resolve(n), LOGS.map(mc), n);
    for (const n of WOOD_BLOCKS) assert.deepEqual(resolve(n), DIRTS.map(mc), n);
    for (const n of DIRTS) assert.deepEqual(resolve(n), [GRASS], n);
    assert.equal(resolve("grass_block"), undefined, "grass is the end");
});

test("the woods and stones that came after 1.26.13 follow the rules; a game without them keeps its scheme", () => {
    const came = ["poplar_log", "poplar_wood", "stripped_poplar_log", "stripped_poplar_wood", "poplar_planks",
        "polished_calcite", "polished_calcite_bricks", "calcite_pillar", "chiseled_soulshale", "cinnabar", "polished_cinnabar", "cinnabar_bricks",
        "chiseled_cinnabar", "sulfur", "potent_sulfur", "polished_sulfur", "sulfur_bricks", "chiseled_sulfur"];
    for (const n of came) assert.deepEqual(resolve(n), (n.includes("poplar") ? DIRTS : LOGS).map(mc), n);
    const older = buildTable((id) => !came.includes(bare(id)));
    assert.deepEqual(older.skipped.map(bare).sort(), [...came].sort(), "these are all that's new");
    assert.deepEqual(older.table.get(mc("stone")), LOGS.filter((l) => l !== "poplar_log").map(mc));
    assert.equal(schemeSignature(older.table), "qn1n3f", "the signature 0.5.2 has with the same game: its chests go on as they are");
});

test("any other block → grass block (mods too); anything else vanishes", () => {
    for (const n of ["chest", "glass", "brick_block", "lapis_block", "raw_copper_block", "lapis_ore", "mod:block",
        "oak_sign", "banner", "repeater", "comparator"]) {
        assert.deepEqual(resolve(n), [GRASS], n);
    }
    for (const n of ["bread", "elytra", "totem_of_undying", "trident", "mace", "bow", "enchanted_book", "potion", "coal",
        "redstone", "stick", "brick", "leather", "apple", "copper_nugget", "raw_copper", "lapis_lazuli", "wheat", "mod:gadget"]) {
        assert.deepEqual(resolve(n), [], n);
    }
});

test("never touched: spawn eggs, shulker boxes, creature buckets, grass, the prank chest", () => {
    for (const id of ["minecraft:pig_spawn_egg", "minecraft:spawn_egg", "minecraft:shulker_box", "minecraft:red_shulker_box",
        "minecraft:undyed_shulker_box", "minecraft:axolotl_bucket", GRASS, "prankchest:prank_chest"]) {
        assert.equal(isExempt(id), true, id);
        assert.equal(targetsFor(id, T, isBlock), undefined, id);
    }
});

test("nothing turns into gold from something cheaper", () => {
    const goldTargets = [];
    for (const [f, to] of T) for (const t of to) if (/gold/.test(t)) goldTargets.push(`${bare(f)}→${bare(t)}`);
    for (const g of goldTargets) {
        assert.ok(/^netherite_/.test(g) || [
            "deepslate_diamond_ore→deepslate_gold_ore", "diamond_block→gold_block", "diamond_ore→gold_ore",
            "diamond→gold_ingot", "diamond_horse_armor→golden_horse_armor", // golden horse armor really is better than iron
            "enchanted_golden_apple→golden_apple",
        ].includes(g), g);
    }
});

test("every chain ends (vanishes or reaches something untouched) within a few placements", () => {
    const seen = new Map();
    const depth = (id, d = 0) => {
        assert.ok(d < 15, `chain through ${id} does not end`);
        if (seen.has(id)) return seen.get(id);
        const t = targetsFor(id, T, isBlock);
        const r = !t || !t.length ? 0 : 1 + Math.max(...t.map((x) => depth(x, d + 1)));
        seen.set(id, r);
        return r;
    };
    for (const id of T.keys()) {
        assert.ok(!T.get(id).includes(id), `${id} maps to itself`);
        depth(id);
    }
    assert.equal(depth(mc("ancient_debris")), 9); // → diamond ore … coal ore → stone → log → dirt → grass
});

test("every ladder item is used and nothing is skipped when everything exists", () => {
    assert.deepEqual(all.skipped, []);
    for (const ladder of allLadders()) {
        for (let i = 0; i + 1 < ladder.length; i++) assert.ok(T.has(ladder[i]), ladder[i]);
    }
});

test("no step makes an item worth more in villager trades (emerald converter)", () => {
    // Every step into an item Bedrock villagers buy must come from something worth more.
    const bought = new Set(["clay_ball", "stone", "stick", "leather", "coal", "iron_ingot", "gold_ingot", "diamond",
        "emerald", "carrot", "quartz", "string", "flint", "paper", "wheat", "potato"].map(mc));
    const allowed = new Set([
        "diamond→gold_ingot", "gold_ingot→iron_ingot", "netherite_ingot→diamond", "netherite_scrap→diamond", // falling value
        "netherite_ingot→gold_ingot", "netherite_scrap→gold_ingot",
        "coal_ore→stone",            // a coal ore block is worth more coal than one stone
        "golden_carrot→carrot",      // 8 gold nuggets + a carrot → a carrot
        ...EMPTY_BUCKETS.map((b) => `${b}→stick`), // a bucket costs 3 iron
    ].map((x) => x.split("→").map(mc).join("→")));
    for (const [from, tos] of T) {
        for (const to of tos) {
            if (!bought.has(to)) continue;
            const tool = /_(sword|pickaxe|axe|shovel|hoe|spear)$/.test(from) && to === mc("stick"); // a tool costs more than its stick
            const armor = /(_helmet|_chestplate|_leggings|_boots|_horse_armor)$/.test(from) && to === mc("leather");
            assert.ok(tool || armor || allowed.has(`${from}→${to}`), `${from} → ${to}`);
        }
    }
});

test("scheme signature depends only on the set of downgradable items", () => {
    const a = new Map([[mc("a"), [mc("b")]], [mc("c"), [mc("d")]]]);
    const b = new Map([[mc("c"), [mc("x")]], [mc("a"), [mc("y")]]]);
    const c = new Map([[mc("a"), [mc("b")]]]);
    assert.equal(schemeSignature(a), schemeSignature(b));
    assert.notEqual(schemeSignature(a), schemeSignature(c));
    assert.equal(typeof schemeSignature(T), "string");
    const noCopperNugget = buildTable((id) => id !== mc("copper_nugget")).table;
    assert.notEqual(schemeSignature(noCopperNugget), schemeSignature(T), "a game update that adds a tier changes it");
});

test("missing items are skipped (game version without copper gear, spears, netherite horse armor, pale oak)", () => {
    const missing = (id) => /copper_(sword|pickaxe|axe|shovel|hoe|spear|helmet|chestplate|leggings|boots|horse_armor|nugget)$/.test(id)
        || id.endsWith("_spear") || id === mc("netherite_horse_armor") || id.includes("pale_oak");
    const { table, skipped } = buildTable((id) => !missing(id));
    const get = (n) => table.get(mc(n))?.map(bare);
    assert.deepEqual(get("iron_sword"), ["stone_sword"]);
    assert.deepEqual(get("iron_helmet"), ["leather_helmet"]);
    assert.deepEqual(get("chainmail_helmet"), ["leather_helmet"]);
    assert.deepEqual(get("iron_chestplate"), ["chainmail_chestplate"]);
    assert.deepEqual(get("chainmail_chestplate"), ["leather_chestplate"]);
    assert.deepEqual(get("golden_sword"), ["stick"]);
    assert.deepEqual(get("iron_horse_armor"), ["leather_horse_armor"]);
    assert.deepEqual(get("diamond_horse_armor"), ["golden_horse_armor"]);
    assert.deepEqual(get("gold_nugget"), ["iron_nugget"]);
    assert.equal(table.has(mc("iron_nugget")), false);
    assert.equal(table.has(mc("golden_spear")), false);
    assert.deepEqual(get("copper_ingot"), ["brick"]);
    assert.ok(!get("stone").includes("pale_oak_log"), "logs that don't exist aren't picked");
    assert.ok(skipped.includes(mc("copper_sword")) && skipped.includes(mc("wooden_spear")), skipped.join(","));
    for (const id of table.keys()) assert.equal(missing(id), false, id);
    for (const tos of table.values()) for (const id of tos) assert.equal(missing(id), false, id);
});
