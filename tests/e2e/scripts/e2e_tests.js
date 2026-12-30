// End-to-end tests for Prank Chest, run inside a headless Bedrock Dedicated Server.
// Triggered from the console:  scriptevent prankchest_test:run
//                              scriptevent prankchest_test:persist_a   (then restart)
//                              scriptevent prankchest_test:persist_b
// Every result is printed as one line:  PRANK_E2E {...json...}
import { world, World, system, ItemStack, ItemTypes, GameMode, Direction, BlockPermutation, EnchantmentType, CommandPermissionLevel, PlayerPermissionLevel, Player } from "@minecraft/server";
import { ActionFormData as RealActionFormData, ModalFormData as RealModalFormData, MessageFormData as RealMessageFormData } from "@minecraft/server-ui";
import * as gt from "@minecraft/server-gametest";
import { __internals as PC, stats, VERSION } from "./main.js";
import { useFormClasses } from "./book.js";
import { REGISTERED as COMMAND_DEFS } from "./commands.js";
import { durationText } from "./settings.js";
import { kindTests } from "./kinds_tests.js";
import { habitTests } from "./habits_tests.js";

const PRANK = PC.PRANK_ITEM;
const CHEST = "minecraft:chest";
const FLOOR_Y = -61; // stone floor we lay down; things are placed at y = -60
const Y = FLOOR_Y + 1;
const TEST_DELAY = 100; // ticks; poll interval is 20

const out = (obj) => console.warn("PRANK_E2E " + JSON.stringify(obj));
const sleep = (t) => new Promise((r) => system.runTimeout(r, Math.max(1, t)));

let dim;
const results = [];
let currentTest = "?";

function check(name, cond, detail) {
    const r = { test: currentTest, check: name, pass: !!cond, detail };
    results.push(r);
    out(r);
    return !!cond;
}

function info(name, detail) {
    out({ test: currentTest, info: name, detail });
}

async function waitFor(fn, timeout, step = 2) {
    for (let t = 0; t <= timeout; t += step) {
        try {
            const v = fn();
            if (v) return v;
        } catch { /* keep waiting */ }
        await sleep(step);
    }
    return undefined;
}

function cmd(c) {
    try {
        return dim.runCommand(c);
    } catch (e) {
        info("command failed", `${c}: ${e}`);
        return undefined;
    }
}

const block = (x, y, z) => dim.getBlock({ x, y, z });
const container = (x, y, z) => block(x, y, z)?.getComponent("minecraft:inventory")?.container;
const key = (x, y, z) => PC.makeKey(dim.id, x, y, z);
const facing = (x, y, z) => block(x, y, z)?.permutation.getState("minecraft:cardinal_direction");

function slotInfo(c, s) {
    const it = c?.getItem(s);
    if (!it) return null;
    const r = { id: it.typeId, n: it.amount };
    if (it.nameTag) r.name = it.nameTag;
    try {
        const d = it.getComponent("minecraft:durability");
        if (d) r.dmg = d.damage, r.max = d.maxDurability;
    } catch { /* */ }
    try {
        const en = it.getComponent("minecraft:enchantable");
        if (en) r.ench = en.getEnchantments().map((e) => `${e.type.id}:${e.level}`);
    } catch { /* */ }
    return r;
}

function itemsNear(x, y, z, r = 2.5) {
    const list = dim.getEntities({ type: "minecraft:item", location: { x: x + 0.5, y: y + 0.5, z: z + 0.5 }, maxDistance: r });
    const counts = {};
    for (const e of list) {
        const s = e.getComponent("minecraft:item")?.itemStack;
        if (s) counts[s.typeId] = (counts[s.typeId] ?? 0) + s.amount;
    }
    return { entities: list, counts };
}

/** What has come out of a chest: it lies there, one thing in 650 further than 1.6 blocks away, or the player has it. `had`: what they had before. */
function dropped(x, z, sim, had) {
    const near = itemsNear(x, Y, z, 3).counts;
    return Object.fromEntries(Object.entries(had).map(([id, n]) => [id, (near[id] ?? 0) + invCount(sim, id) - n]));
}

function clearItemsNear(x, y, z, r = 4) {
    for (const e of dim.getEntities({ type: "minecraft:item", location: { x: x + 0.5, y: y + 0.5, z: z + 0.5 }, maxDistance: r })) {
        try { e.remove(); } catch { /* */ }
    }
}

const sims = [];
function spawnSim(name, x, z, yaw, mode = GameMode.Survival) {
    const sim = gt.spawnSimulatedPlayer({ x: x + 0.5, y: Y, z: z + 0.5, dimension: dim }, name, mode);
    sim.teleport({ x: x + 0.5, y: Y, z: z + 0.5 }, { dimension: dim, rotation: { x: 0, y: yaw } });
    sims.push(sim);
    return sim;
}

/** Simulated player puts the item in `slot` onto the top face of floor block (x, FLOOR_Y, z). */
async function useOnFloor(sim, slot, x, z) {
    sim.lookAtBlock({ x, y: FLOOR_Y, z });
    await sleep(2);
    const ok = sim.useItemInSlotOnBlock(slot, { x, y: FLOOR_Y, z }, Direction.Up, { x: 0.5, y: 1, z: 0.5 });
    await sleep(3);
    try { sim.stopInteracting(); } catch { /* */ }
    await sleep(6);
    return ok;
}

/** Nobody left standing about: some tests leave their players, and a chest that shuffles waits until nobody looks. */
const dropSims = () => { for (const s of [...sims]) { try { dropSim(s.name); } catch { sims.splice(sims.indexOf(s), 1); } } };

function placePrankByScript(x, z, dir = "north") {
    // Used only to build fixtures quickly; the real placement path is tested separately.
    block(x, Y, z).setPermutation(BlockPermutation.resolve(CHEST, { "minecraft:cardinal_direction": dir }));
    return PC.registry.has(key(x, Y, z));
}

async function placePrank(name, x, z) {
    // player stands 2 blocks north of the target, looking south
    const sim = spawnSim(name, x, z - 2, 0);
    sim.setItem(new ItemStack(PRANK, 8), 0, true);
    await useOnFloor(sim, 0, x, z);
    const ok = await waitFor(() => block(x, Y, z)?.typeId === CHEST && PC.registry.has(key(x, Y, z)), 20);
    return { sim, ok: !!ok };
}

// ── Tests ──────────────────────────────────────────────────────────────────────
const TESTS = [];
/** opts.nocheats: also run on a cheats-off server (run.sh --nocheats sends `#nocheats` alone); opts.smoke: needs no player, also run by smoke(). */
const test = (name, fn, opts = {}) => TESTS.push({ name, fn, ...opts });

test("startup", async () => {
    check("addon initialised", PC.isReady());
    const t = PC.downgrades();
    check("downgrade table populated", t.size >= 100, `${t.size} entries`);
    // an older game lacks what came after 1.26.13: all of a family or nothing. The last row came last, with 1.26.70.
    const missing = PC.downgradeSkipped(), LATER = [[/poplar/, 5], [/cinnabar/, 4], [/sulfur/, 5], [/calcite|soulshale/, 4]];
    const lacks = LATER.map(([re]) => missing.filter((id) => re.test(id)).length);
    check("every item of the scheme exists in this game version", missing.length === lacks.reduce((a, b) => a + b) && lacks.every((n, i) => !n || n === LATER[i][1]) &&
        (lacks[3] > 0 || !missing.length), missing);
    const expect = {
        diamond: "gold_ingot", gold_ingot: "iron_ingot", copper_ingot: "brick", diamond_ore: "gold_ore",
        golden_sword: "stick", golden_pickaxe: "wooden_pickaxe", golden_helmet: "leather_helmet",
        iron_chestplate: "chainmail_chestplate", iron_helmet: "copper_helmet", chainmail_helmet: "copper_helmet",
        copper_spear: "stone_spear", wooden_pickaxe: "stick", diamond_horse_armor: "golden_horse_armor",
        enchanted_golden_apple: "golden_apple", emerald: "lapis_lazuli",
    };
    const one = (f) => { const x = t.get("minecraft:" + f); return x?.length === 1 ? x[0] : x; };
    const wrong = Object.entries(expect).filter(([f, to]) => one(f) !== "minecraft:" + to)
        .map(([f, to]) => `${f}: ${one(f)} (want ${to})`);
    check("chains as designed", wrong.length === 0, wrong);
    check("netherite → diamond or gold", JSON.stringify(t.get("minecraft:netherite_sword")) === JSON.stringify(["minecraft:diamond_sword", "minecraft:golden_sword"]) &&
        JSON.stringify(t.get("minecraft:netherite_nautilus_armor")) === JSON.stringify(["minecraft:diamond_nautilus_armor", "minecraft:golden_nautilus_armor"]),
        { sword: t.get("minecraft:netherite_sword"), nautilus: t.get("minecraft:netherite_nautilus_armor") });
    // v0.4 rules for everything else, resolved with the real block registry
    const tg = (id) => PC.targets("minecraft:" + id);
    const rules = {
        water_bucket: ["minecraft:stick"], cod_bucket: undefined, pig_spawn_egg: undefined, red_shulker_box: undefined,
        grass_block: undefined, chest: ["minecraft:grass_block"], glass: ["minecraft:grass_block"], dirt: ["minecraft:grass_block"],
        bread: [], elytra: [], totem_of_undying: [], raw_copper: [], wheat: [], stick: [],
        oak_sign: ["minecraft:grass_block"], repeater: ["minecraft:grass_block"],
    };
    const badRules = Object.entries(rules).filter(([id, want]) => JSON.stringify(tg(id)) !== JSON.stringify(want))
        .map(([id, want]) => `${id}: ${JSON.stringify(tg(id))} (want ${JSON.stringify(want)})`);
    check("v0.4 rules (buckets, eggs, shulkers, blocks → grass, items vanish)", badRules.length === 0, badRules);
    check("stone → a log, oak log → a dirt", tg("stone")?.includes("minecraft:oak_log") && tg("oak_log")?.includes("minecraft:coarse_dirt"),
        { stone: tg("stone"), oak_log: tg("oak_log") });
    // a tree or a stone that a game update brings has to go into the lists in downgrades.js, or it becomes grass
    const becomesGrass = (re) => ItemTypes.getAll().map((it) => it.id.replace("minecraft:", "")).filter((n) => re.test(n) && tg(n)?.[0] === "minecraft:grass_block");
    const trees = becomesGrass(/^(?!mushroom|melon|pumpkin)[a-z_]+_(log|wood|planks|stem|hyphae)$/);
    check("logs, wood and planks of every tree in this game become some dirt", trees.length === 0, trees);
    // (known not to be one: metal, quartz, nether bricks, resin, mud, ice, snow …; and the infested ones)
    const known = /^infested_|copper|quartz|nether_bricks|resin|bookshelf|^(mud|prismarine|snow|packed_ice)_bricks$|^purpur_pillar$|^chiseled_packed_ice$/;
    const worked = becomesGrass(/^(polished|chiseled|cracked|cobbled|cut|smooth|mossy)_|_(bricks|tiles|pillar)$/).filter((n) => !/_(slab|stairs|wall|button|pressure_plate)$/.test(n) && !known.test(n));
    check("no new kind of stone among the worked blocks that become grass (is it one? → STONE_BLOCKS, with its raw block; if not → `known`)", worked.length === 0, worked);
    check("block detection", PC.isBlock("minecraft:stone") && !PC.isBlock("minecraft:bread"));
    check("scheme signature set", typeof PC.scheme() === "string" && PC.scheme().length > 0, PC.scheme());
    // the downgraded stack must fit: target stack size >= source stack size
    const tooSmall = [];
    for (const [from, tos] of t) {
        for (const to of tos) {
            const a = new ItemStack(from, 1).maxAmount, b = new ItemStack(to, 1).maxAmount;
            if (b < a) tooSmall.push(`${from}(${a})→${to}(${b})`);
        }
    }
    check("every target stacks at least as high as its source", tooSmall.length === 0, tooSmall);
    // what the default rules do to every item of this game version
    const counts = { exempt: 0, table: 0, grass: 0, vanish: 0 };
    const exempt = [];
    for (const it of ItemTypes.getAll()) {
        const r = PC.targets(it.id);
        if (r === undefined) { counts.exempt++; exempt.push(it.id.replace("minecraft:", "")); }
        else if (t.has(it.id)) counts.table++;
        else if (r.length) counts.grass++;
        else counts.vanish++;
    }
    info("all items by rule", { ...counts, exempt: exempt.join(" ") });
    check("most items are covered by a rule", counts.exempt < counts.grass && counts.vanish > 0, counts);
    info("dimension id", dim.id);
});

test("place via item (block_placer)", async () => {
    const before = { ...stats };
    const x = 4, z = 4;
    const sim = spawnSim("pc_place", x, z - 2, 0);
    sim.setItem(new ItemStack(PRANK, 5), 0, true);
    const used = await useOnFloor(sim, 0, x, z);
    info("useItemInSlotOnBlock returned", used);
    const placed = await waitFor(() => block(x, Y, z)?.typeId === CHEST, 20);
    check("a vanilla minecraft:chest was placed", placed, block(x, Y, z)?.typeId);
    check("chest is registered as prank chest", PC.registry.has(key(x, Y, z)));
    check("chest faces the player (north)", facing(x, Y, z) === "north", facing(x, Y, z));
    const left = sim.getComponent("minecraft:inventory").container.getItem(0)?.amount;
    check("one item consumed in survival", left === 4, `left=${left}`);
    info("event counters delta", {
        interact: stats.interact - before.interact,
        placed: stats.placed - before.placed,
    });
    check("container has 27 slots", container(x, Y, z)?.size === 27, container(x, Y, z)?.size);
});

test("normal chest is not a prank chest", async () => {
    const x = 8, z = 4;
    const sim = spawnSim("pc_normal", x, z - 2, 0);
    sim.setItem(new ItemStack(CHEST, 2), 0, true);
    await useOnFloor(sim, 0, x, z);
    await waitFor(() => block(x, Y, z)?.typeId === CHEST, 20);
    check("vanilla chest placed", block(x, Y, z)?.typeId === CHEST);
    check("vanilla chest NOT registered", !PC.registry.has(key(x, Y, z)));
    container(x, Y, z).setItem(0, new ItemStack("minecraft:diamond_ore", 3));
    await sleep(TEST_DELAY + 45);
    check("items in a normal chest are untouched", slotInfo(container(x, Y, z), 0)?.id === "minecraft:diamond_ore");
    sim.setItem(new ItemStack("minecraft:diamond_axe", 1), 1, true);
    clearItemsNear(x, Y, z);
    sim.breakBlock({ x, y: Y, z }, Direction.North);
    await waitFor(() => block(x, Y, z)?.typeId === "minecraft:air", 200);
    await sleep(6);
    const { counts } = itemsNear(x, Y, z);
    check("normal chest drops minecraft:chest", counts[CHEST] === 1, counts);
    check("normal chest does not drop prank item", !counts[PRANK], counts);
    clearItemsNear(x, Y, z);
});

// Script API 2.x has no beforeEvents.itemUseOn: the marker comes from playerInteractWithBlock
// only, and "held exactly one a moment ago, slot empty now" is the safety net.
test("place the last prank chest of a stack", async () => {
    const z = 10;
    const b1 = { ...stats };
    const s1 = spawnSim("pc_last1", 56, z - 2, 0);
    s1.setItem(new ItemStack(PRANK, 1), 0, true);
    await useOnFloor(s1, 0, 56, z);
    await waitFor(() => block(56, Y, z)?.typeId === CHEST, 20);
    check("last item: placed and registered", PC.registry.has(key(56, Y, z)),
        { interact: stats.interact - b1.interact, byLastItem: stats.placedByLastItem - b1.placedByLastItem });
    check("last item: used up", !s1.getComponent("minecraft:inventory").container.getItem(0));
    PC.setMarkersEnabled(false);
    try {
        const b2 = { ...stats };
        const s2 = spawnSim("pc_last2", 60, z - 2, 0);
        s2.setItem(new ItemStack(PRANK, 1), 0, true);
        await useOnFloor(s2, 0, 60, z);
        await waitFor(() => block(60, Y, z)?.typeId === CHEST, 20);
        check("no marker: the safety net registers the last item", PC.registry.has(key(60, Y, z)) &&
            stats.placedByLastItem - b2.placedByLastItem === 1, { byLastItem: stats.placedByLastItem - b2.placedByLastItem });
        const s3 = spawnSim("pc_last3", 64, z - 2, 0);
        s3.setItem(new ItemStack(CHEST, 1), 0, true);
        await useOnFloor(s3, 0, 64, z);
        await waitFor(() => block(64, Y, z)?.typeId === CHEST, 20);
        check("no marker: a normal last chest stays normal", block(64, Y, z)?.typeId === CHEST && !PC.registry.has(key(64, Y, z)));
    } finally {
        PC.setMarkersEnabled(true);
    }
    for (const x of [56, 60, 64]) cmd(`setblock ${x} ${Y} ${z} air`);
    // the piston test later builds at x 56–64, z 8: don't leave players standing there
    for (const name of ["pc_last1", "pc_last2", "pc_last3"]) dropSim(name);
});

test("place without a marker from a stack, then a normal chest in the same spot", async () => {
    const x = 70, z = 10, k = key(x, Y, z);
    const before = { ...stats };
    const s = spawnSim("pc_held", x, z - 2, 0);
    s.setItem(new ItemStack(PRANK, 2), 0, true);
    PC.setMarkersEnabled(false);
    try {
        await useOnFloor(s, 0, x, z);
        await waitFor(() => block(x, Y, z)?.typeId === CHEST, 20);
    } finally {
        PC.setMarkersEnabled(true);
    }
    check("no marker: the P-Chest still in the hand tells what was placed", PC.registry.has(k) && stats.placedByHeldItem - before.placedByHeldItem === 1,
        { byHeldItem: stats.placedByHeldItem - before.placedByHeldItem });
    // The P-chest goes without an event (a script, /setblock) and a normal one is placed there before a look at the block
    // could notice: nothing of the old one may stay.
    s.setItem(new ItemStack(CHEST, 2), 1, true);
    await sleep(3);
    block(x, Y, z).setType("minecraft:air");
    const t = system.currentTick;
    s.useItemInSlotOnBlock(1, { x, y: FLOOR_Y, z }, Direction.Up, { x: 0.5, y: 1, z: 0.5 });
    const known = PC.registry.has(k);
    await waitFor(() => block(x, Y, z)?.typeId === CHEST, 20, 1);
    const ticks = system.currentTick - t;
    await sleep(2); // the event of the placement comes after the block
    check("a normal chest where a P-chest has just vanished is a normal chest", known && ticks <= 2 && block(x, Y, z)?.typeId === CHEST &&
        !PC.registry.has(k) && !chestProps().includes(savedKey(x, z)), { known, ticks, registered: PC.registry.has(k) });
    dropSim("pc_held");
    cmd(`setblock ${x} ${Y} ${z} air`);
});

/** Remove a simulated player by name and forget it. */
function dropSim(name) {
    const i = sims.findIndex((s) => { try { return s.name === name; } catch { return false; } });
    if (i < 0) return;
    const s = sims[i];
    sims.splice(i, 1);
    try {
        s.remove();
    } catch (e) {
        info("remove failed", `${name}: ${e}`);
        try { s.disconnect(); } catch { /* */ }
    }
}

test("downgrade rules", async () => {
    const x = 4, z = 4; // chest from the placement test
    const c = container(x, Y, z);
    if (!check("fixture chest exists", c)) return;
    const sword = new ItemStack("minecraft:netherite_sword", 1);
    sword.nameTag = "Excalibur";
    sword.getComponent("minecraft:enchantable").addEnchantment({ type: new EnchantmentType("sharpness"), level: 5 });
    sword.getComponent("minecraft:durability").damage = 1000; // of 2031
    c.setItem(0, new ItemStack("minecraft:diamond_ore", 5));
    c.setItem(1, sword);
    c.setItem(2, new ItemStack("minecraft:dirt", 10));
    c.setItem(3, new ItemStack("minecraft:iron_ingot", 3));
    c.setItem(4, new ItemStack("minecraft:bread", 7));
    c.setItem(5, new ItemStack("minecraft:gold_ingot", 2));
    c.setItem(6, new ItemStack("minecraft:golden_sword", 1));
    c.setItem(14, new ItemStack("minecraft:golden_pickaxe", 1)); // fresh: 32 uses
    c.setItem(15, new ItemStack("minecraft:iron_helmet", 1));
    c.setItem(7, new ItemStack("minecraft:copper_ingot", 4));
    c.setItem(8, new ItemStack("minecraft:iron_chestplate", 1));
    c.setItem(10, new ItemStack("minecraft:leather_horse_armor", 1));
    c.setItem(11, new ItemStack("minecraft:enchanted_golden_apple", 3));
    c.setItem(12, new ItemStack("minecraft:wooden_pickaxe", 1));
    c.setItem(13, new ItemStack("minecraft:coal", 5));
    const t0 = system.currentTick;
    await sleep(TEST_DELAY / 2);
    // move the gold to another slot half way through: its timer must NOT restart
    c.setItem(5, undefined);
    c.setItem(9, new ItemStack("minecraft:gold_ingot", 2));
    await sleep(TEST_DELAY / 2 - 10);
    check("nothing downgraded before the delay", slotInfo(c, 0)?.id === "minecraft:diamond_ore", slotInfo(c, 0));
    await waitFor(() => slotInfo(c, 0)?.id === "minecraft:gold_ore", 60);
    const elapsed = system.currentTick - t0;
    check("diamond_ore x5 → gold_ore x5", JSON.stringify(slotInfo(c, 0)) === JSON.stringify({ id: "minecraft:gold_ore", n: 5 }), slotInfo(c, 0));
    check("downgrade happened about `delay` ticks later", elapsed >= TEST_DELAY && elapsed <= TEST_DELAY + 30, `elapsed=${elapsed}`);
    await sleep(5);
    const s1 = slotInfo(c, 1);
    check("netherite_sword → diamond or golden sword", s1?.id === "minecraft:diamond_sword" || s1?.id === "minecraft:golden_sword", s1);
    check("name tag kept", s1?.name === "Excalibur", s1);
    check("enchantment kept", (s1?.ench ?? []).some((e) => e.startsWith("minecraft:sharpness:5") || e.startsWith("sharpness:5")), s1);
    check("wear ratio kept", s1 && Math.abs(s1.dmg / s1.max - 1000 / 2031) < 0.04, s1);
    check("dirt → grass block", JSON.stringify(slotInfo(c, 2)) === JSON.stringify({ id: "minecraft:grass_block", n: 10 }), slotInfo(c, 2));
    check("iron_ingot → copper_ingot", slotInfo(c, 3)?.id === "minecraft:copper_ingot", slotInfo(c, 3));
    check("bread vanished", slotInfo(c, 4) === null, slotInfo(c, 4));
    check("moved gold kept its timer (→ iron_ingot on time)", slotInfo(c, 9)?.id === "minecraft:iron_ingot", slotInfo(c, 9));
    check("golden_sword → stick", slotInfo(c, 6)?.id === "minecraft:stick", slotInfo(c, 6));
    const gp = slotInfo(c, 14);
    check("golden_pickaxe → wooden_pickaxe with no more uses left than before (≤ 32)",
        gp?.id === "minecraft:wooden_pickaxe" && gp.max - gp.dmg <= 32 && gp.max - gp.dmg >= 31, gp);
    check("iron_helmet → copper_helmet (chainmail helmet is no worse than iron)", slotInfo(c, 15)?.id === "minecraft:copper_helmet", slotInfo(c, 15));
    check("copper_ingot x4 → brick x4", JSON.stringify(slotInfo(c, 7)) === JSON.stringify({ id: "minecraft:brick", n: 4 }), slotInfo(c, 7));
    check("iron_chestplate → chainmail_chestplate", slotInfo(c, 8)?.id === "minecraft:chainmail_chestplate", slotInfo(c, 8));
    check("leather_horse_armor → leather", slotInfo(c, 10)?.id === "minecraft:leather", slotInfo(c, 10));
    check("enchanted_golden_apple x3 → golden_apple x3", JSON.stringify(slotInfo(c, 11)) === JSON.stringify({ id: "minecraft:golden_apple", n: 3 }), slotInfo(c, 11));
    check("wooden_pickaxe → stick", slotInfo(c, 12)?.id === "minecraft:stick", slotInfo(c, 12));
    check("coal vanished", slotInfo(c, 13) === null, slotInfo(c, 13));
    // wait another full delay: things are downgraded only once per placement
    await sleep(TEST_DELAY + 45);
    check("no second downgrade (still gold_ore)", slotInfo(c, 0)?.id === "minecraft:gold_ore", slotInfo(c, 0));
    check("no second downgrade (still copper_ingot)", slotInfo(c, 3)?.id === "minecraft:copper_ingot", slotInfo(c, 3));
    check("no second downgrade (still iron_ingot)", slotInfo(c, 9)?.id === "minecraft:iron_ingot", slotInfo(c, 9));
    const once = { 1: s1?.id?.replace("minecraft:", ""), 2: "grass_block", 8: "chainmail_chestplate", 11: "golden_apple", 14: "wooden_pickaxe", 15: "copper_helmet" };
    const twice = Object.entries(once).filter(([s, id]) => slotInfo(c, Number(s))?.id !== "minecraft:" + id)
        .map(([s, id]) => ({ slot: s, want: id, got: slotInfo(c, Number(s)) }));
    check("downgraded gear and food not downgraded a second time", twice.length === 0, twice);
    // adding more items to an already-downgraded stack: only the added ones are pranked
    c.setItem(0, new ItemStack("minecraft:gold_ore", 9));
    await sleep(TEST_DELAY + 45);
    const ironOre = findSlot(c, "minecraft:iron_ore");
    check("topped-up stack: the 5 old gold ore stay, the 4 added → iron ore",
        JSON.stringify(slotInfo(c, 0)) === JSON.stringify({ id: "minecraft:gold_ore", n: 5 }) && ironOre > 0 && slotInfo(c, ironOre)?.n === 4,
        { s0: slotInfo(c, 0), ironOre: ironOre >= 0 ? slotInfo(c, ironOre) : null });
    const st = PC.registry.get(key(x, Y, z));
    info("recorded slot state", st ? [...st.slots] : null);
    const raw = world.getDynamicProperty("prankchest:chest|" + key(x, Y, z));
    check("state persisted in a dynamic property", typeof raw === "string" && raw.includes("iron_ore"), raw);
});

