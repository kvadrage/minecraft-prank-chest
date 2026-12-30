// Whatever happens to the chests and to the chunks they stand in: a thing gets worse once for each time somebody has put it into one
// of our chests, and never if it lay there before that, or while an operator had them switched off. Six chests in a row over the border
// of two chunks, in random worlds: built, broken, removed by a command, filled; everybody goes far away and comes back; pistons and other
// chests beside them; P-Chests are switched off and on; the game takes a double chest apart and pairs it again (mojira MCPE-176891).
// 0.6.2 and before fail in nine worlds out of ten. A model, not the game.
import test from "node:test";
import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const skip = nodeModule.registerHooks ? false : "tests/model/hooks.mjs needs Node 22.15 or newer";
if (!skip) await import("../model/hooks.mjs");
const G = skip ? /** @type {any} */ (undefined) : await import("../model/server.mjs");
const SCRIPTS = join(process.env.E2E_SOURCE || fileURLToPath(new URL("../..", import.meta.url)), "src/behavior_pack/scripts");
const WORLDS = Number(process.env.WORLDS) || 60, ACTIONS = 120; // tests/e2e/all.mjs release plays 400
const OW = "minecraft:overworld", Z = 4, XS = [13, 14, 15, 16, 17, 18], DELAY = 100;
const WORSE = ["diamond", "gold_ingot", "iron_ingot", "copper_ingot", "brick"];

const key = (x) => `${OW}|${x}|64|${Z}`, chestAt = (x) => G.blocks.get(key(x)), standing = () => XS.filter(chestAt);
const cell = (x, y = 64, z = Z) => new G.Block(G.dimOf(OW), x, y, z);
/** @param {number} seed @returns {() => number} */
const dice = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

