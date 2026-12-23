// node --import ./hooks.mjs kinds_life.mjs <folder with main.js> <seed> <actions>
// The random life of a world with all kinds of chests. Players place, break, blow up and push them, tap them, put things in,
// turn round and come back, things vanish without an event, chunks come and go, the world is closed and opened again; this
// file knows what stands where and what lies in it, and asks the scripts again and again whether they know it too and have
// left the things alone. Prints what happened, as JSON; the first difference ends it.
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import * as M from "./server.mjs";
const [folder, seedArg, nArg] = process.argv.slice(2);
const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const rnd = mulberry(Number(seedArg) * 7919 + 1);
Math.random = mulberry(Number(seedArg) * 104729 + 3);
const int = (n) => Math.floor(rnd() * n), pick = (l) => l[int(l.length)], maybe = (p) => rnd() < p;
const said = [];
console.log = console.warn = (...a) => said.push(a.join(" "));
const { world, system, ItemStack, Block, Player, players, blocks, entities, props } = M;
const CHEST = "minecraft:chest", OW = "minecraft:overworld", NE = "minecraft:nether";
const ITEM = { worse: "prankchest:prank_chest", bite: "prankchest:biting_chest", shuffle: "prankchest:shuffle_chest" };
const KIND = Object.fromEntries(Object.entries(ITEM).map(([k, i]) => [i, k]));
const FACES = { Up: [0, 1, 0], Down: [0, -1, 0], North: [0, 0, -1], South: [0, 0, 1], East: [1, 0, 0], West: [-1, 0, 0] };

/** What really stands there: "dim|x|y|z" → kind. Chests that aren't in it are normal ones. */
const truth = new Map();
/** Records of a later version, which nobody but a player or an explosion may touch: "dim|x|y|z" → text. */
const later = new Map();
let main, loads = 0;
const history = [];
const happened = {};
const count = (k) => (happened[k] = (happened[k] ?? 0) + 1);
function wrong(what, detail) {
    console.info(`${what}\nis:     ${JSON.stringify(detail.is)}\nshould: ${JSON.stringify(detail.should)}\n${history.slice(-14).join(", ")}\n${M.log.slice(-40).join("\n")}`);
    process.exit(1);
}
const same = (what, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) wrong(what, { is: a, should: b }); };

async function load() {
    main = await import(`${pathToFileURL(join(folder, "main.js"))}?n=${++loads}`);
    system.beforeEvents.startup.fire({ customCommandRegistry: { registerEnum() {}, registerCommand() {} } });
    world.afterEvents.worldLoad.fire({});
}
const steps = (n) => { for (let i = 0; i < n; i++) { M.step(); if (open.size && i) pictures(); } };
const key = (d, c) => `${d}|${c.join("|")}`;
const at = (d, [x, y, z]) => new Block(M.dimOf(d), x, y, z);
const chests = (d) => [...blocks].filter(([k, b]) => b.type === CHEST && k.startsWith(d + "|")).map(([k]) => k.split("|").slice(1).map(Number));
const cell = () => [int(6), 64 + int(2), int(6)];
/** What a normal chest or air at this place means for the records: nothing of ours, nothing of a later version either. */
const clear = (k) => { truth.delete(k); later.delete(k); };

const items = () => [...entities].filter((e) => e.stack);
const clearItems = () => { for (const e of items()) entities.delete(e); };
const faces = () => [...entities].filter((e) => e.typeId === "prankchest:face");

