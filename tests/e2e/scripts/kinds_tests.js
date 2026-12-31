// The chests that bite and shuffle, as far as they are chests: which kind stands where, what comes out when one is broken,
// blown up or pushed, what is saved, what is said to whoever places one. Their habits have tests of their own.
//
// e2e_tests.js brings the helpers and runs these after its own. They have an area to themselves (z 32–63) and begin with a
// world without a single P-Chest: nothing here may depend on there being one.
import { world, system, ItemStack, BlockPermutation, Direction, GameMode, ScreenDisplay } from "@minecraft/server";
import { __internals as PC, stats } from "./main.js";
import { KINDS } from "./kinds.js";
import { whyQuiet } from "./quiet.js";
import { halves, otherHalf } from "./blocks.js";
import { phaseOf } from "./keys.js";

const CHEST = "minecraft:chest";
const ITEM = { worse: KINDS.worse.item, bite: KINDS.bite.item, shuffle: KINDS.shuffle.item, normal: CHEST };
const ALL = ["worse", "bite", "shuffle"];
const TRICK = "prankchest:trick|";
const Z = 32; // the first row of the area
const json = JSON.stringify;

/** Everything written on an action bar, in order. */
export const bars = [];
const setActionBar = ScreenDisplay.prototype.setActionBar;
ScreenDisplay.prototype.setActionBar = function (text) {
    bars.push(text);
    return setActionBar.call(this, text);
};
/** Everybody who read something in the middle of the screen: name and text. */
export const titles = [];
const setTitle = ScreenDisplay.prototype.setTitle;
ScreenDisplay.prototype.setTitle = function (text, how) {
    titles.push(text);
    return setTitle.call(this, text, how);
};
/** The lang keys in a line on the action bar. */
const keysOf = (m) => (m?.rawtext ?? []).flatMap((p) => (p.translate ? [p.translate] : p.rawtext ? keysOf(p) : []));