async function world(seed, happened) {
    const random = dice(seed * 7919), int = (n) => Math.floor(random() * n), one = (l) => l[int(l.length)], maybe = (p) => random() < p;
    const did = [], ours = new Set(), things = new Map(); // key of a chest → slot in its own half → { from, most, down }
    const player = new G.Player("Steve", OW, { x: 5000, y: 64, z: 5000 });
    const pranked = (x) => ours.has(key(x)) || ours.has(chestAt(x).mate);
    let PC, loads = 0, on = true;

    const go = (ticks) => {
        for (let n = 0; n < ticks; n++) {
            G.step();
            for (const [k, slots] of things) for (const [slot, t] of slots) {
                const it = G.blocks.get(k).half.slots[slot], down = (it ? WORSE.indexOf(it.typeId.slice(10)) : WORSE.length) - t.from;
                if (down > t.down) happened.worse++;
                t.down = Math.max(down, t.down);
                assert.ok(down <= t.most, `world ${seed}, tick ${G.system.currentTick}: ${WORSE[t.from]} in ${k}, slot ${slot}, is ${it?.typeId} now, ${down} steps down instead of ${t.most}\n${did.slice(-14).join("\n")}`);
            }
        }
    };
    const say = (what) => { did.push(`  ${G.system.currentTick} ${what}`); happened[what.split(":")[0]] = (happened[what.split(":")[0]] ?? 0) + 1; };
    const load = async () => {
        PC = (await import(`${pathToFileURL(join(SCRIPTS, "main.js")).href}?once=${seed}.${++loads}`)).__internals;
        G.system.beforeEvents.startup.fire({ customCommandRegistry: { registerEnum() {}, registerCommand() {} } });
        G.world.afterEvents.worldLoad.fire({});
        PC.settings.delay = DELAY;
        player.isValid = true;
        G.players.push(player);
        go(130); // it makes sure that it is alone; nobody has built anything by then
    };
    const close = () => {
        for (const p of G.players.splice(0)) p.isValid = false;
        G.closeWorld();
    };
    const putInto = (x, slot, from, n) => {
        chestAt(x).half.slots[slot] = new G.ItemStack(`minecraft:${WORSE[from]}`, n);
        things.get(key(x)).set(slot, { from, most: pranked(x) && on ? 1 : 0, down: 0 });
    };
    const takeOut = (x, slot) => { chestAt(x).half.slots[slot] = undefined; things.get(key(x)).delete(slot); };
    const goes = (x) => { things.delete(key(x)); ours.delete(key(x)); G.removeBlock(OW, x, 64, Z); };
    const switchTo = (now) => { // whatever lies in a chest by then, near or far away, stays as it is
        if (!PC.switchTo) return; // 0.6.3 and before (E2E_SOURCE): they can't be switched off there
        say(`P-Chests are switched: ${now ? "on" : "off"}`);
        PC.switchTo("worse", on = now);
        for (const slots of things.values()) for (const t of slots.values()) t.most = t.down;
    };
    const breaks = (block) => G.world.afterEvents.playerBreakBlock.fire({ dimension: G.dimOf(OW), block, player, brokenBlockPermutation: { type: { id: "minecraft:chest" } } });

    const ACTS = {
        async build() {
            const free = XS.filter((x) => !chestAt(x));
            if (!free.length) return;
            const x = one(free), isOurs = maybe(0.67), before = player.location;
            player.location = { x, y: 64, z: Z + 2 }; // so the scripts look at it every tick
            say(`builds: ${isOurs ? "one of ours" : "a normal one"} at ${x}`);
            G.putChest(OW, x, 64, Z);
            things.set(key(x), new Map());
            if (isOurs) ours.add(key(x));
            player.inv.setItem(0, new G.ItemStack(isOurs ? "prankchest:prank_chest" : "minecraft:chest", 5));
            G.world.beforeEvents.playerInteractWithBlock.fire({ player, block: cell(x, 63), blockFace: "Up", itemStack: player.inv.getItem(0), isFirstEvent: true, cancel: false });
            G.world.afterEvents.playerPlaceBlock.fire({ player, block: cell(x), dimension: G.dimOf(OW) });
            if (maybe(0.05)) return ACTS.restart(); // and the world is closed in that very moment
            go(1 + int(3));
            if (maybe(0.5)) player.location = before;
        },
        break() {
            if (!standing().length) return;
            const x = one(standing());
            say(`breaks: ${x}`);
            goes(x);
            breaks(cell(x));
            go(1 + int(3));
        },
        command() {
            if (!standing().length) return;
            const x = one(standing());
            say(`a command removes: ${x}`);
            goes(x);
            go(45); // nobody is told; the chest beside it notices after a second
        },
        put() {
            for (let n = 1 + int(3); n && standing().length; n--) {
                const x = one(standing()), slot = int(4), from = one([0, 0, 1]);
                if (chestAt(x).half.slots[slot]) continue;
                say(`puts: ${WORSE[from]} into ${x}, slot ${slot}`);
                putInto(x, slot, from, 1 + int(2));
            }
        },
        fill() { // everything full of the very same
            const from = one([0, 1]);
            say(`fills: everything with ${WORSE[from]}`);
            for (const x of standing()) for (let slot = 0; slot < 27; slot++) if (!chestAt(x).half.slots[slot]) putInto(x, slot, from, 1);
        },
        empty() { // now and then takes some of it out again
            say("takes: a few things out");
            for (const x of standing()) for (let slot = 0; slot < 27; slot++) if (maybe(0.3)) takeOut(x, slot);
            go(1 + int(40));
        },
        async far() {
            const chunks = [`${OW}|0|0`, `${OW}|1|0`];
            for (const again of [false, true]) {
                if (again && maybe(0.7)) return go(2);
                const together = maybe(0.5), [a, b] = maybe(0.5) ? chunks : [...chunks].reverse(), late = int(45);
                say(`comes back from far away: ${together ? "both chunks at once" : `${a} first, the other one ${late} ticks later`}`);
                G.goAway(chunks);
                go(41 + int(60));
                if (maybe(0.15)) { // meanwhile an operator somewhere else has them switched off and, mostly, on again
                    switchTo(!on);
                    if (!on && maybe(0.8)) switchTo(true);
                    happened.meanwhile++;
                    if (maybe(0.4)) await ACTS.restart(); // and nobody has seen the chests before the world is closed
                }
                G.comeBack([a]);
                if (!together) go(late);
                G.comeBack([b]);
                go(1 + int(4));
            }
        },
        stand() {
            player.location = maybe(0.5) ? { x: 16, y: 64, z: Z + 2 } : { x: 5000, y: 64, z: 5000 };
        },
        async game() {
            const [a, b] = [key(15), key(16)];
            if (chestAt(15)?.mate !== b) return;
            const ticks = 1 + int(120);
            say(`the game takes a double chest apart: for ${ticks} ticks`);
            chestAt(15).mate = chestAt(16).mate = undefined;
            go(ticks);
            chestAt(15).mate = b;
            chestAt(16).mate = a;
            if (maybe(0.3)) await ACTS.build();
            go(int(30));
        },
        beside() {
            if (!standing().length) return;
            const x = one(standing());
            if (maybe(0.5)) {
                say(`a piston moves a stone behind: ${x}`);
                G.world.afterEvents.pistonActivate.fire({ block: cell(x, 64, Z + 3), dimension: G.dimOf(OW), isExpanding: true, piston: { getAttachedBlocksLocations: () => [{ x, y: 64, z: Z + 1 }] } });
            } else {
                say(`a chest behind it is broken: ${x}`);
                breaks(cell(x, 64, Z + 1));
            }
            go(1);
        },
        switch() { switchTo(!on); },
        async restart() {
            say("the world is closed and opened again");
            close();
            await load();
            if (PC.switchTo) assert.equal(PC.settings.worse, on, "the switch is saved");
        },
        wait() { go(1 + int(80)); },
    };
    const lots = Object.entries({ build: 6, break: 2, command: 0.7, put: 7, fill: seed % 3 ? 0 : 3, empty: seed % 3 ? 0.5 : 5, far: 3, stand: 2, game: 1.5, beside: 2, switch: 0.7, restart: 0.5, wait: 6 }).flatMap(([what, n]) => Array(n * 10).fill(what));

    G.props.clear();
    G.blocks.clear();
    G.system.currentTick = 1000; // the same world for the same number, whatever was played before
    try {
        await load();
        for (let n = 0; n < ACTIONS; n++) { // in every third world most chests are full of the same
            if (!on && maybe(0.2)) switchTo(true);
            await ACTS[one(lots)]();
        }
        go(DELAY * 2 + 45);
        if (!on) switchTo(true);
        // and it still does what it is for
        const asked = standing().filter(pranked);
        for (const x of asked) takeOut(x, 10);
        go(45);
        for (const x of asked) putInto(x, 10, 0, 1);
        go(DELAY + 45);
        for (const x of asked) assert.equal(chestAt(x).half.slots[10]?.typeId, "minecraft:gold_ingot", `world ${seed}: what is put into ${x} in the end has its turn\n${did.slice(-14).join("\n")}`);
        happened.last += asked.length;
    } finally {
        close();
        G.goAway([]);
        G.unloaded.clear();
    }
}

test(`everything gets worse once at most, in ${WORLDS} random worlds`, { skip }, async (t) => {
    for (const f of ["log", "warn"]) t.mock.method(console, f, () => {});
    const happened = { worse: 0, last: 0, meanwhile: 0 };
    for (let seed = 1; seed <= WORLDS; seed++) await world(seed, happened);
    for (const k of ["worse", "last", "meanwhile", "builds", "breaks", "a command removes", "puts", "fills", "takes", "comes back from far away", "the game takes a double chest apart", "a piston moves a stone behind", "a chest behind it is broken", "P-Chests are switched"]) assert.ok(happened[k] >= WORLDS, `${k}: ${happened[k]} times`);
    t.diagnostic(JSON.stringify(happened));
});
