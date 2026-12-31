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

/** Newer games say when somebody has closed a chest, older ones don't: every other world is an older one. */
const SAYS = Number(seedArg) % 2 === 1;
if (!SAYS) delete world.afterEvents.blockContainerClosed;

/** What really stands there: "dim|x|y|z" → kind. Chests that aren't in it are normal ones. */
const truth = new (class extends Map { // a chest that has just been placed, or pushed to another place, owes nobody anything
    set(k, kind) { forget(k); return super.set(k, kind); }
    delete(k) { forget(k); return super.delete(k); }
})();
/** "player chest" of every biting half → until when their next tap opens it: they have just been bitten. … → when it last saw them with a bone. */
const owes = new Map(), licked = new Map();
const forget = (k) => { for (const m of [owes, licked]) for (const x of m.keys()) if (x.endsWith(` ${k}`)) m.delete(x); };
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
const steps = (n) => { for (let i = 0; i < n; i++) { M.step(); fitting(); if (open.size && i) pictures(); } };
const key = (d, c) => `${d}|${c.join("|")}`;
const at = (d, [x, y, z]) => new Block(M.dimOf(d), x, y, z);
const chests = (d) => [...blocks].filter(([k, b]) => b.type === CHEST && k.startsWith(d + "|")).map(([k]) => k.split("|").slice(1).map(Number));
const cell = () => [int(6), 64 + int(2), int(6)];
/** What a normal chest or air at this place means for the records: nothing of ours, nothing of a later version either. */
const clear = (k) => { truth.delete(k); later.delete(k); apart.delete(k); };
/**
 * Chests whose other half has gone without an event, or by a piston, which doesn't say what it has moved, or while the scripts
 * still looked for another version and could write nothing: if the world is closed right after that, nobody remembers it.
 */
const apart = new Set();
const unwritten = (k) => { if (mateOf(k) && main.__internals.guard.role() !== "working") apart.add(mateOf(k)); };

const items = () => [...entities].filter((e) => e.stack);
const clearItems = () => { for (const e of items()) entities.delete(e); };
const faces = () => [...entities].filter((e) => e.typeId === "prankchest:face");

/** Picture → for how many ticks it hasn't been the right one for the chest under it. */
const misfits = new Map();
/** Every tick: a wide picture over a double chest, a narrow one over a single one. A moment is allowed after a change, and a narrow one as long as the other half isn't loaded. */
function fitting() {
    for (const e of faces()) {
        const { x, y, z } = e.location, k = key(e.dimension.id, [Math.floor(x), y, Math.floor(z)]);
        if (mateOf(k) && M.unloaded.has(M.chunkOf(mateOf(k)))) { misfits.set(e, 0); continue; }
        const fits = e.properties["prankchest:act"] === "none" || (blocks.get(k)?.type === CHEST && !!e.properties["prankchest:wide"] === !!mateOf(k));
        misfits.set(e, fits ? 0 : (misfits.get(e) ?? 0) + 1);
        if (misfits.get(e) > 3) wrong("a picture that doesn't fit the chest under it", { is: [e.location, e.properties], should: blocks.get(k)?.type === CHEST ? `wide: ${!!mateOf(k)}` : "none" });
    }
}