// ── what lies where ──
/** Block key → its 27 slots as text, as the players have left them. Not for P-Chests and whatever is one chest with them. */
const things = new Map();
const slotsOf = (k) => blocks.get(k)?.half?.slots.map((it) => (it ? `${it.typeId}*${it.amount}${it.nameTag ?? ""}` : "")) ?? [];
const mateOf = (k) => blocks.get(k)?.mate;
const gotWorse = (k) => truth.get(k) === "worse" || truth.get(mateOf(k)) === "worse";
/** Players have changed something: that's how it has to stay. */
const remember = (...keys) => { for (const k of keys) if (k && blocks.has(k)) things.set(k, slotsOf(k)); };
/** Only a chest that shuffles may have moved its own things, and only within itself. */
function untouched(when) {
    for (const [k, was] of things) {
        if (blocks.get(k)?.type !== CHEST || gotWorse(k)) { things.delete(k); continue; }
        const is = slotsOf(k);
        if (is.join() === was.join()) continue;
        if (truth.get(k) !== "shuffle") wrong(`${when}: something has moved in ${k}, a ${truth.get(k) ?? "normal"} chest`, { is, should: was });
        if (!armed.delete(k)) wrong(`${when}: ${k} has shuffled, and nobody had opened it, or only sneaking`, { is, should: was });
        same(`${when}: what lies in ${k}`, [...is].sort(), [...was].sort());
        count("shuffled");
        things.set(k, is);
    }
}

/** Chests that shuffle and have been opened, and not sneaking the last time: only these may do it. */
const armed = new Set();
/** Players who have opened a chest after it had shuffled: only they may read why. */
const puzzled = new Set();
/** Player → the chest they tapped last. */
const lastTapped = new Map();
/** Player and chest → when it licked them last. */
const licked = new Map();
let readUpTo = 0;
function whoReadsWhy() {
    for (; readUpTo < M.log.length; readUpTo++) {
        const [, id] = /^chat (\S+) .*prankchest\.hint\.shuffle/.exec(M.log[readUpTo]) ?? [];
        if (!id) continue;
        if (!puzzled.has(id)) wrong("told why things lie elsewhere, without having seen it", { is: id, should: [...puzzled] });
        count("told why");
    }
}

// ── who has bitten whom ──
/** Player → until when nothing may bite them, at least. */
const peace = new Map();
/** Player → the chest whose window they have open. */
const open = new Map();
/** Player → the chest they opened last, until when it is open for sure, and until when it may be: for a second after the tap it counts as open, and then heads are looked at every other tick. */
const lastOpen = new Map();
const turn = (p, x, y, z) => { const n = Math.hypot(x, y, z); p.view = n ? { x: x / n, y: y / n, z: z / n } : { x: 0, y: 0, z: 1 }; }; // everybody looks somewhere
const lookAt = (p, c) => { const h = p.getHeadLocation(); turn(p, c[0] + 0.5 - h.x, c[1] + 0.5 - h.y, c[2] + 0.5 - h.z); };
/** Every tick in this file goes through here. */
function pictures() {
    const all = faces();
    if (all.length > 8 + players.length) wrong("too many pictures", { is: all.length, should: 8 });
    for (const [p, k] of open) {
        if (all.some((e) => e.dimension.id === k.split("|")[0] && [k, mateOf(k)].some((x) => x && Math.hypot(...x.split("|").slice(1).map((v, i) => Number(v) + (i === 1 ? 0 : 0.5) - [e.location.x, e.location.y, e.location.z][i])) < 0.6) && e.properties["prankchest:act"] !== "none")) {
            wrong(`a picture over the chest ${p} has open`, { is: all.map((e) => [e.location, e.properties]), should: k });
        }
    }
}

for (const [i, d] of [OW, OW, NE].entries()) players.push(new Player(`p${i}`, d, { x: 3 + i, y: 64, z: 3 }));