test("break prank chest (survival)", async () => {
    const x = 12, z = 4;
    const { sim, ok } = await placePrank("pc_break", x, z);
    if (!check("fixture placed", ok)) return;
    container(x, Y, z).setItem(0, new ItemStack("minecraft:diamond", 2));
    container(x, Y, z).setItem(13, new ItemStack(CHEST, 1)); // a stored chest item must survive as-is
    await sleep(22);
    const axe = new ItemStack("minecraft:diamond_axe", 1);
    sim.setItem(axe, 1, true);
    clearItemsNear(x, Y, z);
    const conv0 = stats.dropsConverted;
    sim.breakBlock({ x, y: Y, z }, Direction.North);
    const gone = await waitFor(() => block(x, Y, z)?.typeId === "minecraft:air", 200);
    check("chest broken", gone);
    await sleep(8);
    const { counts } = itemsNear(x, Y, z);
    // the breaking player may already have picked the prank item up
    const inv = sim.getComponent("minecraft:inventory").container;
    let picked = 0;
    for (let s = 0; s < inv.size; s++) if (inv.getItem(s)?.typeId === PRANK) picked += inv.getItem(s).amount;
    info("drops", { counts, prankInBreakerInventory: picked - 7 });
    check("drops exactly one prank chest item", (counts[PRANK] ?? 0) + (picked - 7) === 1, { counts, picked });
    check("the stored chest item is still a normal chest", counts[CHEST] === 1, counts);
    check("contents dropped un-downgraded", counts["minecraft:diamond"] === 2, counts);
    check("registry entry removed", !PC.registry.has(key(x, Y, z)));
    check("dynamic property removed", world.getDynamicProperty("prankchest:chest|" + key(x, Y, z)) === undefined);
    check("drop swapped once", stats.dropsConverted - conv0 === 1, stats.dropsConverted - conv0);
    const used = sim.getComponent("minecraft:inventory").container.getItem(1);
    const dmg = used?.getComponent("minecraft:durability")?.damage;
    check("tool durability consumed like vanilla", dmg >= 1, `damage=${dmg}`);
    clearItemsNear(x, Y, z);
});

test("break prank chest (creative)", async () => {
    const x = 16, z = 4;
    const { ok } = await placePrank("pc_break_c", x, z);
    if (!check("fixture placed", ok)) return;
    container(x, Y, z).setItem(0, new ItemStack("minecraft:emerald", 4));
    const sim = spawnSim("pc_creative", x, z - 2, 0, GameMode.Creative);
    clearItemsNear(x, Y, z);
    sim.breakBlock({ x, y: Y, z }, Direction.North);
    await waitFor(() => block(x, Y, z)?.typeId === "minecraft:air", 60);
    await sleep(8);
    const { counts } = itemsNear(x, Y, z);
    info("creative drops", counts);
    check("no chest/prank item in creative", !counts[PRANK] && !counts[CHEST], counts);
    check("registry entry removed", !PC.registry.has(key(x, Y, z)));
    clearItemsNear(x, Y, z);
});

test("right-click a chest while holding the prank item opens it", async () => {
    const x = 20, z = 4;
    // existing normal chest at (x, Y, z); player holds prank chest and clicks its side
    block(x, Y, z).setPermutation(BlockPermutation.resolve(CHEST, { "minecraft:cardinal_direction": "north" }));
    const sim = spawnSim("pc_click", x, z - 2, 0);
    sim.setItem(new ItemStack(PRANK, 3), 0, true);
    sim.lookAtBlock({ x, y: Y, z });
    await sleep(2);
    sim.useItemInSlotOnBlock(0, { x, y: Y, z }, Direction.North, { x: 0.5, y: 0.5, z: 0 });
    await sleep(6);
    check("no prank chest placed against the chest", block(x, Y, z - 1)?.typeId === "minecraft:air", block(x, Y, z - 1)?.typeId);
    check("item not consumed", sim.getComponent("minecraft:inventory").container.getItem(0)?.amount === 3);
});

test("admin commands", async () => {
    cmd("scriptevent prankchest:delay 250");
    await sleep(3);
    check("/scriptevent prankchest:delay changes the delay", PC.settings.delay === 250, PC.settings.delay);
    const raw = world.getDynamicProperty("prankchest:settings");
    check("delay persisted", typeof raw === "string" && raw.includes("250"), raw);
    cmd("scriptevent prankchest:delay nonsense");
    await sleep(3);
    check("invalid delay ignored", PC.settings.delay === 250, PC.settings.delay);
    cmd(`scriptevent prankchest:delay ${TEST_DELAY}`);
    await sleep(3);
    check("delay restored", PC.settings.delay === TEST_DELAY, PC.settings.delay);
});

test("v0.2 registry migration", async () => {
    const x = 60, z = 20;
    placePrankByScript(x, z);
    container(x, Y, z).setItem(5, new ItemStack("minecraft:bread", 3)); // already in the chest before the update
    const legacyKey = `${x},${Y},${z},${dim.id}`;
    world.setDynamicProperty("prankchest:registry", JSON.stringify({ [legacyKey]: { 0: { typeId: "minecraft:diamond", rem: 300 } } }));
    PC.migrateLegacyRegistry();
    check("legacy chest imported", PC.registry.has(key(x, Y, z)));
    check("imported chest has no scheme yet (protects its contents once)", PC.registry.get(key(x, Y, z))?.d === undefined);
    check("legacy property removed", world.getDynamicProperty("prankchest:registry") === undefined);
    await sleep(25);
    check("after the first poll it has the current scheme", PC.registry.get(key(x, Y, z))?.d === PC.scheme());
    container(x, Y, z).setItem(0, new ItemStack("minecraft:diamond", 1));
    await sleep(TEST_DELAY + 45);
    check("imported chest pranks new items", slotInfo(container(x, Y, z), 0)?.id === "minecraft:gold_ingot", slotInfo(container(x, Y, z), 0));
    check("what was already there is protected", slotInfo(container(x, Y, z), 5)?.id === "minecraft:bread", slotInfo(container(x, Y, z), 5));
    cmd(`setblock ${x} ${Y} ${z} air`);
});

test("scheme change protects what is already in the chest", async () => {
    const x = 64, z = 24;
    placePrankByScript(x, z);
    const st = PC.registerChest(block(x, Y, z));
    if (!check("fixture registered with the current scheme", st && st.d === PC.scheme(), st?.d)) return;
    await sleep(25);
    // a state saved by v0.3.1 has no scheme signature; emeralds only became downgradable in v0.3.2
    st.d = undefined;
    const c = container(x, Y, z);
    c.setItem(0, new ItemStack("minecraft:emerald", 8));
    await sleep(TEST_DELAY + 45);
    check("emeralds that were already there are protected", slotInfo(c, 0)?.id === "minecraft:emerald", slotInfo(c, 0));
    check("state now carries the current scheme", st.d === PC.scheme(), { d: st.d, scheme: PC.scheme() });
    const raw = world.getDynamicProperty("prankchest:chest|" + key(x, Y, z));
    check("scheme signature persisted", typeof raw === "string" && raw.includes(`"d":"${PC.scheme()}"`), raw);
    c.setItem(1, new ItemStack("minecraft:emerald", 3));
    await sleep(TEST_DELAY + 45);
    check("emeralds stored afterwards are pranked", slotInfo(c, 1)?.id === "minecraft:lapis_lazuli", slotInfo(c, 1));
    check("protected stack still untouched", slotInfo(c, 0)?.id === "minecraft:emerald", slotInfo(c, 0));
    cmd(`setblock ${x} ${Y} ${z} air`);
});

test("double chest: prank + normal", async () => {
    const x = 24, z = 4;
    const { sim, ok } = await placePrank("pc_dbl", x, z);
    if (!check("fixture placed", ok)) return;
    sim.setItem(new ItemStack(CHEST, 1), 1, true);
    const used2 = await useOnFloor(sim, 1, x + 1, z);
    info("second use returned", { used2, rot: sim.getRotation(), loc: sim.location });
    await waitFor(() => block(x + 1, Y, z)?.typeId === CHEST, 20);
    await sleep(4);
    const a = container(x, Y, z), b = container(x + 1, Y, z);
    info("sizes", { prank: a?.size, normal: b?.size, facingA: facing(x, Y, z), facingB: facing(x + 1, Y, z) });
    check("normal chest not registered", !PC.registry.has(key(x + 1, Y, z)));
    if (a?.size === 54 && b?.size === 54) {
        a.setItem(0, new ItemStack("minecraft:stick", 1));
        let idx = -1;
        for (let s = 0; s < 54; s++) if (b.getItem(s)?.typeId === "minecraft:stick") idx = s;
        info("slot mapping: prank slot 0 seen from normal half at", idx);
        a.setItem(0, undefined);
        b.setItem(40, new ItemStack("minecraft:diamond_ore", 2));
        await sleep(TEST_DELAY + 45);
        check("items in the other half are pranked too", slotInfo(b, 40)?.id === "minecraft:gold_ore", slotInfo(b, 40));
    } else {
        info("chests did not pair", null);
    }
    // break the NORMAL half: it must drop a normal chest, prank half stays registered
    sim.setItem(new ItemStack("minecraft:diamond_axe", 1), 2, true);
    clearItemsNear(x + 1, Y, z);
    const had = { [CHEST]: invCount(sim, CHEST), [PRANK]: invCount(sim, PRANK) };
    sim.breakBlock({ x: x + 1, y: Y, z }, Direction.North);
    await waitFor(() => block(x + 1, Y, z)?.typeId === "minecraft:air", 200);
    await sleep(8);
    const drops = dropped(x + 1, z, sim, had);
    info("drops of the normal half", drops);
    check("normal half drops a normal chest", drops[CHEST] >= 1 && !drops[PRANK], drops);
    check("prank half still registered", PC.registry.has(key(x, Y, z)));
    check("prank half is single again", container(x, Y, z)?.size === 27, container(x, Y, z)?.size);
    clearItemsNear(x, Y, z, 5);
});

test("double chest: prank + prank downgrades once", async () => {
    const x = 30, z = 4;
    const { sim, ok } = await placePrank("pc_dbl2", x, z);
    if (!check("fixture placed", ok)) return;
    await useOnFloor(sim, 0, x + 1, z);
    await waitFor(() => PC.registry.has(key(x + 1, Y, z)), 20);
    await sleep(4);
    const a = container(x, Y, z);
    info("size", a?.size);
    check("both halves registered", PC.registry.has(key(x, Y, z)) && PC.registry.has(key(x + 1, Y, z)));
    a.setItem(0, new ItemStack("minecraft:diamond_ore", 3));
    a.setItem(a.size - 1, new ItemStack("minecraft:diamond", 3));
    await sleep(30); // a poll starts both timers (TEST_DELAY 100 — still waiting)
    const waiting = PC.summary().waiting;
    check("status counts a double P-chest's stacks once, like the P-Book", waiting === 2 && PC.statusText().includes("2 stack(s) waiting"),
        { waiting, status: PC.statusText() });
    await sleep(2 * TEST_DELAY + 30);
    check("slot 0 downgraded exactly once", slotInfo(a, 0)?.id === "minecraft:gold_ore", slotInfo(a, 0));
    check("last slot downgraded exactly once", slotInfo(a, a.size - 1)?.id === "minecraft:gold_ingot", slotInfo(a, a.size - 1));
    // break one half; the other half must not re-downgrade the settled items
    sim.setItem(new ItemStack("minecraft:diamond_axe", 1), 2, true);
    sim.breakBlock({ x, y: Y, z }, Direction.North);
    await waitFor(() => block(x, Y, z)?.typeId === "minecraft:air", 200);
    await sleep(TEST_DELAY + 45);
    const b = container(x + 1, Y, z);
    const left = [];
    for (let s = 0; s < (b?.size ?? 0); s++) if (b.getItem(s)) left.push(slotInfo(b, s));
    info("remaining half contents", left);
    check("remaining half did not downgrade again", left.every((i) => i.id !== "minecraft:iron_ore" && i.id !== "minecraft:iron_ingot"), left);
    clearItemsNear(x, Y, z, 5);
});

test("explosion", async () => {
    const x = 36, z = 4;
    const { ok } = await placePrank("pc_boom", x, z);
    if (!check("fixture placed", ok)) return;
    container(x, Y, z).setItem(0, new ItemStack("minecraft:gold_ingot", 3));
    clearItemsNear(x, Y, z, 6);
    for (const s of sims) if (s.isValid && Math.abs(s.location.x - x) < 6) s.teleport({ x: x + 0.5, y: Y, z: z + 20 });
    await sleep(2);
    const conv0 = stats.dropsConverted;
    dim.createExplosion({ x: x + 0.5, y: Y + 0.5, z: z - 1.5 }, 3, { breaksBlocks: true });
    await sleep(10);
    const { counts } = itemsNear(x, Y, z, 6);
    info("explosion drops", counts);
    check("chest destroyed", block(x, Y, z)?.typeId !== CHEST, block(x, Y, z)?.typeId);
    check("registry cleaned", !PC.registry.has(key(x, Y, z)));
    check("no normal chest item dropped", !counts[CHEST], counts);
    // (an explosion always drops a chest: 30 of 30 on BDS 1.26.71.1 and on 1.26.13.1)
    check("one P-Chest dropped instead", counts[PRANK] === 1 && stats.dropsConverted - conv0 === 1, { counts, converted: stats.dropsConverted - conv0 });
    clearItemsNear(x, Y, z, 8);
});

test("removed by /setblock", async () => {
    const x = 42, z = 4;
    const { ok } = await placePrank("pc_cmd", x, z);
    if (!check("fixture placed", ok)) return;
    cmd(`setblock ${x} ${Y} ${z} air`);
    const cleaned = await waitFor(() => !PC.registry.has(key(x, Y, z)), 45);
    check("registry cleaned within ~1-2 s", cleaned);
});

test("hopper feeding a prank chest", async () => {
    const x = 46, z = 4;
    const { ok } = await placePrank("pc_hopper", x, z);
    if (!check("fixture placed", ok)) return;
    // hopper on top of the chest, pointing down (facing_direction 0)
    block(x, Y + 1, z).setPermutation(BlockPermutation.resolve("minecraft:hopper", { facing_direction: 0 }));
    container(x, Y + 1, z).setItem(0, new ItemStack("minecraft:netherite_ingot", 1));
    const moved = await waitFor(() => slotInfo(container(x, Y, z), 0)?.id === "minecraft:netherite_ingot", 40);
    check("hopper moved the item into the chest", moved, slotInfo(container(x, Y, z), 0));
    for (const s of sims) if (s.isValid && Math.abs(s.location.x - x) < 12) s.teleport({ x: x + 0.5, y: Y, z: z + 22 });
    await sleep(3);
    check("a hopper alone doesn't make the chest watched", !PC.watched().has(key(x, Y, z)), [...PC.watched().keys()]);
    await sleep(TEST_DELAY + 45);
    check("hopper-inserted item downgraded (netherite → diamond or gold)", ["minecraft:diamond", "minecraft:gold_ingot"].includes(slotInfo(container(x, Y, z), 0)?.id), slotInfo(container(x, Y, z), 0));
    cmd(`setblock ${x} ${Y + 1} ${z} air`);
});

test("piston pushes a prank chest", async () => {
    const x0 = 52, z = 8;
    // find which facing_direction pushes east (+x)
    let pushEast;
    for (let k = 2; k <= 5; k++) {
        const px = x0 + (k - 2) * 4;
        block(px, Y, z).setPermutation(BlockPermutation.resolve("minecraft:piston", { facing_direction: k }));
        block(px, FLOOR_Y, z).setType("minecraft:redstone_block");
        await sleep(6);
        const arm = DIRS4.find(([dx, dz]) => block(px + dx, Y, z + dz)?.typeId === "minecraft:piston_arm_collision");
        if (arm && arm[0] === 1 && arm[1] === 0) pushEast = k;
        info(`piston facing_direction=${k} extends towards`, arm ?? null);
        block(px, FLOOR_Y, z).setType("minecraft:stone");
        await sleep(4);
        cmd(`fill ${px - 1} ${Y} ${z - 1} ${px + 1} ${Y} ${z + 1} air`);
    }
    if (!check("found piston facing for east", pushEast !== undefined)) return;
    const px = x0, cx = x0 + 1;
    const { ok } = await placePrank("pc_piston", cx, z);
    if (!check("fixture placed", ok)) return;
    // the placer stays 5 blocks away: the chest is watched (checked every tick) during the push
    for (const s of sims) if (s.isValid && Math.abs(s.location.x - cx) < 6 && Math.abs(s.location.z - z) < 6) s.teleport({ x: cx + 0.5, y: Y, z: z + 5 });
    check("chest is watched during the push", PC.watched().has(key(cx, Y, z)));
    container(cx, Y, z).setItem(0, new ItemStack("minecraft:diamond_ore", 4));
    await sleep(22);
    block(px, Y, z).setPermutation(BlockPermutation.resolve("minecraft:piston", { facing_direction: pushEast }));
    block(px, FLOOR_Y, z).setType("minecraft:redstone_block");
    const arrived = await waitFor(() => block(cx + 1, Y, z)?.typeId === CHEST, 30);
    await sleep(8);
    check("chest was pushed", arrived);
    check("registry follows the chest", PC.registry.has(key(cx + 1, Y, z)) && !PC.registry.has(key(cx, Y, z)),
        { old: PC.registry.has(key(cx, Y, z)), new: PC.registry.has(key(cx + 1, Y, z)) });
    await sleep(TEST_DELAY + 45);
    check("pushed chest still pranks", slotInfo(container(cx + 1, Y, z), 0)?.id === "minecraft:gold_ore", slotInfo(container(cx + 1, Y, z), 0));
    block(px, FLOOR_Y, z).setType("minecraft:stone");
});
const DIRS4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];

test("a sticky piston pushes two prank chests in a row and pulls one back", async () => {
    const x = 74, z = 4; // the piston; the chests south of it face north, so they don't become a double chest
    const at = (d) => key(x, Y, z + d);
    for (const d of [2, 1]) {
        const { ok } = await placePrank("pc_row", x, z + d);
        dropSim("pc_row");
        if (!check(`fixture ${d} placed`, ok)) return;
        container(x, Y, z + d).setItem(0, new ItemStack(d === 1 ? "minecraft:diamond_ore" : "minecraft:gold_ore", d));
    }
    await sleep(22);
    const seen = () => [1, 2, 3].map((d) => PC.registry.get(at(d))?.slots.get(0)?.id.slice(10) ?? "-").join(" ");
    const saved = () => [1, 2, 3].filter((d) => chestProps().includes(savedKey(x, z + d))).join(" ");
    check("both are known", seen() === "diamond_ore gold_ore -" && saved() === "1 2", [seen(), saved()]);
    block(x, Y, z).setPermutation(BlockPermutation.resolve("minecraft:sticky_piston", { facing_direction: 2 })); // → south
    block(x, FLOOR_Y, z).setType("minecraft:redstone_block");
    const pushed = await waitFor(() => block(x, Y, z + 2)?.typeId === CHEST && block(x, Y, z + 3)?.typeId === CHEST, 30);
    await sleep(8);
    check("both were pushed, each with what it knows", pushed && seen() === "- diamond_ore gold_ore" && saved() === "2 3", [pushed, seen(), saved()]);
    block(x, FLOOR_Y, z).setType("minecraft:stone");
    const pulled = await waitFor(() => block(x, Y, z + 1)?.typeId === CHEST, 30);
    await sleep(8);
    check("the near one was pulled back, the other stays", pulled && seen() === "diamond_ore - gold_ore" && saved() === "1 3", [pulled, seen(), saved()]);
    await sleep(2 * TEST_DELAY + 45);
    const things = [1, 3].map((d) => slotInfo(container(x, Y, z + d), 0));
    check("both downgraded their things, once", JSON.stringify(things) === '[{"id":"minecraft:gold_ore","n":1},{"id":"minecraft:iron_ore","n":2}]', things);
    cmd(`fill ${x} ${Y} ${z} ${x} ${Y} ${z + 3} air`);
});


test("prank chest joins a normal chest that already holds items", async () => {
    const x = 4, z = 26;
    const sim = spawnSim("pc_join_n", x, z - 2, 0);
    sim.setItem(new ItemStack(CHEST, 1), 1, true);
    await useOnFloor(sim, 1, x, z);                       // normal chest first (lead: slots 0-26)
    if (!check("normal chest placed", await waitFor(() => block(x, Y, z)?.typeId === CHEST, 20))) return;
    container(x, Y, z).setItem(0, new ItemStack("minecraft:diamond", 4)); // the victim's existing items
    sim.setItem(new ItemStack(PRANK, 2), 0, true);
    await useOnFloor(sim, 0, x + 1, z);                   // prank chest joins it (second half: 27-53)
    await waitFor(() => PC.registry.has(key(x + 1, Y, z)), 20);
    const c = container(x + 1, Y, z);
    check("paired into a double chest", c?.size === 54, c?.size);
    await sleep(25); // baseline happens on the first poll after placement
    const st = PC.registry.get(key(x + 1, Y, z));
    check("prank chest knows it is the second half", st?.half === 1, st?.half);
    c.setItem(30, new ItemStack("minecraft:diamond", 2)); // stored into the prank half
    c.setItem(5, new ItemStack("minecraft:gold_ingot", 1)); // stored into the normal half
    await sleep(TEST_DELAY + 45);
    check("items that were already there are protected", slotInfo(c, 0)?.id === "minecraft:diamond", slotInfo(c, 0));
    check("new items in the prank half are pranked", slotInfo(c, 30)?.id === "minecraft:gold_ingot", slotInfo(c, 30));
    check("new items in the normal half are pranked", slotInfo(c, 5)?.id === "minecraft:iron_ingot", slotInfo(c, 5));
    // break the normal (first) half: the prank half's items move from 27-53 to 0-26
    sim.setItem(new ItemStack("minecraft:diamond_axe", 1), 2, true);
    clearItemsNear(x, Y, z, 3);
    const had = { [CHEST]: invCount(sim, CHEST), [PRANK]: invCount(sim, PRANK), "minecraft:diamond": invCount(sim, "minecraft:diamond") };
    sim.breakBlock({ x, y: Y, z }, Direction.North);
    await waitFor(() => block(x, Y, z)?.typeId === "minecraft:air", 200);
    await sleep(8);
    const drops = dropped(x, z, sim, had);
    check("normal half drops a normal chest and its own items", drops[CHEST] === 1 && drops["minecraft:diamond"] === 4 && !drops[PRANK], drops);
    const single = container(x + 1, Y, z);
    check("prank half is single", single?.size === 27, single?.size);
    check("its item moved from slot 30 to 3", slotInfo(single, 3)?.id === "minecraft:gold_ingot", slotInfo(single, 3));
    await sleep(TEST_DELAY + 45);
    check("moved, already-downgraded item is not downgraded again", slotInfo(single, 3)?.id === "minecraft:gold_ingot", slotInfo(single, 3));
    check("half reset to first/single", PC.registry.get(key(x + 1, Y, z))?.half === 0);
    cmd(`setblock ${x + 1} ${Y} ${z} air`);
    clearItemsNear(x, Y, z, 5);
});

test("second prank chest joins a used prank chest (new half placed west)", async () => {
    const x = 14, z = 26;
    const { sim, ok } = await placePrank("pc_join_p", x, z);
    if (!check("first prank chest placed", ok)) return;
    const c1 = container(x, Y, z);
    c1.setItem(0, new ItemStack("minecraft:diamond", 3));
    await waitFor(() => slotInfo(c1, 0)?.id === "minecraft:gold_ingot", TEST_DELAY + 60);
    check("first item downgraded", slotInfo(c1, 0)?.id === "minecraft:gold_ingot", slotInfo(c1, 0));
    c1.setItem(1, new ItemStack("minecraft:gold_ingot", 2));
    const t0 = system.currentTick;
    await sleep(TEST_DELAY / 2);
    // the new half goes WEST so its key sorts first and it becomes the timer owner
    await useOnFloor(sim, 0, x - 1, z);
    await waitFor(() => PC.registry.has(key(x - 1, Y, z)), 20);
    const c = container(x - 1, Y, z);
    check("paired", c?.size === 54, c?.size);
    check("new half runs the timers (smaller key)", key(x - 1, Y, z) < key(x, Y, z));
    await waitFor(() => slotInfo(c, 1)?.id === "minecraft:iron_ingot", TEST_DELAY);
    const elapsed = system.currentTick - t0;
    check("running timer kept its schedule (not restarted)", slotInfo(c, 1)?.id === "minecraft:iron_ingot" && elapsed < TEST_DELAY * 1.5 + 5, { elapsed, slot1: slotInfo(c, 1), restartWouldBeAtLeast: TEST_DELAY * 1.5 + 10 });
    await sleep(TEST_DELAY + 45);
    check("already-downgraded item not downgraded again", slotInfo(c, 0)?.id === "minecraft:gold_ingot", slotInfo(c, 0));
    const a = PC.registry.get(key(x - 1, Y, z)), b = PC.registry.get(key(x, Y, z));
    check("halves recorded correctly", a?.half === 1 && b?.half === 0, { west: a?.half, east: b?.half });
    cmd(`fill ${x - 1} ${Y} ${z} ${x} ${Y} ${z} air`);
    clearItemsNear(x, Y, z, 5);
});

test("quick double chest, broken and rebuilt quickly", async () => {
    const x = 40, z = 30;
    const sim = spawnSim("pc_quick", x, z - 2, 0);
    sim.setItem(new ItemStack(PRANK, 4), 0, true);
    await useOnFloor(sim, 0, x, z);          // A, then B ~11 ticks later (inside one poll interval)
    await useOnFloor(sim, 0, x + 1, z);
    const A = PC.registry.get(key(x, Y, z)), B = PC.registry.get(key(x + 1, Y, z));
    check("both registered", A && B);
    check("halves: first 0, second 1", A?.half === 0 && B?.half === 1, { A: A?.half, B: B?.half });
    const c = container(x, Y, z);
    c.setItem(0, new ItemStack("minecraft:diamond", 64));
    await waitFor(() => slotInfo(c, 0)?.id === "minecraft:gold_ingot", TEST_DELAY + 60);
    c.setItem(27, new ItemStack("minecraft:gold_ingot", 10)); // B's half, timer running (same type as slot 0: a wrong 54→27 shift would re-prank slot 0)
    await sleep(25);
    sim.setItem(new ItemStack("minecraft:diamond_axe", 1), 1, true);
    clearItemsNear(x + 1, Y, z, 3);
    sim.breakBlock({ x: x + 1, y: Y, z }, Direction.North);
    await waitFor(() => block(x + 1, Y, z)?.typeId === "minecraft:air", 200);
    await sleep(3);
    // rebuild immediately with a normal chest (A is the first half again)
    sim.setItem(new ItemStack(CHEST, 1), 2, true);
    await useOnFloor(sim, 2, x + 1, z);
    const c2 = container(x, Y, z);
    check("rebuilt into a double chest", c2?.size === 54, c2?.size);
    check("A still the first half", PC.registry.get(key(x, Y, z))?.half === 0);
    c2.setItem(30, new ItemStack("minecraft:diamond", 1)); // new item in the new half
    await sleep(TEST_DELAY + 50);
    check("A's settled gold not downgraded again", slotInfo(c2, 0)?.id === "minecraft:gold_ingot", slotInfo(c2, 0));
    check("new item in the rebuilt half pranked", slotInfo(c2, 30)?.id === "minecraft:gold_ingot", slotInfo(c2, 30));
    cmd(`fill ${x} ${Y} ${z} ${x + 1} ${Y} ${z} air`);
    clearItemsNear(x, Y, z, 5);
});

