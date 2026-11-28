// Unit tests for src/behavior_pack/scripts/downgrades.js (the downgrade scheme).
// Run: node --test tests/unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildTable, allLadders, schemeSignature } from "../../src/behavior_pack/scripts/downgrades.js";

const mc = (n) => `minecraft:${n}`;
const all = buildTable(() => true);
const T = all.table;
const next = (n) => T.get(mc(n))?.replace("minecraft:", "");

/** Follows a chain from `n` to its end. */
function chain(n, table = T) {
    const out = [n];
    let id = mc(n);
    while (table.has(id)) {
        id = table.get(id);
        out.push(id.replace("minecraft:", ""));
        assert.ok(out.length < 12, `chain from ${n} does not end: ${out.join(" → ")}`);
    }
    return out;
}

test("resource ladders (by rarity)", () => {
    assert.deepEqual(chain("netherite_ingot"), ["netherite_ingot", "diamond", "gold_ingot", "iron_ingot", "copper_ingot", "brick"]);
    assert.equal(next("netherite_scrap"), "diamond");
    assert.deepEqual(chain("ancient_debris"), ["ancient_debris", "diamond_ore", "gold_ore", "iron_ore", "copper_ore", "coal_ore", "stone"]);
    assert.deepEqual(chain("deepslate_diamond_ore"),
        ["deepslate_diamond_ore", "deepslate_gold_ore", "deepslate_iron_ore", "deepslate_copper_ore", "deepslate_coal_ore", "deepslate"]);
    assert.deepEqual(chain("nether_gold_ore"), ["nether_gold_ore", "quartz_ore", "netherrack"]);
    // raw copper is the bottom: clay would sell to stone masons (10 clay balls = 1 emerald)
    assert.deepEqual(chain("raw_gold"), ["raw_gold", "raw_iron", "raw_copper"]);
    assert.deepEqual(chain("raw_gold_block"), ["raw_gold_block", "raw_iron_block", "raw_copper_block"]);
    assert.deepEqual(chain("netherite_block"), ["netherite_block", "diamond_block", "gold_block", "iron_block", "copper_block", "brick_block"]);
    assert.deepEqual(chain("gold_nugget"), ["gold_nugget", "iron_nugget", "copper_nugget"]);
    assert.equal(next("emerald"), "lapis_lazuli");
    assert.equal(next("emerald_ore"), "lapis_ore");
    assert.equal(next("deepslate_emerald_ore"), "deepslate_lapis_ore");
    assert.equal(next("emerald_block"), "lapis_block");
    assert.deepEqual(chain("enchanted_golden_apple"), ["enchanted_golden_apple", "golden_apple", "apple"]);
    assert.equal(next("golden_carrot"), "carrot");
    assert.equal(next("glistering_melon_slice"), "melon_slice");
});

test("gear ladders (by quality), junk of the same kind at the bottom", () => {
    for (const k of ["sword", "pickaxe", "axe", "shovel", "hoe", "spear"]) {
        assert.deepEqual(chain(`netherite_${k}`),
            [`netherite_${k}`, `diamond_${k}`, `iron_${k}`, `copper_${k}`, `stone_${k}`, `wooden_${k}`, "stick"]);
    }
    // gilding peels off; a wooden sword/spear would hit as hard and last longer → stick
    for (const k of ["pickaxe", "axe", "shovel", "hoe"]) assert.equal(next(`golden_${k}`), `wooden_${k}`, k);
    for (const k of ["sword", "spear"]) assert.equal(next(`golden_${k}`), "stick", k);
    for (const k of ["chestplate", "leggings", "boots"]) {
        assert.deepEqual(chain(`netherite_${k}`),
            [`netherite_${k}`, `diamond_${k}`, `iron_${k}`, `chainmail_${k}`, `copper_${k}`, `leather_${k}`, "leather"]);
    }
    // iron and chainmail helmets are identical → the iron helmet skips chainmail
    assert.deepEqual(chain("netherite_helmet"),
        ["netherite_helmet", "diamond_helmet", "iron_helmet", "copper_helmet", "leather_helmet", "leather"]);
    assert.equal(next("chainmail_helmet"), "copper_helmet");
    for (const k of ["helmet", "chestplate", "leggings", "boots"]) assert.equal(next(`golden_${k}`), `leather_${k}`, k);
    assert.deepEqual(chain("netherite_horse_armor"),
        ["netherite_horse_armor", "diamond_horse_armor", "golden_horse_armor", "iron_horse_armor",
            "copper_horse_armor", "leather_horse_armor", "leather"]);
});