const actions = [
    [function place(p) {
        const d = p.dimension.id, c = cell(), k = key(d, c);
        if (blocks.has(k)) return;
        const id = pick([ITEM.worse, ITEM.bite, ITEM.bite, ITEM.shuffle, ITEM.shuffle, CHEST]);
        p.mode = maybe(0.2) ? "Creative" : "Survival";
        p.selectedSlotIndex = int(9);
        const n = pick([1, 1, 3]);
        p.inv.setItem(p.selectedSlotIndex, new ItemStack(id, n));
        // the marker is always there in the game; without it: more of them in the hand, or the last one, held for a moment
        const marker = maybe(0.7);
        if (!marker) steps(2);
        if (blocks.has(k)) return;
        const face = pick(Object.keys(FACES)), clicked = maybe(0.15) ? c : c.map((v, i) => v - FACES[face][i]);
        lastOpen.delete(p.id); // whatever they had open is closed by now
        if (marker) {
            p.isSneaking = blocks.has(key(d, clicked)); // else the chest that is tapped would open, or bite
            world.beforeEvents.playerInteractWithBlock.fire({ player: p, block: at(d, clicked), blockFace: face, itemStack: p.inv.getItem(p.selectedSlotIndex), isFirstEvent: true, cancel: false });
        }
        // somebody else uses another kind right beside it in the same tick
        if (maybe(0.2)) {
            const q = pick(players.filter((x) => x !== p));
            lastOpen.delete(q.id);
            q.isSneaking = blocks.has(key(d, clicked));
            world.beforeEvents.playerInteractWithBlock.fire({ player: q, block: at(d, clicked), blockFace: face, itemStack: new ItemStack(pick(Object.values(ITEM)), 1), isFirstEvent: true, cancel: false });
        }
        M.putChest(d, ...c, pick(["north", "north", "south", "east", "west"]));
        if (p.mode !== "Creative") p.inv.setItem(p.selectedSlotIndex, n > 1 ? new ItemStack(id, n - 1) : undefined);
        clear(k);
        if (KIND[id]) truth.set(k, KIND[id]);
        world.afterEvents.playerPlaceBlock.fire({ player: p, block: at(d, c), dimension: p.dimension });
        remember(k, mateOf(k));
        same(`placed with ${id}`, main.__internals.kindAt(k), KIND[id]);
        count(`placed ${KIND[id] ?? "normal"}`);
        if (KIND[id] && !marker) count(p.mode === "Creative" || n > 1 ? "by held" : "by last");
        p.inv.setItem(p.selectedSlotIndex, undefined);
        steps(2); // a use without a placement is forgotten by then; in the game every placement has a use of its own
    }, 9],
    [function breakChest(p) {
        const d = p.dimension.id, list = chests(d);
        if (!list.length) return;
        const c = pick(list), k = key(d, c), b = at(d, c), kind = truth.get(k);
        const own = b.getComponent("minecraft:inventory").container;
        if (maybe(0.4)) own.setItem(int(27), new ItemStack(pick([CHEST, ...Object.values(ITEM)]), pick([1, 5]))); // a chest in the chest
        remember(k, mateOf(k));
        p.mode = maybe(0.2) ? "Creative" : "Survival";
        world.beforeEvents.playerBreakBlock.fire({ player: p, block: b, dimension: p.dimension, cancel: false });
        if (maybe(0.08)) { // by another pack; the scripts wait eight ticks for its drop
            count("break cancelled");
            return void steps(9);
        }
        clearItems();
        const things = M.removeBlock(d, ...c), withChest = p.mode !== "Creative", late = maybe(0.15);
        clear(k);
        const drop = () => { if (world.gameRules.doTileDrops) for (const s of [...things, ...(withChest ? [new ItemStack(CHEST, 1)] : [])]) M.dimOf(d).spawnItem(s, { x: c[0] + 0.5, y: c[1] + 0.3, z: c[2] + 0.5 }); };
        if (!late) drop();
        world.afterEvents.playerBreakBlock.fire({ player: p, block: b, dimension: p.dimension, brokenBlockPermutation: { type: { id: CHEST } } });
        if (late) { steps(1); drop(); }
        steps(3);
        if (!world.gameRules.doTileDrops) return;
        const got = {}, should = {};
        for (const e of items()) got[e.stack.typeId] = (got[e.stack.typeId] ?? 0) + e.stack.amount;
        for (const s of [...things, ...(withChest ? [new ItemStack(kind ? ITEM[kind] : CHEST, 1)] : [])]) should[s.typeId] = (should[s.typeId] ?? 0) + s.amount;
        const sorted = (o) => Object.entries(o).sort();
        same(`what a broken ${kind ?? "normal"} chest leaves behind`, sorted(got), sorted(should));
        count(`broke ${kind ?? "normal"}`);
    }, 5],
    [function explode() {
        const d = pick([OW, NE]), c = cell();
        const reach = pick([1.5, 1.5, 4]), hit = chests(d).filter((k) => Math.hypot(...k.map((v, i) => v - c[i])) <= reach);
        world.beforeEvents.explosion.fire({ dimension: M.dimOf(d), cancel: false, getImpactedBlocks: () => (hit.some((k) => k.join() === c.join()) ? hit : [...hit, c]).map((k) => at(d, k)) });
        if (maybe(0.1)) return void steps(9);
        clearItems();
        const should = {};
        const drop = (s, k) => { if (world.gameRules.doTileDrops) M.dimOf(d).spawnItem(s, { x: k[0] + rnd(), y: k[1] + 0.3, z: k[2] + rnd() }); };
        for (const k of hit) {
            const kind = truth.get(key(d, k));
            const things = M.removeBlock(d, ...k);
            for (const s of things) drop(s, k);
            for (const s of [...things, new ItemStack(kind ? ITEM[kind] : CHEST, 1)]) should[s.typeId] = (should[s.typeId] ?? 0) + s.amount;
            if (kind) count(`blew up ${kind}`);
            clear(key(d, k));
        }
        if (hit.length) drop(new ItemStack(CHEST, hit.length), hit[0]); // all the chests on one pile, where the first of them stood
        if (hit.length > 2) count("blew up three or more");
        for (const k of hit) world.afterEvents.blockExplode.fire({ block: at(d, k), dimension: M.dimOf(d), explodedBlockPermutation: { type: { id: CHEST } } });
        steps(3);
        if (!world.gameRules.doTileDrops) return;
        const got = {};
        for (const e of items()) got[e.stack.typeId] = (got[e.stack.typeId] ?? 0) + e.stack.amount;
        same("what an explosion leaves behind", Object.entries(got).sort(), Object.entries(should).sort());
    }, 1.5],
    [function piston() {
        const d = pick([OW, NE]), list = chests(d);
        if (!list.length) return;
        const f = 2 + int(4), v = { 2: [0, 0, 1], 3: [0, 0, -1], 4: [1, 0, 0], 5: [-1, 0, 0] }[f], c = pick(list), cells = [];
        for (let k = c; blocks.get(key(d, k))?.type === CHEST; k = k.map((x, j) => x + v[j])) cells.push(k);
        const p = c.map((x, j) => x - v[j]);
        if (blocks.has(key(d, p))) return;
        M.setBlock(d, ...p, "minecraft:piston", { facing_direction: f });
        const first = maybe(0.5), fire = () => world.afterEvents.pistonActivate.fire({ dimension: M.dimOf(d), isExpanding: true, block: at(d, p), piston: { getAttachedBlocksLocations: () => cells.map(([x, y, z]) => ({ x, y, z })) } });
        if (maybe(0.4)) steps(1);
        if (first) M.moveChests(d, cells, v);
        fire();
        if (!first) M.moveChests(d, cells, v);
        const to = (k) => key(d, k.map((x, j) => x + v[j]));
        for (const map of [truth, later]) {
            const lifted = cells.map((k) => [to(k), map.get(key(d, k))]);
            for (const k of cells) map.delete(key(d, k));
            for (const [k, x] of lifted) if (x) map.set(k, x);
        }
        for (const k of cells) things.delete(key(d, k));
        remember(...cells.map(to));
        // a chest of ours that lands on a forgotten record of a later version takes its place
        for (const k of cells) if (truth.has(to(k))) later.delete(to(k));
        M.setBlock(d, ...p, "minecraft:air");
        for (const k of cells) if (truth.has(to(k))) count(`pushed ${truth.get(to(k))}`);
        if (cells.filter((k) => truth.has(to(k))).length > 1) count("pushed in a row");
        steps(2);
    }, 4],
    [function silently() {
        const d = pick([OW, NE]), list = chests(d);
        if (!list.length) return;
        const c = pick(list), k = key(d, c), p = pick(players.filter((x) => x.dimension.id === d));
        if (later.has(k)) return; // such a record stays for ever, also where nothing stands any more
        M.removeBlock(d, ...c);
        truth.delete(k);
        count("gone without an event");
        if (maybe(0.5)) return settle(); // time to notice
        steps(int(3));
        M.putChest(d, ...c, "north"); // or a normal one is placed there at once
        remember(k);
        p.selectedSlotIndex = 0;
        p.inv.setItem(0, new ItemStack(CHEST, 3));
        world.afterEvents.playerPlaceBlock.fire({ player: p, block: at(d, c), dimension: p.dimension });
        count("replaced by a normal one");
    }, 1.5],
    [function fromTheFuture() {
        const d = pick([OW, NE]), list = chests(d).filter((c) => !truth.has(key(d, c)) && !later.has(key(d, c)));
        if (!list.length) return;
        const k = key(d, pick(list)), raw = pick(['{"v":2,"k":"bite"}', '{"v":1,"k":"run","home":[1,2]}', "?"]);
        count("a later version was here");
        return () => { later.set(k, raw); props.set(`prankchest:trick|${k}`, raw); };
    }, 0.3],
    [function tap(p, only) {
        const d = p.dimension.id, list = only ?? chests(d);
        if (!list.length || open.has(p.id)) return;
        // with a phone or a controller nothing turns the head between two taps
        const before = lastTapped.get(p.id), sameSpot = !only && maybe(0.3) && list.some((x) => key(d, x) === before);
        const biting = list.filter((c) => truth.get(key(d, c)) === "bite"), c = sameSpot ? before.split("|").slice(1).map(Number) : pick(biting.length && maybe(0.5) ? biting : list), k = key(d, c), kind = truth.get(k);
        lastTapped.set(p.id, k);
        if (!sameSpot) {
            p.location = { x: c[0] + 0.5 + pick([-1.5, 1.5]), y: 64, z: c[2] + 0.5 + pick([-1.5, 1.5]) };
            if (maybe(0.9)) lookAt(p, c);
        }
        p.isSneaking = maybe(0.15);
        p.health = pick([20, 20, 7, 6, 1]);
        p.clientSystemInfo.platformType = pick(["Mobile", "Desktop", "Console"]);
        const id = pick([undefined, undefined, "minecraft:stick", "minecraft:bone"]), health = p.health, now = system.currentTick, I = main.__internals;
        const lid = [k, mateOf(k)].some((x) => x && blocks.has(key(d, x.split("|").slice(1).map((v, i) => Number(v) + (i === 1 ? 1 : 0)))));
        // whoever taps has nothing open any more
        const working = I.guard.role() === "working", taken = [...lastOpen].some(([who, [x, sure]]) => who !== p.id && (x === k || x === mateOf(k)) && now < sure);
        const opens = !(p.isSneaking && id); // sneaking with something in the hand opens nothing, and disturbs nobody
        const bites = I.stats.bites, licks = I.stats.licks, busy = faces().some((e) => /bite|lick/.test(e.properties["prankchest:act"]));
        // may be open: whoever has just closed it, or has only placed something against it and not turned their head since
        const held = I.eyes.open(at(d, c), p) || [...lastOpen].some(([who, [x, , perhaps]]) => who !== p.id && (x === k || x === mateOf(k)) && now < perhaps);
        let heard = k; // where the scripts have noticed them last
        const press = { player: p, block: at(d, c), blockFace: "Up", itemStack: id && new ItemStack(id, 1), isFirstEvent: true, cancel: false };
        world.beforeEvents.playerInteractWithBlock.fire(press);
        const bitten = press.cancel;
        if (bitten && p.isSneaking) wrong("bitten while sneaking", { is: k, should: "open" });
        if (bitten && !busy && kind !== "bite") wrong(`a ${kind ?? "normal"} chest stays shut`, { is: k, should: "open" });
        if (bitten && !busy && (lid || taken)) wrong("bitten with something on the lid, or while somebody has it open", { is: { lid, taken }, should: "open" });
        if (bitten && !busy && id !== "minecraft:bone" && now < (peace.get(p.id) ?? 0)) wrong("bitten again so soon", { is: now, should: peace.get(p.id) });
        // between two double chests that hold the same nobody can tell without writing which half belongs to which
        const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([x, z]) => mateOf(key(d, [c[0] + x, c[1], c[2] + z]))).length;
        const quiet = held || (mateOf(k) && beside > 1) || !kind || kind !== "bite" || p.isSneaking || lid || taken || !working;
        if (!quiet && !busy && !peace.has(p.id) && !bitten) wrong("the first tap of all doesn't bite", { is: { k, chest: { ...blocks.get(k), half: 0 }, p: { ...p, half: 0, dimension: 0 }, viewers: [...I.viewers].map(([id, v]) => [id, { ...v, player: 0 }]), id, why: I.whyQuiet("bite", at(d, c)), taken: I.eyes.open(at(d, c), p), calm: I.eyes.calm(p) }, should: "bite" });
        const friends = `${p.id} ${k}`; // a bone always works, but not at once again
        if (!quiet && !busy && id === "minecraft:bone" && !(now - licked.get(friends) <= 200) && !bitten) wrong("a bone, and it doesn't lick", { is: { k, p: p.id, sameSpot, last: licked.get(friends), now }, should: "lick" });
        if (maybe(0.3) && working) { // the button stays down
            steps(2);
            const mate = maybe(0.5) && mateOf(k), again = { ...press, isFirstEvent: false, cancel: false }; // perhaps over the other half by now
            if (mate) again.block = at(d, mate.split("|").slice(1).map(Number));
            if (mate) heard = mate;
            world.beforeEvents.playerInteractWithBlock.fire(again);
            same("the same press", again.cancel, bitten);
        }
        if (bitten) {
            steps(1);
            if (I.stats.licks > licks) licked.set(friends, now + 1);
            if (I.stats.licks > licks) peace.set(p.id, now + 24000);
            else if (I.stats.bites > bites) peace.set(p.id, now + 6000);
            count(I.stats.licks > licks ? "licked" : I.stats.bites > bites ? "bitten" : "the mouth was busy");
            steps(12);
            same("the health after it", p.health, health);
            return;
        }
        lastOpen.delete(p.id); // whoever taps something has closed the window they had
        if (opens) {
            untouched("before it is opened");
            for (const x of [k, mateOf(k)]) {
                if (truth.get(x) !== "shuffle") continue;
                armed[p.isSneaking ? "delete" : "add"](x);
                if (blocks.get(x).half.swapped) puzzled.add(p.id);
            }
        }
        if (blocks.has(key(d, [c[0], c[1] + 1, c[2]]))) return; // a chest with something on it doesn't open
        if (!opens) { count("sneaking, with something in the hand"); return; }
        if (working) { // before that nobody listens
            open.set(p.id, k);
            lastOpen.set(p.id, [heard, now + 20, Infinity]);
        }
        steps(1 + int(25));
        if (!only && maybe(0.3)) { // meanwhile somebody else opens the one beside it
            const q = players.find((x) => x !== p && x.dimension.id === d), near = chests(d).filter((x) => x[1] === c[1] && Math.abs(x[0] - c[0]) + Math.abs(x[2] - c[2]) === 1 && key(d, x) !== mateOf(k));
            if (q && near.length) { tap(q, near); count("two at chests side by side"); }
        }
        const both = at(d, c).getComponent("minecraft:inventory").container;
        for (let n = int(5); n > 0; n--) { // rearrange, put in, take out
            const a = int(both.size), b = int(both.size), it = both.raw(a);
            if (maybe(0.4)) both.setItem(a, new ItemStack(pick(["minecraft:diamond", "minecraft:dirt", "minecraft:oak_log", "minecraft:iron_sword"]), 1));
            else if (it && !both.raw(b)) { both.setItem(b, it); both.setItem(a, undefined); } else if (it && maybe(0.3)) both.setItem(a, undefined);
            remember(k, mateOf(k));
            steps(int(12));
            untouched("with the window open");
        }
        if (open.delete(p.id)) lastOpen.set(p.id, [heard, now + 20, Math.max(now + 20, system.currentTick) + 3]);
        turn(p, rnd() - 0.5, (rnd() - 0.5) / 2, rnd() - 0.5);
        count(p.isSneaking ? "opened sneaking" : "opened");
    }, 7],
    [function lookAround(p) { turn(p, rnd() - 0.5, (rnd() - 0.5) / 2, rnd() - 0.5); steps(int(60)); }, 5],
    [function everybodyTurnsAway() { for (const p of players) turn(p, p.location.x - 3, 0, p.location.z - 3); steps(50 + int(150)); count("nobody looks"); }, 3],
    [function aNightPasses() { if (main.__internals.guard.role() === "working") system.currentTick += pick([3000, 13000, 26000]); steps(5); }, 0.6],
    [function chunkGone() { M.unloaded.add(`${OW}|0|0`); steps(int(45)); M.unloaded.clear(); }, 0.5],
    [function rule() { world.gameRules.doTileDrops = maybe(0.85); }, 0.4],
    [function wait() { steps(1 + int(30)); }, 5],
    [function restart() { return () => {}; }, 0.3],
];
const total = actions.reduce((s, [, w]) => s + w, 0);