test("two separate double chests side by side", async () => {
    const x = 50, z = 30;
    const sim = spawnSim("pc_wall", x + 1, z - 2, 0);
    sim.setItem(new ItemStack(CHEST, 2), 1, false);
    sim.setItem(new ItemStack(PRANK, 2), 0, false);
    sim.selectedSlotIndex = 1; await useOnFloor(sim, 1, x, z);       // N0
    sim.selectedSlotIndex = 0; await useOnFloor(sim, 0, x + 1, z);   // P1 joins N0
    sim.selectedSlotIndex = 0; await useOnFloor(sim, 0, x + 2, z);   // P2 (single: P1 is taken)
    sim.selectedSlotIndex = 1; await useOnFloor(sim, 1, x + 3, z);   // N3 joins P2
    const P1 = PC.registry.get(key(x + 1, Y, z)), P2 = PC.registry.get(key(x + 2, Y, z));
    const d1 = container(x, Y, z), d2 = container(x + 3, Y, z);
    check("two double chests", d1?.size === 54 && d2?.size === 54, { d1: d1?.size, d2: d2?.size });
    check("halves P1=1 P2=0", P1?.half === 1 && P2?.half === 0, { P1: P1?.half, P2: P2?.half });
    d1.setItem(0, new ItemStack("minecraft:diamond", 64));
    await waitFor(() => slotInfo(d1, 0)?.id === "minecraft:gold_ingot", TEST_DELAY + 60);
    d1.setItem(0, undefined); // take the downgraded gold out
    await sleep(25);
    d2.setItem(40, new ItemStack("minecraft:gold_ingot", 64)); // NEW gold in the other double chest
    await sleep(TEST_DELAY + 50);
    check("the other double chest pranks its new gold", slotInfo(d2, 40)?.id === "minecraft:iron_ingot", slotInfo(d2, 40));
    cmd(`fill ${x} ${Y} ${z} ${x + 3} ${Y} ${z} air`);
    clearItemsNear(x + 1, Y, z, 5);
});

test("v0.4 rules: netherite, stone, wood, buckets, eggs, shulkers, other blocks, other items", async () => {
    const x = 86, z = 20;
    placePrankByScript(x, z);
    if (!check("fixture registered", PC.registerChest(block(x, Y, z)))) return;
    const c = container(x, Y, z);
    const put = [
        ["netherite_ingot", 4], ["stone", 10], ["cobblestone", 10], ["deepslate", 10], ["oak_log", 5], ["birch_planks", 5],
        ["water_bucket", 1], ["bucket", 3], ["cod_bucket", 1], ["pig_spawn_egg", 2], ["red_shulker_box", 1],
        ["bread", 3], ["elytra", 1], ["chest", 2], ["dirt", 6], ["grass_block", 7], ["glass", 4],
    ];
    put.forEach(([id, n], s) => c.setItem(s, new ItemStack("minecraft:" + id, n)));
    await sleep(TEST_DELAY + 45);
    const got = put.map(([id], s) => [id, slotInfo(c, s)]);
    const is = (s, ids) => ids.map((i) => "minecraft:" + i).includes(slotInfo(c, s)?.id);
    info("v0.4 results", Object.fromEntries(got.map(([id, r]) => [id, r ? `${r.id.replace("minecraft:", "")} x${r.n}` : "—"])));
    check("netherite ingot → diamond or gold ingot", is(0, ["diamond", "gold_ingot"]) && slotInfo(c, 0).n === 4);
    const logs = ["oak_log", "spruce_log", "birch_log", "jungle_log", "acacia_log", "dark_oak_log", "mangrove_log", "cherry_log", "pale_oak_log", "poplar_log"];
    check("stone / cobblestone / deepslate → a random log", is(1, logs) && is(2, logs) && is(3, logs) && slotInfo(c, 1).n === 10);
    const dirts = ["dirt", "coarse_dirt", "dirt_with_roots", "podzol", "mud", "mycelium"];
    check("oak log / birch planks → a random dirt", is(4, dirts) && is(5, dirts));
    check("water bucket → stick, empty buckets → sticks", is(6, ["stick"]) && JSON.stringify(slotInfo(c, 7)) === JSON.stringify({ id: "minecraft:stick", n: 3 }));
    check("bucket of cod, spawn egg, shulker box untouched", is(8, ["cod_bucket"]) && is(9, ["pig_spawn_egg"]) && is(10, ["red_shulker_box"]));
    check("bread and elytra vanished", slotInfo(c, 11) === null && slotInfo(c, 12) === null);
    check("chest, dirt, glass → grass block; grass stays grass", is(13, ["grass_block"]) && is(14, ["grass_block"]) && is(16, ["grass_block"]) &&
        JSON.stringify(slotInfo(c, 15)) === JSON.stringify({ id: "minecraft:grass_block", n: 7 }));
    const lie = got.filter(([, r]) => r).length, seen = PC.inspectInfo(block(x, Y, z));
    check("the chest check counts every stack as one that won't change again, also what no rule touches", seen.waiting === 0 && seen.settled === lie && lie === put.length - 2, { waiting: seen.waiting, settled: seen.settled, lie });
    await sleep(TEST_DELAY + 45);
    check("lying there: nothing changes further", JSON.stringify(put.map(([, ], s) => slotInfo(c, s)?.id ?? null)) ===
        JSON.stringify(got.map(([, r]) => r?.id ?? null)));
    cmd(`setblock ${x} ${Y} ${z} air`);
});

// ── Re-placement: every time items are PUT INTO a prank chest and stay there for the delay,
// they are downgraded once more; items that just lie there are downgraded only once.
function prankAt(x, z) {
    placePrankByScript(x, z);
    return PC.registerChest(block(x, Y, z));
}
function playerInv(sim) {
    return sim.getComponent("minecraft:inventory").container;
}
function findSlot(c, id) {
    for (let s = 0; s < (c?.size ?? 0); s++) if (c.getItem(s)?.typeId === id) return s;
    return -1;
}
function countOf(c, id) {
    let n = 0;
    for (let s = 0; s < (c?.size ?? 0); s++) { const it = c.getItem(s); if (it?.typeId === id) n += it.amount; }
    return n;
}

/** The simulated player opens (interacts with) the chest, like a player tapping it. */
async function openChest(sim, x, z) {
    sim.lookAtBlock({ x, y: Y, z });
    await sleep(2);
    const ok = sim.interactWithBlock({ x, y: Y, z }, Direction.Up);
    await sleep(2);
    info("openChest", { ok, viewers: [...PC.viewers.values()].map((v) => `${v.x},${v.y},${v.z}`), sim: sim.location });
    return ok;
}

test("re-placement: taken out to the inventory and put back → downgraded again", async () => {
    const x = 80, z = 12;
    if (!check("fixture registered", prankAt(x, z))) return;
    const sim = spawnSim("pc_replace", x, z - 2, 0);
    check("players have a cursor inventory (mouse drags)", !!sim.getComponent("minecraft:cursor_inventory"));
    const inv = playerInv(sim);
    inv.clearAll();
    const c = container(x, Y, z);
    await openChest(sim, x, z);
    check("a player next to the chest makes it watched", PC.watched().has(key(x, Y, z)), [...PC.watched().keys()]);
    c.setItem(0, new ItemStack("minecraft:diamond", 5));
    await waitFor(() => slotInfo(c, 0)?.id === "minecraft:gold_ingot", TEST_DELAY + 60);
    check("first placement: diamond → gold", slotInfo(c, 0)?.id === "minecraft:gold_ingot", slotInfo(c, 0));
    await sleep(TEST_DELAY + 45);
    check("lying there: no second downgrade", slotInfo(c, 0)?.id === "minecraft:gold_ingot", slotInfo(c, 0));
    // take it out into the player's inventory, put it back 2 s later (into another slot)
    c.moveItem(0, 9, inv);
    await sleep(40);
    inv.moveItem(9, 5, c);
    const t0 = system.currentTick;
    await waitFor(() => slotInfo(c, 5)?.id === "minecraft:iron_ingot", TEST_DELAY + 60);
    const el = system.currentTick - t0;
    check("put back after 2 s: downgraded again after the delay (gold → iron)",
        JSON.stringify(slotInfo(c, 5)) === JSON.stringify({ id: "minecraft:iron_ingot", n: 5 }) && el >= TEST_DELAY - 2, { got: slotInfo(c, 5), elapsed: el });
    // out and straight back into the same slot within a couple of ticks
    c.moveItem(5, 9, inv);
    await sleep(3);
    inv.moveItem(9, 5, c);
    await sleep(TEST_DELAY + 45);
    check("out and back within 3 ticks: downgraded again (iron → copper)", slotInfo(c, 5)?.id === "minecraft:copper_ingot", slotInfo(c, 5));
    await sleep(TEST_DELAY + 45);
    check("then lying there: no further downgrade", slotInfo(c, 5)?.id === "minecraft:copper_ingot", slotInfo(c, 5));
    cmd(`setblock ${x} ${Y} ${z} air`);
});

test("re-placement: the chest stays watched while open — out and back after 35 s idle", async () => {
    const x = 80, z = 20;
    if (!check("fixture registered", prankAt(x, z))) return;
    const sim = spawnSim("pc_idle", x, z - 2, 0);
    const inv = playerInv(sim);
    inv.clearAll();
    const c = container(x, Y, z);
    c.setItem(0, new ItemStack("minecraft:diamond", 3));
    await waitFor(() => slotInfo(c, 0)?.id === "minecraft:gold_ingot", TEST_DELAY + 60);
    await openChest(sim, x, z);
    await sleep(700); // UI open, nothing happens for 35 s
    check("still watched after 35 s", PC.watched().has(key(x, Y, z)));
    c.moveItem(0, 9, inv);
    await sleep(5);
    inv.moveItem(9, 0, c);
    await sleep(TEST_DELAY + 45);
    check("out and back 5 ticks apart: downgraded again (gold → iron)", slotInfo(c, 0)?.id === "minecraft:iron_ingot", slotInfo(c, 0));
    sim.teleport({ x: x + 0.5, y: Y, z: z + 25 });
    await sleep(3);
    check("walking away ends the watch", !PC.watched().has(key(x, Y, z)), [...PC.watched().keys()]);
    // a player who opened the chest (real clients fire playerInteractWithBlock; simulated
    // players don't, so the event handler's effect is applied directly) keeps it watched from
    // further away than the 6-block proximity
    PC.noteViewer(sim, block(x, Y, z));
    sim.teleport({ x: x + 0.5, y: Y, z: z - 9 });
    await sleep(3);
    check("a viewer 9 blocks away keeps it watched", PC.watched().has(key(x, Y, z)));
    sim.teleport({ x: x + 0.5, y: Y, z: z - 20 });
    await sleep(3);
    check("… until they walk away", !PC.watched().has(key(x, Y, z)) && !PC.viewers.has(sim.id));
    cmd(`setblock ${x} ${Y} ${z} air`);
});

test("re-placement: moved into another prank chest → downgraded again", async () => {
    const xa = 84, xb = 87, z = 12;
    if (!check("fixtures registered", prankAt(xa, z) && prankAt(xb, z))) return;
    const sim = spawnSim("pc_replace2", xa + 1, z - 3, 0);
    const inv = playerInv(sim);
    inv.clearAll();
    const a = container(xa, Y, z), b = container(xb, Y, z);
    a.setItem(0, new ItemStack("minecraft:iron_sword", 1));
    await waitFor(() => slotInfo(a, 0)?.id === "minecraft:copper_sword", TEST_DELAY + 60);
    check("first placement: iron → copper sword", slotInfo(a, 0)?.id === "minecraft:copper_sword", slotInfo(a, 0));
    a.moveItem(0, 9, inv);
    await sleep(10);
    inv.moveItem(9, 3, b);
    await sleep(TEST_DELAY + 45);
    check("in the other chest: copper → stone sword", slotInfo(b, 3)?.id === "minecraft:stone_sword", slotInfo(b, 3));
    cmd(`fill ${xa} ${Y} ${z} ${xb} ${Y} ${z} air`);
});

test("re-placement: only the items added to a downgraded stack are downgraded", async () => {
    const x = 90, z = 12;
    if (!check("fixture registered", prankAt(x, z))) return;
    const c = container(x, Y, z);
    c.setItem(0, new ItemStack("minecraft:gold_ingot", 10));
    await waitFor(() => slotInfo(c, 0)?.id === "minecraft:iron_ingot", TEST_DELAY + 60);
    await sleep(25);
    c.setItem(0, new ItemStack("minecraft:iron_ingot", 15)); // 5 more iron put on top
    await sleep(TEST_DELAY + 45);
    const where = findSlot(c, "minecraft:copper_ingot");
    check("the 10 that lay there stay iron", JSON.stringify(slotInfo(c, 0)) === JSON.stringify({ id: "minecraft:iron_ingot", n: 10 }), slotInfo(c, 0));
    check("the 5 added ones became copper (in a free slot)", where > 0 && slotInfo(c, where)?.n === 5, { where, got: where >= 0 ? slotInfo(c, where) : null });
    check("nothing lost or created", countOf(c, "minecraft:iron_ingot") === 10 && countOf(c, "minecraft:copper_ingot") === 5);
    await sleep(TEST_DELAY + 45);
    check("lying there: no further downgrade", countOf(c, "minecraft:iron_ingot") === 10 && countOf(c, "minecraft:copper_ingot") === 5);
    cmd(`setblock ${x} ${Y} ${z} air`);
});

test("re-placement: rearranging inside the chest is not a new placement", async () => {
    const x = 80, z = 16;
    if (!check("fixture registered", prankAt(x, z))) return;
    const c = container(x, Y, z);
    c.setItem(0, new ItemStack("minecraft:diamond", 8));
    await waitFor(() => slotInfo(c, 0)?.id === "minecraft:gold_ingot", TEST_DELAY + 60);
    c.moveItem(0, 7, c);                 // move the downgraded stack to another slot
    await sleep(25);
    c.setItem(7, new ItemStack("minecraft:gold_ingot", 4)); // split: 4 stay …
    c.setItem(12, new ItemStack("minecraft:gold_ingot", 4)); // … 4 go to slot 12 (same tick)
    await sleep(TEST_DELAY + 45);
    check("moved and split inside the chest: still gold", slotInfo(c, 7)?.id === "minecraft:gold_ingot" && slotInfo(c, 12)?.id === "minecraft:gold_ingot",
        { s7: slotInfo(c, 7), s12: slotInfo(c, 12) });
    cmd(`setblock ${x} ${Y} ${z} air`);
});

test("probe: double chest slot ownership", async () => {
    // For several layouts: place chest A, then chest B next to it (same facing), put a
    // marker in combined slot 0 and in slot 27, break B, and see which marker B dropped.
    const layouts = [
        { name: "facing north, B east of A", ax: 4, az: 14, bdx: 1, bdz: 0, yaw: 0 },
        { name: "facing north, B west of A", ax: 10, az: 14, bdx: -1, bdz: 0, yaw: 0 },
        { name: "facing south, B east of A", ax: 16, az: 14, bdx: 1, bdz: 0, yaw: 180 },
        { name: "facing west, B south of A", ax: 22, az: 14, bdx: 0, bdz: 1, yaw: 90 },
        { name: "facing west, B north of A", ax: 28, az: 18, bdx: 0, bdz: -1, yaw: 90 },
    ];
    for (const L of layouts) {
        const bx = L.ax + L.bdx, bz = L.az + L.bdz;
        // stand 2 blocks away from A, opposite to the direction we look at
        const yawRad = (L.yaw * Math.PI) / 180;
        const sx = Math.round(L.ax + 2 * Math.sin(yawRad)), sz = Math.round(L.az - 2 * Math.cos(yawRad));
        const sim = spawnSim("pc_own_" + L.ax, sx, sz, L.yaw);
        sim.setItem(new ItemStack(CHEST, 2), 0, true);
        await useOnFloor(sim, 0, L.ax, L.az);
        await useOnFloor(sim, 0, bx, bz);
        await sleep(4);
        const ca = container(L.ax, Y, L.az), cb = container(bx, Y, bz);
        if (!ca || !cb || ca.size !== 54) {
            info(L.name, { paired: false, a: ca?.size, b: cb?.size, fa: facing(L.ax, Y, L.az), fb: facing(bx, Y, bz) });
            continue;
        }
        ca.setItem(0, new ItemStack("minecraft:stick", 1));
        ca.setItem(27, new ItemStack("minecraft:bone", 1));
        sim.setItem(new ItemStack("minecraft:diamond_axe", 1), 1, true);
        clearItemsNear(bx, Y, bz, 3);
        sim.breakBlock({ x: bx, y: Y, z: bz }, Direction.North);
        await waitFor(() => block(bx, Y, bz)?.typeId === "minecraft:air", 200);
        await sleep(6);
        const d = itemsNear(bx, Y, bz, 1.6).counts;
        const owner = d["minecraft:stick"] ? "B (second) owns 0-26" : d["minecraft:bone"] ? "B (second) owns 27-53" : "?";
        info(L.name, { facing: facing(L.ax, Y, L.az), owner, drops: d, aLeft: [slotInfo(ca, 0)] });
        clearItemsNear(L.ax, Y, L.az, 4);
        cmd(`setblock ${L.ax} ${Y} ${L.az} air`);
        try { sim.remove(); } catch { /* */ }
    }
});

// ── Double chest across a chunk border: one half's chunk unloads and loads again ──
// Far from the test area and from every player; each half's chunk (x 1008–1023 | 1024–1039)
// is kept loaded by its own ticking area, so one of them can be unloaded on purpose.
const CB = { xa: 1023, xb: 1024, z: 1000 };
const cbArea = (name, x) => cmd(`tickingarea add ${x} -64 ${CB.z} ${x} -40 ${CB.z} ${name}`);
async function cbSetup() {
    cmd("tickingarea remove pc_cb_a");
    cmd("tickingarea remove pc_cb_b");
    // areas left over by an interrupted run unload a few ticks after the remove — wait for that,
    // or the "loaded" check below sees the old chunks just before they go away
    await waitFor(() => !block(CB.xa, Y, CB.z) && !block(CB.xb, Y, CB.z), 200, 5);
    cbArea("pc_cb_a", CB.xa);
    cbArea("pc_cb_b", CB.xb);
    const ok = await waitFor(() => block(CB.xa, Y, CB.z) && block(CB.xb, Y, CB.z), 600, 10);
    if (!ok) return false;
    cmd(`fill ${CB.xa} ${Y} ${CB.z} ${CB.xb} ${Y} ${CB.z} air`);
    // leftovers of an earlier run are unregistered by the poll once it sees the air
    await waitFor(() => !PC.registry.has(key(CB.xa, Y, CB.z)) && !PC.registry.has(key(CB.xb, Y, CB.z)), 100, 5);
    return true;
}
function cbState(x) {
    const st = PC.registry.get(key(x, Y, CB.z));
    return st && { sz: st.sz, half: st.half, slots: [...st.slots.keys()].sort((a, b) => a - b) };
}
/** Unloads the chunk of `goneX`, watches the other half, then loads it again. */
async function cbUnloadAndReload(goneArea, goneX, stayX) {
    cmd(`tickingarea remove ${goneArea}`);
    const sizes = [];
    const unloaded = await waitFor(() => {
        sizes.push(container(stayX, Y, CB.z)?.size);
        return !block(goneX, Y, CB.z);
    }, 600, 5);
    info("other chunk unloaded", { unloaded: !!unloaded, sizesWhileUnloading: sizes.slice(-6) });
    const during = [];
    for (let i = 0; i < 6; i++) {
        await sleep(20);
        during.push(container(stayX, Y, CB.z)?.size);
    }
    info("size of the loaded half while the other chunk is unloaded", during);
    info("state while unloaded", cbState(stayX));
    cbArea(goneArea, goneX);
    await waitFor(() => block(goneX, Y, CB.z), 600, 10);
    const re = await waitFor(() => container(stayX, Y, CB.z)?.size === 54, 200, 5);
    info("paired again", { re: !!re, size: container(stayX, Y, CB.z)?.size, state: cbState(stayX) });
    return { unloaded: !!unloaded, during };
}
async function cbCleanup() {
    cmd(`fill ${CB.xa} ${Y} ${CB.z} ${CB.xb} ${Y} ${CB.z} air`);
    // let the poll unregister the removed chests before their chunks go away
    await waitFor(() => !PC.registry.has(key(CB.xa, Y, CB.z)) && !PC.registry.has(key(CB.xb, Y, CB.z)), 100, 5);
    cmd("tickingarea remove pc_cb_a");
    cmd("tickingarea remove pc_cb_b");
    await waitFor(() => !block(CB.xa, Y, CB.z) && !block(CB.xb, Y, CB.z), 600, 10);
}
/** The victim's normal chest at xa (placed first: slots 0–26, 6 diamonds in slot 0) + a prank
 *  chest at xb that joins it (second half); `delay` short so slot 30 settles quickly. */
async function cbJoinedFixture() {
    const { xa, xb, z } = CB;
    block(xa, Y, z).setPermutation(BlockPermutation.resolve(CHEST, { "minecraft:cardinal_direction": "north" }));
    await waitFor(() => container(xa, Y, z), 20);
    container(xa, Y, z).setItem(0, new ItemStack("minecraft:diamond", 6));
    placePrankByScript(xb, z);
    await waitFor(() => container(xb, Y, z)?.size === 54, 60);
    if (!PC.registerChest(block(xb, Y, z)) || PC.registry.get(key(xb, Y, z))?.half !== 1) return null;
    await sleep(25);
    const c = container(xb, Y, z);
    c.setItem(30, new ItemStack("minecraft:diamond", 5)); // stored into the prank half
    await waitFor(() => slotInfo(c, 30)?.id === "minecraft:gold_ingot", TEST_DELAY + 60);
    return c;
}

test("chunk border: prank half stays loaded, normal half's chunk unloads", async () => {
    const { xa, xb, z } = CB;
    if (!check("both chunks loaded", await cbSetup())) return;
    placePrankByScript(xa, z);
    if (!check("prank half registered", PC.registerChest(block(xa, Y, z)))) return cbCleanup();
    block(xb, Y, z).setPermutation(BlockPermutation.resolve(CHEST, { "minecraft:cardinal_direction": "north" }));
    PC.registry.get(key(xa, Y, z)).joined = true; // as if a player had placed it: after a command nobody can say which half is ours
    if (!check("paired across the chunk border", await waitFor(() => container(xa, Y, z)?.size === 54, 60), container(xa, Y, z)?.size)) return cbCleanup();
    await sleep(25);
    const c = container(xa, Y, z);
    c.setItem(0, new ItemStack("minecraft:diamond", 4));   // prank half (first: 0–26)
    c.setItem(30, new ItemStack("minecraft:diamond", 5));  // normal half (27–53)
    await sleep(TEST_DELAY + 45);
    check("both downgraded once", slotInfo(c, 0)?.id === "minecraft:gold_ingot" && slotInfo(c, 30)?.id === "minecraft:gold_ingot", [slotInfo(c, 0), slotInfo(c, 30)]);
    const r = await cbUnloadAndReload("pc_cb_b", xb, xa);
    await sleep(TEST_DELAY + 45);
    const c2 = container(xa, Y, z);
    check("prank half's gold not downgraded again", slotInfo(c2, 0)?.id === "minecraft:gold_ingot", slotInfo(c2, 0));
    check("normal half's gold not downgraded again", slotInfo(c2, 30)?.id === "minecraft:gold_ingot", { slot30: slotInfo(c2, 30), sizesWhileUnloaded: r.during });
    check("still the first half", PC.registry.get(key(xa, Y, z))?.half === 0, cbState(xa));
    await cbCleanup();
});

test("chunk border: prank half joined a normal chest, the normal half's chunk unloads", async () => {
    const { xa, xb, z } = CB;
    if (!check("both chunks loaded", await cbSetup())) return;
    const c = await cbJoinedFixture();
    if (!check("prank half joined the victim's chest as the second half", c, cbState(xb))) return cbCleanup();
    check("victim's diamonds protected, new diamonds pranked", slotInfo(c, 0)?.id === "minecraft:diamond" && slotInfo(c, 30)?.id === "minecraft:gold_ingot", [slotInfo(c, 0), slotInfo(c, 30)]);
    const r = await cbUnloadAndReload("pc_cb_a", xa, xb);
    await sleep(TEST_DELAY + 45);
    const c2 = container(xb, Y, z);
    check("victim's diamonds still protected", slotInfo(c2, 0)?.id === "minecraft:diamond", { slot0: slotInfo(c2, 0), sizesWhileUnloaded: r.during });
    check("prank half's gold not downgraded again", slotInfo(c2, 30)?.id === "minecraft:gold_ingot", slotInfo(c2, 30));
    check("still the second half", PC.registry.get(key(xb, Y, z))?.half === 1, cbState(xb));
    await cbCleanup();
});

test("chunk border: a half that reads as single while the neighbour chunk is unloaded is not taken as split", async () => {
    // Right after a world load BDS 1.26.70.3 can report one half of a double chest as single (27 slots) until the
    // other half's chunk loads; the add-on must not shift the saved slots then (they would be re-pranked when the
    // halves pair again). Simulated from the add-on's side: a single prank chest whose saved state says "second
    // half of a double chest" (size 54, half 1, a stack in slot 30) while the neighbour's chunk is unloaded.
    const { xa, xb, z } = CB;
    if (!check("both chunks loaded", await cbSetup())) return;
    PC.settings.delay = 12000; // no downgrade during the test
    placePrankByScript(xb, z);
    if (!check("prank chest registered", PC.registerChest(block(xb, Y, z)) && PC.registry.has(key(xb, Y, z)))) return cbCleanup();
    container(xb, Y, z).setItem(3, new ItemStack("minecraft:gold_ingot", 2));
    await waitFor(() => PC.registry.get(key(xb, Y, z))?.slots.has(3), 60);
    const st = PC.registry.get(key(xb, Y, z));
    const e = st?.slots.get(3);
    if (!check("the stack in slot 3 is tracked", e, cbState(xb))) { PC.settings.delay = TEST_DELAY; return cbCleanup(); }
    cmd("tickingarea remove pc_cb_a");
    const unloaded = await waitFor(() => !block(xa, Y, z), 600, 5);
    if (!check("the neighbour's chunk unloaded", unloaded)) { PC.settings.delay = TEST_DELAY; return cbCleanup(); }
    st.slots.delete(3);
    st.slots.set(30, e);
    st.sz = 54;
    st.half = 1;
    await sleep(50); // two regular polls
    check("while the neighbour is unloaded: nothing shifted (size 54, second half, slot 30)",
        st.sz === 54 && st.half === 1 && st.slots.has(30) && !st.slots.has(3), cbState(xb));
    cbArea("pc_cb_a", xa);
    await waitFor(() => block(xa, Y, z), 600, 10);
    await waitFor(() => st.sz === 27, 100, 5);
    check("once the neighbour is loaded (no chest there): single again, slot 30 → 3",
        st.sz === 27 && st.half === 0 && st.slots.has(3) && !st.slots.has(30), cbState(xb));
    PC.settings.delay = TEST_DELAY;
    await cbCleanup();
});

