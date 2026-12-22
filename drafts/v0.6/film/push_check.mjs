// Where a bitten player ends up: walls, holes, ice, slabs, water, standing on the chest. Simulated players, one per lane.
//   E2E_BOT_PORT=… BDS_CONTAINER=prankchest-draft-bots node drafts/v0.6/film/push_check.mjs
import { serverLog, consoleCmd, sleep } from "../../../tests/e2e/bot/lib.mjs";
import { check, direct, finish } from "./hands.mjs";

serverLog.start();
await sleep(400);
const Z = 100, F = -61; // the chests stand at z 100, the floor is y -61
consoleCmd("tickingarea add -10 -64 80 200 0 110 push true");
for (let i = 0; i < 40; i++) { try { await direct("block", { x: 199, y: F, z: 90 }); break; } catch { await sleep(250); } }
// [name, setup (z counts from the player's cell backwards: 0 = own cell), how far back it may go, where the player stands]
const fill = (x, from, to, y1, y2, block) => `fill ${x - 1} ${y1} ${Z - 2 - to} ${x + 1} ${y2} ${Z - 2 - from} ${block}`;
const LANES = [
    ["flat ground", () => [], [1.2, 2]],
    ["a wall right behind", (x) => [fill(x, 1, 1, -60, -59, "stone")], [0, 0.25]],
    ["a wall two blocks behind", (x) => [fill(x, 2, 2, -60, -59, "stone")], [0.7, 1.05]],
    ["a hole right behind", (x) => [fill(x, 1, 3, -63, F, "air")], [0, 0.25]],
    ["a hole two blocks behind", (x) => [fill(x, 2, 4, -63, F, "air")], [0.4, 1.3]],
    ["a hole three blocks behind", (x) => [fill(x, 3, 5, -63, F, "air")], [1.2, 2]],
    ["ice behind", (x) => [fill(x, 1, 5, F, F, "packed_ice")], [0, 0.25]],
    ["ice under the feet", (x) => [fill(x, 0, 0, F, F, "blue_ice")], [0, 0.25]],
    ["ice from three blocks behind", (x) => [fill(x, 3, 6, F, F, "blue_ice")], [1.2, 2.4]],
    ["slabs", (x) => [fill(x, -1, 6, -60, -60, "smooth_stone_slab")], [1.2, 2], { y: -59.5 }],
    ["soul sand", (x) => [fill(x, -1, 6, F, F, "soul_sand")], [0.4, 2], { y: -60.1 }],
    ["carpets", (x) => [fill(x, 0, 6, -60, -60, "red_carpet")], [1.2, 2], { y: -59.9 }],
    ["water two blocks behind", (x) => [fill(x, 2, 4, F, F, "water")], [0.4, 1.3]],
    ["an open trapdoor over a shaft", (x) => [fill(x, 1, 2, -63, F, "air"), fill(x, 1, 2, F, F, 'trapdoor ["open_bit"=true,"direction"=0,"upside_down_bit"=true]')], [0, 0.25]],
    ["a fence behind", (x) => [fill(x, 1, 1, -60, -60, "oak_fence")], [0, 0.25]],
    ["standing on the chest", () => [], [0, 0.25], { y: -58.9, z: Z + 0.5 }],
    ["one step down", (x) => [fill(x, 1, 6, F, F, "smooth_stone_slab")], [1.2, 2.2]],
    ["a whole block down", (x) => [fill(x, 1, 6, F, F, "air")], [0, 0.25]],
    ["a pressure plate behind", (x) => [fill(x, 1, 2, -60, -60, "stone_pressure_plate")], [0, 0.25]],
    ["a field behind", (x) => [fill(x, 1, 3, F, F, "farmland")], [0, 0.25]],
    ["fire two blocks behind", (x) => [fill(x, 2, 2, F, F, "netherrack"), fill(x, 2, 2, -60, -60, "fire")], [0.4, 1.3]],
    ["grass and flowers", (x) => [fill(x, 0, 3, -60, -60, "short_grass")], [1.2, 2]],
    ["at an angle, a hole beside the way", (x) => [fill(x, 1, 3, -63, F, "air"), `fill ${x} -63 ${Z - 5} ${x} ${F} ${Z - 3} stone`], [1.2, 2]],
    ["at an angle, open ground", () => [], [1.2, 2], { dx: 1.2 }],
    ["at an angle, a wall beside the way", (x) => [`fill ${x + 2} -60 ${Z - 8} ${x + 2} -59 ${Z - 1} stone`], [0.7, 1.05], { dx: 0.9 }],
    ["a tunnel two blocks high", (x) => [fill(x, -1, 6, -58, -58, "stone")], [0.8, 2]],
];
const lanes = LANES.map(([name, setup, back, at = {}], i) => ({ name, setup, back, x: i * 8, at: { x: i * 8 + 0.5 + (at.dx ?? 0), y: at.y ?? -60, z: at.z ?? Z - 1.5 }, who: `Sim${i}` }));
consoleCmd("gamerule dofalldamage true");
consoleCmd("gamerule randomtickspeed 0"); // a field without water would soon be dirt
for (const l of lanes) {
    for (const c of l.setup(l.x)) consoleCmd(c);
    await direct("chest", { x: l.x, y: -60, z: Z, kind: "bite" });
    await direct("sim", { name: l.who, ...l.at });
}
await sleep(500);
for (const l of lanes) await direct("sim", { name: l.who, ...l.at }); // once more: exactly there
await sleep(900);
for (const l of lanes) l.before = await direct("player", { name: l.who });
for (const l of lanes) await direct("bite", { x: l.x, y: -60, z: Z, name: l.who });
await sleep(2600);
for (const l of lanes) {
    const p = await direct("player", { name: l.who }), back = Math.hypot(p.at.x - l.before.at.x, p.at.z - l.before.at.z), down = l.before.at.y - p.at.y;
    check(l.name, back >= l.back[0] && back <= l.back[1] && down < 0.6, { back: +back.toFixed(2), down: +down.toFixed(2), start: +l.before.at.y.toFixed(3), health: p.health });
}
finish();
