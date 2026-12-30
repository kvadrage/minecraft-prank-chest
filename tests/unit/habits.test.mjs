// The rules of the chests that bite and shuffle: angles, the shy eye, room for a push, what is remembered about a player.
import { test } from "node:test";
import assert from "node:assert/strict";
import { OPENS_SNEAKING, RULES, Shy, TRICKY, angleTo, between, blocksEntered, readYou, room, writeYou } from "../../src/behavior_pack/scripts/habits.js";

const half = () => 0.5, yes = () => true;
/** Steps every second tick until it does something. */
function until(shy, t, angles, may = yes, most = 5000) {
    for (let end = t + most; t < end; t += 2) {
        const what = shy.step(t, angles, may);
        if (what) return { t, what };
    }
    return { t, what: undefined };
}

test("the numbers the texts and the design promise", () => {
    // written out on purpose: whoever changes one of them has to look at the P-Book, the README and docs/v0.6-DESIGN.md too
    assert.deepEqual(RULES, {
        near: 7, seen: 40, unseen: 55, unseenFor: 25, out: [70, 160], pause: [160, 500], looks: [2, 4], away: 1200,
        snap: 8, show: 22, reach: 3.4, damage: 1, safeHealth: 6, push: 0.45, calm: [5 * 1200, 20 * 1200], heard: 16,
        lick: 34, friend: 20 * 1200, enough: 200,
        far: 16, unseenToShuffle: 30, chew: 26,
        held: 10,
    });
});

test("angles: straight ahead 0, to the side 90, behind 180", () => {
    const head = { x: 0, y: 1.62, z: 0 }, view = { x: 0, y: 0, z: 1 };
    for (const [target, angle] of [[{ x: 0, y: 1.62, z: 5 }, 0], [{ x: 5, y: 1.62, z: 0 }, 90], [{ x: 0, y: 1.62, z: -5 }, 180]]) {
        assert.ok(Math.abs(angleTo(head, view, target) - angle) < 1e-6);
    }
});

test("how many blocks a ray enters: every side it crosses counts", () => {
    const from = { x: 0.5, y: 1.62, z: 0.5 };
    for (const [to, n, what] of [
        [{ x: 0.9, y: 1.1, z: 0.1 }, 0, "it stays in its block"],
        [{ x: 0.5, y: 1.62, z: 4.5 }, 4, "straight ahead"],
        [{ x: 4.5, y: 0.5, z: 4.5 }, 9, "slanting and one block down: 5.8 blocks long"],
        [{ x: -3.5, y: 1.62, z: -0.5 }, 5, "across the zero lines"],
        [{ x: 3.5, y: 4.5, z: 0.5 }, 6, "up to a chest on a shelf"],
    ]) assert.equal(blocksEntered(from, to), n, what);
});

test("between: from the first to the last, in whole ticks", () => {
    assert.equal(between([70, 160], () => 0), 70);
    assert.equal(between([70, 160], () => 1), 160);
    assert.ok(Number.isInteger(between([70, 161])));
});

test("the eye looks out only while nobody near looks, and hides at once", () => {
    const s = new Shy(0, half), out = until(s, 0, [90]);
    assert.equal(out.what, "peek");
    assert.ok(out.t >= RULES.unseenFor);
    assert.equal(s.step(out.t + 2, [90], yes), undefined);
    assert.equal(s.step(out.t + 4, [RULES.seen + 5], yes), undefined, "nearly");
    assert.equal(s.step(out.t + 6, [60, RULES.seen - 1], yes), "shut", "one of two people turns round");
    assert.equal(s.step(out.t + 8, [90], yes), undefined, "and it stays hidden for a while");
});

test("after a look it hides for 8 to 25 seconds, though nobody has looked all the while", () => {
    for (const [lucky, ticks] of [[() => 0, 160], [() => 1, 500]]) {
        const s = new Shy(0, lucky), seen = [];
        for (let t = 0; seen.length < 3; t += 2) {
            const what = s.step(t, [100], yes);
            if (what) seen.push([what, t]);
        }
        const [, [shut, from], [peek, to]] = seen;
        assert.deepEqual([shut, peek], ["shut", "peek"]);
        assert.ok(to - from >= ticks && to - from <= ticks + 2, `${to - from}`);
    }
});

test("somebody who glances at it every second never sees it look out", () => {
    const s = new Shy(0, half);
    for (let t = 0; t < 5000; t += 2) assert.equal(s.step(t, [t % 20 ? 90 : 10], yes), undefined, `${t}`);
});

test("the eye never looks out while somebody looks, or when nobody is near, or when it may not", () => {
    assert.equal(until(new Shy(0, half), 0, [120, RULES.unseen - 1]).what, undefined);
    assert.equal(until(new Shy(0, half), 0, []).what, undefined);
    let asked = 0;
    assert.equal(until(new Shy(0, half), 0, [120], () => { asked++; return false; }).what, undefined);
    assert.ok(asked > 10 && asked <= 5000 / RULES.unseenFor + 1, `asked ${asked} times, not every time`);
});

test("the eye goes back in by itself, when everybody has left, and when it may no longer", () => {
    for (const [angles, may, longest] of [[[100], yes, RULES.out[1] + 2], [[], yes, 2], [[100], () => false, 2]]) {
        const s = new Shy(0, half), { t } = until(s, 0, [100]);
        const { t: gone, what } = until(s, t + 2, angles, may);
        assert.equal(what, "shut");
        assert.ok(gone - t <= longest && (longest > 2 || gone - t === 2), `${gone - t}`);
    }
});