test("chunk border: the shuffling half keeps its place while the neighbour chunk is unloaded", async () => {
    // the same as above for the record of a P-Shuffler: taken for the first half it would mix up its neighbour's things
    const { xa, xb, z } = CB;
    if (!check("both chunks loaded", await cbSetup())) return;
    block(xb, Y, z).setPermutation(BlockPermutation.resolve(CHEST, { "minecraft:cardinal_direction": "north" }));
    PC.place(block(xb, Y, z), "shuffle");
    const t = PC.tricks.all.get(key(xb, Y, z)), raw = () => world.getDynamicProperty(`prankchest:trick|${key(xb, Y, z)}`), SECOND = '{"v":1,"k":"shuffle","h":1}';
    check("a single one", t?.half === 0 && raw() === '{"v":1,"k":"shuffle"}', raw());
    cmd("tickingarea remove pc_cb_a");
    if (check("the neighbour's chunk unloaded", await waitFor(() => !block(xa, Y, z), 600, 5))) {
        t.half = 1;
        world.setDynamicProperty(`prankchest:trick|${key(xb, Y, z)}`, SECOND);
        await sleep(50); // two regular polls
        check("while the neighbour is unloaded: still the second half", container(xb, Y, z)?.size === 27 && t.half === 1 && raw() === SECOND, { half: t.half, raw: raw() });
        cbArea("pc_cb_a", xa);
        await waitFor(() => block(xa, Y, z), 600, 10);
        await waitFor(() => t.half === 0, 100, 5);
        check("once the neighbour is loaded (no chest there): a chest of its own", t.half === 0 && raw() === '{"v":1,"k":"shuffle"}', { half: t.half, raw: raw() });
    }
    await cbCleanup();
    PC.tricks.remove(key(xb, Y, z));
});

// ── v0.5: settings, /prankchest: commands, P-Book ──────────────────────────────
const SETTINGS_PROP = "prankchest:settings";

test("settings: v0.4 format is read, saved as v2 (diff-only)", async () => {
    world.setDynamicProperty(SETTINGS_PROP, '{"delay":2400,"debug":true}');
    PC.loadSettings();
    check("v0.4 delay and debug read, sound defaults to off", PC.settings.delay === 2400 && PC.settings.debug === true && PC.settings.sound === false,
        { ...PC.settings });
    PC.saveSettings();
    const raw = world.getDynamicProperty(SETTINGS_PROP);
    check("saved as v2 with only what differs from the defaults", raw === '{"v":2,"delay":2400,"debug":true}', raw);
    world.setDynamicProperty(SETTINGS_PROP, '{"v":2,"sound":true,"futureOption":7}');
    PC.loadSettings();
    PC.saveSettings();
    const raw2 = JSON.parse(String(world.getDynamicProperty(SETTINGS_PROP)));
    check("unknown keys survive, missing values are defaults", PC.settings.delay === 1000 && PC.settings.sound === true && raw2.futureOption === 7,
        { settings: { ...PC.settings }, raw2 });
    world.setDynamicProperty(SETTINGS_PROP, "{broken");
    PC.loadSettings();
    check("unreadable settings → defaults", PC.settings.delay === 1000 && PC.settings.sound === false, { ...PC.settings });
    PC.settings.sound = false;
    PC.settings.delay = TEST_DELAY;
    PC.settings.debug = true;
    PC.saveSettings();
});

test("commands: /prankchest:delay, :sound, :status work without cheats flags", async () => {
    const run = (c) => {
        try {
            return dim.runCommand(c)?.successCount ?? 0;
        } catch (e) {
            info("command threw", `${c}: ${e}`);
            return -1;
        }
    };
    run("prankchest:delay 30");
    await sleep(2);
    check("/prankchest:delay 30 → 30 s", PC.settings.delay === 600, PC.settings.delay);
    run("prankchest:delay 1.5 m");
    await sleep(2);
    check("/prankchest:delay 1.5 m → 90 s", PC.settings.delay === 1800, PC.settings.delay);
    run("prankchest:delay 2 min");
    await sleep(2);
    check("/prankchest:delay 2 min → 2 min", PC.settings.delay === 2400, PC.settings.delay);
    run("prankchest:delay 1.5");
    await sleep(2);
    check("/prankchest:delay 1.5 → 1.5 s", PC.settings.delay === 30, PC.settings.delay);
    run("prankchest:delay 2 min");
    await sleep(2);
    const bad = run("prankchest:delay soon");
    await sleep(2);
    check("/prankchest:delay soon → rejected, unchanged", PC.settings.delay === 2400 && bad <= 0, { delay: PC.settings.delay, bad });
    const range = run("prankchest:delay 25 h");
    await sleep(2);
    check("/prankchest:delay 25 h → out of range, unchanged", PC.settings.delay === 2400 && range <= 0, { delay: PC.settings.delay, range });
    run("prankchest:sound on");
    await sleep(2);
    check("/prankchest:sound on", PC.settings.sound === true);
    check("/prankchest:status runs", run("prankchest:status") === 1);
    const stored = JSON.parse(String(world.getDynamicProperty(SETTINGS_PROP)));
    check("command changes are saved", stored.delay === 2400 && stored.sound === true, stored);
    run("prankchest:sound off");
    await sleep(2);
    check("/prankchest:sound off (the default: not stored)", PC.settings.sound === false &&
        JSON.parse(String(world.getDynamicProperty(SETTINGS_PROP))).sound === undefined);
    PC.settings.delay = TEST_DELAY;
    PC.saveSettings();
});

/** Count of `id` in a player's inventory. */
function invCount(p, id) {
    const c = p.getComponent("minecraft:inventory").container;
    let n = 0;
    for (let i = 0; i < c.size; i++) if (c.getItem(i)?.typeId === id) n += c.getItem(i).amount;
    return n;
}

test("P-Book: rights, giving it out once, a full inventory", async () => {
    const BOOK = PC.BOOK_ITEM;
    const member = spawnSim("pc_member", 6, 12, 0);
    const op = spawnSim("pc_op", 10, 12, 0);
    await sleep(5);
    info("simulated player permission levels", { player: member.playerPermissionLevel, command: member.commandPermissionLevel });
    check("a fresh player is not an operator", !PC.isAdmin(member), { player: member.playerPermissionLevel, command: member.commandPermissionLevel });
    try {
        op.commandPermissionLevel = CommandPermissionLevel.GameDirectors;
    } catch (e) {
        info("could not set commandPermissionLevel", String(e));
    }
    if (!check("a player with operator command rights is an admin", PC.isAdmin(op), { command: op.commandPermissionLevel })) return;
    world.setDynamicProperty(PC.PROP_BOOK_GIVEN, undefined);
    check("auto-give skips non-operators", PC.autoGiveBook(member) === false && invCount(member, BOOK) === 0);
    check("auto-give: the first operator gets the book", PC.autoGiveBook(op) === true && invCount(op, BOOK) === 1, invCount(op, BOOK));
    check("auto-give happens once per world", PC.autoGiveBook(op) === false && invCount(op, BOOK) === 1 &&
        world.getDynamicProperty(PC.PROP_BOOK_GIVEN) === true);
    const it = op.getComponent("minecraft:inventory").container;
    let slot = -1;
    for (let i = 0; i < it.size; i++) if (it.getItem(i)?.typeId === BOOK) slot = i;
    check("the book is kept on death", slot >= 0 && it.getItem(slot).keepOnDeath === true);
    // an operator gives it to a member by command
    const n = dim.runCommand("prankchest:book pc_member")?.successCount;
    await sleep(3);
    check("/prankchest:book <player> gives the book", invCount(member, BOOK) === 1, { n, count: invCount(member, BOOK) });
    // full inventory: comes later
    const full = spawnSim("pc_full", 14, 12, 0);
    const fc = full.getComponent("minecraft:inventory").container;
    const fill = () => { for (let i = 0; i < fc.size; i++) fc.setItem(i, new ItemStack("minecraft:dirt", 64)); };
    const given = () => world.getDynamicProperty(PC.PROP_BOOK_GIVEN);
    fill();
    await sleep(45); // the add-on itself greets whoever has joined, 40 ticks later: not in the middle of this
    PC.giveBook(full);
    check("full inventory: no book yet, it is pending", invCount(full, BOOK) === 0 && PC.pendingBooks().has(full.id));
    fc.setItem(5, undefined);
    const got = await waitFor(() => invCount(full, BOOK) === 1, 100);
    check("full inventory: the book arrives once there is room", got && !PC.pendingBooks().has(full.id), invCount(full, BOOK));
    // the automatic book is "given" only once it really arrived
    full.commandPermissionLevel = CommandPermissionLevel.GameDirectors;
    fill();
    world.setDynamicProperty(PC.PROP_BOOK_GIVEN, undefined);
    PC.autoGiveBook(full);
    check("automatic book pending in a full inventory: not marked as given yet", given() === undefined && PC.pendingBooks().has(full.id));
    PC.pendingBooks().delete(full.id); // as after a restart
    fc.setItem(7, undefined);
    PC.welcome(full);
    check("…and on the next join it is offered again and arrives", invCount(full, BOOK) === 1 && given() === true, invCount(full, BOOK));
    // the console is quicker: one book, and it is the automatic one
    fill();
    world.setDynamicProperty(PC.PROP_BOOK_GIVEN, undefined);
    PC.autoGiveBook(full);
    const asked = dim.runCommand("prankchest:book pc_full")?.successCount;
    await sleep(3);
    fc.setItem(8, undefined);
    const one = await waitFor(() => invCount(full, BOOK) === 1, 100);
    PC.welcome(full);
    check("a command while the automatic book is pending: one book comes, and it counts as the automatic one", asked === 1 && one && invCount(full, BOOK) === 1 &&
        given() === true && !PC.pendingBooks().has(full.id), { asked, books: invCount(full, BOOK), given: given() });
    // …for an operator. One for somebody else leaves the first operator's where it is
    world.setDynamicProperty(PC.PROP_BOOK_GIVEN, undefined);
    const had = [invCount(member, BOOK), invCount(op, BOOK)];
    dim.runCommand("prankchest:book pc_member");
    await sleep(3);
    check("a book by command for a Member isn't the automatic one", invCount(member, BOOK) === had[0] + 1 && given() === undefined, { had, now: invCount(member, BOOK), given: given() });
    dim.runCommand("prankchest:book pc_op");
    await sleep(3);
    check("…for an operator it is, as long as that one is due", invCount(op, BOOK) === had[1] + 1 && given() === true && PC.autoGiveBook(full) === false,
        { had, now: invCount(op, BOOK), given: given() });
    // one that a command promised, and the world is closed before there is room
    fill();
    PC.giveBook(full);
    PC.pendingBooks().delete(full.id); // as after a restart
    PC.welcome(full);
    check("a promised book is still owed after a restart", PC.pendingBooks().has(full.id) && invCount(full, BOOK) === 0);
    fc.setItem(9, undefined);
    check("…and arrives once there is room", await waitFor(() => invCount(full, BOOK) === 1, 100), invCount(full, BOOK));
    PC.welcome(full);
    await sleep(5);
    check("…once", invCount(full, BOOK) === 1 && !PC.pendingBooks().has(full.id), invCount(full, BOOK));
});

test("P-Book: tapping a chest — operators get the check, others open the chest", async () => {
    const BOOK = PC.BOOK_ITEM;
    const z = 14;
    // prank chest at 20, normal chest at 24, prank half joined to a normal chest at 28/29
    if (!check("prank chest fixture", placePrankByScriptAndRegister(20, z))) return;
    block(24, Y, z).setPermutation(BlockPermutation.resolve(CHEST, { "minecraft:cardinal_direction": "north" }));
    await sleep(25);
    container(20, Y, z).setItem(0, new ItemStack("minecraft:diamond", 3));
    await sleep(25);
    const info1 = PC.inspectInfo(block(20, Y, z));
    check("inspect: prank chest with a timer", info1.prank && !info1.double && info1.waiting === 1 && info1.nextIn > 0 && info1.nextIn <= PC.settings.delay, info1);
    const info2 = PC.inspectInfo(block(24, Y, z));
    check("inspect: normal chest", !info2.prank && info2.waiting === 0, info2);
    // a normal chest (first) + a prank chest joined to it (second half)
    block(28, Y, z).setPermutation(BlockPermutation.resolve(CHEST, { "minecraft:cardinal_direction": "north" }));
    await sleep(5);
    const { sim: joiner, ok } = await placePrank("pc_joiner", 29, z);
    if (check("joined double chest fixture", ok && container(29, Y, z)?.size === 54)) {
        const info3 = PC.inspectInfo(block(28, Y, z));
        check("inspect from the normal half: the double chest is pranked", info3.prank && info3.double && !info3.both, info3);
    }
    dropSim("pc_joiner");
    // taps
    const op = spawnSim("pc_op2", 20, z - 2, 0);
    op.commandPermissionLevel = CommandPermissionLevel.GameDirectors;
    op.setItem(new ItemStack(BOOK, 1), 0, true);
    const b = { ...stats };
    op.lookAtBlock({ x: 20, y: Y, z });
    await sleep(2);
    op.useItemInSlotOnBlock(0, { x: 20, y: Y, z }, Direction.North, { x: 0.5, y: 0.5, z: 0 });
    await sleep(6);
    try { op.stopInteracting(); } catch { /* */ }
    check("operator taps a chest with the book → chest check", stats.inspects - b.inspects === 1, { inspects: stats.inspects - b.inspects, opens: stats.bookOpens - b.bookOpens });
    await sleep(12);
    const member = spawnSim("pc_member2", 24, z - 2, 0);
    member.setItem(new ItemStack(BOOK, 1), 0, true);
    const b2 = { ...stats };
    member.lookAtBlock({ x: 24, y: Y, z });
    await sleep(2);
    member.useItemInSlotOnBlock(0, { x: 24, y: Y, z }, Direction.North, { x: 0.5, y: 0.5, z: 0 });
    await sleep(6);
    try { member.stopInteracting(); } catch { /* */ }
    check("member taps a chest with the book → no check (the chest just opens)", stats.inspects - b2.inspects === 0 && stats.bookOpens - b2.bookOpens === 0,
        { inspects: stats.inspects - b2.inspects, opens: stats.bookOpens - b2.bookOpens });
    await sleep(12);
    const b3 = { ...stats };
    await useOnFloor(member, 0, 24, z - 3);
    check("tapping the floor with the book opens it (anyone)", stats.bookOpens - b3.bookOpens === 1, { opens: stats.bookOpens - b3.bookOpens });
    await sleep(12);
    const b4 = { ...stats };
    try {
        member.useItemInSlot(0);
    } catch (e) {
        info("useItemInSlot threw", String(e));
    }
    await sleep(6);
    try { member.stopUsingItem(); } catch { /* */ }
    info("using the book in the air (afterEvents.itemUse)", { opens: stats.bookOpens - b4.bookOpens });
    for (const x of [20, 24, 28, 29]) cmd(`setblock ${x} ${Y} ${z} air`);
});

function placePrankByScriptAndRegister(x, z) {
    block(x, Y, z).setPermutation(BlockPermutation.resolve(CHEST, { "minecraft:cardinal_direction": "north" }));
    PC.registerChest(block(x, Y, z));
    return PC.registry.has(key(x, Y, z));
}

test("P-Book is never downgraded in a prank chest", async () => {
    const z = 14;
    if (!check("fixture", placePrankByScriptAndRegister(34, z))) return;
    await sleep(25);
    const c = container(34, Y, z);
    c.setItem(0, new ItemStack(PC.BOOK_ITEM, 1));
    c.setItem(1, new ItemStack("minecraft:diamond", 1));
    await sleep(TEST_DELAY + 45);
    check("diamond downgraded (the chest works)", slotInfo(c, 1)?.id === "minecraft:gold_ingot", slotInfo(c, 1));
    check("the P-Book is untouched", slotInfo(c, 0)?.id === PC.BOOK_ITEM, slotInfo(c, 0));
    cmd(`setblock 34 ${Y} ${z} air`);
});

test("P-Book pages: names resolve, every section has content", async () => {
    const n = PC.nameOf("minecraft:diamond_sword");
    check("item names come from the game (localization key)", typeof n.translate === "string" && n.translate.length > 0, n);
    const s = PC.summary();
    check("summary counts chests", typeof s.chests === "number" && s.chests >= 0 && typeof s.waiting === "number", s);
});

// ── Scripted player: the in-game checklist (QUESTIONS.md V1–V9) ─────────────────
// Simulated players do what a player would (join, use the book, tap chests, store items, type
// commands). A headless server can't show forms, so the P-Book's form classes are swapped for
// recording fakes: every form is logged as `PRANK_E2E {"form":…}` (tests/e2e/render_forms.mjs
// turns them into readable pages) and answered by a script — press this button, type that. Each
// fake also feeds every call to a real server-ui builder (never shown), so content the real
// classes would reject fails the test. Chat messages to players are captured too.
const json = JSON.stringify;
const forms = [];
const formErrors = [];
/** @type {((rec: any) => any)[]} */
let answers = [];
const chats = [];

/** Does a RawMessage contain this lang key? */
function hasKey(m, key) {
    if (!m || typeof m !== "object") return false;
    if (m.translate === key) return true;
    if (m.with && hasKey(m.with, key)) return true;
    return Array.isArray(m.rawtext) && m.rawtext.some((x) => hasKey(x, key));
}
/** The {translate: key} node inside a RawMessage (to read its arguments). */
function nodeOf(m, key) {
    if (!m || typeof m !== "object") return undefined;
    if (m.translate === key) return m;
    for (const x of [m.with, ...(Array.isArray(m.rawtext) ? m.rawtext : [])]) {
        const r = nodeOf(x, key);
        if (r) return r;
    }
    return undefined;
}
/** Plain text of a RawMessage's {text} parts. */
function textOf(m) {
    if (!m || typeof m !== "object") return typeof m === "string" ? m : "";
    if (Array.isArray(m)) return m.map(textOf).join(""); // with: ["50"]
    let s = m.text ?? "";
    if (m.with) s += textOf(m.with);
    if (Array.isArray(m.rawtext)) s += m.rawtext.map(textOf).join("");
    return s;
}
/** Argument i of the translate node `key` inside m, as text. */
const argOf = (m, key, i) => textOf(nodeOf(m, key)?.with?.rawtext?.[i]);
/** A duration (durationRaw) as "50 s" / "1 min 30 s" — units kept, to compare with durationText. */
function durText(m) {
    const walk = (x) => {
        if (!x || typeof x !== "object") return "";
        if (typeof x.translate === "string" && x.translate.startsWith("prankchest.time.")) return `${textOf(x.with)} ${x.translate.slice("prankchest.time.".length)}`;
        return (x.text ?? "") + (Array.isArray(x.rawtext) ? x.rawtext.map(walk).join("") : "");
    };
    return walk(m).trim();
}
/** Duration argument i of the translate node `key` inside m, as "50 s". */
const durArg = (m, key, i) => durText(nodeOf(m, key)?.with?.rawtext?.[i]);
/** Number of lines of a body (lines() joins with {text:"\n"}). */
const lineCount = (m) => (textOf(m).match(/\n/g)?.length ?? 0) + 1;
/** The rows of a body, each as its texts and {lang keys} in order, without colours. */
function rowsOf(m) {
    const all = (x) => (typeof x === "string" ? x : !x ? "" : Array.isArray(x) ? x.map(all).join("")
        : (x.translate ? `{${x.translate}}` : "") + all(x.text) + all(x.with) + all(x.rawtext));
    return all(m).replace(/§./g, "").split("\n");
}
/** Every {text} part (to find raw item ids that should have been names). */
function texts(m, acc = []) {
    if (!m || typeof m !== "object") return acc;
    if (typeof m.text === "string") acc.push(m.text);
    if (m.with) texts(m.with, acc);
    if (Array.isArray(m.rawtext)) for (const x of m.rawtext) texts(x, acc);
    return acc;
}

let missedAnswers = 0;
function recordForm(kind, f, player) {
    const rec = { kind, player: player?.name, title: f._title, body: f._body, buttons: f._buttons, fields: f._fields, b1: f._b1, b2: f._b2 };
    forms.push(rec);
    out({ test: currentTest, form: rec });
    // the real show() can't run in read-only mode (before-events, command callbacks): a write tells
    try {
        world.setDynamicProperty("prankchest_test:rw", system.currentTick);
    } catch (e) {
        formErrors.push(`show() of ${kind} called in read-only mode: ${e}`);
    }
    // texts the engine would reject when showing (RawMessageError): the action bar parses them too
    for (const m of [rec.title, rec.body, ...(rec.buttons ?? []).map((b) => b.text), rec.b1, rec.b2, ...(rec.fields ?? []).map((x) => x.label)]) {
        if (m === undefined) continue;
        try {
            player.onScreenDisplay.setActionBar(m);
        } catch (e) {
            formErrors.push(`RawMessage rejected: ${JSON.stringify(m).slice(0, 160)}: ${e}`);
        }
    }
    const a = answers.shift();
    let r;
    try {
        r = a ? a(rec) : undefined;
    } catch (e) {
        info("form answer failed", String(e));
    }
    if (a && r === undefined) missedAnswers++;
    return Promise.resolve(r ?? { canceled: true, cancelationReason: "UserClosed" });
}
/** Call the same builder method on the real class (never shown): catches content it rejects. */
function shadow(f, method, args) {
    try {
        f._real[method](...args);
    } catch (e) {
        formErrors.push(`${method}(${JSON.stringify(args).slice(0, 200)}): ${e}`);
    }
}
class FakeAction {
    constructor() { this._buttons = []; this._real = new RealActionFormData(); }
    title(t) { shadow(this, "title", [t]); this._title = t; return this; }
    body(b) { shadow(this, "body", [b]); this._body = b; return this; }
    button(text, icon) { shadow(this, "button", icon === undefined ? [text] : [text, icon]); this._buttons.push({ text, icon }); return this; }
    header(t) { shadow(this, "header", [t]); return this; }
    label(t) { shadow(this, "label", [t]); return this; }
    divider() { return this; }
    show(p) { return recordForm("action", this, p); }
}
class FakeModal {
    constructor() { this._fields = []; this._real = new RealModalFormData(); }
    title(t) { shadow(this, "title", [t]); this._title = t; return this; }
    textField(label, placeholder, o) {
        shadow(this, "textField", o === undefined ? [label, placeholder] : [label, placeholder, o]);
        this._fields.push({ type: "text", label, placeholder, def: o?.defaultValue });
        return this;
    }
    toggle(label, o) { shadow(this, "toggle", o === undefined ? [label] : [label, o]); this._fields.push({ type: "toggle", label }); return this; }
    slider() { return this; }
    dropdown() { return this; }
    header() { return this; }
    label() { return this; }
    divider() { return this; }
    submitButton(t) { shadow(this, "submitButton", [t]); return this; }
    show(p) { return recordForm("modal", this, p); }
}
class FakeMessage {
    constructor() { this._real = new RealMessageFormData(); }
    title(t) { shadow(this, "title", [t]); this._title = t; return this; }
    body(b) { shadow(this, "body", [b]); this._body = b; return this; }
    button1(t) { shadow(this, "button1", [t]); this._b1 = t; return this; }
    button2(t) { shadow(this, "button2", [t]); this._b2 = t; return this; }
    show(p) { return recordForm("message", this, p); }
}
const FAKE_UI = { ActionFormData: FakeAction, ModalFormData: FakeModal, MessageFormData: FakeMessage };

// chat: wrap Player.prototype.sendMessage (SimulatedPlayer extends Player)
const CHAT = { ok: false, orig: undefined };
function captureChat(on) {
    try {
        if (on && !CHAT.orig) {
            const orig = Player.prototype.sendMessage;
            Player.prototype.sendMessage = function (m) {
                try { chats.push({ player: this.name, message: m, test: currentTest }); } catch { /* */ }
                return orig.call(this, m);
            };
            CHAT.orig = orig;
            CHAT.ok = false; // proven by a probe message (ensurePlayers / V1)
        } else if (!on && CHAT.orig) {
            Player.prototype.sendMessage = CHAT.orig;
            CHAT.orig = undefined;
        }
    } catch (e) {
        info("chat capture not possible", String(e));
        CHAT.ok = false;
    }
}
/** Send a probe through the wrapper: only then are the chat checks meaningful. */
function proveChat(p) {
    const n = chats.length;
    try { p.sendMessage({ translate: "prankchest_test.probe" }); } catch { /* */ }
    CHAT.ok = chats.length === n + 1;
    return CHAT.ok;
}
/** Chat messages since index `from` to player `name` that contain lang key `key`. */
const chatWith = (from, name, key) => chats.slice(from).filter((c) => c.player === name && hasKey(c.message, key));

// answers
const press = (key) => (rec) => {
    const i = (rec.buttons ?? []).findIndex((b) => hasKey(b.text, key));
    return i < 0 ? undefined : { canceled: false, selection: i };
};
const pressAt = (i, titleKey) => (rec) => (rec.kind === "action" && (!titleKey || hasKey(rec.title, titleKey)) && i < rec.buttons.length ? { canceled: false, selection: i } : undefined);
const typeIn = (text) => (rec) => (rec.kind === "modal" ? { canceled: false, formValues: [text] } : undefined);
// server-ui: MessageFormData button1 → selection 0, button2 → selection 1 (book.js resets on 1)
const confirmYes = (rec) => (rec.kind === "message" ? { canceled: false, selection: 1 } : undefined);
const confirmNo = (rec) => (rec.kind === "message" ? { canceled: false, selection: 0 } : undefined);
const busy = () => ({ canceled: true, cancelationReason: "UserBusy" });

/** Start something that opens the book, answer the forms in order, return the forms shown. */
async function drive(start, script) {
    answers = [...script];
    const from = forms.length, errs = formErrors.length, missed0 = missedAnswers;
    await start();
    await waitFor(() => answers.length === 0, 80, 1);
    await sleep(14); // the form after the script is closed; > the book's 10-tick debounce
    const left = answers.length + (missedAnswers - missed0); // not reached, or reached the wrong form
    answers = [];
    return { shown: forms.slice(from), left, errors: formErrors.slice(errs) };
}
const titled = (list, key) => list.filter((f) => hasKey(f.title, key));
const buttonKeys = (f, keys) => keys.map((k) => (f?.buttons ?? []).some((b) => hasKey(b.text, k)));
const BOOK_SLOT = (p) => {
    const c = p.getComponent("minecraft:inventory").container;
    for (let i = 0; i < 9; i++) if (c.getItem(i)?.typeId === PC.BOOK_ITEM) return i;
    return -1;
};
async function useInAir(p) {
    const slot = BOOK_SLOT(p);
    p.selectedSlotIndex = slot;
    p.useItemInSlot(slot);
    await sleep(3);
    try { p.stopUsingItem(); } catch { /* */ }
}
async function tapBlock(p, x, y, z, face = Direction.North) {
    const slot = BOOK_SLOT(p);
    p.selectedSlotIndex = slot;
    p.lookAtBlock({ x, y, z });
    await sleep(2);
    const fl = face === Direction.Up ? { x: 0.5, y: 1, z: 0.5 } : { x: 0.5, y: 0.5, z: 0 };
    p.useItemInSlotOnBlock(slot, { x, y, z }, face, fl);
    await sleep(4);
    try { p.stopInteracting(); } catch { /* */ }
}
const runAs = (p, c) => {
    try {
        return p.runCommand(c)?.successCount ?? 0;
    } catch (e) {
        info("command refused", `${p.name}: ${c}: ${e}`);
        return -1;
    }
};
const storedSettings = () => JSON.parse(String(world.getDynamicProperty("prankchest:settings") ?? "{}"));