// ── what lies where ──
/** Block key → its 27 slots as text, as the players have left them. Not for P-Chests and whatever is one chest with them, unless these are switched off. */
const things = new Map();
const slotsOf = (k) => blocks.get(k)?.half?.slots.map((it) => (it ? `${it.typeId}*${it.amount}${it.nameTag ?? ""}` : "")) ?? [];
const mateOf = (k) => blocks.get(k)?.mate;
const gotWorse = (k) => main.__internals.settings.worse && (truth.get(k) === "worse" || truth.get(mateOf(k)) === "worse");
/** Players have changed something: that's how it has to stay. */
const remember = (...keys) => { for (const k of keys) if (k && blocks.has(k)) things.set(k, slotsOf(k)); };
/** Only a chest that shuffles may have moved its own things, and only within itself. */
function untouched(when) {
    for (const [k, was] of things) {
        if (blocks.get(k)?.type !== CHEST || gotWorse(k)) { things.delete(k); continue; }
        const is = slotsOf(k);
        if (is.join() === was.join()) continue;
        if (!main.__internals.settings.shuffle) wrong(`${when}: ${k} has shuffled while that is switched off`, { is, should: was });
        if (truth.get(k) !== "shuffle") wrong(`${when}: something has moved in ${k}, a ${truth.get(k) ?? "normal"} chest`, { is, should: was });
        if (!armed.has(k)) wrong(`${when}: ${k} has shuffled, and nobody had opened it, or only sneaking`, { is, should: was });
        same(`${when}: what lies in ${k}`, [...is].sort(), [...was].sort());
        layout(when, k, is.flatMap((it, slot) => (it ? [slot] : [])), armed.get(k));
        armed.delete(k);
        count("shuffled");
        things.set(k, is);
    }
}

/** Chests that shuffle and have been opened, and not sneaking the last time: only these may do it. → What the last one to open it plays on. */
const armed = new Map();
/** A phone or a tablet doesn't show nine slots in a row: every second slot there, a picture for everybody else. */
function layout(when, k, slots, platform) {
    const n = slots.length, holes = new Set(Array.from({ length: 27 - n }, (_, i) => 2 * i + 1));
    const phone = platform === "Mobile", every = Array.from({ length: 27 }, (_, i) => i).filter((i) => (n <= 13 ? i % 2 === 0 && i < 2 * n : !holes.has(i)));
    if (n === 1) return phone && slots[0] % 2 + Math.floor(slots[0] / 9) ? wrong(`${when}: the only thing in ${k}, for a phone`, { is: slots, should: "in the first row, in every second slot" }) : undefined;
    const drawn = picture(n), should = phone ? every : drawn && [...drawn.eyes, ...drawn.rest].sort((a, b) => a - b);
    if (!should) return undefined;
    same(`${when}: how things lie in ${k}, last opened on ${platform}`, slots, should);
    count(phone ? "laid for a phone" : `a picture on ${platform}`);
}
/** Players who have opened a chest after it had shuffled: only they may read why. Owed: they must, once they have closed it. */
const puzzled = new Set(), owed = new Set();
/** Player → the chest they tapped last. */
const lastTapped = new Map();
const hasRead = (p) => p.getDynamicProperty("prankchest:you")?.includes('"shuffle"');
/** Who has read which hint: each one once in a player's life in this world. */
const told = new Set();
let readUpTo = 0;
function whoReadsWhy() {
    for (; readUpTo < M.log.length; readUpTo++) {
        const [, id, hint] = /^chat (\S+) .*prankchest\.hint\.(\w+)/.exec(M.log[readUpTo]) ?? [];
        if (!id) continue;
        if (told.has(`${id} ${hint}`)) wrong("told the same thing twice", { is: `${id} ${hint}`, should: "once" });
        told.add(`${id} ${hint}`);
        if (hint !== "shuffle") continue;
        if (!puzzled.has(id)) wrong("told why things lie elsewhere, without having seen it", { is: id, should: [...puzzled] });
        if (!main.__internals.settings.shuffle) wrong("told that this chest shuffles while that is switched off", { is: id, should: "nothing" });
        owed.delete(id);
        count("told why");
    }
}

/** The scripts have forgotten who has what open; whoever hasn't been told by then is told next time. */
function nobodyHasAnythingOpen() {
    whoReadsWhy();
    owed.clear();
    lastOpen.clear();
}

// ── who has bitten whom ──
/** Player → the chest whose window they have open. */
const open = new Map();
/**
 * Player → the chest they opened last, when, whether sneaking, until when it counts as open for sure (a second after the tap),
 * and until when it may count: until they tap something or turn. A turn within that second isn't noticed, and heads are looked at
 * every other tick.
 * @type {Map<string, { chest: string, at: number, sneaks: boolean, sure: number, perhaps: number, view?: { x: number, y: number, z: number } }>}
 */