test("a few looks in one visit, then it keeps still until somebody taps it or everybody has been away", () => {
    for (const [lucky, looks] of [[() => 0, RULES.looks[0]], [() => 1, RULES.looks[1]]]) {
        const s = new Shy(0, lucky);
        let t = 0, n = 0;
        const count = () => {
            n = 0;
            for (;;) {
                const r = until(s, t + 2, [100]);
                t = r.t;
                if (!r.what) return n;
                if (r.what === "peek") n++;
            }
        };
        assert.equal(count(), looks);
        s.tapped(t);
        assert.equal(count(), looks, "after a tap");
        for (const end = t + RULES.away - 10; t < end; t += 2) s.step(t, [], yes);
        assert.equal(count(), 0, "away for a moment only");
        for (const end = t + RULES.away + 10; t < end; t += 2) s.step(t, [], yes);
        assert.equal(count(), looks, "the next visit");
        assert.equal(s.step(t += RULES.away + 100, [100], yes), undefined);
        assert.equal(count(), looks, "nobody asked it while everybody was away");
    }
});

test("a push needs a safe floor all the way and nothing in the way", () => {
    const flat = () => true, till = (n) => (d) => d < n;
    assert.equal(room(99, flat), 2);
    assert.equal(room(0.5, flat), 0, "a wall right behind");
    assert.equal(room(1.5, flat), 1, "a wall two blocks behind");
    assert.equal(room(2.5, flat), 2, "a wall three blocks behind");
    assert.equal(room(99, till(0.5)), 0, "a hole right behind");
    assert.equal(room(99, till(1.5)), 1, "a hole two blocks behind");
    assert.equal(room(99, (d) => d !== 0.5), 0, "a gap between here and there");
    assert.equal(room(99, (d) => d > 0), 0, "ice under the feet");
});

test("sneaking: with an axe, a hoe, a shovel, shears or a honeycomb in the hand a chest may still open, with nothing else", () => {
    for (const id of ["wooden_axe", "copper_axe", "netherite_axe", "golden_hoe", "copper_hoe", "iron_shovel", "shears", "honeycomb"]) assert.ok(OPENS_SNEAKING.test(`minecraft:${id}`), id);
    for (const id of ["iron_pickaxe", "copper_sword", "mace", "honeycomb_block", "waxed_copper", "honey_bottle", "bone", "stick", "chest", "brush"]) assert.ok(!OPENS_SNEAKING.test(`minecraft:${id}`), id);
    assert.ok(!OPENS_SNEAKING.test("somebody:battle_axe"), "what an axe of another add-on does nobody knows; the game asks for its own");
});

test("nobody is pushed onto or into anything that hurts, gives way or sets something off", () => {
    const tricky = ["lava", "flowing_lava", "fire", "soul_fire", "campfire", "soul_campfire", "magma", "cactus", "sweet_berry_bush", "wither_rose", "powder_snow", "pointed_dripstone",
        "big_dripleaf", "small_dripleaf_block", "web", "portal", "end_portal", "end_gateway", "water", "flowing_water", "bubble_column", "ice", "packed_ice", "blue_ice", "frosted_ice",
        "slime", "honey_block", "scaffolding", "stone_pressure_plate", "light_weighted_pressure_plate", "trip_wire", "sculk", "sculk_sensor", "sculk_shrieker", "farmland", "turtle_egg"];
    const fine = ["air", "stone", "grass_block", "short_grass", "poppy", "dirt", "sand", "gravel", "oak_planks", "oak_slab", "white_carpet", "snow_layer", "glass", "hay_block", "soul_sand",
        "chest", "ladder", "torch", "rail", "honeycomb_block", "bookshelf", "red_wool", "lever", "redstone_wire"];
    assert.deepEqual(tricky.filter((id) => !TRICKY.test(`minecraft:${id}`)), []);
    assert.deepEqual(fine.filter((id) => TRICKY.test(`minecraft:${id}`)), []);
});

test("what is remembered about a player: read, changed, written", () => {
    const nothing = { calm: 0, told: [], more: {} };
    for (const raw of [undefined, "", "?", "7", "null", "[1]", "{}"]) assert.deepEqual(readYou(raw, 100), nothing, String(raw));
    assert.equal(writeYou(readYou(undefined, 0)), '{"v":1}');
    const y = readYou('{"v":1,"calm":5000,"told":["bite"]}', 100);
    assert.deepEqual(y, { calm: 5000, told: ["bite"], more: { v: 1 } });
    assert.equal(writeYou({ ...y, told: [...y.told, "shuffle"] }), '{"v":1,"calm":5000,"told":["bite","shuffle"]}');
    assert.equal(readYou('{"v":1,"calm":100}', 100).calm, 0, "over");
    assert.equal(readYou(`{"calm":${100 + RULES.friend}}`, 100).calm, 100 + RULES.friend, "a whole day");
    assert.equal(readYou(`{"calm":${101 + RULES.friend}}`, 100).calm, 0, "a world that was put back to an earlier day");
    assert.deepEqual(readYou('{"calm":"soon","told":[1,"bite"]}', 100), { calm: 0, told: ["bite"], more: {} });
});

test("what a later version adds stays", () => {
    const raw = '{"v":3,"calm":900,"told":["run"],"home":[1,2],"luck":{"n":4}}';
    assert.deepEqual(JSON.parse(writeYou({ ...readYou(raw, 0), calm: 950 })), { v: 3, home: [1, 2], luck: { n: 4 }, calm: 950, told: ["run"] });
});