const SP = { host: undefined, guest: undefined, z: 18, opBy: undefined };
const MAIN = ["P-Chest", "P-Chomper", "P-Shuffler", "prankchest.book.btn.tips"];
const MAIN_OP = [...MAIN, "prankchest.book.btn.settings"];
/** The P-Chest's chapter. */
const WORSE = ["prankchest.book.btn.how", "prankchest.book.btn.wbw", "prankchest.book.btn.safe", "prankchest.book.btn.back"];
const WORSE_OP = ["P-Chest", "prankchest.book.btn.delay", ...WORSE]; // the first one is its switch
/** Has the form these buttons in this order, and no others? */
const buttonsAre = (f, keys) => f?.buttons?.length === keys.length && keys.every((k, i) => hasKey(f.buttons[i].text, k));

/** Make `p` an operator the way a real server does (/op), else through its command level. */
async function makeOperator(p) {
    cmd(`op "${p.name}"`);
    const byOp = await waitFor(() => p.playerPermissionLevel === PlayerPermissionLevel.Operator, 20, 1);
    if (!byOp) p.commandPermissionLevel = CommandPermissionLevel.GameDirectors;
    return byOp ? "op" : "commandPermissionLevel";
}
function scriptedStart() {
    useFormClasses(FAKE_UI);
    captureChat(true);
}
function scriptedEnd() {
    useFormClasses(undefined);
    captureChat(false);
}
/** The host (operator) and the guest (Member), each with a book — for running one V-test alone. */
async function ensurePlayers() {
    scriptedStart();
    const alive = (p) => { try { return !!p && p.isValid; } catch { return false; } };
    if (!alive(SP.host)) {
        SP.host = spawnSim("pc_host", 4, SP.z - 2, 0);
        SP.opBy = await makeOperator(SP.host);
    }
    if (!alive(SP.guest)) SP.guest = spawnSim("pc_guest", 10, SP.z - 2, 0);
    for (const p of [SP.host, SP.guest]) if (BOOK_SLOT(p) < 0) PC.giveBook(p);
    await sleep(2);
    check("chat capture works (the chat checks below are real)", proveChat(SP.host));
    return BOOK_SLOT(SP.host) >= 0 && BOOK_SLOT(SP.guest) >= 0;
}
function resetSettings(delay = 1000) {
    PC.settings.delay = delay;
    PC.settings.sound = false;
    PC.settings.worse = PC.settings.bite = PC.settings.shuffle = true;
    PC.saveSettings();
}

test("player V1: the host gets the P-Book by joining, guests don't", async () => {
    scriptedStart();
    resetSettings();
    for (const n of ["pc_host", "pc_guest"]) dropSim(n);
    world.setDynamicProperty(PC.PROP_BOOK_GIVEN, undefined);
    world.setDynamicProperty("prankchest:version", undefined); // nobody has read yet which version runs here
    const c0 = chats.length;
    // a Member joins first: nothing, and the world doesn't count the book as given
    SP.guest = spawnSim("pc_guest", 10, SP.z - 2, 0);
    await sleep(70);
    check("V1 a Member who joins gets no book (and it isn't marked as given)", invCount(SP.guest, PC.BOOK_ITEM) === 0 &&
        world.getDynamicProperty(PC.PROP_BOOK_GIVEN) === undefined);
    const b = { ...stats };
    SP.host = spawnSim("pc_host", 4, SP.z - 2, 0);
    SP.opBy = await makeOperator(SP.host); // the host of a world is an operator
    // Verified on BDS 1.26.13.1/1.26.66.1: /op run by a script doesn't make a simulated player an Operator
    // (playerPermissionLevel stays Member), so the simulated host is an operator through its command level;
    // the real host's path (playerPermissionLevel Operator) is the manual V1 check.
    info("V1 how the simulated host became an operator", { by: SP.opBy, player: SP.host.playerPermissionLevel, command: SP.host.commandPermissionLevel,
        note: SP.opBy === "op" ? "real /op path" : "/op from a script has no effect on simulated players — the Operator path is checked by hand (V1)" });
    proveChat(SP.guest);
    const got = await waitFor(() => invCount(SP.host, PC.BOOK_ITEM) === 1, 120);
    check("V1 a few seconds after joining the host has the P-Book (the real playerSpawn path)", got, { booksGiven: stats.booksGiven - b.booksGiven });
    check("V1 marked as given once per world", world.getDynamicProperty(PC.PROP_BOOK_GIVEN) === true);
    if (CHAT.ok) check("V1 chat: «Тебе выдана P-книга…» (welcome) to the host only", chatWith(c0, "pc_host", "prankchest.book.welcome").length === 1 &&
        chatWith(c0, "pc_guest", "prankchest.book.welcome").length === 0, chats.slice(c0));
    const works = (from, name) => chatWith(from, name, "prankchest.version.works").map((c) => argOf(c.message, "prankchest.version.works", 0));
    if (CHAT.ok) check("V1 chat: which version runs, with its number, once, to the host only", JSON.stringify(works(c0, "pc_host")) === JSON.stringify([VERSION]) &&
        works(c0, "pc_guest").length === 0 && world.getDynamicProperty("prankchest:version") === VERSION, chats.slice(c0));
    // the usual update: 0.5.1 has given its book in this world and left no note about a version
    world.setDynamicProperty("prankchest:version", undefined);
    const c1 = chats.length;
    const first = spawnSim("pc_first", 16, SP.z - 2, 0);
    await makeOperator(first);
    await sleep(70);
    if (CHAT.ok) check("V1 after an update from 0.5.1 the first operator reads which version runs, and gets no second book", JSON.stringify(works(c1, "pc_first")) === JSON.stringify([VERSION]) &&
        chatWith(c1, "pc_first", "prankchest.book.welcome").length === 0 && invCount(first, PC.BOOK_ITEM) === 0 && works(c1, "pc_host").length === 0, chats.slice(c1));
    const news = (from, name) => chatWith(from, name, "prankchest.news.v06").length;
    if (CHAT.ok) check("V1 …and that there are two more chests", news(c1, "pc_first") === 1 && news(c0, "pc_host") === 1 && news(c0, "pc_guest") === 0, chats.slice(c0));
    // the note of 0.5.2, then of 0.6.0, the trial build: the version is told each time, the news only once
    for (const [last, expected] of [["0.5.2", 1], ["0.6.0", 0], [VERSION, -1]]) {
        world.setDynamicProperty("prankchest:version", last);
        const c = chats.length;
        PC.confirmVersion(first);
        if (CHAT.ok) check(`V1 a world that last ran ${last}: ${expected < 0 ? "nothing to say" : `the version${expected ? " and the news" : ", no news"}`}`,
            works(c, "pc_first").length === (expected < 0 ? 0 : 1) && news(c, "pc_first") === Math.max(0, expected) && world.getDynamicProperty("prankchest:version") === VERSION, chats.slice(c));
    }
    dropSim("pc_first");
    const slot = BOOK_SLOT(SP.host);
    check("V1 the book sits in the hotbar and is kept on death", slot >= 0 &&
        SP.host.getComponent("minecraft:inventory").container.getItem(slot).keepOnDeath === true, slot);
    check("V1 chat capture works (else the chat checks are skipped)", CHAT.ok);
    check("V1 every /prankchest: command is registered for operators, without cheats", COMMAND_DEFS.length === 6 &&
        COMMAND_DEFS.every((d) => d.permissionLevel === CommandPermissionLevel.GameDirectors && d.cheatsRequired === false && d.name.startsWith("prankchest:")),
        COMMAND_DEFS.map((d) => [d.name, d.permissionLevel, d.cheatsRequired]));
}, { nocheats: true });

test("player V2: opening the book (use, tap the ground, chat still open)", async () => {
    if (!check("players with books", await ensurePlayers())) return;
    resetSettings();
    const host = SP.host;
    const x = 46, z = SP.z;
    placePrankByScriptAndRegister(x, z); // one chest with one waiting stack, for the counters
    await sleep(25);
    container(x, Y, z).setItem(0, new ItemStack("minecraft:diamond", 2));
    await sleep(25);
    let r = await drive(() => useInAir(host), []);
    const main = titled(r.shown, "prankchest.book.title")[0];
    check("V2 using the book (the «Читать» button / right click) opens the main page", main && main.kind === "action", r.shown.length);
    check("V2 operator's main page: 5 buttons — the three chests, tips, settings", buttonsAre(main, MAIN_OP), main?.buttons?.map((b) => b.text));
    check("V2 every button has an icon", main?.buttons?.every((b) => typeof b.icon === "string" && b.icon.startsWith("textures/")), main?.buttons?.map((b) => b.icon));
    const s = PC.summary(), count = (f) => [0, 1, 2].map((i) => argOf(f?.body, "prankchest.book.count", i));
    check("V2 it says what this is, how to get one in Survival, and which version runs", hasKey(main?.body, "prankchest.book.three") && hasKey(main?.body, "prankchest.book.craft") &&
        !hasKey(main?.body, "prankchest.book.pick") && !hasKey(main?.body, "prankchest.book.find") && textOf(main?.title).includes(VERSION), main);
    check("V2 how many chests of each kind there are — the real numbers", json(count(main)) === json([s.chests, s.bite, s.shuffle].map(String)) &&
        s.chests === PC.registry.size && s.chests >= 1, { shown: count(main), summary: s });
    for (const [i, kind] of ["bite", "shuffle", "shuffle"].entries()) NEW.put(kind, x + 4 + 2 * i, z);
    r = await drive(() => useInAir(host), [press("P-Chest")]);
    const more = titled(r.shown, "prankchest.book.title")[0], worse = titled(r.shown, "P-Chest")[0];
    check("V2 one P-Chomper and two P-Shufflers more are counted", json(count(more)) === json([s.chests, s.bite + 1, s.shuffle + 2].map(String)), count(more));
    check("V2 the P-Chest's page: its switch, delay, how, what becomes what, never touched, back", buttonsAre(worse, WORSE_OP) && worse.buttons.slice(0, 5).every((b) => String(b.icon).startsWith("textures/")), worse?.buttons);
    check("V2 …its counters: P-chests, stacks waiting, delay 50 s — the real numbers", argOf(worse?.body, "prankchest.book.stats", 0) === String(s.chests) &&
        argOf(worse?.body, "prankchest.book.stats", 1) === String(s.waiting) && s.waiting >= 1 && durArg(worse?.body, "prankchest.book.stats", 2) === "50 s",
        { shown: [0, 1, 2].map((i) => argOf(worse?.body, "prankchest.book.stats", i)), summary: s });
    for (const i of [0, 1, 2]) cmd(`setblock ${x + 4 + 2 * i} ${Y} ${z} air`);
    r = await drive(() => tapBlock(host, 4, FLOOR_Y, SP.z - 3, Direction.Up), []);
    check("V2 tapping the ground with the book opens it too (touch screens)", titled(r.shown, "prankchest.book.title").length === 1, r.shown.length);
    const c0 = chats.length;
    r = await drive(() => useInAir(host), [busy, busy, busy, busy, busy, busy, busy, press("P-Chest")]);
    check("V2 while the screen is busy (chat open) the book waits, then opens", titled(r.shown, "prankchest.book.title").length === 8 &&
        titled(r.shown, "P-Chest").length === 1 && r.left === 0, r.shown.map((f) => f.title?.translate));
    if (CHAT.ok) check("V2 …and says once in chat to close it", chatWith(c0, "pc_host", "prankchest.book.close_chat").length === 1, chats.slice(c0).length);
    check("V2 the real form classes accept every page", formErrors.length === 0, formErrors);
    cmd(`setblock ${x} ${Y} ${z} air`);
});

test("player V14: the book hands out a chest, only in Creative, and it is in the hand", async () => {
    if (!check("players with books", await ensurePlayers())) return;
    const p = spawnSim("pc_take", 17, SP.z - 2, 0, GameMode.Creative);
    const c = p.getComponent("minecraft:inventory").container, options = [
        ["P-Chest", "worse", "prankchest:prank_chest", "prankchest.how.1.craft"],
        ["P-Chomper", "bite", "prankchest:biting_chest", "prankchest.chomper.craft"],
        ["P-Shuffler", "shuffle", "prankchest:shuffle_chest", "prankchest.shuffler.craft"],
    ];
    try {
        PC.giveBook(p);
        const slot = BOOK_SLOT(p), settings = json(PC.settings);
        for (const [name, kind, id] of options) {
            const btn = "prankchest.book.take." + kind;
            p.selectedSlotIndex = slot; // the book is in the hand
            const r = await drive(() => PC.book.openMain(p), [press(name), press(btn)]);
            check("V14 " + name + " in Creative: first action gives one, keeps the book and closes", r.left === 0 &&
                r.shown.length === 2 && hasKey(r.shown[0].body, "prankchest.book.three") && hasKey(r.shown[0].body, "prankchest.book.pick") &&
                hasKey(r.shown[1].buttons[0].text, btn) && invCount(p, id) === 1 && slot >= 0 && BOOK_SLOT(p) === slot, r.shown[1]);
            check("V14 …the chest is in the hand, not the book", p.selectedSlotIndex !== slot && c.getItem(p.selectedSlotIndex)?.typeId === id, p.selectedSlotIndex);
        }
        for (const [name, kind, , recipe] of options.slice(1)) {
            const r = await drive(() => PC.book.openMain(p), [press(name), press("prankchest.book.btn.craft")]);
            check("V14 " + name + " in Creative: its recipe is behind a button", r.left === 0 && !hasKey(r.shown[1]?.body, recipe) && hasKey(r.shown[2]?.body, recipe) &&
                buttonsAre(r.shown[2], ["prankchest.book.btn.back"]), r.shown[2]);
        }
        // Change game mode after the page has been sent and before the answer is processed.
        const late = await drive(() => PC.book.openKind(p, "bite"), [(page) => {
            p.setGameMode(GameMode.Survival);
            return press("prankchest.book.take.bite")(page);
        }]);
        check("V14 old Creative form refused in Survival", !late.left && invCount(p, options[1][2]) === 1, late);
        for (const [name, kind, , recipe] of options) {
            const r = await drive(() => PC.book.openMain(p), [press(name)]);
            check("V14 " + name + " in Survival: recipe, no item button", r.left === 0 && hasKey(r.shown[1]?.body, recipe) &&
                !buttonKeys(r.shown[1], ["prankchest.book.take." + kind])[0], r.shown[1]);
        }
        p.setGameMode(GameMode.Creative);
        const bite = options[1][2], only = (range, id, n) => { for (let i = 0; i < c.size; i++) if (i !== slot) c.setItem(i, i < range ? new ItemStack(id, n) : undefined); };
        const takes = async (kind) => { p.selectedSlotIndex = slot; await drive(() => PC.book.openKind(p, kind), [press("prankchest.book.take." + kind)]); };
        only(0);
        c.setItem(20, new ItemStack(bite, 5));
        await takes("bite");
        check("V14 some of them further down, room in the hotbar: another one there, in the hand", p.selectedSlotIndex < 9 && p.selectedSlotIndex !== slot &&
            c.getItem(p.selectedSlotIndex)?.typeId === bite && c.getItem(20)?.amount === 5 && invCount(p, bite) === 6, [p.selectedSlotIndex, c.getItem(20)?.amount]);
        only(9, "minecraft:stone", 7);
        await takes("bite");
        const book = Array.from({ length: c.size }, (_, i) => c.getItem(i)?.typeId).indexOf(PC.BOOK_ITEM);
        check("V14 a full hotbar: the chest and the book have changed places, nothing else has moved", p.selectedSlotIndex === slot && c.getItem(slot)?.typeId === bite &&
            book > 8 && invCount(p, "minecraft:stone") === 56 && invCount(p, bite) === 1, [p.selectedSlotIndex, c.getItem(slot)?.typeId, book]);
        c.swapItems(book, slot, c);
        only(c.size, "minecraft:stone", 64);
        const said = chats.length;
        await drive(() => PC.book.openKind(p, "shuffle"), [press("prankchest.book.take.shuffle")]);
        check("V14 no space: no replacement, no extra item, correct message", invCount(p, "minecraft:stone") === 64 * (c.size - 1) &&
            !invCount(p, options[2][2]) && BOOK_SLOT(p) === slot && chatWith(said, p.name, "prankchest.book.no_space").length === 1, chats.slice(said));
        c.setItem(slot === 1 ? 2 : 1, new ItemStack(options[2][2], 63));
        await drive(() => PC.book.openKind(p, "shuffle"), [press("prankchest.book.take.shuffle")]);
        check("V14 an existing stack has room for one more", invCount(p, options[2][2]) === 64 && BOOK_SLOT(p) === slot);
        check("V14 no changes to settings or pending book deliveries", json(PC.settings) === settings && !PC.pendingBooks().has(p.id));
    } finally {
        dropSim("pc_take");
    }
}, { nocheats: true });

test("player V3: every page of the book", async () => {
    if (!check("players with books", await ensurePlayers())) return;
    resetSettings();
    const host = SP.host;
    const BACK = press("prankchest.book.btn.back");
    let r = await drive(() => useInAir(host), [press("P-Chest"), press("prankchest.book.btn.how"), press("prankchest.book.btn.next"), press("prankchest.book.btn.next"),
        BACK, BACK, BACK, BACK]);
    const how = titled(r.shown, "prankchest.how.title");
    check("V3 How it works: 3 pages forward, Back, Back to the start, Back to the P-Chest's page, Back to the main page",
        how.length === 5 && r.left === 0 && titled(r.shown, "P-Chest").length === 2 && titled(r.shown, "prankchest.book.title").length === 2, how.map((f) => textOf(f.body).slice(-12)));
    check("V3 page 1 says how to craft it", hasKey(how[0]?.body, "prankchest.how.1.craft"));
    check("V3 page 2 (operator) names the current delay (50 s)", durArg(how[1]?.body, "prankchest.how.2.worse", 0) === "50 s", how[1]?.body);
    check("V3 page 3 (operator) tells that a broken P-chest drops a P-chest", hasKey(how[2]?.body, "prankchest.how.3.break"));
    check("V3 page numbers 1/3, 2/3, 3/3", [0, 1, 2].every((i) => argOf(how[i]?.body, "prankchest.book.page", 0) === String(i + 1) &&
        argOf(how[i]?.body, "prankchest.book.page", 1) === "3"));
    const SECTIONS = ["ingots", "ores", "blocks", "food", "tools", "armor", "horse", "stone", "other"];
    const script = [press("P-Chest"), press("prankchest.book.btn.wbw")];
    for (const s of SECTIONS) script.push(press(`prankchest.wbw.${s}`), press("prankchest.book.btn.back"));
    r = await drive(() => useInAir(host), script);
    const pages = SECTIONS.map((s) => titled(r.shown, `prankchest.wbw.${s}`)[0]);
    check("V3 What becomes what: all 9 sections open and go back to the list", r.left === 0 && pages.every(Boolean) &&
        titled(r.shown, "prankchest.wbw.title").length === SECTIONS.length + 1, SECTIONS.filter((s, i) => !pages[i]));
    check("V3 every section has 1–6 lines", pages.every((p) => p && lineCount(p.body) >= 1 && lineCount(p.body) <= 6), pages.map((p) => p && lineCount(p.body)));
    const shortIds = new Set([...PC.downgrades()].flatMap(([k, v]) => [k, ...v]).map((id) => id.replace("minecraft:", "")));
    const rawIds = pages.flatMap((p) => texts(p?.body)).map((t) => t.replace(/§./g, "").trim()).filter((t) => shortIds.has(t));
    check("V3 every item is shown by its in-game name, never as a raw id", rawIds.length === 0, rawIds);
    check("V3 item names come from the game's lang keys (e.g. «Алмаз»)", hasKey(pages[0]?.body, new ItemStack("minecraft:diamond", 1).localizationKey), pages[0]?.body);
    check("V3 metals are coloured (netherite §j, diamond §s)", texts(pages[0]?.body).some((t) => t.includes("§j")) && texts(pages[0]?.body).some((t) => t.includes("§s")));
    const itemKey = (item) => `{${new ItemStack(`minecraft:${item}`, 1).localizationKey}}`, toolRows = rowsOf(pages[4]?.body);
    check("V3 tools: sword and pickaxe have a row of their own from diamond down to the stick, which vanishes",
        ["diamond_sword", "diamond_pickaxe"].every((item) => toolRows.some((row) => row.replace("∙\u00a0", "").startsWith(itemKey(item)) &&
            row.endsWith(`${itemKey("stick")} » {prankchest.wbw.vanish}`))), toolRows);
    r = await drive(() => useInAir(host), [press("P-Chest"), press("prankchest.book.btn.safe"), BACK, BACK, press("prankchest.book.btn.tips")]);
    const safe = titled(r.shown, "prankchest.safe.title")[0], tips = titled(r.shown, "prankchest.tips.title")[0];
    check("V3 Never touched: 6 lines", safe && lineCount(safe.body) === 6, safe && lineCount(safe.body));
    check("V3 Tips for an operator: 5 lines incl. 'make friends Members' and the chest check", tips && lineCount(tips.body) === 5 && hasKey(tips.body, "prankchest.tips.members") &&
        hasKey(tips.body, "prankchest.tips.check"), tips && lineCount(tips.body));
    check("V3 the real form classes accept every page", formErrors.length === 0, formErrors);
});

test("player V4: delay presets and Custom… — and the chest follows the new delay", async () => {
    if (!check("players with books", await ensurePlayers())) return;
    const host = SP.host;
    resetSettings();
    let c0 = chats.length;
    const DELAY = [press("P-Chest"), press("prankchest.book.btn.delay")];
    let r = await drive(() => useInAir(host), [...DELAY, pressAt(0)]);
    const delayPage = titled(r.shown, "prankchest.delay.title")[0];
    check("V4 delay page: 7 presets + Custom… + Back", delayPage?.buttons?.length === 9, delayPage?.buttons?.length);
    const presetText = (f, i) => textOf(f?.buttons?.[i]?.text).replace(/§./g, "");
    // the duration without the in-game-time note ("50 s (1 in-game hour)" → "50 s"); labels carry no colour
    // codes and no "✔" (not in the pixel font): the check icon marks the current preset
    const presetDur = (f, i) => durText(f?.buttons?.[i]?.text).replace(/§./g, "").trim();
    const ticked = (f) => (f?.buttons ?? []).slice(0, 7).flatMap((b, i) => (b.icon === "textures/ui/check" ? [i] : []));
    check("V4 presets read 10 s · 30 s · 50 s · 2 · 5 · 10 · 20 min", [200, 600, 1000, 2400, 6000, 12000, 24000].every((t, i) => presetDur(delayPage, i) === durationText(t)),
        [0, 1, 2, 3, 4, 5, 6].map((i) => presetDur(delayPage, i)));
    check("V4 the current delay (50 s) has the check icon, with '1 in-game hour'; 20 min says '1 in-game day'; no ✔ glyph",
        JSON.stringify(ticked(delayPage)) === "[2]" && hasKey(delayPage.buttons[2].text, "prankchest.delay.game_hour") &&
        hasKey(delayPage.buttons[6].text, "prankchest.delay.game_day") && [0, 1, 2, 3, 4, 5, 6].every((i) => !presetText(delayPage, i).includes("✔")),
        delayPage?.buttons?.map((b) => textOf(b.text)));
    check("V4 tap «10 с» → delay 10 s, saved", PC.settings.delay === 200 && storedSettings().delay === 200, PC.settings.delay);
    if (CHAT.ok) check("V4 chat: «Задержка: 10 с»", chatWith(c0, "pc_host", "prankchest.delay.set").some((c) => durArg(c.message, "prankchest.delay.set", 0) === "10 s"), chats.slice(c0));
    const back = r.shown[r.shown.length - 1];
    check("V4 back on the P-Chest's page, its button now says 10 s", hasKey(back?.title, "P-Chest") && durArg(back?.buttons?.[1]?.text, "prankchest.book.btn.delay", 0) === "10 s", back?.buttons);
    // the P-chest follows the new delay: an iron sword turns into copper after 10 s
    const x = 16, z = SP.z;
    if (check("P-chest for V4", placePrankByScriptAndRegister(x, z))) {
        await sleep(25);
        container(x, Y, z).setItem(0, new ItemStack("minecraft:iron_sword", 1));
        await sleep(150);
        check("V4 …not before the 10 s are up (still iron after 7.5 s)", slotInfo(container(x, Y, z), 0)?.id === "minecraft:iron_sword", slotInfo(container(x, Y, z), 0));
        await sleep(95);
        check("V4 an iron sword put into a P-chest is a copper sword 10 s later", slotInfo(container(x, Y, z), 0)?.id === "minecraft:copper_sword", slotInfo(container(x, Y, z), 0));
    }
    r = await drive(() => useInAir(host), [...DELAY, press("prankchest.delay.custom"), typeIn("1,5")]);
    const page10 = titled(r.shown, "prankchest.delay.title")[0];
    check("V4 after choosing 10 s, «10 с» has the check icon", JSON.stringify(ticked(page10)) === "[0]",
        page10?.buttons?.map((b) => textOf(b.text)));
    const modal = r.shown.find((f) => f.kind === "modal");
    check("V4 Custom…: one text field, prefilled with the current delay", modal?.fields?.length === 1 && modal.fields[0].def === "10", modal?.fields);
    check("V4 Custom… «1,5» → 1.5 s", PC.settings.delay === 30 && storedSettings().delay === 30, PC.settings.delay);
    r = await drive(() => useInAir(host), [...DELAY, press("prankchest.delay.custom"), typeIn("abc"), typeIn("25h"), typeIn("1:30")]);
    const modals = r.shown.filter((f) => f.kind === "modal");
    check("V4 «abc» → the same form again with a red 'can't read that', «abc» kept", hasKey(modals[1]?.fields?.[0]?.label, "prankchest.delay.error.format") && modals[1]?.fields?.[0]?.def === "abc", modals[1]?.fields);
    check("V4 «25h» → 'from 1 second to 24 hours'", hasKey(modals[2]?.fields?.[0]?.label, "prankchest.delay.error.range"), modals[2]?.fields);
    check("V4 «1:30» → 1 min 30 s", PC.settings.delay === 1800 && r.left === 0, PC.settings.delay);
    r = await drive(() => useInAir(host), [press("prankchest.book.btn.settings"), press("prankchest.book.btn.delay"), pressAt(2)]);
    check("V4 the delay can be changed from the settings too, and Back leads there", r.left === 0 && hasKey(r.shown.at(-1)?.title, "prankchest.settings.title"), r.shown.map((f) => f.title?.translate));
    check("V4 back to 50 s", PC.settings.delay === 1000 && storedSettings().delay === undefined, { delay: PC.settings.delay, stored: storedSettings() });
    check("V4 the real form classes accept every page", formErrors.length === 0, formErrors);
    cmd(`setblock ${x} ${Y} ${z} air`);
});

