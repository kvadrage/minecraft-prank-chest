// node --import ./hooks.mjs life.mjs <folder with main.js> <seed> <actions>
// The random life of a world with P-chests: three players in two dimensions place, break, blow up, push, swap and fill
// chests, chunks come and go, the world is closed and opened again. The same seed is the same life. Prints everything the
// scripts did to the world; the last line counts what happened in it.
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import * as M from "./server.mjs";
const [folder, seedArg, nArg] = process.argv.slice(2);
const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const rnd = mulberry(Number(seedArg) * 7919 + 1);
Math.random = mulberry(Number(seedArg) * 104729 + 3); // what main.js draws
const int = (n) => Math.floor(rnd() * n), pick = (l) => l[int(l.length)], maybe = (p) => rnd() < p;
console.log = (...a) => M.rec("console.log", ...a.map(String));
console.warn = (...a) => M.rec("console.warn", ...a.map(String));
const print = console.info.bind(console);
const { world, system, ItemStack, Block, Player, players, blocks, entities, rec } = M;
const PRANK = "prankchest:prank_chest", CHEST = "minecraft:chest", OW = "minecraft:overworld", NE = "minecraft:nether";
let main, loads = 0;
async function load() {
    main = await import(`${pathToFileURL(join(folder, "main.js"))}?n=${++loads}`);
    system.beforeEvents.startup.fire({ customCommandRegistry: { registerEnum() {}, registerCommand() {} } });
    world.afterEvents.worldLoad.fire({});
}
const seen = {};
const count = (k) => (seen[k] = (seen[k] ?? 0) + 1);
for (const [i, d] of [OW, OW, NE].entries()) { const p = new Player(`p${i}`, d, { x: 3 + i, y: 64, z: 3 }); players.push(p); }
players[0].playerPermissionLevel = 2;
const at = (d, [x, y, z]) => new Block(M.dimOf(d), x, y, z);
const chests = (d) => [...blocks].filter(([k, b]) => b.type === CHEST && k.startsWith(d + "|")).map(([k]) => k.split("|").slice(1).map(Number));
const cell = () => [int(7), 64 + int(2), int(7)];
const FACES = { Up: [0, 1, 0], Down: [0, -1, 0], North: [0, 0, -1], South: [0, 0, 1], East: [1, 0, 0], West: [-1, 0, 0] };
const ITEMS = ["minecraft:diamond", "minecraft:diamond_ore", "minecraft:iron_sword", "minecraft:netherite_sword", "minecraft:bread", "minecraft:oak_log", "minecraft:stone", PRANK, CHEST, "minecraft:gold_ingot", "prankchest:book"];
const steps = (n) => { for (let i = 0; i < n; i++) M.step(); };
const interact = (p, block, face, first = true) => {
    const ev = { player: p, block, blockFace: face, itemStack: p.inv.getItem(p.selectedSlotIndex), isFirstEvent: first, cancel: false };
    world.beforeEvents.playerInteractWithBlock.fire(ev);
    return ev;
};
function place(p) {
    const d = p.dimension.id, c = cell();
    if (blocks.has(`${d}|${c.join("|")}`)) return;
    p.selectedSlotIndex = int(9);
    const id = pick([PRANK, PRANK, CHEST]), n = pick([1, 1, 2, 5]);
    p.mode = maybe(0.2) ? "Creative" : "Survival";
    const held = new ItemStack(id, n);
    if (maybe(0.1)) held.nameTag = "named";
    p.inv.setItem(p.selectedSlotIndex, held);
    if (maybe(0.5)) steps(pick([1, 1, 2, 3, 4]));
    const face = pick(Object.keys(FACES)), o = FACES[face];
    const replaceable = maybe(0.15);
    const clicked = replaceable ? c : c.map((v, i) => v - o[i]);
    if (maybe(0.75)) { interact(p, at(d, clicked), face); count("marker"); }
    if (maybe(0.1)) interact(p, at(d, cell()), pick(Object.keys(FACES)));
    if (maybe(0.15)) steps(pick([1, 2, 3]));
    if (blocks.has(`${d}|${c.join("|")}`)) return;
    M.putChest(d, ...c, pick(["north", "north", "south", "east", "west"]));
    if (p.mode !== "Creative") {
        const left = p.inv.getItem(p.selectedSlotIndex);
        if (left) { left.amount--; p.inv.setItem(p.selectedSlotIndex, left.amount ? left : undefined); }
    }
    if (maybe(0.05)) p.selectedSlotIndex = int(9);
    const before = { ...main.stats };
    world.afterEvents.playerPlaceBlock.fire({ player: maybe(0.03) ? undefined : p, block: at(d, c), dimension: p.dimension });
    count(`placed ${id === PRANK ? "P" : "normal"}`);
    if (main.stats.placedByHeldItem > before.placedByHeldItem) count("by held");
    if (main.stats.placedByLastItem > before.placedByLastItem) count("by last");
}
function dropOf(d, c, contents, withChest = true) {
    const dim = M.dimOf(d), loc = () => ({ x: c[0] + 0.3 + rnd() * 0.4, y: c[1] + 0.3, z: c[2] + 0.3 + rnd() * 0.4 });
    const list = contents.map((s) => s);
    if (withChest) list.splice(int(list.length + 1), 0, new ItemStack(CHEST, 1));
    for (const s of list) dim.spawnItem(s, loc());
}
function breakChest(p) {
    const d = p.dimension.id, list = chests(d);
    if (!list.length) return;
    const c = pick(list), b = at(d, c);
    p.mode = maybe(0.2) ? "Creative" : "Survival";
    world.beforeEvents.playerBreakBlock.fire({ player: p, block: b, dimension: p.dimension, cancel: false });
    if (maybe(0.08)) return void count("break cancelled");
    const perm = { type: { id: CHEST } };
    const items = M.removeBlock(d, ...c);
    const late = maybe(0.15);
    if (!late && world.gameRules.doTileDrops) dropOf(d, c, items, p.mode !== "Creative");
    const n = main.stats.broken;
    world.afterEvents.playerBreakBlock.fire({ player: p, block: b, dimension: p.dimension, brokenBlockPermutation: perm });
    if (main.stats.broken > n) count("broke P");
    if (late && world.gameRules.doTileDrops) { steps(1); dropOf(d, c, items, p.mode !== "Creative"); }
}
function explode() {
    const d = pick([OW, NE]), c = cell(), dim = M.dimOf(d);
    // one at a time: what several in one explosion drop is different since 0.6, see kinds_life.mjs
    const near = chests(d).filter((k) => Math.hypot(...k.map((v, i) => v - c[i])) <= 2.2), here = near.filter((k) => k.join() === c.join());
    const hit = [...here, ...near].slice(0, 1);
    world.beforeEvents.explosion.fire({ dimension: dim, cancel: false, getImpactedBlocks: () => (here.length ? hit : [...hit, c]).map((k) => at(d, k)) });
    if (maybe(0.1)) return;
    const gone = hit.map((k) => [k, M.removeBlock(d, ...k)]);
    const n = main.stats.exploded;
    if (maybe(0.5)) for (const [k, items] of gone) dropOf(d, k, items);
    for (const [k] of gone) world.afterEvents.blockExplode.fire({ block: at(d, k), dimension: dim, explodedBlockPermutation: { type: { id: CHEST } } });
    if (main.stats.exploded > n) count("blew up P");
}
function piston() {
    const d = pick([OW, NE]), list = chests(d);
    if (!list.length) return;
    const c = pick(list), dirs = { 0: [0, -1, 0], 1: [0, 1, 0], 2: [0, 0, 1], 3: [0, 0, -1], 4: [1, 0, 0], 5: [-1, 0, 0] };
    const f = int(6), v = dirs[f], out = maybe(0.6);
    const cells = [];
    for (let i = 0, k = c; i < 4 && blocks.get(`${d}|${k.join("|")}`)?.type === CHEST; i++, k = k.map((x, j) => x + v[j])) cells.push(k);
    if (maybe(0.3)) { const side = c.map((x, j) => x + [1, 0, 0][j]); if (blocks.get(`${d}|${side.join("|")}`)?.type === CHEST) cells.push(side); }
    const p = c.map((x, j) => x - v[j] * (out ? 1 : 2));
    const w = out ? v : v.map((x) => -x);
    // a normal chest pushed away from beside a P-Chest, or from where one lands: 0.6.3 has a look at once, the versions before at the next turn
    const isP = (k, pushed) => main.__internals.registry.has(`${d}|${k.join("|")}`) && cells.some((r) => r.join() === k.join()) === pushed;
    if (cells.some((k) => !isP(k, true) && [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dz]) => [k[0] + dx, k[1], k[2] + dz]).some((q) => isP(q, false) || isP(q.map((x, j) => x - w[j]), true)))) return;
    const free = cells.every((k) => { const t = k.map((x, j) => x + w[j]); return !blocks.has(`${d}|${t.join("|")}`) || cells.some((q) => q.join() === t.join()); });
    if (!free) return;
    const states = { facing_direction: f };
    const old = blocks.get(`${d}|${p.join("|")}`);
    if (!old) M.setBlock(d, ...p, "minecraft:piston", states);
    const locs = cells.map(([x, y, z]) => ({ x, y, z }));
    if (maybe(0.4)) M.step();
    const order = maybe(0.5);
    if (order) M.moveChests(d, cells, w);
    const n = main.stats.pistonMoves;
    world.afterEvents.pistonActivate.fire({ dimension: M.dimOf(d), isExpanding: out, block: at(d, p), piston: { getAttachedBlocksLocations: () => locs } });
    if (main.stats.pistonMoves > n) count("moved P");
    if (!order) M.moveChests(d, cells, w);
    if (!old) M.setBlock(d, ...p, "minecraft:air");
}
/**
 * Gone without an event, a double chest as a whole: when only one half goes and nobody has seen it, 0.6.3 waits a second before it
 * believes that, and the versions before didn't (scenes.test.mjs).
 */