test("nothing turns into gold from something cheaper", () => {
    const goldTargets = [...T].filter(([, to]) => /gold/.test(to)).map(([f, to]) => `${f}→${to}`).sort();
    assert.deepEqual(goldTargets, [
        "minecraft:deepslate_diamond_ore→minecraft:deepslate_gold_ore",
        "minecraft:diamond_block→minecraft:gold_block",
        "minecraft:diamond_horse_armor→minecraft:golden_horse_armor",   // golden horse armor really is better than iron
        "minecraft:diamond_ore→minecraft:gold_ore",
        "minecraft:diamond→minecraft:gold_ingot",
        "minecraft:enchanted_golden_apple→minecraft:golden_apple",
    ].sort());
});

test("no dirt, no cycles, every key maps to a different item", () => {
    for (const [from, to] of T) {
        assert.notEqual(to, mc("dirt"), from);
        assert.notEqual(from, to);
        chain(from.replace("minecraft:", "")); // asserts termination
    }
});

test("items left alone", () => {
    for (const n of ["coal", "redstone", "quartz", "amethyst_shard", "lapis_lazuli", "elytra", "totem_of_undying",
        "trident", "mace", "bow", "crossbow", "shield", "enchanted_book", "bread", "dirt", "stick", "brick", "leather",
        "stone", "copper_nugget", "apple", "clay_ball", "clay", "raw_copper", "raw_copper_block"]) {
        assert.equal(T.has(mc(n)), false, n);
    }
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
        "coal_ore→stone",            // a coal ore block is worth more coal than one stone
        "golden_carrot→carrot",      // 8 gold nuggets + a carrot → a carrot
    ].map((x) => x.split("→").map(mc).join("→")));
    for (const [from, to] of T) {
        if (!bought.has(to)) continue;
        const tool = /_(sword|pickaxe|axe|shovel|hoe|spear)$/.test(from) && to === mc("stick");    // a tool costs more than its stick
        const armor = /(_helmet|_chestplate|_leggings|_boots|_horse_armor)$/.test(from) && to === mc("leather");
        assert.ok(tool || armor || allowed.has(`${from}→${to}`), `${from} → ${to}`);
    }
});

test("scheme signature depends only on the set of downgradable items", () => {
    const a = new Map([[mc("a"), mc("b")], [mc("c"), mc("d")]]);
    const b = new Map([[mc("c"), mc("x")], [mc("a"), mc("y")]]);
    const c = new Map([[mc("a"), mc("b")]]);
    assert.equal(schemeSignature(a), schemeSignature(b));
    assert.notEqual(schemeSignature(a), schemeSignature(c));
    assert.equal(typeof schemeSignature(T), "string");
    const noCopperNugget = buildTable((id) => id !== mc("copper_nugget")).table;
    assert.notEqual(schemeSignature(noCopperNugget), schemeSignature(T), "a game update that adds a tier changes it");
});

test("missing items are skipped (game version without copper gear, spears, netherite horse armor)", () => {
    const missing = (id) => /copper_(sword|pickaxe|axe|shovel|hoe|spear|helmet|chestplate|leggings|boots|horse_armor|nugget)$/.test(id)
        || id.endsWith("_spear") || id === mc("netherite_horse_armor");
    const { table, skipped } = buildTable((id) => !missing(id));
    const get = (n) => table.get(mc(n))?.replace("minecraft:", "");
    assert.equal(get("iron_sword"), "stone_sword");
    assert.equal(get("iron_helmet"), "leather_helmet");
    assert.equal(get("chainmail_helmet"), "leather_helmet");
    assert.equal(get("iron_chestplate"), "chainmail_chestplate");
    assert.equal(get("chainmail_chestplate"), "leather_chestplate");
    assert.equal(get("golden_sword"), "stick");
    assert.equal(get("iron_horse_armor"), "leather_horse_armor");
    assert.equal(get("diamond_horse_armor"), "golden_horse_armor");
    assert.equal(get("gold_nugget"), "iron_nugget");
    assert.equal(table.has(mc("iron_nugget")), false);
    assert.equal(table.has(mc("golden_spear")), false);
    assert.equal(get("copper_ingot"), "brick");
    assert.ok(skipped.includes(mc("copper_sword")) && skipped.includes(mc("wooden_spear")), skipped.join(","));
    for (const id of table.keys()) assert.equal(missing(id), false, id);
    for (const id of table.values()) assert.equal(missing(id), false, id);
});