const lastOpen = new Map();
/** The button is still down, or they tap twice before the window is there: still the same opening. */
const justOpened = (p) => { const had = lastOpen.get(p.id); return had && system.currentTick - had.at < 10 ? had : undefined; };
/** Whoever taps something has closed the window they had, also if it bites now or licks. */
const closes = (p) => { const had = justOpened(p); if (had) had.sure = 0; else lastOpen.delete(p.id); };
const turn = (p, x, y, z) => { // everybody looks somewhere
    const n = Math.hypot(x, y, z), had = lastOpen.get(p.id), was = p.view;
    p.view = n ? { x: x / n, y: y / n, z: z / n } : { x: 0, y: 0, z: 1 };
    if (!had || open.has(p.id) || system.currentTick <= had.at + 21) return;
    const at = (had.view ??= was); // this is what they looked at a second after the tap
    if (at.x * p.view.x + at.y * p.view.y + at.z * p.view.z < 0.999) had.perhaps = Math.min(had.perhaps, system.currentTick + 3);
    else if (had.perhaps > system.currentTick) had.perhaps = Infinity; // back again before anybody has noticed
};
const lookAt = (p, c) => { const h = p.getHeadLocation(); turn(p, c[0] + 0.5 - h.x, c[1] + 0.5 - h.y, c[2] + 0.5 - h.z); };
/** The window goes, and the game may say so, naming either half. */
function shuts(p, k) {
    const named = [k, mateOf(k)].filter((x) => blocks.get(x)?.type === CHEST), had = lastOpen.get(p.id);
    open.delete(p.id);
    if (!SAYS || !named.length) return;
    const [d, ...c] = pick(named).split("|");
    world.afterEvents.blockContainerClosed.fire({ closeSource: { entity: p }, block: at(d, c.map(Number)) });
    if (had) [had.sure, had.perhaps] = [0, system.currentTick];
}
/** Every tick in this file goes through here. */
function pictures() {
    for (const [p, k] of open) {
        const [d, ...c] = k.split("|");
        if (blocks.get(k)?.type === CHEST && !main.__internals.eyes.open(at(d, c.map(Number)))) wrong("somebody has it open, and the scripts think it is closed", { is: { p, k, viewer: { ...main.__internals.viewers.get(p), player: 0 }, now: system.currentTick }, should: "open" });
    }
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
        const d = p.dimension.id;
        // often right beside another one and looking the same way: a double chest, or a row in which each has two neighbours
        const ends = chests(d).flatMap((c) => {
            const m = mateOf(key(d, c))?.split("|").slice(1).map(Number), { facing } = blocks.get(key(d, c)), side = facing === "north" || facing === "south" ? [1, 0, 0] : [0, 0, 1];
            return (m ? [c.map((v, i) => 2 * v - m[i])] : [1, -1].map((s) => c.map((v, i) => v + s * side[i]))).filter((beside) => !blocks.has(key(d, beside))).map((beside) => [beside, facing]);
        });
        const [c, facing] = ends.length && maybe(0.45) ? pick(ends) : [cell(), pick(["north", "north", "south", "east", "west"])], k = key(d, c);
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
        if (marker) {
            closes(p);
            p.isSneaking = blocks.has(key(d, clicked)); // else the chest that is tapped would open, or bite
            world.beforeEvents.playerInteractWithBlock.fire({ player: p, block: at(d, clicked), blockFace: face, itemStack: p.inv.getItem(p.selectedSlotIndex), isFirstEvent: true, cancel: false });
        }
        // somebody else uses another kind right beside it in the same tick
        if (maybe(0.2)) {
            const q = pick(players.filter((x) => x !== p));
            closes(q);
            q.isSneaking = blocks.has(key(d, clicked));
            world.beforeEvents.playerInteractWithBlock.fire({ player: q, block: at(d, clicked), blockFace: face, itemStack: new ItemStack(pick(Object.values(ITEM)), 1), isFirstEvent: true, cancel: false });
        }
        M.putChest(d, ...c, facing);
        if (p.mode !== "Creative") p.inv.setItem(p.selectedSlotIndex, n > 1 ? new ItemStack(id, n - 1) : undefined);
        clear(k);
        if (KIND[id]) truth.set(k, KIND[id]);
        world.afterEvents.playerPlaceBlock.fire({ player: p, block: at(d, c), dimension: p.dimension });
        remember(k, mateOf(k));
        apart.delete(mateOf(k));
        same(`placed with ${id}`, main.__internals.kindAt(k), KIND[id]);
        count(`placed ${KIND[id] ?? "normal"}`);
        if (KIND[id] && !marker) count(p.mode === "Creative" || n > 1 ? "by held" : "by last");
        p.inv.setItem(p.selectedSlotIndex, undefined);
        if (marker && maybe(0.4) && !open.has(p.id) && main.__internals.guard.role() === "working") {
            steps(pick([1, 2, 4]));
            if (blocks.get(k)?.type === CHEST) actions.find(([f]) => f.name === "tap")[0](p, [c], true);
        }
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
        unwritten(k);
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
            unwritten(key(d, k));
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
        for (const k of cells.map((c) => key(d, c))) if (mateOf(k) && !truth.has(k) && !later.has(k)) apart.add(mateOf(k));
        const first = maybe(0.5), fire = () => world.afterEvents.pistonActivate.fire({ dimension: M.dimOf(d), isExpanding: true, block: at(d, p), piston: { getAttachedBlocksLocations: () => cells.map(([x, y, z]) => ({ x, y, z })) } });
        // for a moment they are neither here nor there
        for (const k of cells) blocks.get(key(d, k)).type = "minecraft:moving_block";
        steps(2);
        for (const k of cells) blocks.get(key(d, k)).type = CHEST;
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
        if (mateOf(k)) apart.add(mateOf(k));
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
    [function olderVersionWasHere() { // 0.5.2 alone for a while: one of the new chests was broken there, and a P-Chest placed on the same spot
        const list = [...truth].filter(([, kind]) => kind !== "worse").map(([k]) => k);
        if (!list.length) return;
        const k = pick(list);
        count("a P-Chest where another kind stood");
        return () => { truth.set(k, "worse"); props.set(`prankchest:chest|${k}`, '{"v":3,"s":[],"x":[],"z":27}'); };
    }, 0.3],
    /** placed: they have just placed the one chest in `only`, and the button is still down, over it by now. */
    [function tap(p, only, placed = false) {
        const d = p.dimension.id, list = only ?? chests(d);
        if (!list.length || open.has(p.id)) return;
        // with a phone or a controller nothing turns the head between two taps
        const before = lastTapped.get(p.id), sameSpot = !only && maybe(0.3) && list.some((x) => key(d, x) === before);
        const isBiting = (k) => truth.get(k) === "bite", biting = list.filter((c) => isBiting(key(d, c))), twos = list.filter((c) => mateOf(key(d, c)) && (isBiting(key(d, c)) || isBiting(mateOf(key(d, c)))));
        const c = sameSpot ? before.split("|").slice(1).map(Number) : pick(twos.length && maybe(0.3) ? twos : biting.length && maybe(0.4) ? biting : list), k = key(d, c), kind = truth.get(k);
        lastTapped.set(p.id, k);
        if (!sameSpot) {
            p.location = { x: c[0] + 0.5 + pick([-1.5, 1.5]), y: 64, z: c[2] + 0.5 + pick([-1.5, 1.5]) };
            if (maybe(0.9)) lookAt(p, c);
        }
        p.isSneaking = !placed && maybe(0.15);
        p.playerPermissionLevel = !placed && maybe(0.08) ? M.PlayerPermissionLevel.Visitor : M.PlayerPermissionLevel.Member;
        p.health = pick([20, 20, 7, 6, 1]);
        p.clientSystemInfo.platformType = pick(["Mobile", "Desktop", "Console"]);
        const id = pick([undefined, undefined, "minecraft:stick", "minecraft:bone"]), health = p.health, now = system.currentTick, I = main.__internals;
        const on = [k, mateOf(k)].map((x) => x && blocks.get(key(d, x.split("|").slice(1).map((v, i) => Number(v) + (i === 1 ? 1 : 0))))), lid = on.some((b) => b && b.type !== CHEST); // a chest on top doesn't count
        // whoever taps has nothing open any more
        const working = I.guard.role() === "working", here = (x) => x === k || x === mateOf(k), taken = [...lastOpen].some(([who, x]) => who !== p.id && here(x.chest) && now < x.sure);
        const first = justOpened(p), again2 = !!first && here(first.chest) && now < first.perhaps;
        const visitor = p.playerPermissionLevel === M.PlayerPermissionLevel.Visitor;
        // for a visitor the game opens nothing, nor for whoever sneaks with something in the hand: they disturb nobody
        let opens = !visitor && !(p.isSneaking && id), sneaks = p.isSneaking || !!first?.sneaks;
        const bites = I.stats.bites, licks = I.stats.licks, noted = p.getDynamicProperty("prankchest:you");
        // may be open: whoever has just closed it, or has closed it and neither turned nor tapped anything since
        const held = [...lastOpen].some(([who, x]) => who !== p.id && here(x.chest) && now < x.perhaps);
        closes(p);
        let heard = k, when = now; // where and when the scripts have noticed them last
        const press = { player: p, block: at(d, c), blockFace: "Up", itemStack: id && new ItemStack(id, 1), isFirstEvent: !placed, cancel: false };
        const floor = (isFirstEvent) => { const over = { ...press, block: at(d, [c[0], 63, c[2]]), isFirstEvent, cancel: false }; world.beforeEvents.playerInteractWithBlock.fire(over); if (over.cancel) wrong("a tap on the floor is called off", { is: k, should: "left alone" }); };
        if (!placed && !p.isSneaking && maybe(0.15)) { floor(true); press.isFirstEvent = false; count("a press that came from the floor"); } // whoever has placed nothing with it is bitten like anybody else
        world.beforeEvents.playerInteractWithBlock.fire(press);
        const bitten = press.cancel;
        if (placed) count(`still down over the ${kind ?? "normal"} one they have placed`);
        if (bitten && placed) wrong("bitten for placing it", { is: k, should: "open" });
        if (bitten && p.isSneaking) wrong("bitten while sneaking", { is: k, should: "open" });
        if (bitten && visitor) wrong("a visitor is bitten", { is: k, should: "left alone" });
        if (bitten && !I.settings.bite) wrong("bitten while it is switched off", { is: k, should: "open" });
        if (bitten && again2) wrong("bitten over the chest they have just opened", { is: k, should: "open" });
        if (!working) { // another version may be in charge
            if (bitten) wrong("bitten before it knows whether it is in charge", { is: k, should: "open" });
            steps(2);
            same("what is noted about a player before it knows whether it is in charge", p.getDynamicProperty("prankchest:you"), noted);
            count("tapped in the first moments");
        }
        const biters = [k, mateOf(k)].filter((x) => x && truth.get(x) === "bite"), friend = `${p.id} ${biters[0]}`; // one lid, one mouth: it bites whichever half they tap
        if (bitten && !biters.length) wrong(`a ${kind ?? "normal"} chest stays shut`, { is: k, should: "open" });
        if (bitten && (lid || taken)) wrong("bitten with something on the lid, or while somebody has it open", { is: { lid, taken }, should: "open" });
        const quiet = placed || held || again2 || !I.settings.bite || !biters.length || p.isSneaking || visitor || lid || taken || !working;
        const owed1 = now < (owes.get(friend) ?? 0), knows = id === "minecraft:bone" && now - (licked.get(friend) ?? -Infinity) < 2400;
        if (!quiet && bitten === (owed1 || knows)) { // every time, and the next tap opens it
            wrong(bitten ? "bitten, though it owes them an opening" : "it doesn't bite", { is: { k, mate: mateOf(k), biters, now, owes: owes.get(friend), licked: licked.get(friend), p: { ...p, half: 0, dimension: 0 }, id, sameSpot, why: I.whyQuiet("bite", at(d, c)), taken: I.eyes.open(at(d, c)), viewers: [...I.viewers].map(([id, v]) => [id, { ...v, player: 0 }]), lastOpen: [...lastOpen] }, should: bitten ? "open" : "bite" });
        }
        const chomped = (when) => { // the jaws snap eleven ticks after the tick after the tap
            const what = I.stats.licks > licks ? "licked" : I.stats.bites > bites ? "bitten" : wrong("it stays shut, and nothing happens", { is: k, should: "bitten or licked" });
            for (const x of biters) if (what === "bitten") owes.set(`${p.id} ${x}`, when + 612); else if (what === "licked") licked.set(`${p.id} ${x}`, when + 1);
            count(what);
            if (biters[0] !== k) count(`${what} by the other half`);
            if (what === "bitten" && on.some(Boolean)) count("bitten under another chest");
        };
        if (maybe(bitten && mateOf(k) ? 0.8 : 0.3) && working) { // the button stays down, sometimes until long after the bite
            for (let n = pick([1, 1, 3, 11]); n > 0 && system.currentTick - now < 44; n--) { // well before that press ends
                steps(pick([2, 4]));
                if (bitten && n <= 2 && maybe(0.4)) { floor(false); steps(pick([1, 2, 4])); count("slid off it and back"); }
                if (maybe(0.3)) p.isSneaking = false; // the other hand is quicker
                const mate = maybe(0.5) && mateOf(k), again = { ...press, isFirstEvent: false, cancel: false }; // perhaps over the other half by now
                if (mate) again.block = at(d, mate.split("|").slice(1).map(Number));
                [heard, when] = [mate || k, system.currentTick];
                world.beforeEvents.playerInteractWithBlock.fire(again);
                same("the same press", again.cancel, bitten);
                if (!opens && !visitor && !bitten && !p.isSneaking) { // something in the hand, and no longer sneaking: now the game opens it
                    [opens, sneaks] = [true, !!first?.sneaks && system.currentTick - first.at < 10];
                    count("no longer sneaking, with something in the hand");
                }
                if (bitten && maybe(0.2)) {
                    const other = pick(chests(d)), over = { ...press, block: at(d, other), isFirstEvent: false, cancel: false };
                    steps(pick([1, 2, 4]));
                    world.beforeEvents.playerInteractWithBlock.fire(over);
                    same("the press that has been bitten, over another chest", over.cancel, true);
                    count(`bitten, and slid on to a ${truth.get(key(d, other)) ?? "normal"} one`);
                }
            }
        }
        if (opens && !bitten && working && maybe(0.15)) { // a second tap before the window is there, perhaps standing by then
            steps(pick([1, 3, 6, 9]));
            if (maybe(0.7)) p.isSneaking = false;
            const second = { ...press, cancel: false };
            [heard, when] = [k, system.currentTick];
            world.beforeEvents.playerInteractWithBlock.fire(second);
            if (second.cancel) wrong("the second tap is bitten, over the chest they have just opened", { is: k, should: "open" });
            count("tapped twice");
        }
        if (bitten) {
            steps(1);
            chomped(now);
            const q = players.find((x) => x !== p && x.dimension.id === d && !open.has(x.id));
            if (q && system.currentTick <= now + 2 && maybe(0.25)) { // somebody else taps it while its mouth is full
                steps(5);
                [q.isSneaking, q.playerPermissionLevel] = [false, M.PlayerPermissionLevel.Member];
                closes(q);
                const late = { ...press, player: q, itemStack: undefined, cancel: false }, before = I.stats.bites + I.stats.licks;
                world.beforeEvents.playerInteractWithBlock.fire(late);
                steps(8);
                same("tapped while its mouth is full: stays shut, and bites nobody else", [late.cancel, I.stats.bites + I.stats.licks], [true, before]);
                count("the mouth was busy");
            } else steps(13);
            same("the health after it", p.health, health);
            return;
        }
        if (opens && working) for (const x of biters) { // that was the one time; whoever has the bone in the hand may come as often as they like
            owes.delete(`${p.id} ${x}`);
            if (id === "minecraft:bone" && licked.has(`${p.id} ${x}`)) licked.set(`${p.id} ${x}`, now);
        }
        if (opens) {
            untouched("before it is opened");
            for (const x of [k, mateOf(k)]) {
                if (truth.get(x) !== "shuffle") continue;
                if (sneaks) armed.delete(x); else armed.set(x, p.clientSystemInfo.platformType);
                if (!blocks.get(x).half.swapped || !working) continue;
                puzzled.add(p.id);
                if (!hasRead(p) && I.settings.shuffle) owed.add(p.id);
            }
        }
        const shut = lid; // a chest with something on it doesn't open, which the scripts don't ask; another chest doesn't keep it shut
        if (opens) lastOpen.set(p.id, { chest: heard, at: when, sneaks, sure: shut || !working ? 0 : system.currentTick + 20, perhaps: Infinity });
        if (shut) return void steps(1);
        if (!opens) { count(visitor ? "a visitor" : "sneaking, with something in the hand"); return; }
        if (working) open.set(p.id, k); // before that no picture is looked after
        steps(1 + int(25));
        if (SAYS && working && !sneaks && maybe(0.15)) { // closed and tapped again, and both reach the server in the same tick
            steps(12); // else it is the same press
            closes(p);
            const second = { ...press, block: at(d, c), isFirstEvent: true, cancel: false };
            world.beforeEvents.playerInteractWithBlock.fire(second);
            shuts(p, k); // events of this kind come at the end of the tick
            if (second.cancel) { // somebody else had it open the first time
                const then = system.currentTick;
                lastOpen.delete(p.id);
                steps(1);
                chomped(then);
                steps(20);
                return;
            }
            open.set(p.id, k);
            lastOpen.set(p.id, { chest: k, at: system.currentTick, sneaks: false, sure: system.currentTick + 20, perhaps: Infinity });
            count("closed and opened again in one tick");
            steps(2);
        }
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
        shuts(p, k);
        if (maybe(0.8)) turn(p, rnd() - 0.5, (rnd() - 0.5) / 2, rnd() - 0.5);
        count(sneaks ? "opened sneaking" : "opened");
    }, 7],
    [function lookAround(p) { turn(p, rnd() - 0.5, (rnd() - 0.5) / 2, rnd() - 0.5); steps(int(60)); }, 5],
    [function everybodyTurnsAway() { for (const p of players) turn(p, p.location.x - 3, 0, p.location.z - 3); steps(50 + int(150)); count("nobody looks"); }, 3],
    [function aNightPasses() {
        const ticks = main.__internals.guard.role() === "working" ? pick([3000, 13000, 26000]) : 0;
        system.currentTick += ticks;
        if (ticks > 12000) nobodyHasAnythingOpen(); // ten minutes after the tap it doesn't count any more
        steps(5);
    }, 0.6],
    [function switchedOff() { if (main.__internals.guard.role() === "working") flip(pick(["worse", "bite", "shuffle"]), false); }, 1],
    [function chunkGone() { M.unloaded.add(`${OW}|0|0`); steps(int(45)); M.unloaded.clear(); }, 0.5],
    [function farAway() {
        nobodyHasAnythingOpen();
        const chunks = [...new Set([...blocks.keys()].map(M.chunkOf))], stood = players.map((p) => p.location);
        for (const p of players) p.location = { x: 5000, y: 64, z: 5000 };
        M.goAway(chunks);
        steps(1 + int(60));
        players.forEach((p, i) => { p.location = stood[i]; });
        while (chunks.length) { M.comeBack(chunks.splice(int(chunks.length), 1)); steps(maybe(0.5) ? 0 : int(40)); }
        steps(2); // nobody can place anything there in the very tick in which it comes
        count("back from far away");
    }, 0.8],
    [function rule() { world.gameRules.doTileDrops = maybe(0.85); }, 0.4],
    [function wait() { steps(1 + int(30)); }, 5],
    [function restart() { return () => {}; }, 0.3],
];
/** An operator switches it in the P-Book. */
function flip(id, on) {
    const I = main.__internals;
    if (I.settings[id] === on) return;
    untouched("before it is switched");
    whoReadsWhy();
    I.switchTo(id, on);
    if (id === "worse" && !on) for (const [k, b] of blocks) if (b.type === CHEST) remember(k); // from now on nothing gets worse in these either
    if (id === "shuffle") owed.clear(); // nobody has to read about it any more, not even if it is switched on again before they close it
    count(`${id} switched ${on ? "on" : "off"}`);
}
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
    const saved = (k) => JSON.parse(props.get(`prankchest:trick|${k}`) ?? "{}");
    const half = (k) => {
        const b = blocks.get(k), mate = b.mate && blocks.get(b.mate), [d, x, y, z] = k.split("|");
        // its other half has gone, and nobody has said so. If a single chest that looks the same way stands beside it, the game may
        // have taken a double one apart, to pair it again later: then a second half remembers that it was one
        if (!mate && apart.has(k) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => { const o = blocks.get(key(d, [+x + dx, y, +z + dz])); return o?.type === CHEST && !o.mate && o.facing === b.facing; })) return saved(k).h ? { h: 1 } : {};
        return mate && mate.order < b.order ? { h: 1 } : {};
    };
    const messed = (k) => (blocks.get(k).half.swapped ? { m: 1 } : {});
    const should = [...[...truth].filter(([, k]) => k !== "worse").map(([k, kind]) => [k, JSON.stringify({ v: 1, k: kind, ...(kind === "shuffle" ? { ...half(k), ...messed(k) } : {}) })]), ...later];
    same("saved as the others", [...props].filter(([k]) => k.startsWith("prankchest:trick|")).map(([k, v]) => [k.slice(17), v]).sort(), should.sort());
    if (should.some(([, v]) => v.includes('"h":1'))) count("a second half that shuffles");
    if (should.some(([, v]) => v.includes('"m":1'))) count("one that has shuffled");
    whoReadsWhy();
    for (const id of owed) if (!(lastOpen.get(id)?.perhaps > system.currentTick)) wrong("opened a chest that had shuffled, has closed it, and never reads why", { is: [id, lastOpen.get(id)], should: "told" });
    untouched("at the end");
    // the scripts go on after an error and write it into the log of the server, where nobody would read it
    const errors = said.splice(0).filter((l) => /Error: |Error processing|No picture at/.test(l));
    if (errors.length) wrong("an error in the scripts", { is: errors.slice(0, 3), should: [] });
    for (const e of faces()) {
        const { x, y, z } = e.location, c = [Math.floor(x), y, Math.floor(z)];
        if (blocks.get(key(e.dimension.id, c))?.type !== CHEST) wrong("a picture where no chest is", { is: [e.location, e.properties], should: "none" });
        if (!I.settings.bite && /peek|bite|lick/.test(e.properties["prankchest:act"])) wrong("a face while biting is switched off", { is: [e.location, e.properties], should: "none" });
        count(`seen: ${e.properties["prankchest:act"]}${e.properties["prankchest:wide"] ? ", wide" : ""}`);
    }
    if (I.stats.peeks) count("an eye");
    count("compared");
}

await load();
const { picture } = await import(pathToFileURL(join(folder, "pictures.js")));
if (maybe(0.7)) steps(70); // else it is still checking when things begin to happen
for (let i = 0; i < Number(nArg); i++) {
    let r = rnd() * total, a;
    for (const [fn, w] of actions) if ((r -= w) < 0) { a = fn; break; }
    history.push(`${i} ${a.name}`);
    for (const id of ["worse", "bite", "shuffle"]) if (!main.__internals.settings[id] && maybe(0.1) && main.__internals.guard.role() === "working") flip(id, true);
    const p = pick(players);
    const between = a(p);
    if (between) { // the world is closed and opened again
        if (main.__internals.guard.role() !== "working") steps(70); // what happens in the first three seconds is saved after them
        M.closeWorld();
        between();
        untouched("when the world is closed");
        for (const m of [armed, owes, licked]) m.clear();
        nobodyHasAnythingOpen();
        await load();
        count("restart");
        if (maybe(0.5)) steps(70);
    }
    if (i % 25 === 24) compare();
}
compare();
console.info(JSON.stringify(happened));