export function kindTests({ test, check, info, sleep, waitFor, cmd, block, container, key, facing, itemsNear, clearItemsNear, spawnSim, dropSim, dropSims, useOnFloor, chestProps, FLOOR_Y, Y }) {
    /** What is saved about the chest here: a P-Chest's record is only named. */
    const saved = (x, z) => [world.getDynamicProperty(TRICK + key(x, Y, z)), ...(chestProps().includes(`prankchest:chest|${key(x, Y, z)}`) ? ["P-Chest"] : [])].filter((v) => v !== undefined).join(" ");
    const record = (kind, half = 0) => ({ normal: "", worse: "P-Chest", bite: '{"v":1,"k":"bite"}', shuffle: half ? '{"v":1,"k":"shuffle","h":1}' : '{"v":1,"k":"shuffle"}' })[kind];
    const kindAt = (x, z) => PC.kindAt(key(x, Y, z)) ?? "normal";
    /** By script, as fixtures; players place them in the first test. */
    const put = (kind, x, z, dir = "north") => {
        block(x, Y, z).setPermutation(BlockPermutation.resolve(CHEST, { "minecraft:cardinal_direction": dir }));
        if (kind !== "normal") PC.place(block(x, Y, z), kind);
    };
    const bag = (sim, id) => {
        const c = sim.getComponent("minecraft:inventory").container;
        let n = 0;
        for (let i = 0; i < c.size; i++) if (c.getItem(i)?.typeId === id) n += c.getItem(i).amount;
        return n;
    };
    /** A player breaks the chest; what lies there or was picked up afterwards, chests only. */
    async function breakAs(sim, x, z) {
        const ids = Object.values(ITEM), had = ids.map((id) => bag(sim, id));
        clearItemsNear(x, Y, z, 3);
        sim.setItem(new ItemStack("minecraft:diamond_axe", 1), 8, true);
        await sleep(1);
        sim.breakBlock({ x, y: Y, z }, Direction.North);
        await waitFor(() => block(x, Y, z)?.typeId !== CHEST, 200, 1);
        await sleep(6);
        const near = itemsNear(x, Y, z).counts;
        clearItemsNear(x, Y, z, 3);
        return Object.fromEntries(ids.map((id, i) => [id, (near[id] ?? 0) + bag(sim, id) - had[i]]).filter(([, n]) => n));
    }

    test("new chests: the place for these tests, and no P-Chest left in the world", async () => {
        cmd(`tickingarea add 0 -64 ${Z} 95 -40 ${Z + 31} pc_kinds true`); // fails harmlessly if it is there already
        dropSims();
        const corners = () => [0, 32, 64, 95].every((x) => [Z, Z + 16, Z + 31].every((z) => block(x, FLOOR_Y, z)));
        if (!check("the area is loaded", await waitFor(corners, 600, 10))) return;
        cmd(`fill 0 ${FLOOR_Y} ${Z} 95 ${FLOOR_Y} ${Z + 31} stone`);
        cmd(`fill 0 ${Y} ${Z} 95 ${Y + 4} ${Z + 31} air`);
        for (const st of [...PC.registry.values(), ...PC.tricks.all.values()]) cmd(`setblock ${st.x} ${st.y} ${st.z} air`);
        await waitFor(() => PC.registry.size + PC.tricks.all.size === 0, 100, 5);
        check("no chest of ours is known, none is saved", PC.registry.size + PC.tricks.all.size === 0 && !world.getDynamicPropertyIds().some((id) => /^prankchest:(chest|trick)\|/.test(id)),
            [...PC.registry.keys(), ...PC.tricks.all.keys()]);
    }, { smoke: true });

    test("every chest of ours can be crafted", async () => {
        // a crafter follows the recipes of the crafting table, and needs no player
        const x = 90, z = Z + 4, wrong = [];
        async function craft(slots) {
            cmd(`fill ${x} ${Y} ${z} ${x} ${Y} ${z + 1} air`);
            clearItemsNear(x, Y, z, 4);
            cmd(`setblock ${x} ${Y} ${z} crafter`);
            await sleep(2);
            slots.forEach((id, s) => cmd(`replaceitem block ${x} ${Y} ${z} slot.container ${s} ${id} 1`));
            block(x, Y, z + 1).setType("minecraft:redstone_block");
            await sleep(12);
            return itemsNear(x, Y, z, 4).counts;
        }
        const MIDDLE = { worse: "redstone", bite: "bone", shuffle: "stick" };
        for (const kind of ALL) {
            for (const [a, b] of [["oak_planks", "oak_planks"], ["bamboo_planks", "crimson_planks"]]) {
                const got = await craft([a, "tripwire_hook", b, a, MIDDLE[kind], b, a, b, a]);
                if (json(got) !== json({ [ITEM[kind]]: 1 })) wrong.push([kind, a, b, got]);
            }
        }
        check("a tripwire hook, seven planks of any wood, and redstone, a bone or a stick in the middle", !wrong.length, wrong);
        const other = await craft(["oak_planks", "tripwire_hook", "oak_planks", "oak_planks", "diamond", "oak_planks", "oak_planks", "oak_planks", "oak_planks"]);
        check("(with a diamond in the middle: nothing)", json(other) === "{}", other);
        cmd(`fill ${x} ${Y} ${z} ${x} ${Y} ${z + 1} air`);
        clearItemsNear(x, Y, z, 6);
    }, { smoke: true });

    test("new chests: placed by a player, in three ways", async () => {
        const ways = ["marker", "from the hand", "the last one"];
        for (const [i, way] of ways.entries()) {
            PC.setMarkersEnabled(way === "marker");
            const before = { ...stats };
            try {
                await Promise.all(["bite", "shuffle"].map(async (kind, k) => {
                    const x = 4 + 8 * k + 24 * i, z = Z + 4, name = `pc_kind_${i}${k}`;
                    const sim = spawnSim(name, x, z - 2, 0);
                    sim.setItem(new ItemStack(ITEM[kind], way === "the last one" ? 1 : 3), 0, true);
                    await sleep(3); // it has been in the hand for a moment
                    await useOnFloor(sim, 0, x, z);
                    await waitFor(() => block(x, Y, z)?.typeId === CHEST, 20);
                    await sleep(2);
                    check(`${kind}, ${way}: a normal chest that faces the player, known and saved as what it is`,
                        block(x, Y, z)?.typeId === CHEST && facing(x, Y, z) === "north" && container(x, Y, z)?.size === 27 && kindAt(x, z) === kind && saved(x, z) === record(kind),
                        [block(x, Y, z)?.typeId, facing(x, Y, z), kindAt(x, z), saved(x, z)]);
                    check(`${kind}, ${way}: one item is used up`, bag(sim, ITEM[kind]) === (way === "the last one" ? 0 : 2), bag(sim, ITEM[kind]));
                    const got = await breakAs(sim, x, z);
                    check(`${kind}, ${way}: broken, it is that item again, once`, json(got) === json({ [ITEM[kind]]: 1 }), got);
                    check(`${kind}, ${way}: …and forgotten`, kindAt(x, z) === "normal" && saved(x, z) === "", saved(x, z));
                    dropSim(name);
                }));
            } finally {
                PC.setMarkersEnabled(true);
            }
            const how = { byHeldItem: stats.placedByHeldItem - before.placedByHeldItem, byLastItem: stats.placedByLastItem - before.placedByLastItem };
            check(`(${way}: that is how it was recognised)`, json(how) === json({ byHeldItem: i === 1 ? 2 : 0, byLastItem: i === 2 ? 2 : 0 }), how);
        }
    });

    test("new chests: whoever places one reads which it is, and why it will keep still", async () => {
        const x = 6, z = Z + 4, sim = spawnSim("pc_says", x, z - 2, 0);
        async function says(kind, prepare, at = [x, z]) {
            cmd(`fill 0 ${Y} ${Z} 20 ${Y + 3} ${Z + 8} air`);
            PC.settings.worse = PC.settings.bite = PC.settings.shuffle = true;
            await sleep(3);
            sim.teleport({ x: at[0] + 0.5, y: Y, z: at[1] - 1.5 }, { rotation: { x: 0, y: 0 } });
            await prepare?.();
            sim.setItem(new ItemStack(ITEM[kind], 1), 0, true);
            const n = bars.length;
            await useOnFloor(sim, 0, ...at);
            await waitFor(() => bars.length > n, 10, 1);
            return bars.slice(n).map((b) => keysOf(b).join(" ")).join(" / ");
        }
        const above = (what, dx = 0) => () => block(x + dx, Y + 1, z).setType(what);
        const HOPPER = "minecraft:hopper", LID = "prankchest.quiet.lid", PIPE = "prankchest.quiet.hopper", OFF = "prankchest.quiet.off";
        const cases = [
            ["worse", undefined, "P-Chest"], ["bite", undefined, "P-Chomper"], ["shuffle", undefined, "P-Shuffler"],
            ["worse", () => { above("minecraft:stone")(); block(x + 1, Y, z).setType(HOPPER); }, "P-Chest"],
            ["bite", above("minecraft:stone"), `P-Chomper ${LID}`], ["bite", above("minecraft:white_carpet"), `P-Chomper ${LID}`], ["bite", above("minecraft:glass"), `P-Chomper ${LID}`],
            ["bite", () => block(x + 1, Y, z).setType(HOPPER), "P-Chomper"], ["shuffle", above("minecraft:stone"), "P-Shuffler"],
            ["shuffle", above(HOPPER), `P-Shuffler ${PIPE}`], ["shuffle", () => block(x, Y, z + 1).setType(HOPPER), `P-Shuffler ${PIPE}`],
            ["shuffle", () => block(x - 1, Y, z).setType(HOPPER), `P-Shuffler ${PIPE}`], ["shuffle", () => block(x, Y, z - 1).setType(HOPPER), `P-Shuffler ${PIPE}`],
            // the other half's lid and hoppers count too
            ["bite", () => { put("normal", x + 1, z); above("minecraft:stone", 1)(); }, `P-Chomper ${LID}`], ["shuffle", () => { put("normal", x + 1, z); block(x + 2, Y, z).setType(HOPPER); }, `P-Shuffler ${PIPE}`],
            // …but not those of a chest that only stands beside it
            ["bite", () => { put("normal", x + 1, z, "east"); above("minecraft:stone", 1)(); }, "P-Chomper"], ["shuffle", () => { put("normal", x + 1, z, "south"); block(x + 2, Y, z).setType(HOPPER); }, "P-Shuffler"],
            ["bite", () => { PC.settings.bite = false; }, `P-Chomper ${OFF}`], ["shuffle", () => { PC.settings.shuffle = false; }, `P-Shuffler ${OFF}`],
            ["bite", () => { PC.settings.shuffle = false; }, "P-Chomper"], ["shuffle", () => { PC.settings.bite = false; }, "P-Shuffler"],
            ["worse", () => { PC.settings.worse = false; }, `P-Chest ${OFF}`], ["bite", () => { PC.settings.worse = false; }, "P-Chomper"], ["worse", () => { PC.settings.bite = PC.settings.shuffle = false; }, "P-Chest"],
        ];
        const wrong = [];
        for (const [kind, prepare, should] of cases) {
            const is = await says(kind, prepare);
            if (is !== should) wrong.push({ n: cases.findIndex((c) => c[1] === prepare && c[0] === kind), is, should });
        }
        check(`the right line in ${cases.length} cases`, !wrong.length, wrong);
        PC.settings.worse = PC.settings.bite = PC.settings.shuffle = true;
        const n = bars.length;
        sim.setItem(new ItemStack(CHEST, 1), 0, true);
        cmd(`fill 0 ${Y} ${Z} 20 ${Y + 3} ${Z + 8} air`);
        await sleep(25);
        await useOnFloor(sim, 0, x, z);
        check("nothing is said about a normal chest", block(x, Y, z)?.typeId === CHEST && bars.length === n, bars.slice(n));
        // the hopper below: a player can't click the floor there, so by script
        cmd(`fill 0 ${Y} ${Z} 20 ${Y + 3} ${Z + 8} air`);
        block(x, FLOOR_Y, z).setType(HOPPER);
        put("shuffle", x, z);
        const below = whyQuiet("shuffle", block(x, Y, z), PC.settings);
        block(x, FLOOR_Y, z).setType("minecraft:stone");
        check("a hopper below counts, and only while it is there", below === "hopper" && whyQuiet("shuffle", block(x, Y, z), PC.settings) === undefined, below);
        cmd(`fill 0 ${Y} ${Z} 20 ${Y + 3} ${Z + 8} air`);
        dropSim("pc_says");
    });

    test("new chests: what is inside stays what it is", async () => {
        const x = 30, z = Z + 4;
        const inside = [["minecraft:chest", 5], ["minecraft:chest", 1], [ITEM.worse, 1], [ITEM.bite, 1], [ITEM.shuffle, 2], ["minecraft:diamond", 3]];
        for (const [i, kind] of ["bite", "shuffle", "normal"].entries()) {
            put(kind, x + 6 * i, z);
            inside.forEach(([id, n], s) => container(x + 6 * i, Y, z).setItem(s, new ItemStack(id, n)));
            const sim = spawnSim(`pc_full_${i}`, x + 6 * i, z - 3, 0);
            sim.setItem(new ItemStack("minecraft:diamond_axe", 1), 0, true);
            await sleep(2);
            sim.breakBlock({ x: x + 6 * i, y: Y, z }, Direction.North);
            await waitFor(() => block(x + 6 * i, Y, z)?.typeId !== CHEST, 200, 1);
            await sleep(6);
            const got = {};
            for (const id of new Set([...inside.map(([id]) => id), ...Object.values(ITEM)])) got[id] = (itemsNear(x + 6 * i, Y, z, 3).counts[id] ?? 0) + bag(sim, id);
            const should = { "minecraft:chest": 6, [ITEM.worse]: 1, [ITEM.bite]: 1, [ITEM.shuffle]: 2, "minecraft:diamond": 3 };
            should[ITEM[kind]]++;
            check(`${kind}: broken with chests in it, only its own drop is exchanged`, Object.entries(should).every(([id, n]) => got[id] === n), { got, should });
            clearItemsNear(x + 6 * i, Y, z, 4);
            dropSim(`pc_full_${i}`);
        }
        // creative: no drop at all
        put("bite", x, z);
        const c = spawnSim("pc_creative", x, z - 3, 0, GameMode.Creative);
        const before = stats.dropsConverted;
        await sleep(2);
        c.breakBlock({ x, y: Y, z }, Direction.North);
        await waitFor(() => block(x, Y, z)?.typeId !== CHEST, 100, 1);
        await sleep(6);
        check("broken in creative: nothing drops, and it is forgotten", !itemsNear(x, Y, z, 4).entities.length && stats.dropsConverted === before && saved(x, z) === "", [itemsNear(x, Y, z, 4).counts, saved(x, z)]);
        dropSim("pc_creative");
    });

    test("new chests: blown up", async () => {
        const x = 60, z = Z + 6;
        // four single ones around the blast, and a double one of two kinds
        const spots = [["bite", 0, 0], ["shuffle", 3, 0], ["worse", 0, 3], ["normal", 3, 3], ["bite", 1, 5], ["shuffle", 2, 5]];
        for (const [kind, dx, dz] of spots) put(kind, x + dx, z + dz);
        clearItemsNear(x, Y, z, 8);
        await sleep(2);
        world.getDimension("overworld").createExplosion({ x: x + 2, y: Y + 0.5, z: z + 2.5 }, 6, { breaksBlocks: true });
        await sleep(10);
        const { counts } = itemsNear(x + 1, Y, z + 2, 12);
        check("all are gone", spots.every(([, dx, dz]) => block(x + dx, Y, z + dz)?.typeId !== CHEST), spots.map(([, dx, dz]) => block(x + dx, Y, z + dz)?.typeId));
        check("each drops the item of its kind", json(Object.values(ITEM).map((id) => counts[id] ?? 0)) === "[1,2,2,1]", counts);
        check("…and is forgotten", spots.every(([, dx, dz]) => kindAt(x + dx, z + dz) === "normal" && saved(x + dx, z + dz) === ""), spots.map(([, dx, dz]) => saved(x + dx, z + dz)));
        clearItemsNear(x + 1, Y, z + 2, 12);
        cmd(`fill ${x - 8} ${FLOOR_Y} ${z - 6} ${x + 10} ${FLOOR_Y} ${z + 12} stone`);
        cmd(`fill ${x - 8} ${Y} ${z - 6} ${x + 10} ${Y + 3} ${z + 12} air`);
    }, { smoke: true });

    test("new chests: blown up with chests inside, and far apart", async () => {
        const x = 60, z = Z + 6;
        // everything lands on one pile where the first one stood, here nine blocks from the last one
        const spots = [["bite", 0, 0], ["normal", 4, 0], ["shuffle", 9, 0]];
        for (const [kind, dx, dz] of spots) put(kind, x + dx, z + dz);
        container(x, Y, z).setItem(0, new ItemStack(CHEST, 1));
        container(x + 9, Y, z).setItem(5, new ItemStack(CHEST, 7));
        container(x + 9, Y, z).setItem(6, new ItemStack(ITEM.bite, 2));
        clearItemsNear(x, Y, z, 12);
        await sleep(2);
        world.getDimension("overworld").createExplosion({ x: x + 5, y: Y + 0.5, z: z + 2.5 }, 8, { breaksBlocks: true });
        await sleep(10);
        const { counts } = itemsNear(x + 5, Y, z + 1, 16), is = Object.values(ITEM).map((id) => counts[id] ?? 0);
        check("what was in them stays, each of ours is its own item again", json(is) === "[0,3,1,9]", counts);
        clearItemsNear(x + 5, Y, z, 16);
        cmd(`fill ${x - 6} ${FLOOR_Y} ${z - 8} ${x + 16} ${FLOOR_Y} ${z + 14} stone`);
        cmd(`fill ${x - 6} ${Y} ${z - 8} ${x + 16} ${Y + 3} ${z + 14} air`);
    }, { smoke: true });

    test("new chests: pushed by pistons", async () => {
        const push = async (x, z, way, on = true) => { // the piston stands at x, z; the redstone under it
            if (on) block(x, Y, z).setPermutation(BlockPermutation.resolve("minecraft:sticky_piston", { facing_direction: way }));
            await sleep(1);
            block(x, FLOOR_Y, z).setType(on ? "minecraft:redstone_block" : "minecraft:stone");
            await sleep(12);
        };
        const EAST = 4, SOUTH = 2;
        const row = (x, z, n) => Array.from({ length: n }, (_, i) => [block(x + i, Y, z)?.typeId === CHEST ? kindAt(x + i, z) : "-", saved(x + i, z) || "-"].join(" ")).join(", ");
        // one behind the other (facing east, so they aren't double chests): every kind, and one of a later version
        {
            const x = 4, z = Z + 12, later = '{"v":7,"k":"bite","wax":[1]}';
            ["bite", "shuffle", "worse", "normal"].forEach((k, i) => put(k, x + 1 + i, z, "east"));
            put("bite", x + 5, z, "east");
            world.setDynamicProperty(TRICK + key(x + 5, Y, z), later); // as if a later version had been here…
            PC.tricks.load(); // …before this one was loaded
            const before = row(x + 1, z, 6), stand = `bite ${record("bite")}, shuffle ${record("shuffle")}, worse P-Chest, normal -, normal ${later}`;
            await push(x, z, EAST);
            const pushed = row(x + 1, z, 6);
            check("five in a row, pushed: each keeps its kind, also the one of a later version", before === `${stand}, - -` && pushed === `- -, ${stand}`, { before, pushed });
            await push(x, z, EAST, false);
            const pulled = row(x + 1, z, 6);
            check("the sticky piston pulls the nearest one back", pulled === `bite ${record("bite")}, - -, ${stand.split(", ").slice(1).join(", ")}`, pulled);
            PC.tricks.remove(key(x + 6, Y, z)); // the poll leaves it alone, whatever stands there
            cmd(`fill ${x} ${Y} ${z} ${x + 8} ${Y} ${z} air`);
        }
        // a double chest: both halves along, then only the second one sideways
        for (const [n, way] of [[0, EAST], [1, SOUTH]]) {
            const x = 24 + 12 * n, z = Z + 12;
            put("shuffle", x + 1, z);
            put("shuffle", x + 2, z);
            const before = [saved(x + 1, z), saved(x + 2, z)];
            check(`(a double chest of two shufflers, the second knows that it is the second, ${n + 1})`, json(before) === json([record("shuffle"), record("shuffle", 1)]) && container(x + 1, Y, z)?.size === 54, before);
            container(x + 1, Y, z).setItem(30, new ItemStack("minecraft:stick", 1)); // in the second one's part
            if (way === EAST) await push(x, z, EAST);
            else await push(x + 2, z - 1, SOUTH);
            const [first, second] = way === EAST ? [[x + 2, z], [x + 3, z]] : [[x + 1, z], [x + 2, z + 1]];
            await sleep(22);
            check(way === EAST ? "both pushed along: two single chests, neither is a second half" : "one half pushed away: two single chests, neither is a second half",
                [first, second].every(([a, b]) => container(a, Y, b)?.size === 27 && kindAt(a, b) === "shuffle" && saved(a, b) === record("shuffle")) && container(second[0], Y, second[1])?.getItem(3)?.typeId === "minecraft:stick",
                [first, second].map(([a, b]) => [container(a, Y, b)?.size, saved(a, b)]));
            cmd(`fill ${x} ${Y} ${z - 1} ${x + 4} ${Y} ${z + 2} air`);
            cmd(`fill ${x} ${FLOOR_Y} ${z - 1} ${x + 4} ${FLOOR_Y} ${z + 2} stone`);
        }
        await sleep(45);
        check("nothing is left behind", PC.registry.size + PC.tricks.all.size === 0, [...PC.registry.keys(), ...PC.tricks.all.keys()]);
    }, { smoke: true });

    test("new chests: what a later version has saved stays as it is", async () => {
        const z = Z + 12, later = ['{"v":2,"k":"bite"}', '{"v":1,"k":"run","home":[4,2]}', "?"], xs = later.map((_, i) => 4 + 4 * i);
        for (const [i, x] of xs.entries()) {
            put("normal", x, z);
            world.setDynamicProperty(TRICK + key(x, Y, z), later[i]);
        }
        block(xs[2], Y, z).setType("minecraft:air"); // the third one stands nowhere any more
        PC.tricks.load();
        const now = () => xs.map((x) => saved(x, z));
        await sleep(45);
        check("looked at for two seconds: nothing is changed, nothing has a habit", json(now()) === json(later) && xs.every((x) => kindAt(x, z) === "normal"), now());
        // broken, it is a normal chest here: this version doesn't have its item
        const sim = spawnSim("pc_later", xs[0], z - 3, 0);
        const got = await breakAs(sim, xs[0], z);
        check("broken: a normal chest drops, and the record goes", json(got) === json({ [CHEST]: 1 }) && saved(xs[0], z) === "", [got, now()]);
        sim.teleport({ x: xs[2] + 0.5, y: Y, z: z - 1.5 }, { rotation: { x: 0, y: 0 } });
        sim.setItem(new ItemStack(ITEM.shuffle, 1), 0, true);
        await useOnFloor(sim, 0, xs[2], z);
        check("a chest placed there has only its own", kindAt(xs[2], z) === "shuffle" && saved(xs[2], z) === record("shuffle"), now());
        PC.tricks.remove(key(xs[1], Y, z));
        cmd(`fill ${xs[0]} ${Y} ${z} ${xs[2]} ${Y} ${z} air`);
        dropSim("pc_later");
        await waitFor(() => PC.tricks.all.size === 0, 60, 5);
    });

    test("new chests: gone without an event", async () => {
        const z = Z + 20;
        put("bite", 4, z);
        put("shuffle", 8, z);
        put("bite", 12, z);
        put("shuffle", 16, z);
        const known = [4, 8, 12, 16].map((x) => kindAt(x, z)).join();
        cmd(`setblock 4 ${Y} ${z} air`);
        cmd(`fill 8 ${Y} ${z} 8 ${Y} ${z} stone`);
        const t = system.currentTick;
        const gone = await waitFor(() => [4, 8].every((x) => saved(x, z) === "" && kindAt(x, z) === "normal"), 60, 1);
        check("/setblock and /fill: forgotten within two seconds, the others stay", known === "bite,shuffle,bite,shuffle" && gone && system.currentTick - t <= 40 && kindAt(12, z) === "bite" && kindAt(16, z) === "shuffle",
            { known, ticks: system.currentTick - t, left: [...PC.tricks.all.keys()] });
        cmd(`fill 12 ${Y} ${z} 16 ${Y} ${z} air`);
        await waitFor(() => PC.tricks.all.size === 0, 60, 5);
    }, { smoke: true });

    test("new chests: another chest is placed at once where one has just vanished", async () => {
        const z = Z + 20;
        put("bite", 12, z);
        put("shuffle", 16, z);
        const sims = [12, 16].map((x) => {
            const s = spawnSim(`pc_swap_${x}`, x, z - 2, 0);
            s.setItem(new ItemStack(x === 12 ? CHEST : ITEM.worse, 2), 0, true);
            return s;
        });
        await sleep(3);
        await Promise.all(sims.map(async (s, i) => {
            const x = 12 + 4 * i;
            block(x, Y, z).setType("minecraft:air");
            s.useItemInSlotOnBlock(0, { x, y: FLOOR_Y, z }, Direction.Up, { x: 0.5, y: 1, z: 0.5 });
            await waitFor(() => block(x, Y, z)?.typeId === CHEST, 20, 1);
            await sleep(2);
        }));
        check("a normal chest where a P-Chomper has just vanished is a normal chest", block(12, Y, z)?.typeId === CHEST && kindAt(12, z) === "normal" && saved(12, z) === "", saved(12, z));
        check("a P-Chest where a P-Shuffler has just vanished is a P-Chest and nothing else", kindAt(16, z) === "worse" && saved(16, z) === "P-Chest", saved(16, z));
        for (const x of [12, 16]) dropSim(`pc_swap_${x}`);
        cmd(`fill 12 ${Y} ${z} 16 ${Y} ${z} air`);
        await waitFor(() => PC.registry.size === 0, 60, 5);
    });

    test("same items, separate timers in two adjacent full double chests", async () => {
        // Normal + prank | prank + normal, right across the chunk boundary.
        // The two middle blocks are registered, each for a different inventory.
        const z = Z + 12, prev = PC.settings.delay;
        const gold = "minecraft:gold_ingot", iron = "minecraft:iron_ingot";
        const box = (x) => container(x, Y, z);
        const fill = (x, id) => { for (let i = 0; i < 54; i++) box(x).setItem(i, new ItemStack(id, 1)); };
        const all = (x, id) => box(x)?.size === 54 && Array.from({ length: 54 }, (_, i) => box(x).getItem(i))
            .every((item) => item?.typeId === id && item.amount === 1);
        try {
            PC.settings.delay = 40;
            put("worse", 16, z);
            put("normal", 17, z);
            // Nobody has placed 17, so what 16 finds in it when it first sees the two together it takes for somebody else's: it
            // has to see them empty. (With 2 ticks here that was a matter of luck.)
            await sleep(25);
            fill(16, "minecraft:diamond");
            await sleep(90);
            check("right side already settled", all(16, gold) && PC.inspectInfo(block(16, Y, z)).settled === 54,
                [box(16).getItem(0)?.typeId, box(16).getItem(53)?.typeId, PC.inspectInfo(block(16, Y, z)).settled]);
            put("normal", 14, z);
            put("worse", 15, z);
            await sleep(2);
            fill(14, gold);
            check("an identical full neighbour is never the partner", [14,15,16,17].every((x) =>
                otherHalf(block(x, Y, z))?.location.x === (x ^ 1) && halves(block(x, Y, z)).length === 2 &&
                !PC.inspectInfo(block(x, Y, z)).both));
            await sleep(115);
            check("only fresh gold changes, all 54 protected stacks stay gold", all(14, iron) && all(16, gold));
        } finally {
            PC.settings.delay = prev;
            cmd(`fill 14 ${Y} ${z} 17 ${Y} ${z} air`);
            await waitFor(() => !PC.registry.has(key(15, Y, z)) && !PC.registry.has(key(16, Y, z)), 80, 5);
        }
    }, { smoke: true });

    test("a chest turned where it stands: its other half waits, the chests beside it lose nothing", async () => {
        // A command or another add-on can do that, and the game leaves the two halves together. 14|15 and 16|17 are double
        // chests, with a P-Chest on each side of the border; 14 looks to the west for a while.
        const z = Z + 12, prev = PC.settings.delay, slot = (x, i) => container(x, Y, z).getItem(i)?.typeId.replace("minecraft:", "");
        const turn = (x, to) => block(x, Y, z).setPermutation(BlockPermutation.resolve(CHEST, { "minecraft:cardinal_direction": to }));
        try {
            PC.settings.delay = 40;
            for (const x of [14, 17]) put("normal", x, z);
            container(17, Y, z).setItem(3, new ItemStack("minecraft:iron_ingot", 5));
            for (const x of [15, 16]) put("worse", x, z);
            await sleep(25);
            turn(14, "west");
            check("the two are still one chest", facing(14, Y, z) === "west" && [14, 15, 16, 17].every((x) => container(x, Y, z)?.size === 54));
            container(15, Y, z).setItem(0, new ItemStack("minecraft:diamond", 1));
            container(16, Y, z).setItem(30, new ItemStack("minecraft:diamond", 1));
            check("the other half isn't guessed: 15 has none that anybody could name", otherHalf(block(15, Y, z)) === null && halves(block(15, Y, z)).length === 1 &&
                otherHalf(block(16, Y, z))?.location.x === 17 && otherHalf(block(17, Y, z))?.location.x === 16);
            await sleep(100);
            check("what lies in the turned one stays as it is, beside it everything goes on, and what was safe stays safe",
                json([slot(15, 0), slot(16, 30), slot(16, 3)]) === json(["diamond", "gold_ingot", "iron_ingot"]), [slot(15, 0), slot(16, 30), slot(16, 3)]);
            turn(14, "north");
            await sleep(100);
            check("turned back, it goes on, one step and no more", json([slot(15, 0), slot(16, 30), slot(16, 3)]) === json(["gold_ingot", "gold_ingot", "iron_ingot"]), [slot(15, 0), slot(16, 30), slot(16, 3)]);
        } finally {
            PC.settings.delay = prev;
            cmd(`fill 14 ${Y} ${z} 17 ${Y} ${z} air`);
            await waitFor(() => !PC.registry.has(key(15, Y, z)) && !PC.registry.has(key(16, Y, z)), 80, 5);
            clearItemsNear(15, Y, z, 5);
        }
    }, { smoke: true });

    test("whoever comes back from far away finds every double chest as they left it", async () => {
        // When a chunk with somebody in it, an animal, an armor stand, comes back from the disk, every double chest in it mostly reads
        // as two single ones for a tick. Until 0.6.2 a P-Chest that had its turn (once in 20 ticks) in just that tick took its other
        // half for gone: what had got worse did so again, and what was safe in a normal chest wasn't any more. So here is one for each
        // of the 20 turns, of each sort: both halves in one chunk, or the border of the chunks between them. Three places far from
        // everything else, or the chunks would stay in memory; in each of them the chunks come back in another order.
        const X = 3008, prev = PC.settings.delay, delay = 40, there = ({ x, z }) => !!block(x, Y, z) && !!block(x + 15, Y, z + 15);
        const load = ({ name, x, z }) => cmd(`tickingarea add ${x} -64 ${z} ${x + 15} -40 ${z + 15} ${name}`), leave = ({ name }) => cmd(`tickingarea remove ${name}`);
        const box = ({ x, y, z }) => container(x, y, z), lies = (c, s) => box(c)?.getItem(s)?.typeId.replace("minecraft:", "");
        const state = (d) => (d.kind === "shuffle" ? PC.tricks.all.get(key(d.second.x, d.second.y, d.second.z))?.half : `${lies(d.first, 5)} ${lies(d.first, 30)}`);
        const right = (d) => state(d) === (d.kind === "shuffle" ? 1 : "iron_ingot gold_ingot");
        async function journeys(how, z0, n) {
            const west = { name: `pc_far_${n}w`, x: X, z: z0 }, east = { name: `pc_far_${n}e`, x: X + 16, z: z0 }, both = [west, east], order = how === "the second one first" ? [east, west] : both;
            const levels = Array.from({ length: 8 }, (_, i) => Y + 2 * i), rows = Array.from({ length: 8 }, (_, i) => z0 + 2 * i), taken = new Set();
            /** A double chest whose second half has its turn then, for each turn. */
            const forEachTurn = (sort, kind, xs, side) => Array.from({ length: 20 }, (_, turn) => {
                const pair = levels.flatMap((y, l) => rows.flatMap((z) => xs.map((x) => [{ x: x + side, y, z: z + (l % 2) }, { x, y, z: z + (l % 2) }])))
                    .find((p) => phaseOf(p[1], 20) === turn && !p.some((c) => taken.has(json(c))));
                pair?.forEach((c) => taken.add(json(c)));
                return { sort, kind, turn, first: pair?.[0], second: pair?.[1] };
            });
            const all = [...forEachTurn("a P-Chest beside a normal one", "worse", [X + 1, X + 4, X + 7], -1), ...forEachTurn("the same over the border", "worse", [X + 16], -1),
                ...forEachTurn("the same the other way round", "worse", [X + 15], 1), ...forEachTurn("a P-Shuffler", "shuffle", [X + 10, X + 13], -1)];
            const clear = () => levels.forEach((y) => cmd(`fill ${X} ${y} ${z0} ${X + 31} ${y + 1} ${z0 + 15} air`));
            try {
                both.forEach(load);
                if (!check(`${how}: the chunks are loaded, and there is a chest for each turn`, await waitFor(() => both.every(there), 600, 5) && all.every((d) => d.second))) return;
                clear();
                for (const d of all) {
                    for (const c of [d.first, d.second]) block(c.x, c.y, c.z).setPermutation(BlockPermutation.resolve(CHEST, { "minecraft:cardinal_direction": "north" }));
                    if (d.kind === "worse") box(d.first).setItem(5, new ItemStack("minecraft:iron_ingot", 1)); // safe for good
                    PC.place(block(d.second.x, d.second.y, d.second.z), d.kind);
                    if (d.kind === "worse") box(d.first).setItem(30, new ItemStack("minecraft:diamond", 1)); // gets worse, once
                }
                for (const { x, z } of both) world.getDimension("overworld").spawnEntity("minecraft:armor_stand", { x: x + 8, y: Y + 18, z: z + 8 });
                await waitFor(() => all.every(right), 200, 5);
                if (!check(`${how}: 80 double chests, and what was put in has got worse`, all.every(right), all.filter((d) => !right(d)).map((d) => `${d.sort}: ${state(d)}`).slice(0, 5))) return;
                const wrong = [];
                let seen = 0, times = 0, away = true;
                while (times < 6 && !seen && !wrong.length) { // mostly the first time
                    times++;
                    both.forEach(leave);
                    away = !!(await waitFor(() => !both.some(there), 600, 5)) && away;
                    await sleep(100);
                    const sizes = [], film = system.runInterval(() => { const s = box(all[0].first)?.size; if (s !== undefined && sizes.length < 5) sizes.push(s); }, 1);
                    for (const a of order) {
                        load(a);
                        if (how.endsWith("first")) { await waitFor(() => there(a), 600, 5); await sleep(30); }
                    }
                    away = !!(await waitFor(() => both.every(there), 600, 5)) && away;
                    await sleep(delay + 60);
                    system.clearRun(film);
                    if (sizes[0] === 27 && sizes[1] === 54) seen++;
                    wrong.push(...all.filter((d) => !right(d)));
                }
                check(`${how}: nothing has its turn twice, what was safe still is, and a P-Shuffler knows its own slots`, away && !wrong.length, wrong.map((d) => [d.sort, d.turn, state(d)]).slice(0, 12));
                check(`${how}: once they really read as single ones for a tick`, seen > 0, { times });
            } finally { // also when something has gone wrong: nobody could reach what is left here, and later tests count what is known
                both.forEach(load);
                await waitFor(() => both.every(there), 600, 5);
                clear();
                await waitFor(() => !all.some((d) => d.second && PC.kindAt(key(d.second.x, d.second.y, d.second.z))), 100, 5);
                cmd(`kill @e[type=armor_stand,x=${X},y=${Y},z=${z0},dx=31,dy=30,dz=15]`);
                both.forEach(leave);
            }
        }
        PC.settings.delay = delay;
        try {
            await Promise.all(["both chunks at once", "the first one first", "the second one first"].map((how, i) => journeys(how, 3008 + 256 * i, i)));
        } finally { PC.settings.delay = prev; }
    }, { smoke: true });

    test("new chests: every pair of kinds as a double chest", async () => {
        const kinds = [...ALL, "normal"];
        const pairs = kinds.flatMap((a) => kinds.map((b) => [a, b]));
        const results = await Promise.all(pairs.map(async ([a, b], i) => {
            // every second pair grows to the other side
            const x = 3 + 6 * (i % 15), z = Z + 25 - (i >= 15 ? 5 : 0), side = i % 2 ? 1 : -1, first = [x, z], second = [x + side, z], wrong = [];
            const expect = (what, ok, detail) => { if (!ok) wrong.push({ what, detail }); };
            const sim = spawnSim(`pc_pair_${i}`, x, z - 2, 0);
            for (const [kind, at] of [[a, first], [b, second]]) {
                sim.setItem(new ItemStack(ITEM[kind], 1), 0, true);
                await useOnFloor(sim, 0, ...at);
                await waitFor(() => block(at[0], Y, z)?.typeId === CHEST, 20);
            }
            await sleep(2);
            const both = [first, second].map((at) => saved(...at));
            expect("a double chest", [first, second].every((at) => container(at[0], Y, z)?.size === 54), [first, second].map((at) => container(at[0], Y, z)?.size));
            expect("each block is what was placed there", kindAt(...first) === a && kindAt(...second) === b, [kindAt(...first), kindAt(...second)]);
            expect("saved, the second one as the second half", both[0] === record(a) && both[1] === record(b, 1), both);
            if (b === "worse") expect("a P-Chest in it knows that too", PC.registry.get(key(...[second[0], Y, z]))?.half === 1);
            expect("the other half is found from both sides", otherHalf(block(first[0], Y, z))?.location.x === second[0] && otherHalf(block(second[0], Y, z))?.location.x === first[0] && halves(block(first[0], Y, z)).length === 2);
            // the first one is broken: its own item drops, and the other one is alone with the first 27 slots
            const got = await breakAs(sim, ...first);
            expect("broken, the first one gives its own item", json(got) === json({ [ITEM[a]]: 1 }), got);
            await sleep(2);
            expect("the other one is a single chest of its kind", container(second[0], Y, z)?.size === 27 && kindAt(...second) === b && saved(...second) === record(b), [container(second[0], Y, z)?.size, saved(...second)]);
            // another one beside it is the second now
            sim.setItem(new ItemStack(ITEM.shuffle, 1), 0, true);
            await useOnFloor(sim, 0, ...first);
            await waitFor(() => block(first[0], Y, z)?.typeId === CHEST, 20);
            await sleep(2);
            expect("with a new neighbour it is the first half", saved(...second) === record(b) && saved(...first) === record("shuffle", 1), [saved(...second), saved(...first)]);
            dropSim(`pc_pair_${i}`);
            cmd(`fill ${x - 1} ${Y} ${z} ${x + 1} ${Y} ${z} air`);
            return wrong.length ? { a, b, side, wrong } : undefined;
        }));
        const bad = results.filter(Boolean);
        for (const [i, r] of results.entries()) if (r) info(`pair ${pairs[i].join(" + ")}`, r);
        check(`${pairs.length} pairs: placed, broken, and with a new neighbour`, !bad.length, bad);
        await waitFor(() => PC.registry.size + PC.tricks.all.size === 0, 100, 5);
        clearItemsNear(48, Y, Z + 22, 60);
    });

    test("new chests: the first half is replaced at once by another chest", async () => {
        // the second half hasn't been looked at since: it must not go on believing that it is the second
        const x = 40, z = Z + 16;
        put("shuffle", x, z);
        put("shuffle", x + 1, z);
        const before = saved(x + 1, z);
        const sim = spawnSim("pc_quick", x, z - 2, 0);
        sim.setItem(new ItemStack(CHEST, 1), 0, true);
        await sleep(3);
        block(x, Y, z).setType("minecraft:air");
        const t = system.currentTick;
        sim.useItemInSlotOnBlock(0, { x, y: FLOOR_Y, z }, Direction.Up, { x: 0.5, y: 1, z: 0.5 });
        await waitFor(() => container(x, Y, z)?.size === 54, 20, 1);
        await sleep(1);
        check("it is the first half now, and knows it in the same moment", before === record("shuffle", 1) && saved(x + 1, z) === record("shuffle") && saved(x, z) === "", { before, now: saved(x + 1, z), first: saved(x, z), ticks: system.currentTick - t });
        dropSim("pc_quick");
        cmd(`fill ${x} ${Y} ${z} ${x + 1} ${Y} ${z} air`);
        await waitFor(() => PC.tricks.all.size === 0, 60, 5);
    });

    // ── over a restart of the server ────────────────────────────────────────────
    /** [kind, x, z, direction]: single ones, double ones over the chunk borders x 15|16 and z 47|48, the one placed first first. */
    const KEPT = [["bite", 4, Z + 28], ["shuffle", 8, Z + 28],
        ["shuffle", 15, Z + 28], ["shuffle", 16, Z + 28], ["normal", 32, Z + 28], ["shuffle", 31, Z + 28], ["worse", 47, Z + 28], ["shuffle", 48, Z + 28], ["shuffle", 64, Z + 28], ["bite", 63, Z + 28],
        ["shuffle", 80, Z + 16, "west"], ["shuffle", 80, Z + 15, "west"]];
    /** These two have shuffled before: a single one, and the second half of a double chest. */
    const MESSED = [1, 3], messed = () => MESSED.map((i) => PC.tricks.all.get(key(KEPT[i][1], Y, KEPT[i][2])));
    const LATER = [84, Z + 28, '{"v":9,"k":"bite"}'];
    const LOST = { boom: [70, Z + 24], push: [80, Z + 24] };
    const LOSE_PROP = "prankchest_test:lose_new";
    const LOADED = [[0, Z], [95, Z], [0, Z + 31], [95, Z + 31], [48, Z + 16]];
    const what = () => KEPT.map(([, x, z]) => `${kindAt(x, z)} ${saved(x, z)} ${container(x, Y, z)?.size}`);

    async function persistA() {
        await waitFor(() => LOADED.every(([x, z]) => block(x, Y, z)), 200, 5);
        cmd(`fill 0 ${Y} ${Z} 95 ${Y + 3} ${Z + 31} air`);
        await waitFor(() => ![...PC.tricks.all.values()].some((t) => t.z >= Z), 60, 5);
        for (const k of KEPT) {
            put(...k);
            await sleep(1);
        }
        for (const t of messed()) PC.tricks.messed(t);
        put("normal", LATER[0], LATER[1]);
        world.setDynamicProperty(TRICK + key(LATER[0], Y, LATER[1]), LATER[2]);
        put("bite", ...LOST.boom);
        put("shuffle", LOST.boom[0] + 2, LOST.boom[1]);
        put("shuffle", ...LOST.push);
        block(LOST.push[0] - 1, Y, LOST.push[1]).setPermutation(BlockPermutation.resolve("minecraft:piston", { facing_direction: 4 })); // → east
        await sleep(25);
        const should = KEPT.map(([kind, x], i) => `${kind} ${record(kind, [3, 5, 7, 9, 11].includes(i) ? 1 : 0).replace("}", MESSED.includes(i) ? ',"m":1}' : "}")} ${x < 10 ? 27 : 54}`);
        check("new chests, single and as halves of double ones, over chunk borders", json(what()) === json(should), what().map((w, i) => (w === should[i] ? "ok" : [w, should[i]])));
        // 0.5.2 knows nothing of the new kinds: a P-Chest it has placed over one of them leaves the old record behind
        world.setDynamicProperty(TRICK + key(47, Y, Z + 28), record("bite"));
        world.setDynamicProperty(LOSE_PROP, json(should));
    }

    let early;
    /** In the first three seconds after a load nothing is written, but what happens is noticed. */
    async function loseEarly() {
        const [bx, bz] = LOST.boom, [px, pz] = LOST.push, at = [[bx, bz], [bx + 2, bz], [px, pz], [px + 1, pz]];
        await waitFor(() => kindAt(px, pz) !== "normal" && at.slice(0, 3).every(([x, z]) => block(x, Y, z)?.typeId === CHEST), 40, 1);
        const roles = [PC.guard.role()];
        world.getDimension("overworld").createExplosion({ x: bx + 1.5, y: Y + 0.5, z: bz - 1.5 }, 4, { breaksBlocks: true });
        block(px - 1, FLOOR_Y, pz).setType("minecraft:redstone_block");
        await waitFor(() => at.map(([x, z]) => kindAt(x, z)).join() === "normal,normal,normal,shuffle", 30, 1);
        roles.push(PC.guard.role());
        early = { roles, known: at.map(([x, z]) => kindAt(x, z)).join(), saved: at.map(([x, z]) => saved(x, z)) };
        await sleep(5);
        early.drops = itemsNear(bx, Y, bz, 8).counts;
    }
    world.afterEvents.worldLoad.subscribe(() => {
        if (typeof world.getDynamicProperty(LOSE_PROP) === "string") loseEarly().catch((e) => { early = { roles: [], error: String(e), stack: e?.stack }; });
    });

    async function persistB() {
        const should = JSON.parse(world.getDynamicProperty(LOSE_PROP) ?? "[]");
        world.setDynamicProperty(LOSE_PROP, undefined);
        await waitFor(() => LOADED.every(([x, z]) => block(x, Y, z)) && json(what()) === json(should), 200, 5);
        check("new chests after the restart: the same kinds, the same halves", should.length === KEPT.length && json(what()) === json(should), what().map((w, i) => (w === should[i] ? "ok" : [w, should[i]])));
        check("…and it is known which of them have shuffled", messed().every((t) => t?.mess === true) && [...PC.tricks.all.values()].filter((t) => t.mess).length === MESSED.length, [...PC.tricks.all.values()].filter((t) => t.mess).map((t) => t.key));
        await sleep(45);
        check("…also two seconds later, and a later version's record is still what it was", json(what()) === json(should) && saved(LATER[0], LATER[1]) === LATER[2], [what(), saved(LATER[0], LATER[1])]);
        const { roles = [], known, saved: then = [], drops = {} } = early ?? {};
        check("two blown up and one pushed while the version check runs: noticed at once, not written yet", roles.length === 2 && roles.every((r) => r === "checking") && known === "normal,normal,normal,shuffle" &&
            json(then) === json([record("bite"), record("shuffle"), record("shuffle"), ""]), early);
        check("…their own items drop", drops[ITEM.bite] === 1 && drops[ITEM.shuffle] === 1 && !drops[CHEST], drops);
        const [bx, bz] = LOST.boom, [px, pz] = LOST.push, now = [[bx, bz], [bx + 2, bz], [px, pz], [px + 1, pz]].map(([x, z]) => saved(x, z));
        check("…and after the check it is all written", json(now) === json(["", "", "", record("shuffle")]), now);
        PC.tricks.remove(key(LATER[0], Y, LATER[1]));
        cmd(`fill 0 ${Y} ${Z} 95 ${Y + 3} ${Z + 31} air`);
        cmd(`fill 0 ${FLOOR_Y} ${Z} 95 ${FLOOR_Y} ${Z + 31} stone`);
        clearItemsNear(bx, Y, bz, 12);
    }

    return { put, saved, record, kindAt, persistA, persistB };
}