function vanish(d, c) {
    const mate = blocks.get(`${d}|${c.join("|")}`).mate;
    M.removeBlock(d, ...c);
    if (mate) M.removeBlock(d, ...mate.split("|").slice(1).map(Number));
}
function silently() {
    const d = pick([OW, NE]), c = cell(), list = chests(d);
    if (list.length && maybe(0.6)) vanish(d, pick(list));
    else if (!blocks.has(`${d}|${c.join("|")}`)) {
        const { mate } = M.putChest(d, ...c, pick(["north", "south", "east", "west"]));
        // beside a P-Chest: since 0.6.3 what lies there before it knows that they are one is safe, and how soon it knows is chance;
        // or in the place of a double one that has just vanished: see vanish
        if ([mate, `${d}|${c.join("|")}`].some((k) => main.__internals.registry.has(k))) M.removeBlock(d, ...c);
    }
}
/** A normal chest is placed right where a P-chest has just gone without an event. */
function replace(p) {
    const d = p.dimension.id, list = chests(d).filter((c) => main.__internals.registry.has(`${d}|${c.join("|")}`));
    if (!list.length) return;
    const c = pick(list);
    vanish(d, c);
    p.selectedSlotIndex = 0; p.inv.setItem(0, new ItemStack(CHEST, 3));
    steps(int(3));
    if (blocks.has(`${d}|${c.join("|")}`)) return;
    M.putChest(d, ...c, "north");
    world.afterEvents.playerPlaceBlock.fire({ player: p, block: at(d, c), dimension: p.dimension });
    count("replaced by a normal one");
}
function items(p) {
    const d = pick([OW, NE]), list = chests(d);
    if (!list.length) return;
    const b = at(d, pick(list)), c = b.getComponent("minecraft:inventory").container;
    if (maybe(0.4)) { p.inv.setItem(8, undefined); const s = p.selectedSlotIndex; p.selectedSlotIndex = 8; interact(p, b, "Up"); p.selectedSlotIndex = s; }
    for (let i = 0; i < 1 + int(4); i++) {
        const s = int(c.size), t = int(c.size), r = rnd();
        if (r < 0.6) { const id = pick(ITEMS), it = new ItemStack(id); it.amount = 1 + int(it.maxAmount); c.setItem(s, it); }
        else if (r < 0.8) c.setItem(s, undefined);
        else { const a = c.getItem(s), e = c.getItem(t); c.setItem(s, e); c.setItem(t, a); }
    }
    if (maybe(0.2)) p.cursor = maybe(0.5) ? new ItemStack(pick(ITEMS), 1) : undefined;
}
/** Nobody is near any more, for a moment. All chests go at once, a tick after the last of them was broken or placed. */
function goneForAMoment() {
    steps(1);
    M.unloaded.clear();
    if (maybe(0.4)) for (const k of blocks.keys()) if (k.startsWith(OW)) M.unloaded.add(M.chunkOf(k));
    steps(int(25));
    M.unloaded.clear();
}
const actions = [[place, 9], [breakChest, 4], [explode, 1.2], [piston, 3], [silently, 1.5], [replace, 1], [items, 6], [() => steps(1 + int(30)), 8],
    [() => { world.gameRules.doTileDrops = maybe(0.85); }, 0.4], [() => { const p = pick(players); p.location = { x: int(20), y: 64, z: int(20) }; }, 1],
    [goneForAMoment, 0.4],
    [() => world && system.sendScriptEvent("prankchest:delay", String(pick([5, 40, 100, 400]))), 0.4], [() => system.sendScriptEvent("prankchest:sound", pick(["on", "off"])), 0.2]];
const total = actions.reduce((s, [, w]) => s + w, 0);
await load();
if (maybe(0.7)) steps(70); // else it is still checking when things begin to happen
for (let i = 0; i < Number(nArg); i++) {
    // first everything is looked at once more: a half that goes just before the world is closed is one that nobody has seen going (see vanish)
    if (maybe(0.01)) { steps(main.__internals.guard.role() === "working" ? 25 : 90); M.closeWorld(); await load(); count("restart"); if (maybe(0.5)) steps(70); }
    let r = rnd() * total, a;
    for (const [fn, w] of actions) if ((r -= w) < 0) { a = fn; break; }
    rec("--", String(i), a.name || "step");
    a(pick(players));
    if (entities.size > 60) entities.clear();
    if (i % 5 === 0) rec("state", main.__internals.statusText(), JSON.stringify(main.stats), [...main.__internals.registry.values()].map((s) => `${s.key}:${s.half}:${s.sz}:${s.dirty}:${s.slots.size}`).sort().join(" "), `drops ${main.__internals.pendingDrops.length}`);
}
print(M.log.join("\n"));
print(JSON.stringify(seen));