test("player V5: the downgrade sound (off by default) and Reset", async () => {
    if (!check("players with books", await ensurePlayers())) return;
    const host = SP.host;
    resetSettings(200);
    const x = 22, z = SP.z;
    if (!check("P-chest for V5", placePrankByScriptAndRegister(x, z))) return;
    await sleep(25);
    const c = container(x, Y, z);
    let s0 = stats.sounds;
    c.setItem(0, new ItemStack("minecraft:diamond", 1));
    await sleep(200 + 45);
    check("V5 by default a downgrade makes no sound", slotInfo(c, 0)?.id === "minecraft:gold_ingot" && stats.sounds === s0, { slot: slotInfo(c, 0), sounds: stats.sounds - s0 });
    const c0 = chats.length;
    let r = await drive(() => useInAir(host), [press("prankchest.book.btn.settings"), press("prankchest.settings.btn.sound_off")]);
    const set = titled(r.shown, "prankchest.settings.title");
    check("V5 Settings → «Звук ломания: выкл» turns it on (saved); the page shows «вкл» after", PC.settings.sound === true && storedSettings().sound === true &&
        set.length === 2 && hasKey(set[1].buttons?.[1]?.text, "prankchest.settings.btn.sound_on") && set[0].buttons[1].icon === "textures/prankchest/sound_off" && set[1].buttons[1].icon === "textures/prankchest/sound_on",
        set.map((f) => f.buttons?.[1]));
    if (CHAT.ok) check("V5 chat: sound on — and that everyone nearby hears it", chatWith(c0, "pc_host", "prankchest.settings.sound.on").length === 1, chats.slice(c0));
    s0 = stats.sounds;
    c.setItem(1, new ItemStack("minecraft:diamond", 1));
    await sleep(200 + 45);
    const snd = PC.lastSound();
    check("V5 with the sound on, the next downgrade plays the item-break sound at that chest", slotInfo(c, 1)?.id === "minecraft:gold_ingot" &&
        stats.sounds === s0 + 1 && snd?.id === "random.break" && snd.at.x === x + 0.5 && snd.at.z === z + 0.5, { slot: slotInfo(c, 1), sounds: stats.sounds - s0, snd });
    r = await drive(() => useInAir(host), [press("prankchest.book.btn.settings"), press("prankchest.settings.btn.reset"), confirmNo]);
    const ask = r.shown.find((f) => f.kind === "message");
    check("V5 Reset asks first and says what it sets: 50 s, no sound", durArg(ask?.body, "prankchest.settings.reset.values", 0) === "50 s", ask?.body);
    check("V5 …Cancel / Reset — 'Cancel' changes nothing", ask && hasKey(ask.b1, "prankchest.settings.reset.no") && hasKey(ask.b2, "prankchest.settings.reset.yes") &&
        PC.settings.delay === 200 && PC.settings.sound === true, { ...PC.settings });
    const c1 = chats.length;
    r = await drive(() => useInAir(host), [press("prankchest.book.btn.settings"), press("prankchest.settings.btn.reset"), confirmYes]);
    check("V5 Reset → delay 50 s, sound off (and nothing left in storage but the version)", PC.settings.delay === 1000 && PC.settings.sound === false &&
        JSON.stringify(storedSettings()) === JSON.stringify({ v: 2, debug: true }), { settings: { ...PC.settings }, stored: storedSettings() });
    if (CHAT.ok) check("V5 chat: «Настройки сброшены: задержка 50 с…»", chatWith(c1, "pc_host", "prankchest.settings.reset.done").some((m) => durArg(m.message, "prankchest.settings.reset.done", 0) === "50 s"), chats.slice(c1));
    check("V5 the real form classes accept every page", formErrors.length === 0, formErrors);
    cmd(`setblock ${x} ${Y} ${z} air`);
});

test("player V11: Settings → Version (how to update), and the window about an older version", async () => {
    if (!check("players with books", await ensurePlayers())) return;
    const host = SP.host;
    resetSettings();
    const steps = (body, name) => [1, 2, 3, 4].map((n) => hasKey(body, `prankchest.${name}.step${n}`));
    const r = await drive(() => useInAir(host), [press("prankchest.book.btn.settings"), press("prankchest.version.title"), press("prankchest.book.btn.back")]);
    const page = titled(r.shown, "prankchest.version.title")[0];
    check("V11 Settings → Version: the number, where new versions come out, four steps", r.left === 0 && page && JSON.stringify(page.title).includes(`"${VERSION}"`) &&
        hasKey(page.body, "prankchest.version.where") && steps(page.body, "version").every(Boolean), { left: r.left, page });
    check("V11 Back leads to the settings", hasKey(r.shown.at(-1)?.title, "prankchest.settings.title"), r.shown.at(-1)?.title);
    // the window itself; when it comes and to whom: tests/e2e/two_versions.mjs
    const n = forms.length;
    answers.push(pressAt(0, "prankchest.two.title"));
    const seen = await PC.book.openTwoVersions(host);
    const w = forms[n];
    check("V11 the window: what is wrong, four steps, one button", seen === true && forms.length === n + 1 && hasKey(w.title, "prankchest.two.title") &&
        hasKey(w.body, "prankchest.two.intro") && steps(w.body, "two").every(Boolean) && w.buttons.length === 1, w);
    check("V11 the window closed at once doesn't count as read", await PC.book.openTwoVersions(host) === false && forms.length === n + 2, forms.length - n);
    answers.push(() => sleep(30).then(() => ({ canceled: true, cancelationReason: "UserClosed" })));
    check("V11 …but closed with X after a second and a half it does", await PC.book.openTwoVersions(host) === true && forms.length === n + 3, forms.length - n);
    // a newer version may say hello while somebody has a page open: this copy's answer to a button counts no more
    const { role } = PC.guard;
    const late = await drive(() => useInAir(host), [press("prankchest.book.btn.settings"), (rec) => {
        PC.guard.role = () => "asleep";
        return press("prankchest.settings.btn.sound_off")(rec);
    }]);
    PC.guard.role = role;
    check("V11 a button pressed after this version has fallen asleep does nothing", late.left === 0 && late.shown.length === 2 && PC.settings.sound === false,
        { left: late.left, shown: late.shown.map((f) => f.title?.translate), sound: PC.settings.sound });
    check("V11 the real form classes accept both", formErrors.length === 0, formErrors);
});

test("player V6: tapping chests with the book (operator)", async () => {
    if (!check("players with books", await ensurePlayers())) return;
    const host = SP.host, z = SP.z;
    resetSettings();
    placePrankByScriptAndRegister(28, z);
    block(32, Y, z).setPermutation(BlockPermutation.resolve(CHEST, { "minecraft:cardinal_direction": "north" }));
    // a normal chest with a P-chest joined to it (second half) at 36|37
    block(36, Y, z).setPermutation(BlockPermutation.resolve(CHEST, { "minecraft:cardinal_direction": "north" }));
    await sleep(5);
    block(37, Y, z).setPermutation(BlockPermutation.resolve(CHEST, { "minecraft:cardinal_direction": "north" }));
    await sleep(5);
    PC.registerChest(block(37, Y, z));
    await sleep(25);
    container(28, Y, z).setItem(0, new ItemStack("minecraft:diamond", 5));
    container(28, Y, z).setItem(1, new ItemStack("minecraft:grass_block", 3));
    await sleep(25);
    const tapAt = async (x) => {
        host.teleport({ x: x + 0.5, y: Y, z: z - 2.5 }, { dimension: dim, rotation: { x: 0, y: 0 } });
        PC.viewers.delete(host.id);
        const expectIn = PC.inspectInfo(block(x, Y, z)).nextIn;
        const r = await drive(() => tapBlock(host, x, Y, z), []);
        return { r, page: titled(r.shown, "prankchest.inspect.title")[0], expectIn };
    };
    let t = await tapAt(28);
    const waitArgs = [argOf(t.page?.body, "prankchest.inspect.waiting", 0), durArg(t.page?.body, "prankchest.inspect.waiting", 1)];
    const secs = /^([\d.]+) s$/.exec(waitArgs[1]);
    check("V6 a P-chest: «Это P-сундук», 1 stack waiting, the next change in the real time left (seconds), 1 that won't change", t.page && hasKey(t.page.body, "prankchest.inspect.prank") &&
        waitArgs[0] === "1" && secs && Math.abs(Number(secs[1]) * 20 - t.expectIn) <= 40 && argOf(t.page.body, "prankchest.inspect.settled", 0) === "1",
        { waitArgs, expectIn: t.expectIn, body: t.page?.body });
    check("V6 the chest doesn't open while an operator taps it with the book", !PC.viewers.has(host.id));
    t = await tapAt(32);
    check("V6 a normal chest: «Обычный сундук»", t.page && hasKey(t.page.body, "prankchest.inspect.normal") && !hasKey(t.page.body, "prankchest.inspect.prank"), t.page?.body);
    t = await tapAt(36);
    check("V6 the normal half of a double chest with a P-chest half: «вещи портятся в обеих»", t.page && hasKey(t.page.body, "prankchest.inspect.double_one"), t.page?.body);
    host.teleport({ x: 32.5, y: Y, z: z - 2.5 }, { dimension: dim, rotation: { x: 0, y: 0 } });
    const r = await drive(() => tapBlock(host, 32, Y, z), [press("prankchest.book.title")]);
    check("V6 from the check, the button opens the book", titled(r.shown, "prankchest.book.title").length === 1, r.shown.map((f) => f.title?.translate));
    check("V6 the real form classes accept every page", formErrors.length === 0, formErrors);
});

test("player V12: the pages of the chests, and their switches", async () => {
    if (!check("players with books", await ensurePlayers())) return;
    const { host, guest } = SP;
    resetSettings();
    const BACK = press("prankchest.book.btn.back"), ON = press("prankchest.settings.btn.on"), OFF = press("prankchest.settings.btn.off");
    const linesOf = (f, name) => (JSON.stringify(f?.body).match(new RegExp(`"prankchest\\.${name}\\.\\w+"`, "g")) ?? []).map((k) => k.slice(1, -1).split(".").pop());
    const switchOf = (f) => ["on", "off"].find((v) => (f?.buttons ?? []).length === 2 && hasKey(f.buttons[0].text, `prankchest.settings.btn.${v}`));
    {
        const said = chats.length, KEYS = ["prankchest.quiet.off", "prankchest.settings.again", "prankchest.book.stats"];
        const r = await drive(() => useInAir(host), [press("P-Chest"), ON, OFF, BACK]);
        const seen = titled(r.shown, "P-Chest"), states = seen.map((f) => ["on", "off"].find((v) => hasKey(f.buttons[0]?.text, `prankchest.settings.btn.${v}`)));
        check("V12 P-Chest: an operator has the switch on top of its page; it switches off, on again, and Back leads to the main page", r.left === 0 && json(states) === '["on","off","on"]' &&
            seen.every((f) => buttonsAre(f, WORSE_OP) && f.buttons[0].icon === "textures/items/redstone_dust") && hasKey(r.shown.at(-1)?.title, "prankchest.book.title"), { left: r.left, seen: seen.map((f) => f.buttons) });
        check("V12 P-Chest: switched off, the page says so and what is safe afterwards; it counts nothing then", json(seen.map((f) => KEYS.map((k) => hasKey(f.body, k)))) === "[[false,false,true],[true,true,false],[false,false,true]]", seen.map((f) => f.body));
        check("V12 P-Chest: nothing about the switch in the chat, nothing left in storage", chats.length === said && storedSettings().worse === undefined && PC.settings.worse === true, { said: chats.slice(said), stored: storedSettings() });
        PC.switchTo("worse", false);
        const page = titled((await drive(() => useInAir(guest), [press("P-Chest")])).shown, "P-Chest")[0];
        check("V12 P-Chest: a Member reads that they are switched off, and has no switch", page && json(KEYS.map((k) => hasKey(page.body, k))) === "[true,false,false]" && buttonsAre(page, WORSE), page);
        PC.switchTo("worse", true);
    }
    const pages = { bite: ["P-Chomper", "chomper", ["tap", "eye", "sneak", "bone", "craft"], "textures/items/bone"],
        shuffle: ["P-Shuffler", "shuffler", ["what", "smile", "free", "sneak", "craft"], "textures/items/stick"] };
    for (const [kind, [title, name, keys, icon]] of Object.entries(pages)) {
        const said = chats.length;
        let r = await drive(() => useInAir(host), [press(title), ON, OFF, BACK]);
        const seen = titled(r.shown, title);
        check(`V12 ${title}: an operator reads the rules and has the switch there; it switches off, on again, and Back leads to the main page`, r.left === 0 && seen.length === 3 &&
            json(seen.map(switchOf)) === '["on","off","on"]' && seen.every((f) => hasKey(f.buttons[0].text, title) && f.buttons[0].icon === icon) && hasKey(r.shown.at(-1)?.title, "prankchest.book.title"),
            { left: r.left, seen: seen.map((f) => f.buttons) });
        const all = kind === "bite" ? [...keys, "again"] : keys, off = keys.filter((k) => k !== "sneak"); // nothing to keep quiet, no next bite to wait for
        check(`V12 ${title}: every rule, in this order`, json(seen.map((f) => linesOf(f, name))) === json([all, off, all]), seen.map((f) => linesOf(f, name)));
        check(`V12 ${title}: the page says so while it is switched off, and only then`, json(seen.map((f) => hasKey(f.body, "prankchest.quiet.off"))) === "[false,true,false]", seen.map((f) => f.body));
        check(`V12 ${title}: nothing about the switch in the chat, nothing left in storage`, chats.length === said && storedSettings()[kind] === undefined && PC.settings[kind] === true, { said: chats.slice(said), stored: storedSettings() });
        r = await drive(() => useInAir(guest), [press(title)]);
        const page = titled(r.shown, title)[0];
        check(`V12 ${title}: a Member reads the same rules, without the switch`, page && json(linesOf(page, name)) === json(keys) && buttonsAre(page, ["prankchest.book.btn.back"]), { page, lines: linesOf(page, name) });
    }
    // switched off in the settings, saved, and Reset doesn't switch them on again
    let r = await drive(() => useInAir(host), [press("prankchest.book.btn.settings"), press("P-Shuffler"), press("P-Chomper"), press("P-Chest"), press("prankchest.settings.btn.reset"), confirmYes]);
    const sets = titled(r.shown, "prankchest.settings.title"), last = sets.at(-1), KINDS3 = ["worse", "bite", "shuffle"];
    check("V12 Settings has a switch for each chest, below the delay and the sound", r.left === 0 && buttonsAre(r.shown[1], ["prankchest.book.btn.delay", "prankchest.settings.btn.sound_off", "P-Chest", "P-Chomper", "P-Shuffler",
        "prankchest.settings.btn.reset", "prankchest.version.title", "prankchest.book.btn.back"]) && sets.every((f) => hasKey(f.body, "prankchest.settings.about")), r.shown[1]?.buttons);
    check("V12 …they are saved, and Reset leaves them as they are", json(KINDS3.map((k) => storedSettings()[k])) === "[false,false,false]" && KINDS3.every((k) => !PC.settings[k]) &&
        [2, 3, 4].every((i) => hasKey(last?.buttons?.[i]?.text, "prankchest.settings.btn.off")), { stored: storedSettings(), last: last?.buttons });
    check("V12 …and what is safe once P-Chests are on again stands there only while they are off", json(sets.map((f) => hasKey(f.body, "prankchest.settings.again"))) === "[false,false,false,true,true]", sets.map((f) => f.body));
    r = await drive(() => useInAir(host), [press("P-Chest"), OFF]);
    check("V12 switching the P-Chest on switches nothing else on", PC.settings.worse && !PC.settings.bite && !PC.settings.shuffle && storedSettings().worse === undefined, storedSettings());
    // switched on again, biting starts afresh for everybody who is here; what they have been told stays noted
    const YOU = "prankchest:you", peace = (p) => p.setDynamicProperty(YOU, json({ v: 1, calm: system.currentTick + 5000, told: ["bite"] }));
    for (const p of [host, guest]) peace(p);
    r = await drive(() => useInAir(host), [press("P-Shuffler"), OFF]);
    check("V12 switching the P-Shuffler on leaves the peace alone", PC.settings.shuffle && [host, guest].every((p) => JSON.parse(p.getDynamicProperty(YOU)).calm > 0), guest.getDynamicProperty(YOU));
    r = await drive(() => useInAir(host), [press("P-Chomper"), OFF]);
    check("V12 switching the P-Chomper on ends it for everybody", PC.settings.bite && [host, guest].every((p) => p.getDynamicProperty(YOU) === '{"v":1,"told":["bite"]}'), [host, guest].map((p) => p.getDynamicProperty(YOU)));
    // whoever has lost the rights while they were reading has a page with buttons that do nothing any more
    const noMore = (answer) => (rec) => {
        host.commandPermissionLevel = CommandPermissionLevel.Any;
        return answer(rec);
    };
    const SETTINGS = press("prankchest.book.btn.settings"), DELAYS = [SETTINGS, press("prankchest.book.btn.delay")];
    const late = {
        "the switch of the P-Chest": [press("P-Chest"), noMore(ON)],
        "the switch of the P-Chomper": [press("P-Chomper"), noMore(ON)],
        "the switch of the sound": [SETTINGS, noMore(press("prankchest.settings.btn.sound_on"))],
        "a delay": [...DELAYS, noMore(pressAt(0, "prankchest.delay.title"))],
        "a delay of their own": [...DELAYS, press("prankchest.delay.custom"), noMore(typeIn("5"))],
        Reset: [SETTINGS, press("prankchest.settings.btn.reset"), noMore(confirmYes)],
    };
    resetSettings(2400);
    PC.settings.sound = true;
    const before = json(PC.settings), done = [];
    for (const [what, answers] of Object.entries(late)) {
        const said = chats.length, { left, shown } = await drive(() => useInAir(host), answers);
        host.commandPermissionLevel = CommandPermissionLevel.GameDirectors;
        // the last form is the one they answered: nothing comes after it
        if (left || shown.length !== answers.length || json(PC.settings) !== before || chats.length !== said) done.push({ what, left, shown: shown.length, settings: { ...PC.settings }, said: chats.slice(said) });
    }
    check(`V12 pressed by somebody who is no operator any more: ${Object.keys(late).join(", ")}; nothing happens, nothing is said`, !done.length, done);
    check("V12 the real form classes accept every page", formErrors.length === 0, formErrors);
    resetSettings();
});

test("player V13: the chest check tells the chests apart, and why one keeps still", async () => {
    if (!check("players with books", await ensurePlayers())) return;
    const host = SP.host, z = SP.z, H = z + 1;
    resetSettings(6000);
    // [what stands there, the half that is tapped first, what the check says about it, line by line]
    const Q = "prankchest.quiet.", C = "prankchest.check.", I = "prankchest.inspect.";
    const single = { bite: 50, shuffle: 53, lid: 56, hopper: 59 };
    NEW.put("bite", single.bite, z);
    NEW.put("shuffle", single.shuffle, z);
    NEW.put("bite", single.lid, z);
    cmd(`setblock ${single.lid} ${Y + 1} ${z} white_carpet`);
    NEW.put("shuffle", single.hopper, z);
    cmd(`setblock ${single.hopper} ${Y} ${H} hopper`);
    const pairs = [[62, "bite", "shuffle"], [66, "bite", "normal"], [70, "worse", "bite"], [74, "normal", "shuffle"]];
    for (const [x, a, b] of pairs) {
        NEW.put(a, x, z);
        await sleep(2);
        NEW.put(b, x + 1, z);
        await sleep(2);
    }
    await sleep(25);
    check("the pairs are double chests", pairs.every(([x]) => container(x, Y, z)?.size === 54), pairs.map(([x]) => container(x, Y, z)?.size));
    container(71, Y, z).setItem(30, new ItemStack("minecraft:diamond", 5));
    await sleep(25);
    host.setDynamicProperty("prankchest:you", undefined);
    const keysIn = (m) => [...JSON.stringify(m ?? {}).matchAll(/"translate":"(prankchest\.(?:quiet|check|inspect)\.\w+)"/g)].map((k) => k[1]);
    async function check1(what, x, expected) {
        host.teleport({ x: x + 0.5, y: Y, z: z - 2.5 }, { dimension: dim, rotation: { x: 0, y: 0 } });
        PC.viewers.delete(host.id);
        const bites = stats.bites;
        const { shown } = await drive(() => tapBlock(host, x, Y, z), []);
        const page = titled(shown, I + "title")[0];
        check(`V13 ${what}`, page && json(keysIn(page.body)) === json(expected) && !PC.viewers.has(host.id) && stats.bites === bites, { says: keysIn(page?.body), opened: PC.viewers.has(host.id), bites: stats.bites - bites });
        return page;
    }
    await check1("a P-Chomper: that's what it is; it neither bites nor opens", single.bite, [C + "bite"]);
    await check1("a P-Shuffler", single.shuffle, [C + "shuffle"]);
    await check1("a P-Chomper with a carpet on it needs space above", single.lid, [C + "bite", Q + "lid"]);
    await check1("a P-Shuffler beside a hopper does nothing", single.hopper, [C + "shuffle", Q + "hopper"]);
    await check1("both in one double chest, the biting half", 62, [C + "bite", C + "other_shuffle"]);
    await check1("…the shuffling half", 63, [C + "shuffle", C + "other_bite"]);
    await check1("a P-Chomper joined to a normal chest", 66, [C + "bite", C + "other_plain"]);
    await check1("…the normal half", 67, [C + "plain", C + "other_bite"]);
    const waits = await check1("a P-Chest joined to a P-Chomper: what waits in it, too", 70, [I + "prank", C + "other_bite", I + "waiting"]);
    check("V13 …one stack, in less than 5 min", argOf(waits?.body, I + "waiting", 0) === "1" && /^4 min \d+(\.\d)? s$|^5 min$/.test(durArg(waits?.body, I + "waiting", 1)), durArg(waits?.body, I + "waiting", 1));
    await check1("…the P-Chomper's half", 71, [C + "bite", C + "other_worse", I + "waiting"]);
    await check1("a normal chest joined to a P-Shuffler", 74, [C + "plain", C + "other_shuffle"]);
    // somebody a P-Chomper leaves alone reads for how long
    host.setDynamicProperty("prankchest:you", json({ v: 1, calm: system.currentTick + 7 * 1200 + 900 }));
    const calm = await check1("whoever has been bitten reads how long the peace lasts", single.bite, [C + "bite", C + "calm"]);
    check("V13 …in whole minutes, never more than there are left", durArg(calm?.body, C + "calm", 0) === "7 min", durArg(calm?.body, C + "calm", 0));
    await check1("…but not where nothing bites anyway", single.lid, [C + "bite", Q + "lid"]);
    host.setDynamicProperty("prankchest:you", json({ v: 1, calm: system.currentTick + 719 }));
    const soon = await check1("…the last minute", 63, [C + "shuffle", C + "other_bite", C + "calm"]);
    check("V13 …in seconds, never more than there are left", durArg(soon?.body, C + "calm", 0) === "35 s", durArg(soon?.body, C + "calm", 0));
    host.setDynamicProperty("prankchest:you", json({ v: 1, calm: system.currentTick + 19 }));
    await check1("…and in the last second nothing", 63, [C + "shuffle", C + "other_bite"]);
    // switched off: no word of the peace either
    host.setDynamicProperty("prankchest:you", json({ v: 1, calm: system.currentTick + 5000 }));
    PC.settings.bite = PC.settings.shuffle = false;
    PC.saveSettings();
    await check1("both switched off", 62, [C + "bite", Q + "off", C + "other_shuffle", Q + "off"]);
    await check1("a P-Chest beside a P-Chomper that is switched off", 70, [I + "prank", C + "other_bite", Q + "off", I + "waiting"]);
    PC.switchTo("worse", false);
    await check1("P-Chests switched off too: nothing waits", 70, [I + "prank", Q + "off", C + "other_bite", Q + "off"]);
    await check1("…the P-Chomper's half", 71, [C + "bite", Q + "off", C + "other_worse_off", Q + "off"]);
    resetSettings();
    host.setDynamicProperty("prankchest:you", undefined);
    check("V13 the real form classes accept every page", formErrors.length === 0, formErrors);
    cmd(`fill 50 ${Y} ${z} 75 ${Y + 1} ${H} air`);
});

test("player V15: P-Chests switched off and on again: what lies in them by then stays as it is", async () => {
    if (!check("players with books", await ensurePlayers())) return;
    const host = SP.host, z = SP.z;
    resetSettings(TEST_DELAY);
    // alone, joined to a normal chest, and both halves of a double one; in each of them one place for what is put in at which time
    const chest = { alone: [50, 0], joined: [54, 30], both: [58, 5] }, all = Object.values(chest);
    for (const x of [50, 55, 58, 59]) {
        if (x === 55) NEW.put("normal", 54, z);
        placePrankByScriptAndRegister(x, z);
        await sleep(2);
    }
    await sleep(25);
    check("(a single chest and two double ones)", json(all.map(([x]) => container(x, Y, z)?.size)) === "[27,54,54]", all.map(([x]) => container(x, Y, z)?.size));
    const put = (what, n) => { for (const [x, s] of all) container(x, Y, z).setItem(s + n, new ItemStack(`minecraft:${what}`, 3)); };
    const lies = (n) => all.map(([x, s]) => slotInfo(container(x, Y, z), s + n)?.id?.slice(10)).join(" "), same = (what) => `${what} ${what} ${what}`;
    const LONG = TEST_DELAY + 45, before = stats.downgrades, others = PC.summary().waiting; // in chests that a test before this one has left
    put("diamond", 0);
    await sleep(25);
    check("V15 before: three stacks more wait", PC.summary().waiting === others + 3, [others, PC.summary()]);
    let r = await drive(() => useInAir(host), [press("P-Chest"), press("prankchest.settings.btn.on")]);
    put("gold_ingot", 1); // while they are off
    await sleep(LONG);
    check("V15 switched off on the P-Chest's page: nothing gets worse, neither what had been waiting nor what is put in now", r.left === 0 && lies(0) === same("diamond") && lies(1) === same("gold_ingot") && stats.downgrades === before,
        [lies(0), lies(1), stats.downgrades - before]);
    check("V15 …nothing waits, and the console says why", PC.summary().waiting === 0 && PC.statusText().includes("prank chests switched off"), PC.statusText());
    host.teleport({ x: 50.5, y: Y, z: z - 2.5 }, { dimension: dim, rotation: { x: 0, y: 0 } });
    r = await drive(() => tapBlock(host, 50, Y, z), []);
    const page = titled(r.shown, "prankchest.inspect.title")[0];
    check("V15 the chest check says that it is one and that they are switched off, and nothing about time", page && hasKey(page.body, "prankchest.inspect.prank") && hasKey(page.body, "prankchest.quiet.off") &&
        !["waiting", "waiting_soon", "none_waiting", "settled"].some((k) => hasKey(page.body, `prankchest.inspect.${k}`)), page?.body);
    r = await drive(() => useInAir(host), [press("prankchest.book.btn.settings"), press("P-Chest")]);
    await sleep(25); // each of them has been looked at since (what is put in before that counts as if it had lain there, see scenes.test.mjs)
    put("iron_ingot", 2); // they are on again
    await sleep(LONG);
    check("V15 switched on in the settings: what lay there stays as it is, what is put in now gets worse", r.left === 0 && lies(0) === same("diamond") && lies(1) === same("gold_ingot") && lies(2) === same("copper_ingot"), [lies(0), lies(1), lies(2)]);
    for (const [x, s] of all) container(x, Y, z).setItem(s, undefined); // taken out…
    await sleep(25);
    put("diamond", 0); // …and put back
    await sleep(LONG);
    check("V15 taken out and put back, it gets worse like anything else, and only that", lies(0) === same("gold_ingot") && lies(1) === same("gold_ingot") && lies(2) === same("copper_ingot"), [lies(0), lies(1), lies(2)]);
    check("V15 the real form classes accept every page", formErrors.length === 0, formErrors);
    resetSettings();
    cmd(`fill 50 ${Y} ${z} 60 ${Y} ${z} air`);
});