/** Until every chest has been looked at twice: in the first three seconds after a load the scripts only watch. */
function settle() {
    if (main.__internals.guard.role() !== "working") steps(70);
    steps(45);
}

function compare() {
    settle();
    const I = main.__internals;
    same("this copy works", I.guard.role(), "working");
    const known = new Map([...[...I.registry.keys()].map((k) => [k, "worse"]), ...[...I.tricks.all.values()].filter((t) => t.kind).map((t) => [t.key, t.kind])]);
    const sorted = (m) => [...m].sort(([a], [b]) => (a < b ? -1 : 1));
    same("the chests the scripts know", sorted(known), sorted(truth));
    same("saved as P-Chests", [...props.keys()].filter((k) => k.startsWith("prankchest:chest|")).map((k) => k.slice(17)).sort(), [...truth].filter(([, k]) => k === "worse").map(([k]) => k).sort());
    const half = (k) => { const b = blocks.get(k), mate = b.mate && blocks.get(b.mate); return mate && mate.order < b.order ? { h: 1 } : {}; };
    const messed = (k) => (blocks.get(k).half.swapped ? { m: 1 } : {});
    const should = [...[...truth].filter(([, k]) => k !== "worse").map(([k, kind]) => [k, JSON.stringify({ v: 1, k: kind, ...(kind === "shuffle" ? { ...half(k), ...messed(k) } : {}) })]), ...later];
    same("saved as the others", [...props].filter(([k]) => k.startsWith("prankchest:trick|")).map(([k, v]) => [k.slice(17), v]).sort(), should.sort());
    if (should.some(([, v]) => v.includes('"h":1'))) count("a second half that shuffles");
    if (should.some(([, v]) => v.includes('"m":1'))) count("one that has shuffled");
    whoReadsWhy();
    untouched("at the end");
    for (const e of faces()) {
        const { x, y, z } = e.location, c = [Math.floor(x), y, Math.floor(z)];
        if (blocks.get(key(e.dimension.id, c))?.type !== CHEST) wrong("a picture where no chest is", { is: [e.location, e.properties], should: "none" });
        count(`seen: ${e.properties["prankchest:act"]}${e.properties["prankchest:wide"] ? ", wide" : ""}`);
    }
    if (I.stats.peeks) count("an eye");
    count("compared");
}

await load();
if (maybe(0.7)) steps(70); // else it is still checking when things begin to happen
for (let i = 0; i < Number(nArg); i++) {
    let r = rnd() * total, a;
    for (const [fn, w] of actions) if ((r -= w) < 0) { a = fn; break; }
    history.push(`${i} ${a.name}`);
    const p = pick(players);
    const between = a(p);
    if (between) { // the world is closed and opened again
        if (main.__internals.guard.role() !== "working") steps(70); // what happens in the first three seconds is saved after them
        M.closeWorld();
        between();
        untouched("when the world is closed");
        armed.clear();
        await load();
        count("restart");
        if (maybe(0.5)) steps(70);
    }
    if (i % 25 === 24) compare();
}
compare();
console.info(JSON.stringify(happened));