test("player V7: commands run as the players (by the script — the engine's own permission check is a manual V7/V8)", async () => {
    if (!check("players with books", await ensurePlayers())) return;
    const host = SP.host, guest = SP.guest;
    resetSettings();
    const c0 = chats.length;
    let n = runAs(host, "prankchest:delay 30");
    await sleep(3);
    check("V7 host: /prankchest:delay 30 → 30 s", n === 1 && PC.settings.delay === 600 && storedSettings().delay === 600, { n, delay: PC.settings.delay });
    if (CHAT.ok) check("V7 …and the host is told «Задержка: 30 с»", chatWith(c0, "pc_host", "prankchest.delay.set").some((c) => durArg(c.message, "prankchest.delay.set", 0) === "30 s"), chats.slice(c0));
    n = runAs(host, "prankchest:delay 2 m");
    await sleep(3);
    check("V7 host: /prankchest:delay 2 m → 2 min", n === 1 && PC.settings.delay === 2400, PC.settings.delay);
    n = runAs(host, "prankchest:delay");
    await sleep(3);
    if (CHAT.ok) check("V7 host: /prankchest:delay alone tells the current delay and how to change it", n === 1 && chatWith(c0, "pc_host", "prankchest.delay.usage").length === 1);
    n = runAs(host, "prankchest:sound on");
    await sleep(3);
    check("V7 host: /prankchest:sound on", n === 1 && PC.settings.sound === true && storedSettings().sound === true);
    n = runAs(host, "prankchest:sound off");
    await sleep(3);
    check("V7 host: /prankchest:sound off", n === 1 && PC.settings.sound === false && storedSettings().sound === undefined);
    check("V7 host: /prankchest:status runs and shows the delay", runAs(host, "prankchest:status") === 1 && PC.statusText().includes("delay 2400 ticks (2 min)"), PC.statusText());
    let r = await drive(async () => { runAs(host, "prankchest:settings"); }, []);
    check("V7 host: /prankchest:settings opens the settings", titled(r.shown, "prankchest.settings.title").length === 1, r.shown.map((f) => f.title?.translate));
    // the host gives himself a new book (lost it)
    const hc = host.getComponent("minecraft:inventory").container;
    hc.setItem(BOOK_SLOT(host), undefined);
    n = runAs(host, "prankchest:book");
    await sleep(3);
    check("V7 host: /prankchest:book (no name) gives the host a new book", n === 1 && invCount(host, PC.BOOK_ITEM) === 1, { n, count: invCount(host, PC.BOOK_ITEM) });
    // …and one to the guest
    guest.getComponent("minecraft:inventory").container.clearAll();
    const c1 = chats.length;
    n = runAs(host, "prankchest:book pc_guest");
    await sleep(3);
    check("V7 host: /prankchest:book pc_guest gives the guest a book", n === 1 && invCount(guest, PC.BOOK_ITEM) === 1, { n, count: invCount(guest, PC.BOOK_ITEM) });
    if (CHAT.ok) check("V7 …the host hears «P-книга выдана: pc_guest», the guest «Тебе выдана P-книга»", chatWith(c1, "pc_host", "prankchest.book.given_to").some((c) => argOf(c.message, "prankchest.book.given_to", 0) === "pc_guest") &&
        chatWith(c1, "pc_guest", "prankchest.book.got").length === 1, chats.slice(c1));
    try {
        n = dim.runCommand("prankchest:book")?.successCount ?? 0;
    } catch {
        n = 0;
    }
    check("V7 from the console, /prankchest:book without a name gives nothing", n === 0, n);
    // a Member can't run any of them
    const before = JSON.stringify({ ...PC.settings }), books = invCount(guest, PC.BOOK_ITEM);
    const c2 = chats.length, f0 = forms.length, opens0 = stats.bookOpens;
    const refused = ["prankchest:delay 5", "prankchest:sound on", "prankchest:settings", "prankchest:status", "prankchest:scan", "prankchest:book"]
        .map((cmdText) => [cmdText, runAs(guest, cmdText)]);
    await sleep(5);
    check("V7 guest (Member): every /prankchest: command is refused, nothing changes", refused.every(([, k]) => k <= 0) &&
        JSON.stringify({ ...PC.settings }) === before && invCount(guest, PC.BOOK_ITEM) === books && forms.length === f0 && stats.bookOpens === opens0, refused);
    if (CHAT.ok) check("V7 …each time «Это могут только операторы»", chatWith(c2, "pc_guest", "prankchest.cmd.no_access").length === refused.length, chats.slice(c2).length);
    // the older spelling, /scriptevent: it reports success whatever the add-on does with it
    runAs(host, "scriptevent prankchest:delay 300");
    await sleep(3);
    check("V7 host: /scriptevent prankchest:delay 300 works too", PC.settings.delay === 300 && storedSettings().delay === 300, { ...PC.settings });
    const byHost = JSON.stringify({ ...PC.settings });
    const ran = [runAs(guest, "scriptevent prankchest:delay 5"), runAs(guest, "scriptevent prankchest:sound on")];
    await sleep(3);
    check("V7 guest (Member): /scriptevent prankchest: runs, but changes nothing", ran.every((n) => n === 1) && JSON.stringify({ ...PC.settings }) === byHost, { ran, ...PC.settings });
    if (NOCHEATS) {
        // Control: a cheat command run the same way. Verified on BDS 1.26.13.1: it goes through —
        // a command a script runs as a player ignores both the player's level and the cheats
        // setting, so this run only shows that /prankchest: registers and runs on a cheats-off
        // server; whether a real player can type it without cheats needs a real client (QUESTIONS V7).
        const t = runAs(host, "time set 1000");
        info("V7 control: a cheat command run as the player with cheats off", { successCount: t,
            meaning: t > 0 ? "script-run commands bypass cheats: the real-player check stays manual" : "refused: cheats really are off for players" });
    } else info("V7 note", "this run has cheats ON; cheats OFF: tests/e2e/run.sh --nocheats");
    resetSettings();
}, { nocheats: true });

test("player V8: what a Member's book shows", async () => {
    if (!check("players with books", await ensurePlayers())) return;
    const guest = SP.guest, z = SP.z;
    resetSettings();
    let r = await drive(() => useInAir(guest), [press("P-Chest"), press("prankchest.book.btn.how"), press("prankchest.book.btn.next"), press("prankchest.book.btn.next")]);
    const main = titled(r.shown, "prankchest.book.title")[0], worse = titled(r.shown, "P-Chest")[0];
    check("V8 a Member's main page: the three chests and the tips, no settings", buttonsAre(main, MAIN), main?.buttons?.map((b) => b.text));
    check("V8 the P-Chest's page: only the 3 rule chapters", buttonsAre(worse, WORSE), worse?.buttons?.map((b) => b.text));
    check("V8 no counters, no delay on either", [main, worse].every((f) => f && !hasKey(f.body, "prankchest.book.count") && !hasKey(f.body, "prankchest.book.stats") && !/\d/.test(textOf(f.body))), [main?.body, worse?.body]);
    const how = titled(r.shown, "prankchest.how.title");
    check("V8 How it works p.2 doesn't name the delay", how[1] && hasKey(how[1].body, "prankchest.how.2.worse_any") && !hasKey(how[1].body, "prankchest.how.2.worse"), how[1]?.body);
    check("V8 How it works p.3 doesn't say how to spot a P-chest", how[2] && !hasKey(how[2].body, "prankchest.how.3.break"), how[2]?.body);
    r = await drive(() => useInAir(guest), [press("prankchest.book.btn.tips")]);
    const tips = titled(r.shown, "prankchest.tips.title")[0];
    check("V8 a Member's tips: 2 lines, no operator tips", tips && lineCount(tips.body) === 2 && !hasKey(tips.body, "prankchest.tips.members"), tips && lineCount(tips.body));
    if (!block(28, Y, z) || !PC.registry.has(key(28, Y, z))) placePrankByScriptAndRegister(28, z);
    guest.teleport({ x: 28.5, y: Y, z: z - 2.5 }, { dimension: dim, rotation: { x: 0, y: 0 } });
    await sleep(12);
    PC.viewers.delete(guest.id);
    const b = { ...stats };
    r = await drive(() => tapBlock(guest, 28, Y, z), []);
    const v = PC.viewers.get(guest.id);
    check("V8 a Member tapping a P-chest with the book gets no check — the chest just opens", r.shown.length === 0 && stats.inspects === b.inspects &&
        v && v.x === 28 && v.z === z, { forms: r.shown.map((f) => f.title?.translate), viewer: v && { x: v.x, z: v.z } });
    // the book gives nobody a safe way to open a P-Chomper, or to tell it from other chests
    NEW.put("bite", 24, z);
    guest.setDynamicProperty("prankchest:you", undefined);
    guest.teleport({ x: 24.5, y: Y, z: z - 1.5 }, { dimension: dim, rotation: { x: 0, y: 0 } });
    await sleep(12);
    const c = { ...stats };
    r = await drive(() => tapBlock(guest, 24, Y, z), []);
    const bitten = [stats.bites - c.bites, PC.eyes.open(block(24, Y, z))];
    await sleep(40);
    const r2 = await drive(() => tapBlock(guest, 24, Y, z), []);
    check("V8 a Member tapping a P-Chomper with the book is bitten like everybody, then it opens; the book says nothing", r.shown.length + r2.shown.length === 0 && stats.inspects === c.inspects &&
        json([...bitten, stats.bites - c.bites, PC.eyes.open(block(24, Y, z))]) === "[1,false,1,true]", { bitten, bites: stats.bites - c.bites, forms: [...r.shown, ...r2.shown].map((f) => f.title?.translate) });
    r = await drive(async () => { PC.book.openSettings(guest, undefined); PC.book.openDelay(guest, () => {}); PC.book.openInspect(guest, { prank: true }); }, []);
    check("V8 settings, delay and chest-check pages refuse a Member even when called directly", r.shown.length === 0, r.shown.length);
    check("V8 the real form classes accept every page", formErrors.length === 0, formErrors);
    for (const x of [24, 28, 32, 36, 37]) cmd(`setblock ${x} ${Y} ${z} air`);
});

test("player V9: placing P-chests from a stack, down to the last one", async () => {
    const z = SP.z + 6;
    const p = spawnSim("pc_builder", 40, z - 2, 0);
    p.setItem(new ItemStack(PRANK, 2), 0, true);
    const b = { ...stats };
    await useOnFloor(p, 0, 40, z);
    await waitFor(() => block(40, Y, z)?.typeId === CHEST, 20);
    p.teleport({ x: 44.5, y: Y, z: z - 1.5 }, { dimension: dim, rotation: { x: 0, y: 0 } });
    await sleep(3);
    await useOnFloor(p, 0, 44, z);
    await waitFor(() => block(44, Y, z)?.typeId === CHEST, 20);
    check("V9 from a stack of 2: both are P-chests (the second one was the last)", PC.registry.has(key(40, Y, z)) && PC.registry.has(key(44, Y, z)) &&
        !p.getComponent("minecraft:inventory").container.getItem(0), { a: PC.registry.has(key(40, Y, z)), b: PC.registry.has(key(44, Y, z)) });
    check("V9 both through the placement marker (not a fallback)", stats.placed - b.placed === 2 && stats.placedByHeldItem === b.placedByHeldItem &&
        stats.placedByLastItem === b.placedByLastItem && stats.interact - b.interact >= 2,
        { placed: stats.placed - b.placed, held: stats.placedByHeldItem - b.placedByHeldItem, last: stats.placedByLastItem - b.placedByLastItem, interact: stats.interact - b.interact });
    NEW.put("bite", 46, z - 1);
    NEW.put("shuffle", 48, z - 1);
    NEW.put("normal", 42, z - 2);
    const scan = PC.scanText(p, 8);
    check("V9 /prankchest:scan lists both as PRANK", scan.includes(`chest 40,${Y},${z} PRANK (`) && scan.includes(`chest 44,${Y},${z} PRANK (`), scan);
    check("V9 …and says which of the others bites, which one shuffles and which is just a chest", scan.includes(`chest 46,${Y},${z - 1} BITING (`) && scan.includes(`chest 48,${Y},${z - 1} SHUFFLING (`) && scan.includes(`chest 42,${Y},${z - 2} (`), scan);
    if (SP.host) {
        SP.host.teleport({ x: 42.5, y: Y, z: z - 3.5 }, { dimension: dim, rotation: { x: 0, y: 0 } });
        check("V9 …and the command itself runs for the operator", runAs(SP.host, "prankchest:scan 8") === 1);
    }
    for (const [x, dz] of [[40, 0], [44, 0], [46, -1], [48, -1], [42, -2]]) cmd(`setblock ${x} ${Y} ${z + dz} air`);
    dropSim("pc_builder");
    // the scripted player is done: real forms and chat again, test defaults
    scriptedEnd();
    dropSim("pc_host");
    dropSim("pc_guest");
    SP.host = SP.guest = undefined;
    PC.settings.delay = TEST_DELAY;
    PC.settings.sound = false;
    PC.saveSettings();
});

// ── The other kinds of chests (kinds_tests.js) and what they do (habits_tests.js) ──
const NEW = kindTests({ test, check, info, sleep, waitFor, cmd, block, container, key, facing, itemsNear, clearItemsNear, spawnSim, dropSim, dropSims, useOnFloor, chestProps: () => chestProps(), FLOOR_Y, Y });
const HABITS = habitTests({ test, check, info, sleep, waitFor, cmd, block, container, key, spawnSim, dropSim, dropSims, useOnFloor, put: NEW.put, chat: { list: chats, on: captureChat }, hasKey, FLOOR_Y, Y });

// ── Runner ─────────────────────────────────────────────────────────────────────
async function setupWorld() {
    dim = world.getDimension("overworld");
    cmd("tickingarea add 0 -64 0 95 -40 31 pc_e2e true"); // fails harmlessly if it already exists
    const allLoaded = () => {
        for (let x = 0; x <= 95; x += 8) for (let z = 0; z <= 31; z += 8) if (!block(x, FLOOR_Y, z)) return false;
        return true;
    };
    const loaded = await waitFor(allLoaded, 600, 10);
    if (!loaded) throw new Error("test area did not load");
    cmd("gamerule dotiledrops true");
    cmd("gamerule domobspawning false");
    cmd("gamerule doDaylightCycle false");
    cmd(`fill 0 ${FLOOR_Y} 0 95 ${FLOOR_Y} 31 stone`);
    cmd(`fill 0 ${Y} 0 95 ${Y + 4} 31 air`);
    cmd("kill @e[type=item]");
    // the players of a run that was cut off are still here after /reload, and what they look at doesn't move
    for (const p of world.getAllPlayers()) if (p.name.startsWith("pc_")) /** @type {any} */ (p).remove();
    // three seconds after a load it knows that no other version is there, and starts to work
    if (!await waitFor(() => PC.isReady() && PC.guard.role() === "working", 200)) throw new Error("the addon did not start to work (worldLoad)");
    PC.settings.delay = TEST_DELAY;
    PC.settings.debug = true;
    PC.saveSettings();
}

let NOCHEATS = false;
async function runAll(filter) {
    results.length = 0;
    NOCHEATS = !!filter?.startsWith("#nocheats");
    if (NOCHEATS) filter = filter.slice("#nocheats".length).trim() || undefined;
    try {
        await setupWorld();
    } catch (e) {
        out({ test: "setup", check: "setup", pass: false, detail: String(e) });
        out({ done: true, passed: 0, failed: 1 });
        return;
    }
    let ran = 0;
    for (const t of TESTS) {
        if (filter ? !filter.split(",").some((f) => t.name.includes(f.trim())) : NOCHEATS && !t.nocheats) continue;
        ran++;
        currentTest = t.name;
        out({ test: t.name, start: true, tick: system.currentTick });
        try {
            await t.fn();
        } catch (e) {
            check("no exception", false, `${e}\n${e?.stack ?? ""}`);
        }
    }
    scriptedEnd();
    for (const s of sims) {
        try { s.remove(); } catch { /* */ }
    }
    sims.length = 0;
    if (!ran) {
        currentTest = "selection";
        check("at least one test matched the selection", false, { filter, nocheats: NOCHEATS });
    }
    const failed = results.filter((r) => !r.pass);
    out({ done: true, passed: results.length - failed.length, failed: failed.length, failures: failed.map((f) => `${f.test} :: ${f.check}`) });
}

// Persistence across a server restart.
const PERSIST_PROP = "prankchest_test:persist";
/** Double chests over a chunk border, for every facing and either half placed first: whose slots are whose after a restart? */
const PAIRS = [["north", 0], ["north", 1], ["south", 0], ["south", 1], ["west", 0], ["west", 1], ["east", 0], ["east", 1]].map(([dir, higher], i) => {
    const across = i < 4 ? (n) => [15 + n, 2 + 2 * i] : (n) => [2 * i - 6, 15 + n]; // x 15|16 and z 15|16 are chunk borders
    return { dir, first: across(higher), second: across(1 - higher), name: `facing ${dir}, the ${higher ? "higher" : "lower"} one first` };
});
const chestAt = ([x, z], dir) => block(x, Y, z).setPermutation(BlockPermutation.resolve(CHEST, { "minecraft:cardinal_direction": dir }));
const LOSE_PROP = "prankchest_test:lose"; // two P-chests: right after the next load one is blown up, one pushed by a piston
const LOSE = { boom: 50, push: 86, z: 26 };
const savedKey = (x, z) => `prankchest:chest|${key(x, Y, z)}`;
let lostEarly;

/** Right after a load this copy still looks for other versions: it notices what happens to P-chests, but writes nothing yet. */
async function loseChestsEarly() {
    const { boom, push, z } = LOSE;
    dim = world.getDimension("overworld");
    await waitFor(() => PC.registry.has(key(push, Y, z)) && block(boom, Y, z)?.typeId === CHEST && block(push, Y, z)?.typeId === CHEST, 40, 1);
    const roles = [PC.guard.role()];
    dim.createExplosion({ x: boom + 0.5, y: Y + 0.5, z: z - 1.5 }, 3, { breaksBlocks: true });
    block(push - 1, FLOOR_Y, z).setType("minecraft:redstone_block"); // under the piston
    await waitFor(() => !PC.registry.has(key(boom, Y, z)) && PC.registry.has(key(push + 1, Y, z)), 30, 1);
    roles.push(PC.guard.role());
    lostEarly = { roles, noticed: !PC.registry.has(key(boom, Y, z)) && PC.registry.has(key(push + 1, Y, z)), saved: chestProps() };
    await sleep(5);
    lostEarly.drops = itemsNear(boom, Y, z, 6).counts;
}
/** Size and the two marked slots of a pair, the same through either half. */
function pairOf(p) {
    const seen = [p.first, p.second].map(([x, z]) => {
        const c = container(x, Y, z);
        return [c?.size, ...[0, 27].map((i) => (c && i < c.size ? slotInfo(c, i)?.id.slice(10) : undefined))].join(" ");
    });
    return seen[0] === seen[1] ? seen[0] : seen.join(" | ");
}

async function persistA() {
    results.length = 0;
    currentTest = "persist (before restart)";
    await setupWorld();
    PC.settings.delay = 12000; // long enough to survive the restart
    PC.saveSettings();
    // A double chest across a chunk border (the victim's chest + a prank chest that joined it):
    // after the restart the halves pair again when their chunks load — nothing may be re-pranked.
    let dbl = false;
    if (await cbSetup()) {
        PC.settings.delay = TEST_DELAY;
        const d = await cbJoinedFixture();
        PC.settings.delay = 12000;
        PC.saveSettings();
        dbl = check("double chest across a chunk border: protected + settled", d && slotInfo(d, 0)?.id === "minecraft:diamond" && slotInfo(d, 30)?.id === "minecraft:gold_ingot",
            d && [slotInfo(d, 0), slotInfo(d, 30), cbState(CB.xb)]);
    } else check("double chest chunks loaded", false);
    for (const p of PAIRS) {
        chestAt(p.first, p.dir);
        container(p.first[0], Y, p.first[1]).setItem(0, new ItemStack("minecraft:stick", 1)); // while it stands alone
        chestAt(p.second, p.dir);
        container(p.first[0], Y, p.first[1]).setItem(27, new ItemStack("minecraft:bone", 1));
    }
    check("double chests, every facing and order: the one placed first has slots 0–26", PAIRS.every((p) => pairOf(p) === "54 stick bone"), PAIRS.map(pairOf));
    const x = 70, z = 20;
    const { ok } = await placePrank("pc_persist", x, z);
    if (!check("fixture placed", ok)) return;
    const c = container(x, Y, z);
    c.setItem(0, new ItemStack("minecraft:diamond_ore", 7));
    // make slot 0 downgrade quickly: temporarily short delay
    PC.settings.delay = 20;
    await waitFor(() => slotInfo(c, 0)?.id === "minecraft:gold_ore", 80);
    PC.settings.delay = 12000;
    PC.settings.sound = true;
    PC.saveSettings();
    check("slot 0 downgraded before restart", slotInfo(c, 0)?.id === "minecraft:gold_ore", slotInfo(c, 0));
    c.setItem(1, new ItemStack("minecraft:gold_ingot", 4));
    c.setItem(0, new ItemStack("minecraft:gold_ore", 10)); // 3 more put onto the downgraded stack
    await sleep(25);
    const st = PC.registry.get(key(x, Y, z));
    check("slot 0 = 7 settled + 3 pending", JSON.stringify(st?.slots.get(0)?.parts?.map((p) => [p.n, p.due === PC.SETTLED])) === "[[7,true],[3,false]]", st?.slots.get(0));
    const e1 = st?.slots.get(1);
    const due1 = e1?.parts?.[0]?.due;
    check("slot 1 has an active timer", e1 && e1.parts.length === 1 && due1 > system.currentTick, e1);
    block(LOSE.push - 1, Y, LOSE.z).setPermutation(BlockPermutation.resolve("minecraft:piston", { facing_direction: 4 })); // → east
    const lose = [LOSE.boom, LOSE.push].every((cx) => placePrankByScriptAndRegister(cx, LOSE.z));
    check("two more P-chests, to be lost right after the restart", lose && [LOSE.boom, LOSE.push].every((cx) => chestProps().includes(savedKey(cx, LOSE.z))), chestProps());
    world.setDynamicProperty(LOSE_PROP, true);
    await NEW.persistA();
    world.setDynamicProperty(PERSIST_PROP, JSON.stringify({ x, z, tick: system.currentTick, due1, dbl }));
    for (const s of sims) { try { s.remove(); } catch { /* */ } }
    sims.length = 0;
    out({ done: true, phase: "A", passed: results.filter((r) => r.pass).length, failed: results.filter((r) => !r.pass).length });
}

async function persistB() {
    results.length = 0;
    currentTest = "persist (after restart)";
    dim = world.getDimension("overworld");
    const saved = JSON.parse(world.getDynamicProperty(PERSIST_PROP) ?? "null");
    if (!check("phase A data present", saved)) return;
    const { x, z } = saved;
    await waitFor(() => PC.isReady() && PC.guard.role() === "working" && block(x, Y, z), 400, 10);
    await waitFor(() => PAIRS.every((p) => [p.first, p.second].every(([px, pz]) => container(px, Y, pz)?.size === 54)), 400, 5); // both chunks are there
    info("ticks", { before: saved.tick, now: system.currentTick });
    const { boom, push, z: lz } = LOSE;
    check("a P-chest blown up and one pushed while the version check runs: noticed at once, not written yet", lostEarly?.noticed && lostEarly.roles.every((r) => r === "checking") &&
        lostEarly.saved.includes(savedKey(boom, lz)) && lostEarly.saved.includes(savedKey(push, lz)) && !lostEarly.saved.includes(savedKey(push + 1, lz)), lostEarly);
    check("…the one blown up drops one P-Chest, no normal chest", lostEarly?.drops?.[PRANK] === 1 && !lostEarly.drops[CHEST], lostEarly?.drops);
    check("…after the check the lost one is forgotten and the pushed one saved where it is now", !chestProps().includes(savedKey(boom, lz)) &&
        !chestProps().includes(savedKey(push, lz)) && chestProps().includes(savedKey(push + 1, lz)), chestProps());
    for (const cx of [push - 1, push, push + 1]) cmd(`setblock ${cx} ${Y} ${lz} air`);
    check("settings survive a restart (delay 12000, sound on)", PC.settings.delay === 12000 && PC.settings.sound === true, { ...PC.settings });
    PC.settings.sound = false;
    check("system.currentTick continued after restart", system.currentTick > saved.tick, { before: saved.tick, now: system.currentTick });
    check("prank chest still registered after restart", PC.registry.has(key(x, Y, z)));
    const st = PC.registry.get(key(x, Y, z));
    info("restored state", st ? [...st.slots] : null);
    check("settled + pending parts restored", JSON.stringify(st?.slots.get(0)?.parts?.map((p) => [p.n, p.due === PC.SETTLED])) === "[[7,true],[3,false]]", st?.slots.get(0));
    check("active timer restored", st?.slots.get(1)?.parts?.[0]?.due === saved.due1, { now: st?.slots.get(1), saved: saved.due1 });
    check("double chests: the same slots after the restart", PAIRS.every((p) => pairOf(p) === "54 stick bone"), PAIRS.map(pairOf));
    for (const p of PAIRS) block(p.first[0], Y, p.first[1]).setType("minecraft:air");
    await sleep(3);
    check("…without the first half the second has its own in slots 0–26", PAIRS.every((p) => pairOf({ first: p.second, second: p.second }) === "27 bone "), PAIRS.map((p) => pairOf({ first: p.second, second: p.second })));
    for (const p of PAIRS) chestAt(p.first, p.dir);
    await sleep(3);
    check("…and with a new neighbour it is the first", PAIRS.every((p) => pairOf(p) === "54 bone "), PAIRS.map(pairOf));
    for (const p of PAIRS) for (const [px, pz] of [p.first, p.second]) cmd(`setblock ${px} ${Y} ${pz} air`);
    await NEW.persistB();
    if (saved.dbl) {
        await waitFor(() => block(CB.xb, Y, CB.z), 400, 5);
        const sizes = [];
        for (let i = 0; i < 20; i++) {
            sizes.push(container(CB.xb, Y, CB.z)?.size ?? null);
            await sleep(3);
        }
        info("double chest: size of the prank half during the first 60 ticks after the restart", sizes);
        info("double chest: state after the restart", cbState(CB.xb));
    }
    PC.settings.delay = 40; // shorten: the clamp brings the remaining time down to 40 ticks
    PC.saveSettings();
    const c = container(x, Y, z);
    await sleep(40 + 45);
    check("pending timer fired after restart (gold → iron)", slotInfo(c, 1)?.id === "minecraft:iron_ingot", slotInfo(c, 1));
    check("settled items not downgraded again", JSON.stringify(slotInfo(c, 0)) === JSON.stringify({ id: "minecraft:gold_ore", n: 7 }), slotInfo(c, 0));
    check("the 3 added before the restart were downgraded after it", countOf(c, "minecraft:iron_ore") === 3, countOf(c, "minecraft:iron_ore"));
    if (saved.dbl) {
        const d = container(CB.xb, Y, CB.z);
        check("double chest: still paired after the restart", d?.size === 54, d?.size);
        check("double chest: victim's diamonds still protected after the restart", slotInfo(d, 0)?.id === "minecraft:diamond", slotInfo(d, 0));
        check("double chest: settled gold not downgraded again after the restart", slotInfo(d, 30)?.id === "minecraft:gold_ingot", slotInfo(d, 30));
        check("double chest: still the second half", PC.registry.get(key(CB.xb, Y, CB.z))?.half === 1, cbState(CB.xb));
        await cbCleanup();
    }
    PC.settings.delay = 1000;
    PC.saveSettings();
    out({ done: true, phase: "B", passed: results.filter((r) => r.pass).length, failed: results.filter((r) => !r.pass).length });
}

// Script-only smoke test (no simulated players) — for BDS builds before 1.21.120, e.g. 1.21.100 (the minimum).
async function smoke() {
    results.length = 0;
    currentTest = "smoke";
    await setupWorld();
    const t = PC.downgrades();
    info("downgrade table", { size: t.size, iron_sword: t.get("minecraft:iron_sword"), iron_helmet: t.get("minecraft:iron_helmet"), skipped: PC.downgradeSkipped() });
    check("table populated", t.size >= 40, t.size);
    const x = 8, z = 28;
    block(x, Y, z).setPermutation(BlockPermutation.resolve(CHEST, { "minecraft:cardinal_direction": "north" }));
    PC.registerChest(block(x, Y, z));
    await sleep(25);
    const c = container(x, Y, z);
    c.setItem(0, new ItemStack("minecraft:diamond_ore", 2));
    c.setItem(1, new ItemStack("minecraft:iron_sword", 1));
    // How does this game version expose items that exist only behind an experiment (copper gear
    // in 1.21.100)? Constructor, ItemTypes, the full item list, and a round trip through a container.
    const probe = {};
    for (const id of ["minecraft:copper_sword", "minecraft:copper_helmet", "minecraft:copper_nugget", "minecraft:iron_sword"]) {
        let ctor = false;
        try { new ItemStack(id, 1); ctor = true; } catch { /* */ }
        let typ = false;
        try { typ = !!ItemTypes.get(id); } catch { /* */ }
        const inAll = ItemTypes.getAll().some((t) => t.id === id);
        let round = null;
        try {
            c.setItem(20, new ItemStack(id, 1));
            round = c.getItem(20)?.typeId ?? null;
            c.setItem(20, undefined);
        } catch (e) { round = `throw ${e}`; }
        probe[id] = { ctor, typ, inAll, round };
    }
    info("experimental item probe", probe);
    await sleep(TEST_DELAY + 45);
    check("diamond_ore → gold_ore", slotInfo(c, 0)?.id === "minecraft:gold_ore", slotInfo(c, 0));
    info("iron_sword became", slotInfo(c, 1));
    check("iron_sword downgraded to the next existing tier", slotInfo(c, 1)?.id === t.get("minecraft:iron_sword")?.[0], slotInfo(c, 1));
    cmd(`setblock ${x} ${Y} ${z} air`);
    const cleaned = await waitFor(() => !PC.registry.has(key(x, Y, z)), 45);
    check("registry cleaned after /setblock", cleaned);
    // v0.5: the P-Book item, the /prankchest: commands, settings v2
    let bookOk = false;
    try {
        bookOk = new ItemStack(PC.BOOK_ITEM, 1).typeId === PC.BOOK_ITEM;
    } catch (e) {
        info("P-Book item", String(e));
    }
    check("the P-Book item exists", bookOk);
    check("item names resolve (localizationKey)", typeof PC.nameOf("minecraft:diamond").translate === "string", PC.nameOf("minecraft:diamond"));
    let n = 0;
    try {
        n = dim.runCommand("prankchest:delay 30")?.successCount ?? 0;
    } catch (e) {
        info("/prankchest:delay", String(e));
    }
    await sleep(2);
    check("/prankchest:delay works", n === 1 && PC.settings.delay === 600, { n, delay: PC.settings.delay });
    check("settings saved as v2", String(world.getDynamicProperty("prankchest:settings")).startsWith('{"v":2'), world.getDynamicProperty("prankchest:settings"));
    PC.settings.delay = 1000;
    PC.saveSettings();
    for (const t of TESTS.filter((t) => t.smoke)) {
        currentTest = t.name;
        await t.fn();
    }
    out({ done: true, phase: "smoke", passed: results.filter((r) => r.pass).length, failed: results.filter((r) => !r.pass).length });
}

// ── Hooks for the real-client bots (tests/e2e/bot, run.sh --bots) ───────────────
// The bot runner sends `scriptevent prankchest_test:bot {"id":7,"op":"…",…}` from the server console and reads
// the answer `PRANK_BOT {"id":7,…}` from the log. The bots themselves are real clients (bedrock-protocol):
// they type commands, get and answer the real forms, use items — these hooks only set the scene and look.
const botReply = (id, obj) => console.warn("PRANK_BOT " + JSON.stringify({ id, ...obj }));
const playerNamed = (name) => world.getPlayers({ name })[0];
const BOT_Z = 28; // the bots' strip: x 60–94, z 28 (floor y FLOOR_Y)

async function botHook(req) {
    dim = world.getDimension("overworld");
    const p = req.name ? playerNamed(req.name) : undefined;
    if (req.name && !p) return { error: `no player ${req.name}` };
    switch (req.op) {
        case "setup": {
            await setupWorld();
            resetSettings(req.delay ?? 1000);
            PC.settings.debug = true;
            PC.saveSettings();
            world.setDynamicProperty(PC.PROP_BOOK_GIVEN, undefined);
            PC.pendingBooks().clear();
            return { ok: true };
        }
        case "settings":
            if (req.set) {
                Object.assign(PC.settings, req.set);
                PC.saveSettings();
            }
            return { settings: { ...PC.settings }, stored: storedSettings() };
        case "bookGiven":
            if (req.clear) world.setDynamicProperty(PC.PROP_BOOK_GIVEN, undefined);
            return { given: world.getDynamicProperty(PC.PROP_BOOK_GIVEN) === true };
        case "player": {
            const c = p.getComponent("minecraft:inventory").container;
            const slot = BOOK_SLOT(p);
            return {
                isAdmin: PC.isAdmin(p), perm: p.playerPermissionLevel, cmd: p.commandPermissionLevel,
                count: req.countItem ? invCount(p, req.countItem) : undefined,
                books: invCount(p, PC.BOOK_ITEM), bookSlot: slot, keepOnDeath: slot >= 0 ? c.getItem(slot).keepOnDeath : undefined,
                selected: p.selectedSlotIndex, loc: { x: p.location.x, y: p.location.y, z: p.location.z }, pending: PC.pendingBooks().has(p.id),
                hotbar: [...Array(9).keys()].map((i) => (c.getItem(i) ? `${c.getItem(i).typeId}*${c.getItem(i).amount}` : null)),
            };
        }
        case "give": {
            const c = p.getComponent("minecraft:inventory").container;
            if (req.clear) c.clearAll();
            if (req.item) c.setItem(req.slot ?? 0, new ItemStack(req.item, req.n ?? 1)); // not "id": that's the request id
            if (req.select !== undefined) p.selectedSlotIndex = req.select;
            return { ok: true };
        }
        case "tp":
            p.teleport({ x: req.x + 0.5, y: req.y ?? Y, z: req.z + 0.5 }, { dimension: dim, rotation: { x: req.pitch ?? 0, y: req.yaw ?? 0 } });
            return { ok: true };
        case "autogive":
            return { given: PC.autoGiveBook(p) };
        case "open": {
            const pg = req.page;
            if (pg === "main") PC.book.openMain(p);
            else if (pg === "worse") PC.book.openWorse(p);
            else if (pg === "bite" || pg === "shuffle") PC.book.openKind(p, pg);
            else if (pg === "settings") PC.book.openSettings(p, undefined);
            else if (pg === "delay") PC.book.openDelay(p, () => PC.book.openMain(p));
            else if (pg === "inspect") PC.book.openInspect(p, PC.inspectInfo(block(req.x, Y, req.z), p));
            else return { error: `page ${pg}` };
            return { ok: true };
        }
        case "chest": {
            // kind: "prank" (registered by script) | "normal"; items: [[slot, id, n], …]
            block(req.x, Y, req.z).setPermutation(BlockPermutation.resolve(CHEST, { "minecraft:cardinal_direction": req.facing ?? "north" }));
            if (req.kind === "prank") PC.registerChest(block(req.x, Y, req.z));
            await sleep(req.settle ?? 25);
            const c = container(req.x, Y, req.z);
            for (const [slot, id, n] of req.items ?? []) c.setItem(slot, new ItemStack(id, n));
            if (req.items?.length) await sleep(25);
            return { registered: PC.registry.has(key(req.x, Y, req.z)) };
        }
        case "block": {
            const b = block(req.x, req.y ?? Y, req.z);
            const c = b?.getComponent("minecraft:inventory")?.container;
            return { type: b?.typeId, registered: PC.registry.has(key(req.x, req.y ?? Y, req.z)), size: c?.size,
                slots: c ? [...Array(Math.min(c.size, 27)).keys()].map((i) => slotInfo(c, i)).filter(Boolean) : undefined, inspect: b?.typeId === CHEST ? PC.inspectInfo(b) : undefined };
        }
        case "clear":
            for (const [x, z] of req.at ?? []) cmd(`setblock ${x} ${Y} ${z} air`);
            await sleep(5);
            return { ok: true };
        case "stats":
            return { stats: { ...stats }, lastSound: PC.lastSound(), viewers: [...PC.viewers.values()].map((v) => ({ name: v.player?.name, x: v.x, z: v.z })) };
        case "wait":
            await sleep(req.ticks ?? 20);
            return { tick: system.currentTick };
        default: { // the chests that bite and shuffle: habits_tests.js
            const op = HABITS.hook[req.op];
            return op ? await op(req, p) : { error: `unknown op ${req.op}` };
        }
    }
}

// ── Two versions of the add-on in one world (tests/e2e/two_versions.mjs) ─────────
// This test build is one of them, the others are releases without any hooks. They share the world's saved data, so
// this copy can put items in and look around even while it sleeps. `scriptevent prankchest_test:two {"id":1,"op":…}`
// → `PRANK_TWO {"id":1,…}`.
const twoReply = (id, obj) => console.warn("PRANK_TWO " + JSON.stringify({ id, ...obj }));
const TWO = { x: 8, z: 28, placed: 14, early: 32 };
const TWO_PROP = "prankchest_test:two"; // this world is one of two_versions.mjs
const DURING_PROP = "prankchest_test:during"; // change the settings while the next load checks for an older version
const CARRY_PROP = "prankchest_test:carry"; // a sword lies in the chest whose time runs out right after the next load
const JOIN_PROP = "prankchest_test:join"; // an operator joins in the first moments of the next load, like the host of a local world
const chestProps = () => world.getDynamicPropertyIds().filter((id) => id.startsWith("prankchest:chest|")).sort();
const rawSettings = () => world.getDynamicProperty("prankchest:settings") ?? null;
let duringSaw;
/** The P-chest placed while this copy was checking, and what happened to the sword from before the load. */
let earlySaw, carried;
/** The operator who joined while this copy was checking: what they got. */
let joined;
/** Every hello and probe that reached this copy: [event, source type, message]. */
const signals = [];
/** What this copy wrote into the world's saved data, and in which state: "working prankchest:settings" → how often. */
const writes = {};
const setProperty = World.prototype.setDynamicProperty;
World.prototype.setDynamicProperty = function (id, value) {
    if (!id.startsWith("prankchest_test:")) {
        const k = `${PC.guard.role()} ${id}`;
        writes[k] = (writes[k] ?? 0) + 1;
    }
    return setProperty.call(this, id, value);
};
const KEEP = { x: 26, items: [PRANK, "prankchest:book", "minecraft:diamond", "prankchest:biting_chest"] };
/** The chests that came with 0.6: a biting one, and a double one of two that shuffle. */
const TWO_NEW = [["bite", 40, 28], ["shuffle", 44, 28], ["shuffle", 45, 28]];
const trickProps = () => Object.fromEntries(world.getDynamicPropertyIds().filter((id) => id.startsWith("prankchest:trick|")).sort().map((id) => [id.slice(17), world.getDynamicProperty(id)]));

async function twoHook(req) {
    dim = world.getDimension("overworld");
    const c = () => container(TWO.x, Y, TWO.z);
    switch (req.op) {
        case "state":
            return { role: PC.guard.role(), why: PC.guard.why(), ready: PC.isReady(), known: PC.registry.size, chests: chestProps(),
                tricks: trickProps(), knownNew: [...PC.tricks.all.values()].filter((t) => t.kind).length, settings: rawSettings(), delay: PC.settings.delay, sound: PC.settings.sound, worse: PC.settings.worse, during: duringSaw, signals, writes, tick: system.currentTick };
        case "keepsake": { // a normal chest with our items in it
            await waitFor(() => container(KEEP.x, Y, TWO.z), 200, 5);
            const k = container(KEEP.x, Y, TWO.z);
            return { items: KEEP.items.map((_, i) => k?.getItem(i)?.typeId ?? null) };
        }
        case "setup": { // this copy is alone and works
            await setupWorld();
            block(TWO.x, Y, TWO.z).setPermutation(BlockPermutation.resolve(CHEST, { "minecraft:cardinal_direction": "north" }));
            PC.registerChest(block(TWO.x, Y, TWO.z));
            Object.assign(PC.settings, { delay: req.delay, sound: true, debug: req.debug === true });
            PC.saveSettings();
            block(KEEP.x, Y, TWO.z).setType(CHEST);
            KEEP.items.forEach((id, i) => container(KEEP.x, Y, TWO.z).setItem(i, new ItemStack(id, 1)));
            for (const k of TWO_NEW) NEW.put(...k);
            world.setDynamicProperty(TWO_PROP, true);
            return { chests: chestProps(), tricks: trickProps(), settings: rawSettings() };
        }
        case "during":
            world.setDynamicProperty(DURING_PROP, req.delay);
            return { ok: true };
        case "put": // one diamond sword goes in (its next step is the same in every version and game): what happens to it?
            await swordIn();
            return { seen: await watchSword(req.ticks) };
        case "watch": // what happens to the one that lies there; and what lies there and beside it in the end
            return { seen: await watchSword(req.ticks), lies: [0, 1, 2].map((slot) => slotInfo(c(), slot)?.id?.slice(10) ?? null) };
        case "switch":
            PC.switchTo("worse", req.on);
            return { worse: PC.settings.worse, settings: rawSettings() };
        case "carry": // the same right before the server stops: the working copy has noticed it, half of its time is left
            await swordIn();
            await sleep(21);
            world.setDynamicProperty(CARRY_PROP, true);
            return { item: slotInfo(c(), 0)?.id };
        case "join":
            world.setDynamicProperty(JOIN_PROP, true);
            return { ok: true };
        case "joined":
            await waitFor(() => joined, 400, 5);
            return joined ?? {};
        case "carried":
            await waitFor(() => !carried || carried.done, 400, 5);
            return { seen: carried?.seen ?? null };
        case "early": { // the P-chest placed while this copy was checking: saved now? Then take it away again
            const id = `prankchest:chest|${dim.id}|${TWO.early}|${Y}|${TWO.z}`;
            const r = { ...earlySaw, saved: chestProps().includes(id) };
            block(TWO.early, Y, TWO.z).setType("minecraft:air");
            await waitFor(() => !chestProps().includes(id), 60, 5);
            return { ...r, left: chestProps().includes(id) };
        }
        case "operator": { // joins, and gets what every copy has to say to an operator
            scriptedStart();
            const c0 = chats.length, f0 = forms.length;
            if (req.press) answers.push(pressAt(0, "prankchest.two.title")); // without it the window is gone at once
            const p = spawnSim(req.name, 20, 12, 0);
            p.commandPermissionLevel = CommandPermissionLevel.GameDirectors;
            proveChat(p);
            await sleep(req.ticks ?? 90);
            return { chatWorks: CHAT.ok, chat: chats.slice(c0).filter((m) => m.player === p.name).map((m) => m.message.translate), forms: forms.slice(f0).map((f) => f.title?.translate),
                buttons: forms.slice(f0).map((f) => f.buttons?.length), errors: formErrors, books: invCount(p, PC.BOOK_ITEM) };
        }
        case "member": {
            scriptedStart();
            const c0 = chats.length, f0 = forms.length;
            const p = spawnSim("two_member", 24, 12, 0);
            await sleep(90);
            const r = { chat: chats.slice(c0).filter((m) => m.player === p.name).map((m) => m.message.translate), forms: forms.length - f0 };
            dropSim("two_member");
            return r;
        }
        case "command": { // the same player types a command: the copy that has it answers
            const c0 = chats.length, f0 = forms.length;
            const n = runAs(sims.find((s) => s.name === "two_op"), req.command);
            await sleep(10);
            return { n, chat: chats.slice(c0).map((m) => m.message.translate ?? m.message), forms: forms.slice(f0).map((f) => f.title?.translate) };
        }
        case "place": { // and places a P-chest, breaks it again
            const before = chestProps();
            const x = TWO.placed, z = TWO.z;
            const p = sims.find((s) => s.name === "two_op");
            clearItemsNear(x, Y, z); // the load before this one broke a P-chest here too, and what it dropped may still lie there
            p.teleport({ x: x + 0.5, y: Y, z: z - 1.5 }, { dimension: dim, rotation: { x: 0, y: 0 } });
            p.setItem(new ItemStack(PRANK, 1), 0, true);
            await useOnFloor(p, 0, x, z);
            await sleep(25);
            const added = chestProps().filter((id) => !before.includes(id));
            const known = PC.registry.size;
            if (req.keep) return { added, known, block: block(x, Y, z)?.typeId };
            clearItemsNear(x, Y, z);
            const had = { [PRANK]: invCount(p, PRANK), [CHEST]: invCount(p, CHEST) };
            p.breakBlock({ x, y: Y, z }, Direction.North);
            await waitFor(() => block(x, Y, z)?.typeId !== CHEST, 100);
            await sleep(40);
            // while it is being picked up, one item is on the ground and in the inventory at the same time
            const got = (id) => invCount(p, id) - had[id];
            const both = (id) => (itemsNear(x, Y, z).counts[id] ?? 0) > 0 && got(id) > 0;
            await waitFor(() => !both(PRANK) && !both(CHEST), 100, 2);
            const near = itemsNear(x, Y, z).counts;
            return { added, known, left: chestProps().filter((id) => !before.includes(id)), ground: near[PRANK] ?? 0, bag: got(PRANK), had: had[PRANK],
                drops: (near[PRANK] ?? 0) + got(PRANK), normal: (near[CHEST] ?? 0) + got(CHEST) };
        }
        case "placeNew": { // and a P-Chomper, which versions before 0.6 don't know
            const x = 20, z = TWO.z, id = "prankchest:biting_chest", c0 = chats.length;
            const p = sims.find((s) => s.name === "two_op");
            clearItemsNear(x, Y, z);
            p.teleport({ x: x + 0.5, y: Y, z: z - 1.5 }, { dimension: dim, rotation: { x: 0, y: 0 } });
            const had = { [id]: invCount(p, id), [CHEST]: invCount(p, CHEST) };
            p.setItem(new ItemStack(id, 2), 0, true);
            await sleep(2);
            await useOnFloor(p, 0, x, z);
            await sleep(5);
            const r = { block: block(x, Y, z)?.typeId, left: p.getComponent("minecraft:inventory").container.getItem(0)?.amount, known: PC.kindAt(key(x, Y, z)),
                saved: trickProps()[key(x, Y, z)], chat: chats.slice(c0).filter((m) => m.player === p.name).map((m) => m.message.translate) };
            p.setItem(new ItemStack("minecraft:diamond_axe", 1), 0, true); // instead of the ones that were left
            if (r.block !== CHEST) return r;
            await sleep(1);
            p.breakBlock({ x, y: Y, z }, Direction.North);
            await waitFor(() => block(x, Y, z)?.typeId !== CHEST, 100);
            await sleep(40);
            const got = (i) => invCount(p, i) - (had[i] ?? 0), both = (i) => (itemsNear(x, Y, z).counts[i] ?? 0) > 0 && got(i) > 0;
            await waitFor(() => !both(id) && !both(CHEST), 100, 2);
            const near = itemsNear(x, Y, z).counts;
            return { ...r, drops: (near[id] ?? 0) + got(id), normal: (near[CHEST] ?? 0) + got(CHEST), after: trickProps()[key(x, Y, z)] };
        }
        case "leave":
            for (const s of [...sims]) dropSim(s.name);
            scriptedEnd();
            await sleep(5);
            return { ok: true };
        default:
            return { error: `unknown op ${req.op}` };
    }
}

async function swordIn() {
    const c = () => container(TWO.x, Y, TWO.z);
    await waitFor(() => c(), 200, 5);
    for (let i = 0; i < 27; i++) c().setItem(i, undefined);
    await sleep(25); // every copy has seen the empty chest
    c().setItem(0, new ItemStack("minecraft:diamond_sword", 1));
}

/** Everything that happens to the sword from now on: ["diamond_sword@0", "iron_sword@44"]. */
async function watchSword(ticks) {
    const from = system.currentTick;
    const seen = [];
    let last;
    for (let t = 0; t <= ticks; t = system.currentTick - from) {
        const c = container(TWO.x, Y, TWO.z);
        const id = c ? slotInfo(c, 0)?.id ?? "nothing" : last; // the chunk isn't there yet
        if (id !== last) seen.push(`${id.replace("minecraft:", "")}@${t}`);
        last = id;
        await sleep(1);
    }
    return seen;
}

async function joinEarly() {
    scriptedStart();
    const c0 = chats.length, f0 = forms.length;
    answers.push(pressAt(0, "prankchest.two.title"));
    const p = spawnSim("two_first", 20, 12, 0);
    p.commandPermissionLevel = CommandPermissionLevel.GameDirectors;
    proveChat(p);
    const roles = [PC.guard.role()];
    await sleep(41);
    roles.push(PC.guard.role()); // two seconds after joining, when a player is greeted, it still doesn't know
    await sleep(70);
    const r = { roles, chatWorks: CHAT.ok, chat: chats.slice(c0).filter((m) => m.player === p.name).map((m) => m.message.translate), forms: forms.slice(f0).map((f) => f.title?.translate) };
    answers = [];
    dropSim("two_first");
    scriptedEnd();
    joined = r;
}

/** What only two_versions.mjs asks for: things that happen in the first moments after a load. */
async function firstMoments() {
    dim = world.getDimension("overworld");
    if (world.getDynamicProperty(JOIN_PROP)) {
        world.setDynamicProperty(JOIN_PROP, undefined);
        joinEarly().catch((e) => { joined = { error: String(e), stack: e?.stack }; });
    }
    if (world.getDynamicProperty(CARRY_PROP)) {
        world.setDynamicProperty(CARRY_PROP, undefined);
        carried = { done: false, seen: undefined };
        watchSword(160).then((seen) => { carried = { done: true, seen }; });
        // In the memory of this copy (only there) its time is over now, in the first ticks: were it to touch a chest while
        // it is still checking, the sword would get worse once more than it should
        await waitFor(() => PC.registry.size, 20, 1);
        for (const st of PC.registry.values()) for (const s of st.slots.values()) for (const p of s.parts) if (p.due > 0) p.due = 1;
    }
    await waitFor(() => block(TWO.early, Y, TWO.z), 40, 1);
    const role = PC.guard.role();
    block(TWO.early, Y, TWO.z).setType(CHEST);
    // beside a newer version this one sleeps from the first tick on, and then it doesn't register anything
    if (role !== "asleep") PC.registerChest(block(TWO.early, Y, TWO.z));
    earlySaw = { role, then: chestProps().includes(`prankchest:chest|${dim.id}|${TWO.early}|${Y}|${TWO.z}`) };
}

world.afterEvents.worldLoad.subscribe(() => {
    if (world.getDynamicProperty(TWO_PROP)) firstMoments();
    if (world.getDynamicProperty(LOSE_PROP)) {
        world.setDynamicProperty(LOSE_PROP, undefined);
        loseChestsEarly().catch((e) => { lostEarly = { roles: [], saved: [], error: String(e), stack: e?.stack }; });
    }
    const delay = world.getDynamicProperty(DURING_PROP);
    if (typeof delay !== "number") return;
    world.setDynamicProperty(DURING_PROP, undefined);
    const run = system.runInterval(() => {
        if (!PC.guard.probing()) return;
        system.clearRun(run);
        const before = rawSettings();
        PC.settings.delay = delay;
        PC.saveSettings();
        duringSaw = { tick: system.currentTick, before, after: rawSettings() };
    }, 1);
});

system.afterEvents.scriptEventReceive.subscribe((ev) => {
    if (ev.id === "prankchest:hello" || ev.id === "prankchest:debug") signals.push([ev.id, String(ev.sourceType), ev.message]);
    if (ev.id === "prankchest_test:bot") {
        let req;
        try {
            req = JSON.parse(ev.message ?? "{}");
        } catch (e) {
            botReply(-1, { error: `bad request: ${e}` });
            return;
        }
        botHook(req).then((r) => botReply(req.id, r)).catch((e) => botReply(req.id, { error: String(e), stack: e?.stack }));
        return;
    }
    if (ev.id === "prankchest_test:two") {
        const req = JSON.parse(ev.message);
        twoHook(req).then((r) => twoReply(req.id, r)).catch((e) => twoReply(req.id, { error: String(e), stack: e?.stack }));
        return;
    }
    if (ev.id === "prankchest_test:run") runAll(ev.message?.trim() || undefined);
    else if (ev.id === "prankchest_test:persist_a") persistA().catch((e) => out({ error: String(e), stack: e?.stack }));
    else if (ev.id === "prankchest_test:smoke") smoke().catch((e) => out({ error: String(e), stack: e?.stack }));
    else if (ev.id === "prankchest_test:persist_b") persistB().catch((e) => out({ error: String(e), stack: e?.stack }));
});

console.warn("PRANK_E2E_LOADED");
