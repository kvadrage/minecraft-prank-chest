// Short scenes with the add-on's real scripts in the stand-in for the game (tests/model/): somebody joins, reads something,
// closes the world and comes back. For what takes a restart to see; a model, not the game.
import test from "node:test";
import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const skip = nodeModule.registerHooks ? false : "tests/model/hooks.mjs needs Node 22.15 or newer";
if (!skip) await import("../model/hooks.mjs");
const G = skip ? /** @type {any} */ (undefined) : await import("../model/server.mjs");
const SCRIPTS = join(process.env.E2E_SOURCE || fileURLToPath(new URL("../..", import.meta.url)), "src/behavior_pack/scripts"); // E2E_SOURCE: other scripts, e.g. a copy with a fault in it
const OW = "minecraft:overworld", BOOK = "prankchest:book";

let loads = 0;
const commands = new Map();
/** The world is opened. */
async function load(...players) {
    commands.clear();
    const { __internals } = await import(`${pathToFileURL(join(SCRIPTS, "main.js")).href}?scene=${++loads}`);
    G.system.beforeEvents.startup.fire({ customCommandRegistry: { registerEnum() {}, registerCommand: (c, run) => commands.set(c.name, run) } });
    G.world.afterEvents.worldLoad.fire({});
    for (const p of players) enter(p);
    return __internals;
}
/** …and the add-on has made sure that it is alone in it. */
async function open(...players) {
    const internals = await load(...players);
    seconds(6);
    return internals;
}
function close() {
    for (const p of G.players.splice(0)) p.isValid = false;
    G.closeWorld();
}
function seconds(n) { for (let i = 0; i < n * 20; i++) G.step(); }
function person(name, operator) {
    const p = new G.Player(name, OW, { x: 8.5, y: 64, z: 8.5 });
    p.playerPermissionLevel = operator ? G.PlayerPermissionLevel.Operator : G.PlayerPermissionLevel.Member;
    return p;
}
function enter(p) {
    p.isValid = true;
    G.players.push(p);
    G.world.afterEvents.playerSpawn.fire({ player: p, initialSpawn: true });
}
const type = (p, name, ...args) => commands.get(`prankchest:${name}`)({ sourceType: G.CustomCommandSource.Entity, sourceEntity: p }, ...args);
const console_ = (name, ...args) => commands.get(`prankchest:${name}`)({ sourceType: G.CustomCommandSource.Server }, ...args);
const fill = (p) => { for (let i = 0; i < p.inv.size; i++) p.inv.setItem(i, new G.ItemStack("minecraft:cobblestone", 64)); };
const books = (p) => Array.from({ length: p.inv.size }, (_, i) => p.inv.getItem(i)?.typeId).filter((id) => id === BOOK).length;
/** What has been said to somebody since the last call, as text keys. */
const read = (p) => {
    const lines = G.log.filter((l) => l.startsWith(`chat ${p.id} `)).map((l) => JSON.parse(l.slice(`chat ${p.id} `.length)).translate.replace("prankchest.", ""));
    G.log.splice(0, G.log.length, ...G.log.filter((l) => !l.startsWith(`chat ${p.id} `)));
    return lines;
};
/** The same, about the P-Book only (whoever is an operator also reads which version runs). */
const readBook = (p) => read(p).filter((k) => k.startsWith("book."));
/** A world of its own for each scene, without the add-on's lines in the console. */
const scene = (name, play) => test(name, { skip }, async (t) => {
    for (const f of ["log", "warn"]) t.mock.method(console, f, () => {});
    G.props.clear();
    G.blocks.clear();
    G.log.length = 0;
    try { await play(); } finally { close(); }
});

scene("a P-Book that didn't fit comes as soon as there is room, also when the world was closed in between", async () => {
    const host = person("Host", true), steve = person("Steve");
    await open(host, steve);
    read(host);
    fill(steve);
    type(host, "book", [steve]);
    seconds(5);
    assert.deepEqual([books(steve), read(steve), read(host)], [0, ["book.full"], ["book.pending_for"]]);
    close();
    await open(host, steve);
    assert.deepEqual([books(steve), read(steve)], [0, ["book.full"]], "still full: told again");
    steve.inv.setItem(7, undefined);
    seconds(5);
    assert.deepEqual([books(steve), read(steve)], [1, ["book.got"]]);
    close();
    await open(host, steve);
    steve.inv.setItem(8, undefined);
    seconds(5);
    assert.deepEqual([books(steve), read(steve)], [1, []], "one book, once");
});

// The first operator gets a P-Book without asking, once in a world. What if it doesn't fit?
for (const closed of ["the same evening", "the world closed, still no room", "the world closed, room before they come back"]) {
    for (const asks of closed.endsWith("back") ? [""] : ["", ", and they ask for one meanwhile", ", and they ask for one just before it comes"]) {
        scene(`the first operator's P-Book for a full inventory is one book: ${closed}${asks}`, async () => {
            const host = person("Host", true), room = (slot) => host.inv.setItem(slot, undefined);
            fill(host);
            await open(host);
            assert.deepEqual([books(host), readBook(host)], [0, ["book.full"]]);
            if (closed !== "the same evening") {
                close();
                if (closed.endsWith("back")) room(7);
                await open(host);
            }
            if (closed.endsWith("no room")) assert.deepEqual([books(host), readBook(host)], [0, ["book.full"]], "told again");
            if (asks.endsWith("meanwhile")) type(host, "book");
            seconds(1);
            if (!closed.endsWith("back")) room(7);
            if (asks.endsWith("comes")) type(host, "book");
            seconds(5);
            assert.deepEqual([books(host), readBook(host), G.props.get("prankchest:book_given")], [1, ["book.welcome"], true]);
            close();
            room(8);
            await open(host);
            assert.deepEqual([books(host), readBook(host)], [1, []], "none on the next evening");
        });
    }
}

for (const closed of [false, true]) {
    scene(`an operator who was promised the first P-Book gets one, though another operator was quicker${closed ? " after the world was closed" : ""}`, async () => {
        const host = person("Host", true), friend = person("Friend", true);
        fill(host);
        await open(host);
        assert.deepEqual([books(host), readBook(host)], [0, ["book.full"]]);
        if (closed) {
            close();
            await open(friend);
        } else enter(friend);
        seconds(5);
        assert.deepEqual([books(friend), readBook(friend)], [1, ["book.welcome"]]);
        if (closed) enter(host);
        host.inv.setItem(7, undefined);
        seconds(5);
        assert.deepEqual([books(host), readBook(host), books(friend)], [1, ["book.got"], 1]);
        close();
        host.inv.setItem(8, undefined);
        await open(host, friend);
        assert.deepEqual([books(host), books(friend)], [1, 1]);
    });
}

scene("a P-Book for somebody who is no operator leaves the first operator's where it is", async () => {
    const steve = person("Steve"), anna = person("Anna"), host = person("Host", true);
    fill(steve);
    fill(anna);
    await open(anna, steve);
    console_("book", [anna, steve]);
    seconds(5);
    steve.inv.setItem(7, undefined);
    seconds(5);
    assert.deepEqual([books(steve), readBook(steve), G.props.get("prankchest:book_given")], [1, ["book.full", "book.got"], undefined]);
    enter(host);
    seconds(5);
    assert.deepEqual([books(host), readBook(host), G.props.get("prankchest:book_given")], [1, ["book.welcome"], true]);
    assert.deepEqual([books(anna), readBook(anna)], [0, ["book.full"]], "still waiting");
    anna.inv.setItem(7, undefined);
    seconds(5);
    assert.deepEqual([books(anna), readBook(anna)], [1, ["book.got"]]);
});

scene("an operator hands P-Books out while the first operator's is due: a Member's is an ordinary one, another operator's is that one", async () => {
    const host = person("Host", true), steve = person("Steve"), friend = person("Friend");
    fill(host);
    await open(host, steve, friend);
    assert.deepEqual([books(host), readBook(host)], [0, ["book.full"]]);
    friend.playerPermissionLevel = G.PlayerPermissionLevel.Operator; // after joining: none has come by itself
    for (const [p, line, given] of [[steve, "book.got", undefined], [friend, "book.welcome", true]]) {
        type(host, "book", [p]);
        seconds(1);
        assert.deepEqual([books(p), readBook(p), readBook(host), G.props.get("prankchest:book_given")], [1, [line], ["book.given_to"], given]);
    }
});

// An operator gets one before the automatic one has come: it is that one, or they would get another the next time.
const promised = async (host) => {
    fill(host);
    await open(host);
    assert.deepEqual([books(host), readBook(host)], [0, ["book.full"]]);
};
const player = async (host, full) => {
    host.playerPermissionLevel = G.PlayerPermissionLevel.Member;
    if (full) fill(host);
    await open(host);
};
for (const [when, play] of Object.entries({
    "they ask, having become an operator after joining": async (host) => {
        await player(host);
        host.playerPermissionLevel = G.PlayerPermissionLevel.Operator;
        type(host, "book");
    },
    "one they were promised as a player, before they became an operator": async (host) => {
        await player(host, true);
        console_("book", [host]);
        seconds(5);
        assert.deepEqual([books(host), readBook(host)], [0, ["book.full"]]);
        host.playerPermissionLevel = G.PlayerPermissionLevel.Operator;
        host.inv.setItem(7, undefined);
    },
    "they ask in the second in which they come back": async (host) => {
        await promised(host);
        close();
        await open(person("Friend"));
        host.inv.setItem(7, undefined);
        enter(host);
        seconds(1);
        type(host, "book");
    },
    "they ask after a /reload": async (host) => {
        await promised(host);
        G.closeWorld(); // the scripts start anew, the players stay
        await open();
        host.inv.setItem(7, undefined);
        type(host, "book");
    },
})) {
    scene(`an operator who gets a P-Book before the automatic one has come gets one, not two: ${when}`, async () => {
        const host = person("Host", true);
        await play(host);
        seconds(5);
        assert.deepEqual([books(host), readBook(host), G.props.get("prankchest:book_given")], [1, ["book.welcome"], true]);
        close();
        host.inv.setItem(8, undefined);
        await open(host);
        assert.deepEqual([books(host), readBook(host)], [1, []], "none on the next evening");
    });
}

scene("a P-Book asked for while this version still looks for others writes nothing into the world", async () => {
    const host = person("Host", true);
    await load(host);
    seconds(0.5);
    type(host, "book");
    seconds(0.5);
    assert.deepEqual([books(host), readBook(host), [...G.props.keys()].filter((k) => /book/.test(k))], [1, ["book.got"], []]);
});

scene("the chest check counts every stack that won't change again, also those no rule touches", async () => {
    const PC = await open(person("Host", true));
    G.putChest(OW, 2, 64, 2);
    const chest = new G.Block(G.dimOf(OW), 2, 64, 2), box = chest.getComponent("minecraft:inventory").container;
    PC.registerChest(chest);
    ["diamond", "dirt", "bread", "grass_block", "red_shulker_box", "pig_spawn_egg"].forEach((id, i) => box.setItem(i, new G.ItemStack(`minecraft:${id}`, 1)));
    box.setItem(6, new G.ItemStack(BOOK, 1));
    const check = () => { const { waiting, settled } = PC.inspectInfo(chest); return { waiting, settled }; };
    assert.deepEqual(check(), { waiting: 0, settled: 4 }, "not looked at yet: the diamond, the dirt and the bread are about to wait");
    seconds(2);
    assert.deepEqual(check(), { waiting: 3, settled: 4 });
    seconds(55);
    assert.deepEqual([0, 1, 2].map((i) => box.getItem(i)?.typeId), ["minecraft:gold_ingot", "minecraft:grass_block", undefined]);
    assert.deepEqual(check(), { waiting: 0, settled: 6 }, "the gold, two of grass, the shulker box, the egg and the book");
    // a double chest: all of it, whichever half is asked
    for (const x of [6, 7]) G.putChest(OW, x, 64, 2);
    const half = (x) => new G.Block(G.dimOf(OW), x, 64, 2), wide = half(6).getComponent("minecraft:inventory").container;
    assert.equal(wide.size, 54);
    PC.registerChest(half(7));
    for (const slot of [3, 40]) wide.setItem(slot, new G.ItemStack("minecraft:grass_block", 1));
    wide.setItem(41, new G.ItemStack("minecraft:diamond", 1));
    seconds(2);
    for (const x of [6, 7]) { const { waiting, settled } = PC.inspectInfo(half(x)); assert.deepEqual({ waiting, settled }, { waiting: 1, settled: 2 }); }
});

/** Chests side by side from x on, two and two: [x, …] → their blocks. */
const row = (from, to, z, facing = "north") => {
    const cell = (x) => new G.Block(G.dimOf(OW), x, 64, z);
    for (let x = from; x <= to; x++) G.putChest(OW, x, 64, z, facing);
    return cell;
};
const boxOf = (block) => block.getComponent("minecraft:inventory").container;
const taps = (player, block, sneaks = false) => {
    player.isSneaking = sneaks;
    const ev = { player, block, isFirstEvent: true, cancel: false };
    G.world.beforeEvents.playerInteractWithBlock.fire(ev);
    return !ev.cancel;
};
const shutsAt = (player, block) => G.world.afterEvents.blockContainerClosed.fire({ closeSource: { entity: player }, block });
/** They look so many degrees to the side (to +x if positive) of the middle of this block. */
const looksPast = (p, block, degrees = 0) => {
    const h = p.getHeadLocation(), l = block.location, [x, y, z] = [l.x + 0.5 - h.x, l.y + 0.5 - h.y, l.z + 0.5 - h.z], n = Math.hypot(x, y, z), a = (degrees * Math.PI) / 180;
    p.view = { x: (x * Math.cos(a) + z * Math.sin(a)) / n, y: y / n, z: (z * Math.cos(a) - x * Math.sin(a)) / n };
};
const picture = () => [...G.entities].find((e) => e.typeId === "prankchest:face")?.properties["prankchest:act"];

scene("the other half of a double chest is found in any row, whichever way it looks and was built", async () => {
    const { otherHalf, halves } = await import(pathToFileURL(join(SCRIPTS, "blocks.js")).href);
    for (const facing of ["north", "south", "east", "west"]) for (const filled of [false, true]) {
        G.blocks.clear();
        const at = (n) => (facing === "east" || facing === "west" ? [4, 64, n] : [n, 64, 4]), cell = (n) => new G.Block(G.dimOf(OW), ...at(n));
        for (const n of [1, 0, 2, 3, 5, 4, 7, 6]) G.putChest(OW, ...at(n), facing);
        if (filled) for (const n of [0, 2, 4, 6]) for (let s = 0; s < 54; s++) boxOf(cell(n)).setItem(s, new G.ItemStack("minecraft:cobblestone", 64)); // all alike
        for (let n = 0; n < 8; n++) assert.deepEqual([otherHalf(cell(n))?.key, halves(cell(n)).length], [cell(n ^ 1).key, 2], `${facing} ${n}`);
    }
});

scene("the other half is never mistaken, whatever has been done to the row", async () => {
    const { otherHalf } = await import(pathToFileURL(join(SCRIPTS, "blocks.js")).href);
    let seed = 7;
    const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
    const count = { found: 0, unknown: 0, single: 0, alike: 0 };
    for (let world = 0; world < 400; world++) {
        G.blocks.clear();
        G.unloaded.clear();
        const cell = (x) => new G.Block(G.dimOf(OW), x, 64, 4), length = 4 + rnd(40);
        const plain = rnd(3) === 0, turned = rnd(2) === 0; // nothing in any of them; commands or another add-on turn some where they stand
        for (let turn = 0; turn < 60; turn++) {
            const x = rnd(length), what = rnd(10);
            if (what < 6) { if (cell(x).isAir) G.putChest(OW, x, 64, 4, rnd(12) ? "north" : "west"); }
            else if (what < 8) G.removeBlock(OW, x, 64, 4);
            else if (what < 9) G.moveChests(OW, [[x, 64, 4]], [0, 1, 0]); // a piston
            else if (cell(x).data && turned) cell(x).data.facing = rnd(3) ? "north" : "south";
            if (cell(x).data && !plain) for (let n = rnd(4); n > 0; n--) boxOf(cell(x)).setItem(rnd(27), new G.ItemStack(rnd(2) ? "minecraft:stick" : "minecraft:dirt", 1 + rnd(3)));
        }
        if (rnd(3) === 0) G.unloaded.add(`${OW}|${rnd(3)}|0`);
        for (let x = 0; x < length; x++) {
            const block = cell(x), data = block.data;
            if (!data || G.unloaded.has(`${OW}|${x >> 4}|0`)) continue;
            const mate = data.mate && new G.Block(G.dimOf(OW), ...data.mate.split("|").slice(1).map(Number)), found = otherHalf(block);
            if (!mate) assert.equal(found, undefined, `world ${world}, ${x}: a single chest`);
            else if (found) {
                // harmless, and only where chests have been turned: two that hold the same now. The first thing to change in one ends it
                const alike = () => { const a = boxOf(block), b = boxOf(found); return Array.from({ length: 54 }, (_, s) => s).every((s) => a.getItem(s)?.typeId === b.getItem(s)?.typeId); };
                if (found.key !== mate.key) count.alike++;
                assert.ok(found.key === mate.key || (turned && alike()), `world ${world}, ${x}: ${found.key} instead of ${mate.key}`);
            } else assert.equal(found, null);
            count[mate ? (found ? "found" : "unknown") : "single"]++;
        }
    }
    G.unloaded.clear();
    assert.ok(count.found > 2000 && count.single > 500 && count.unknown > 50 && count.unknown < count.found / 4 && count.alike < count.found / 20, JSON.stringify(count));
});

scene("a P-Chest in a row of chests that are all alike goes on, whoever its other half is", async () => {
    const PC = await open(), cell = row(14, 33, 4);
    PC.registerChest(cell(21));
    PC.settings.delay = 20;
    for (let x = 14; x <= 33; x += 2) boxOf(cell(x)).setItem(0, new G.ItemStack("minecraft:diamond", 1));
    try {
        for (const far of ["|0|0", "|2|0"]) G.unloaded.add(OW + far); // both ends of the row
        for (const x of [21, 25]) assert.equal(PC.inspectInfo(cell(x)).unsure, false, `${x}: the other half is a normal chest, whichever it is`);
        seconds(5);
        assert.deepEqual([18, 20, 22].map((x) => boxOf(cell(x)).getItem(0).typeId), ["minecraft:diamond", "minecraft:gold_ingot", "minecraft:diamond"]);
    } finally { G.unloaded.clear(); }
});

scene("two P-Chests side by side in such a row wait until it is clear whose slots are whose", async () => {
    const PC = await open(), cell = row(14, 33, 4), lies = () => [18, 20, 22, 24].map((x) => boxOf(cell(x)).getItem(0).typeId.replace("minecraft:", ""));
    for (const x of [21, 22]) PC.registerChest(cell(x));
    PC.settings.delay = 20;
    for (let x = 14; x <= 33; x += 2) boxOf(cell(x)).setItem(0, new G.ItemStack("minecraft:diamond", 1));
    try {
        for (const far of ["|0|0", "|2|0"]) G.unloaded.add(OW + far);
        seconds(5);
        assert.deepEqual([lies(), PC.inspectInfo(cell(21)).unsure], [["diamond", "diamond", "diamond", "diamond"], true]);
        G.unloaded.delete(OW + "|0|0");
        seconds(5);
        assert.deepEqual([lies(), PC.inspectInfo(cell(21)).unsure], [["diamond", "gold_ingot", "gold_ingot", "diamond"], false], "each its own, and each once");
    } finally { G.unloaded.clear(); }
});

scene("a chest turned where it stands keeps its other half, and the neighbours keep their things", async () => {
    // By a command or another add-on: the game leaves the two of them together. 8|9 and 10|11 are double chests, 8 looks to the west now.
    const PC = await open(), cell = row(8, 11, 4);
    cell(8).data.facing = "west";
    PC.settings.delay = 100;
    boxOf(cell(10)).setItem(3, new G.ItemStack("minecraft:iron_ingot", 5));
    for (const x of [9, 10]) PC.registerChest(cell(x)); // two P-Chests side by side; what lay in there is safe
    seconds(2);
    boxOf(cell(9)).setItem(0, new G.ItemStack("minecraft:diamond", 1));
    seconds(2);
    boxOf(cell(10)).setItem(30, new G.ItemStack("minecraft:diamond", 1));
    seconds(20);
    assert.deepEqual([3, 30].map((s) => boxOf(cell(11)).getItem(s)?.typeId), ["minecraft:iron_ingot", "minecraft:gold_ingot"], "the double chest beside it goes on as ever");
    assert.equal(boxOf(cell(10)).getItem(0), undefined);
    assert.equal(boxOf(cell(8)).getItem(0).typeId, "minecraft:diamond", "nobody can tell what belongs to 9: it is left alone");
    cell(8).data.facing = "north"; // turned back
    seconds(20);
    assert.deepEqual([boxOf(cell(8)).getItem(0).typeId, boxOf(cell(11)).getItem(3).typeId, boxOf(cell(11)).getItem(30).typeId], ["minecraft:gold_ingot", "minecraft:iron_ingot", "minecraft:gold_ingot"]);
});

scene("two P-Chests that are one double chest never both run its clock, also when they have been turned", async () => {
    // Each on its own would take what the other has changed for something new, and a diamond would go down the whole ladder.
    for (const [facing, to] of [["north", "west"], ["east", "south"]]) for (const turned of [[8], [9], [8, 9]]) {
        const PC = await open(), at = (n) => (facing === "north" ? [n, 64, 4] : [4, 64, n]), cell = (n) => new G.Block(G.dimOf(OW), ...at(n)), what = `${facing}, turned: ${turned}`;
        for (const n of [8, 9]) G.putChest(OW, ...at(n), facing);
        PC.settings.delay = 40;
        for (const n of [8, 9]) PC.registerChest(cell(n));
        boxOf(cell(8)).setItem(0, new G.ItemStack("minecraft:diamond", 1));
        for (const n of turned) cell(n).data.facing = to;
        seconds(30);
        assert.equal(boxOf(cell(8)).getItem(0).typeId, "minecraft:diamond", what);
        for (const n of turned) cell(n).data.facing = facing;
        seconds(30);
        assert.equal(boxOf(cell(8)).getItem(0).typeId, "minecraft:gold_ingot", `${what} and back`);
        G.closeWorld();
        G.blocks.clear();
        G.props.clear();
    }
});

scene("a P-Chest whose other half is taken away and at once replaced on the other side goes on with that one", async () => {
    // Somebody stands there, so both are looked at every tick, and the last answer to "which one is my other half" is an old one.
    for (let wait = 28; wait <= 40; wait++) {
        const p = person("Mover"), PC = await open(p), cell = row(8, 9, 4);
        p.location = { x: 8.5, y: 64, z: 6 };
        PC.settings.delay = 40;
        for (const x of [8, 9]) PC.registerChest(cell(x));
        seconds(2);
        boxOf(cell(8)).setItem(0, new G.ItemStack("minecraft:diamond", 1));
        for (let n = 0; n < wait; n++) G.step();
        G.removeBlock(OW, 9, 64, 4); // a command
        G.putChest(OW, 7, 64, 4);
        PC.registerChest(cell(7));
        seconds(20);
        assert.equal(boxOf(cell(8)).getItem(0).typeId, "minecraft:gold_ingot", `${wait} ticks after the diamond`);
        close();
        G.blocks.clear();
        G.props.clear();
    }
});

/** Somebody places a normal chest here. (G.putChest alone: a command does.) */
const build = (x, y, z) => {
    G.putChest(OW, x, y, z);
    G.world.afterEvents.playerPlaceBlock.fire({ block: new G.Block(G.dimOf(OW), x, y, z), dimension: G.dimOf(OW) });
};
/** "x:slot thing" for everything in these chests; a double chest is asked once, at its first half. */
const lying = (cells) => cells.flatMap((c) => Array.from({ length: boxOf(c).size }, (_, s) => boxOf(c).getItem(s)).flatMap((it, s) => (it ? [`${c.location.x}|${c.location.z}:${s} ${it.typeId.slice(10)}`] : [])));
const put = (box, slot, id, n = 1) => box.setItem(slot, new G.ItemStack(`minecraft:${id}`, n));

for (const back of ["at once", "the first half first", "the second half first"]) {
    scene(`whoever comes back from far away finds every double chest as they left it: ${back}`, async () => {
        // In the tick in which its chunk has come from the disk a double chest reads as two single ones. Every chest has its own turn
        // once in 20 ticks, so 20 journeys, each a tick longer: in one of them it is looked at in just that tick.
        const PC = await open(), firsts = [];
        PC.settings.delay = 20;
        for (const x of [6, 15]) { // in the middle of a chunk, and across its border
            const pair = (z, ...ours) => {
                const cells = [x, x + 1].map((n) => new G.Block(G.dimOf(OW), n, 64, z));
                build(x, 64, z);
                if (ours.includes(0)) PC.place(cells[0], "worse");
                if (!ours.includes(0)) put(boxOf(cells[0]), 5, "iron_ingot"); // lay there before: safe for good
                build(x + 1, 64, z);
                if (ours.includes(1)) PC.place(cells[1], "worse");
                for (const slot of [3, 30]) put(boxOf(cells[0]), slot, "diamond"); // these have their turn, once
                firsts.push(cells[0]);
            };
            pair(1, 0);
            pair(3, 1);
            pair(5, 0, 1);
            for (const z of [7, 9]) for (const n of [x, x + 1]) G.putChest(OW, n, 64, z);
            PC.place(new G.Block(G.dimOf(OW), x + 1, 64, 7), "shuffle"); // the second half
        }
        seconds(5);
        const before = lying(firsts), chunks = back === "the second half first" ? [`${OW}|1|0`, `${OW}|0|0`] : [`${OW}|0|0`, `${OW}|1|0`];
        assert.deepEqual([...new Set(before.map((l) => l.split(" ")[1]))].sort(), ["gold_ingot", "iron_ingot"]);
        for (let journey = 0; journey < 20; journey++) {
            G.goAway(chunks);
            for (let n = 0; n < 40 + journey; n++) G.step();
            if (back === "at once") G.comeBack(chunks);
            else for (const c of chunks) { G.comeBack([c]); seconds(1.5); }
            seconds(3);
            assert.deepEqual(lying(firsts), before, `journey ${journey}: nothing has its turn twice, and what was safe still is`);
        }
        for (const x of [7, 16]) assert.equal(PC.tricks.all.get(`${OW}|${x}|64|7`).half, 1, "the P-Shuffler still knows which slots are its own");
        for (const c of firsts) put(boxOf(c), 40, "diamond");
        seconds(4);
        assert.deepEqual(lying(firsts).filter((l) => l.includes(":40 ")).map((l) => l.split(" ")[1]), firsts.map(() => "gold_ingot"), "and they go on");
    });
}

scene("the other half goes and nobody has seen it: a P-Chest and a P-Shuffler believe it after a second", async () => {
    // By a command. What lay in the slots of the other half is gone with it; what lies in its own moves up when it was the second.
    for (const gone of [8, 9]) for (let phase = 0; phase < 20; phase += 3) {
        const p = person("Owner"), PC = await open(), cell = row(8, 9, 4), stays = gone ^ 1, slot = stays === 9 ? 27 : 0;
        PC.settings.delay = 40;
        PC.place(cell(stays), "worse"); // placed on a double chest: the second half for the scripts, so only the second one is asked about its things
        if (stays === 8) PC.registry.get(`${OW}|8|64|4`).half = 0;
        put(boxOf(cell(8)), slot + 3, "diamond");
        seconds(6);
        assert.equal(boxOf(cell(8)).getItem(slot + 3).typeId, "minecraft:gold_ingot");
        for (let n = 0; n < phase; n++) G.step();
        G.removeBlock(OW, gone, 64, 4);
        seconds(3);
        put(boxOf(cell(stays)), 20, "diamond");
        seconds(6);
        assert.deepEqual([3, 20].map((s) => boxOf(cell(stays)).getItem(s)?.typeId), ["minecraft:gold_ingot", "minecraft:gold_ingot"], `${gone} is gone, ${phase}`);

        const far = row(20, 21, 4);
        PC.place(far(21), "shuffle");
        G.removeBlock(OW, 20, 64, 4);
        seconds(3);
        assert.equal(PC.tricks.all.get(`${OW}|21|64|4`).half, 0, "its slots are the upper ones now");
        close();
        G.blocks.clear();
        G.props.clear();
        p.isValid = false;
    }
});

scene("whoever comes back and is gone again at once, twice: nobody takes two such looks for a second", async () => {
    const PC = await open(), cell = row(8, 9, 4), chunks = [`${OW}|0|0`];
    PC.settings.delay = 20;
    put(boxOf(cell(8)), 5, "iron_ingot");
    PC.place(cell(9), "worse");
    put(boxOf(cell(8)), 30, "diamond");
    seconds(5);
    const before = lying([cell(8)]);
    for (let phase = 0; phase < 20; phase++) {
        // a chest right behind it is broken, and they are gone in the same moment: that wasn't its other half
        G.putChest(OW, 9, 64, 5);
        seconds(1);
        G.removeBlock(OW, 9, 64, 5);
        G.world.afterEvents.playerBreakBlock.fire({ dimension: G.dimOf(OW), block: cell(9).dimension.getBlock({ x: 9, y: 64, z: 5 }), player: undefined, brokenBlockPermutation: { type: { id: "minecraft:chest" } } });
        G.goAway(chunks);
        for (let n = 0; n < 38; n++) G.step(); // 161 ticks each time, so its turn comes a tick later in every round
        for (let look = 0; look < 2; look++) { // 40 ticks from one to the next: in one of these rounds its turn is in just the odd tick, both times
            G.comeBack(chunks);
            for (let n = 0; n < 3; n++) G.step();
            if (look) continue;
            G.goAway(chunks);
            for (let n = 0; n < 37; n++) G.step();
        }
        seconds(3);
        assert.deepEqual([lying([cell(8)]), PC.registry.get(`${OW}|9|64|4`).half], [before, 1], `phase ${phase}`);
    }
});

scene("the chunk of the other half goes for a moment, twice: two such looks are no second either", async () => {
    const PC = await open(), at = (x, z) => new G.Block(G.dimOf(OW), x, 64, z);
    for (const z of [2, 5]) for (const x of [15, 16]) build(x, 64, z);
    PC.place(at(16, 2), "worse");
    PC.place(at(16, 5), "shuffle");
    seconds(2);
    for (let round = 0; round < 20; round++) { // a tick later each time, so in one of them its turn is just when it reads as a single one, both times
        for (let time = 0; time < 2; time++) {
            for (let n = 0; n < 44; n++) G.step();
            G.goAway([`${OW}|0|0`]);
            for (let n = 0; n < 15; n++) G.step();
            G.comeBack([`${OW}|0|0`]);
            G.step();
        }
        G.step();
        assert.deepEqual([PC.registry.get(`${OW}|16|64|2`).half, PC.tricks.all.get(`${OW}|16|64|5`).half], [1, 1], `round ${round}`);
    }
});

scene("the game takes a double chest apart and pairs it again later: what was safe stays safe, and each knows its own slots", async () => {
    // The game does that now and then over the border of a chunk (mojira MCPE-176891). All things stay where they are.
    const at = (x, z) => new G.Block(G.dimOf(OW), x, 64, z), data = (x, z) => G.blocks.get(`${OW}|${x}|64|${z}`);
    const apart = (z) => { for (const x of [15, 16]) data(x, z).mate = undefined; };
    const again = (z) => { for (const x of [15, 16]) data(x, z).mate = `${OW}|${31 - x}|64|${z}`; };
    for (const closed of [false, true]) for (const phase of [0, 7, 13]) {
        let PC = await open();
        PC.settings.delay = 60;
        const ROWS = { 1: [1], 3: [1], 5: [0, 1], 7: [0] }; // which half is a P-Chest: the second, the same with nothing in it, both, the first
        for (const [z, ours] of Object.entries(ROWS)) for (const half of [0, 1]) {
            const x = 15 + half;
            build(x, 64, +z);
            if (ours.includes(half)) PC.place(at(x, +z), "worse");
            else if (half === 0) { put(boxOf(at(x, +z)), 0, "diamond", 3); put(boxOf(at(x, +z)), 1, "emerald", 9); }
        }
        for (const x of [15, 16]) G.putChest(OW, x, 64, 9);
        PC.place(at(16, 9), "shuffle");
        for (const z of [1, 5, 7]) put(boxOf(at(15, z)), 30, "diamond", 2);
        for (const z of [5, 7]) put(boxOf(at(15, z)), 3, "iron_ingot", 2);
        seconds(8);
        const box = (z) => lying([at(15, z)]).map((l) => l.split(":")[1]), was = Object.fromEntries(Object.keys(ROWS).map((z) => [z, box(+z)]));
        assert.deepEqual(was, { 1: ["0 diamond", "1 emerald", "30 gold_ingot"], 3: ["0 diamond", "1 emerald"], 5: ["3 copper_ingot", "30 gold_ingot"], 7: ["3 copper_ingot", "30 gold_ingot"] });
        for (let n = 0; n < phase; n++) G.step();
        for (let time = 0; time < 3; time++) {
            for (const z of [1, 3, 5, 7, 9]) apart(z);
            seconds(4);
            assert.equal(boxOf(at(16, 1)).size, 27);
            if (closed) { close(); PC = await open(); PC.settings.delay = 60; }
            for (const z of [1, 3, 5, 7, 9]) again(z);
            seconds(6);
            for (const z of Object.keys(ROWS)) assert.deepEqual(box(+z), was[z], `z ${z}, ${closed ? "the world was closed" : "the same evening"}, time ${time}`);
            assert.equal(PC.tricks.all.get(`${OW}|16|64|9`).half, 1, "the P-Shuffler keeps to its own half");
        }
        for (const z of Object.keys(ROWS)) put(boxOf(at(15, +z)), 50, "diamond");
        seconds(8);
        for (const z of Object.keys(ROWS)) assert.ok(box(+z).includes("50 gold_ingot"), `z ${z}: what is put in now has its turn`);
        close();
        G.blocks.clear();
        G.props.clear();
    }
});

scene("whatever is put into a double chest in the very moment it is built has its turn, whoever of the two is a P-Chest", async () => {
    for (const [first, second] of [["worse", undefined], [undefined, "worse"], ["worse", "worse"], ["worse", "shuffle"]]) for (const left of [true, false]) {
        const PC = await open(), cell = (x) => new G.Block(G.dimOf(OW), x, 64, 4), order = left ? [8, 9] : [9, 8];
        PC.settings.delay = 40;
        for (const [i, kind] of [first, second].entries()) {
            build(order[i], 64, 4);
            if (kind) PC.place(cell(order[i]), kind);
        }
        for (const slot of [3, 30]) put(boxOf(cell(8)), slot, "diamond");
        seconds(6);
        assert.deepEqual(lying([cell(8)]).map((l) => l.split(":")[1]), ["3 gold_ingot", "30 gold_ingot"], `${first} on the ${left ? "left" : "right"}, then ${second}`);
        close();
        G.blocks.clear();
        G.props.clear();
    }
});

scene("a chest full of things that a command puts beside a P-Chest: they are safe, and the P-Chest goes on", async () => {
    for (let phase = 0; phase < 20; phase += 3) {
        const PC = await open(), cell = row(8, 8, 4);
        PC.settings.delay = 60;
        PC.place(cell(8), "worse");
        put(boxOf(cell(8)), 3, "diamond");
        seconds(6);
        put(boxOf(cell(8)), 4, "iron_ingot");
        seconds(1);
        for (let n = 0; n < phase; n++) G.step();
        G.putChest(OW, 9, 64, 4);
        put(boxOf(cell(9)), 30, "diamond", 5);
        seconds(6);
        put(boxOf(cell(9)), 40, "diamond");
        seconds(6);
        assert.deepEqual(lying([cell(8)]).map((l) => l.split(":")[1]), ["3 gold_ingot", "4 copper_ingot", "30 diamond", "40 gold_ingot"], `phase ${phase}`);
        close();
        G.blocks.clear();
        G.props.clear();
    }
});

scene("a half goes and at once another chest stands there: ours knows that its own slots are the first ones now", async () => {
    // Nobody can see that from the outside: it reads as a double chest again before its next turn. The mistake would only show once
    // the new one goes too: then what has had its turn would count as put in again.
    const at = (x, y = 64, z = 4) => new G.Block(G.dimOf(OW), x, y, z);
    const push = (x, facing, [px, py, pz], v) => {
        G.setBlock(OW, px, py, pz, "minecraft:piston", { facing_direction: facing });
        G.moveChests(OW, [[x, 64, 4]], v);
        G.world.afterEvents.pistonActivate.fire({ dimension: G.dimOf(OW), isExpanding: true, block: at(px, py, pz), piston: { getAttachedBlocksLocations: () => [{ x, y: 64, z: 4 }] } });
    };
    const north = (x) => push(x, 3, [x, 64, 5], [0, 0, -1]), up = (x) => push(x, 1, [x, 63, 4], [0, 1, 0]);
    const gone = (x, event) => { G.removeBlock(OW, x, 64, 4); event({ dimension: G.dimOf(OW), block: at(x) }); }, chest = { type: { id: "minecraft:chest" } };
    /** what happens to the pair x|x+1 (ours is x+1, the second half), are both of them ours, where ours stands afterwards */
    const ways = [
        ["a normal half is pushed away", false, [64, 4], north],
        ["the other one of ours is pushed away", true, [64, 4], north],
        ["ours is pushed away itself", false, [64, 3], (x) => north(x + 1)],
        ["ours is pushed up", false, [65, 4], (x) => up(x + 1)],
        ["the other half is broken", false, [64, 4], (x) => gone(x, (ev) => G.world.afterEvents.playerBreakBlock.fire({ ...ev, player: G.players[0], brokenBlockPermutation: chest }))],
        ["the other half is blown up", true, [64, 4], (x) => gone(x, (ev) => G.world.afterEvents.blockExplode.fire({ ...ev, explodedBlockPermutation: chest }))],
    ];
    for (const [what, both, [y, z], happens] of ways) for (let phase = 0; phase < 20; phase += 3) {
        const PC = await open(person("Builder")), ours = at(9, y, z), things = () => boxOf(ours).getItem(3)?.typeId;
        PC.settings.delay = 40;
        for (const [x, kind] of [[8, "worse"], [20, "shuffle"]]) { row(x, x + 1, 4); if (both) PC.place(at(x), kind); PC.place(at(x + 1), kind); }
        put(boxOf(at(8)), 30, "diamond");
        seconds(6);
        assert.equal(boxOf(at(8)).getItem(30).typeId, "minecraft:gold_ingot");
        for (let n = 0; n < phase; n++) G.step();
        for (const x of [8, 20]) happens(x);
        for (let n = 0; n < 2; n++) G.step();
        for (const x of [8, 20]) build(x, y, z);
        assert.deepEqual([things(), boxOf(ours).size], ["minecraft:gold_ingot", 54]);
        seconds(4);
        assert.deepEqual([PC.registry.get(`${OW}|9|${y}|${z}`).half, PC.tricks.all.get(`${OW}|21|${y}|${z}`).half], [0, 0], `${what}, ${phase}`);
        G.removeBlock(OW, 8, y, z);
        seconds(6);
        assert.equal(things(), "minecraft:gold_ingot", `${what}, ${phase}: once`);
        close();
        G.blocks.clear();
        G.props.clear();
    }
});

scene("a P-Chest that joins another chest while nobody can tell the pair leaves everything there as it is", async () => {
    // A long row of the same, both ends out of sight. Whichever of the two was there first, and also if the world is closed meanwhile.
    for (const there of [20, 21]) for (const closed of [false, true]) for (const kind of ["worse", undefined]) {
        let PC = await open();
        const cell = (x) => new G.Block(G.dimOf(OW), x, 64, 4), joins = there ^ 1, far = [`${OW}|0|0`, `${OW}|2|0`], things = () => [18, 20, 22].map((x) => boxOf(cell(x)).getItem(0)?.typeId.slice(10));
        PC.settings.delay = 200;
        PC.saveSettings();
        for (const x of [14, 15, 16, 17, 18, 19, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33].sort((a, b) => (a > 21 && b > 21 ? b - a : a - b))) G.putChest(OW, x, 64, 4); // 22 with 23
        G.putChest(OW, there, 64, 4);
        if (kind) PC.place(cell(there), kind);
        for (let x = 14; x <= 33; x += 2) put(boxOf(cell(x === 20 ? there : x)), 0, "diamond");
        seconds(3);
        for (const c of far) G.unloaded.add(c);
        try {
            G.putChest(OW, joins, 64, 4);
            PC.place(cell(joins), "worse");
            assert.equal(PC.inspectInfo(cell(joins)).unsure, !!kind);
            if (closed) { G.step(); close(); PC = await open(); }
            seconds(15);
            assert.deepEqual(things(), ["diamond", "diamond", "diamond"], "it waits, or it is safe");
        } finally { G.unloaded.clear(); }
        const right = ["diamond", kind ? "gold_ingot" : "diamond", "diamond"], what = kind ? `${there} was there first: its time was up` : `it lay in ${there}, a normal chest`;
        seconds(2);
        assert.deepEqual(things(), right, what);
        seconds(15);
        assert.deepEqual(things(), right, `${what}, for good`);
        close();
        G.blocks.clear();
        G.props.clear();
    }
});

scene("a world of a version that went on with one half: the newer state wins", async () => {
    // 0.5.2 did when the other half's chunk wasn't loaded.
    for (const newer of [15, 16]) {
        let PC = await open();
        const cell = row(15, 16, 4), box = () => boxOf(cell(15)), old = `prankchest:chest|${OW}|${31 - newer}|64|4`;
        PC.settings.delay = 100;
        PC.saveSettings();
        for (const x of [15, 16]) PC.registerChest(cell(x));
        put(box(), 3, "diamond", 5);
        seconds(2);
        const before = G.props.get(old);
        seconds(8);
        assert.equal(box().getItem(3).typeId, "minecraft:gold_ingot");
        close();
        G.props.set(old, before);
        PC = await open();
        seconds(20);
        assert.equal(box().getItem(3).typeId, "minecraft:gold_ingot", `${newer} knows more`);
        close();
        G.blocks.clear();
        G.props.clear();
    }
});

scene("a double chest whose other half isn't loaded stands still, and then everything gets worse once", async () => {
    const PC = await open();
    PC.settings.delay = 100;
    for (const [away, here] of [["0", 16], ["1", 15]]) for (const both of [true, false]) {
        const cell = row(15, 16, 4), other = here ^ 31, things = () => [3, 30].map((s) => boxOf(cell(here)).getItem(s)?.typeId.slice(10));
        for (const x of [15, 16]) if (both || x === here) PC.registerChest(cell(x));
        for (const s of [3, 30]) put(boxOf(cell(here)), s, "diamond", 5);
        seconds(2);
        G.unloaded.add(`${OW}|${away}|0`);
        try {
            seconds(20);
            assert.equal(PC.inspectInfo(cell(here)).unsure, both, `${other} isn't there`);
            assert.deepEqual(things(), both ? ["diamond", "diamond"] : ["gold_ingot", "gold_ingot"], "it waits for one of ours; a normal half has no say");
        } finally { G.unloaded.clear(); }
        seconds(2);
        assert.deepEqual(things(), ["gold_ingot", "gold_ingot"], "late is late: at once");
        seconds(20);
        assert.deepEqual(things(), ["gold_ingot", "gold_ingot"], "and once");
        G.blocks.clear();
        seconds(3);
    }
});

scene("a wall of double P-Chests whose ends aren't loaded for a while: nothing gets worse twice, also when the world is closed then", async () => {
    let PC = await open();
    PC.settings.delay = 100;
    PC.saveSettings();
    const cell = row(15, 32, 4), all = () => Array.from({ length: 9 }, (_, i) => lying([cell(15 + 2 * i)]).join());
    for (let x = 15; x <= 32; x++) PC.registerChest(cell(x));
    for (let i = 0; i < 9; i++) put(boxOf(cell(15 + 2 * i)), i, ["diamond", "iron_ingot", "emerald"][i % 3], 8);
    seconds(12);
    const before = all();
    for (const closed of [false, true]) {
        for (const c of ["0", "2"]) G.unloaded.add(`${OW}|${c}|0`);
        try {
            seconds(10);
            if (closed) close();
        } finally { G.unloaded.clear(); }
        if (closed) PC = await open();
        seconds(20);
        assert.deepEqual(all(), before);
    }
});

scene("no end of the row in sight, but only one neighbour has the same in it", async () => {
    const PC = await open(), cell = row(14, 33, 4);
    PC.registerChest(cell(21));
    PC.settings.delay = 40;
    for (const c of [`${OW}|0|0`, `${OW}|2|0`]) G.unloaded.add(c);
    try {
        put(boxOf(cell(20)), 0, "diamond");
        PC.registerChest(cell(22)); // of the next double chest, which is empty like all the others
        assert.equal(PC.inspectInfo(cell(21)).unsure, false);
        seconds(5);
        assert.equal(boxOf(cell(20)).getItem(0).typeId, "minecraft:gold_ingot");
    } finally { G.unloaded.clear(); }
});

scene("an odd number of them has no pairs to offer: two P-Chests side by side wait instead of mixing up their things", async () => {
    // One of the four at its end reads as a single one for a while, or is just being pushed. All four hold the same, and only the
    // P-Chests know that it has had its turn in one of the two double chests and not yet in the other.
    for (const end of [13, 16]) for (const what of ["reads as a single one", "is being pushed"]) {
        const PC = await open(), cell = row(13, 16, 4), last = G.blocks.get(`${OW}|${end}|64|4`), { mate } = last, things = () => [13, 15].map((x) => boxOf(cell(x)).getItem(0).typeId.slice(10));
        PC.settings.delay = 60;
        for (const x of [14, 15]) PC.registerChest(cell(x));
        const [first, then] = end === 13 ? [13, 15] : [15, 13]; // in one round the left one is settled, in the other the right one
        put(boxOf(cell(first)), 0, "diamond");
        seconds(5);
        put(boxOf(cell(then)), 0, "gold_ingot");
        seconds(1.5);
        assert.deepEqual(things(), ["gold_ingot", "gold_ingot"]);
        if (what.startsWith("reads")) last.mate = undefined; else last.type = "minecraft:moving_block";
        for (let n = 0; n < 45; n++) G.step();
        last.mate = mate;
        last.type = "minecraft:chest";
        seconds(8);
        assert.deepEqual(things(), first === 13 ? ["gold_ingot", "iron_ingot"] : ["iron_ingot", "gold_ingot"], `${end} ${what} for a while: each once`);
        close();
        G.blocks.clear();
        G.props.clear();
    }
});

scene("a wall of P-Chests costs little while somebody walks along it", async () => {
    // each looks for its other half once a second, 32 steps at the most; the dozen close by are looked at every tick
    for (const [what, ours, most] of [["both halves of each are ours", () => true, 200], ["one of each, and beside it one of the next", (x) => x % 4 === 1 || x % 4 === 2, 90]]) {
        const p = person("Walker"), PC = await open(p), cell = row(0, 63, 6), dim = G.dimOf(OW), real = dim.getBlock;
        for (let x = 0; x < 64; x++) if (ours(x)) PC.registerChest(cell(x));
        seconds(3);
        let asked = 0;
        dim.getBlock = function (at) { asked++; return real.call(this, at); };
        try {
            for (let tick = 0; tick < 200; tick++) { p.location = { x: 4 + tick / 4, y: 64, z: 8 }; G.step(); }
        } finally { delete dim.getBlock; }
        assert.ok(asked / 200 < most, `${what}: ${asked / 200} blocks looked at per tick`);
        close();
        G.blocks.clear();
        G.props.clear();
    }
});

scene("the book hands out a chest in Creative, to nobody else, and it is in the hand", async () => {
    const p = person("Reader"), PC = await open(p), { useFormClasses } = await import(pathToFileURL(join(SCRIPTS, "book.js")).href);
    let labels, text, press, before;
    class Page {
        constructor() { labels = []; }
        title() { return this; }
        body(body) { text = JSON.stringify(body); return this; }
        button(label) { labels.push(label.translate); return this; }
        async show() {
            before?.();
            const selection = labels.indexOf(press[0]);
            return selection < 0 ? { canceled: true } : (press.shift(), { canceled: false, selection });
        }
    }
    useFormClasses({ ActionFormData: Page });
    const read = async (page, ...buttons) => { press = buttons; await page(); }, has = (slot) => p.inv.getItem(slot)?.typeId;
    const take = (kind) => read(() => PC.book.openKind(p, kind), `prankchest.book.take.${kind}`);
    const says = (...keys) => keys.map((k) => text.includes(`"prankchest.${k}"`));
    try {
        for (const mode of ["Survival", "Adventure", "Spectator", "Creative"]) for (const role of ["Visitor", "Custom", "Member", "Operator"]) {
            [p.mode, p.playerPermissionLevel] = [G.GameMode[mode], G.PlayerPermissionLevel[role]];
            const may = mode === "Creative" && role !== "Visitor", who = `${mode} ${role}`;
            await read(() => PC.book.openMain(p));
            assert.deepEqual(says("book.three", "book.pick", "book.find", "book.craft"), [true, may, mode === "Creative" && !may, mode !== "Creative"], who);
            // the recipe: on the page itself, or behind a button where the chest itself is to be had
            for (const [kind, recipe] of [["bite", "chomper.craft"], ["shuffle", "shuffler.craft"]]) {
                await read(() => PC.book.openKind(p, kind));
                assert.deepEqual([...says(recipe), labels.includes("prankchest.book.btn.craft")], [!may, may], who);
                if (!may) continue;
                await read(() => PC.book.openKind(p, kind), "prankchest.book.btn.craft");
                assert.deepEqual([...says(recipe), labels], [true, ["prankchest.book.btn.back"]], who);
            }
            await take("bite");
            assert.equal(labels[0] === "prankchest.book.take.bite", may, who);
            assert.equal(has(0), may ? "prankchest:biting_chest" : undefined, who);
            p.inv.setItem(0, undefined);
        }
        // the book is in the hand; with it still there the next tap would open it again
        for (const [slot, id] of [[0, "minecraft:stone"], [1, "prankchest:book"]]) p.inv.setItem(slot, new G.ItemStack(id));
        p.selectedSlotIndex = 1;
        await take("shuffle");
        assert.deepEqual([has(1), has(2), p.selectedSlotIndex], ["prankchest:book", "prankchest:shuffle_chest", 2]);
        await take("shuffle");
        assert.deepEqual([p.inv.getItem(2).amount, p.selectedSlotIndex], [2, 2]);
        // no room among the first nine: it is in the inventory, and what is in the hand stays there
        for (let i = 0; i < 9; i++) p.inv.setItem(i, new G.ItemStack("minecraft:stone"));
        p.selectedSlotIndex = 4;
        await take("bite");
        assert.deepEqual([has(9), p.selectedSlotIndex], ["prankchest:biting_chest", 4]);
        // no room at all: nothing is lost or replaced, and the reader learns why
        const slots = Array.from({ length: p.inv.size }, (_, i) => i);
        for (const i of slots) p.inv.setItem(i, new G.ItemStack("minecraft:stone"));
        G.log.length = 0;
        await take("bite");
        assert.ok(slots.every((i) => has(i) === "minecraft:stone"));
        assert.ok(G.log.some((l) => l.includes("prankchest.book.no_space")), G.log.join("\n"));
        p.inv.setItem(5, undefined);
        // the page can stay open for a long time: what counts is the moment of the answer
        const { role } = PC.guard;
        for (const change of [() => { p.playerPermissionLevel = G.PlayerPermissionLevel.Visitor; }, () => { p.mode = G.GameMode.Survival; }, () => { PC.guard.role = () => "asleep"; }]) {
            [p.mode, p.playerPermissionLevel, before] = [G.GameMode.Creative, G.PlayerPermissionLevel.Member, change];
            await take("bite");
            assert.equal(labels[0], "prankchest.book.take.bite");
            assert.equal(has(5), undefined, String(change));
            PC.guard.role = role;
        }
    } finally { useFormClasses(undefined); }
});

scene("each page gives one chest of its own kind, into free room only, and none before this version is in charge", async () => {
    const p = person("Taker"), { useFormClasses } = await import(pathToFileURL(join(SCRIPTS, "book.js")).href), takes = (l) => l?.startsWith("prankchest.book.take.");
    let labels = [];
    class Page {
        title() { labels = []; return this; }
        body() { return this; }
        button(label) { labels.push(label.translate); return this; }
        async show() { const selection = labels.findIndex(takes); return selection < 0 ? { canceled: true } : { canceled: false, selection }; }
    }
    useFormClasses({ ActionFormData: Page });
    const has = () => Array.from({ length: p.inv.size }, (_, i) => p.inv.getItem(i)).filter(Boolean).map((it) => `${it.typeId}*${it.amount}`);
    try {
        p.mode = "Creative";
        const PC = await load(p), pages = { bite: () => PC.book.openKind(p, "bite"), shuffle: () => PC.book.openKind(p, "shuffle"), worse: () => PC.book.openWorse(p) };
        for (const go of Object.values(pages)) { await go(); assert.deepEqual([labels.some(takes), has()], [false, []]); }
        seconds(6);
        read(p);
        for (const [kind, id] of [["bite", "prankchest:biting_chest"], ["shuffle", "prankchest:shuffle_chest"], ["worse", "prankchest:prank_chest"]]) {
            for (let i = 0; i < p.inv.size; i++) p.inv.setItem(i, undefined);
            await pages[kind]();
            assert.deepEqual([has(), readBook(p)], [[`${id}*1`], []], kind);
            fill(p);
            const before = has();
            await pages[kind]();
            assert.deepEqual([has(), readBook(p)], [before, ["book.no_space"]], `${kind}, no room`);
        }
    } finally { useFormClasses(undefined); }
});

scene("a quick take through the other half is remembered, and with two of them at it the chest waits for both", async () => {
    const first = person("First"), second = person("Second"), PC = await open(first, second), cell = row(8, 11, 10), box = boxOf(cell(8));
    PC.place(cell(9), "shuffle");
    for (let n = 0; n < 6; n++) box.setItem(27 + n, new G.ItemStack("minecraft:diamond", n + 1));
    for (const player of [first, second]) {
        taps(player, cell(8));
        player.view = { x: 0, y: 0, z: -1 };
    }
    box.setItem(27, undefined); // before the next system.run
    shutsAt(first, cell(8));
    assert.ok(!PC.viewers.get(first.id).over, "in the very same tick it is the time before that has ended");
    G.step();
    shutsAt(first, cell(10));
    assert.ok(!PC.viewers.get(first.id).over, "a neighbour is a different chest");
    shutsAt(first, cell(9));
    assert.ok(PC.viewers.get(first.id).over, "the closing event can name the other half");
    assert.ok(!PC.viewers.get(second.id).over);
    seconds(4);
    assert.deepEqual([PC.eyes.open(cell(9)), PC.stats.shuffles], [true, 0], "the other one is still looking into it");
    shutsAt(second, cell(8));
    seconds(4);
    assert.deepEqual([PC.eyes.open(cell(9)), PC.stats.shuffles], [false, 1]);
    assert.ok(Array.from({ length: 27 }, (_, i) => box.getItem(i)).every((it) => !it));
});

scene("a P-Shuffler in a long row of chests that are all alike knows that it has been opened, and how", async () => {
    // More than 32 blocks of the same both ways: which block its other half is, nobody can tell until something in it has changed.
    for (const tapped of [41, 40]) {
        const p = person("Owner"), PC = await open(p), cell = row(0, 79, 10), box = boxOf(cell(41)), { otherHalf } = await import(pathToFileURL(join(SCRIPTS, "blocks.js")).href);
        PC.place(cell(41), "shuffle"); // the second half: its slots are 27 to 53
        p.location = { x: 41, y: 64, z: 8 };
        const fill = () => { for (let i = 0; i < 6; i++) box.setItem(27 + i, new G.ItemStack("minecraft:diamond", i + 1)); };
        const visit = (sneaks, what) => {
            looksPast(p, cell(41));
            if (!boxOf(cell(41)).firstItem()) assert.equal(otherHalf(cell(41)), null);
            assert.ok(taps(p, cell(tapped), sneaks));
            seconds(2);
            what();
            shutsAt(p, cell(tapped));
            G.step();
        };
        const shuffles = () => { const before = PC.stats.shuffles; p.view = { x: 0, y: 0, z: -1 }; seconds(4); return PC.stats.shuffles - before; };
        visit(false, fill);
        assert.equal(shuffles(), 1, `${tapped}: filled for the first time`);
        visit(false, () => {}) || visit(false, () => {});
        assert.equal(shuffles(), 0, `${tapped}: nothing has changed`);
        // emptied standing; then opened sneaking, before it got to it, and filled again: that has to stay as it is
        const empty = () => { for (let i = 0; i < 54; i++) box.setItem(i, undefined); };
        empty();
        visit(false, fill);
        empty();
        visit(true, fill);
        assert.equal(shuffles(), 0, `${tapped}: the last time they sneaked`);
        close();
        G.blocks.clear();
        G.props.clear();
    }
});

scene("a P-Shuffler whose other half nobody can name keeps still, and does as ever once it is known", async () => {
    // A hopper may stand at that half, or somebody may have it open there.
    const p = person("Reader"), PC = await open(p), cell = row(14, 33, 10), firsts = Array.from({ length: 10 }, (_, i) => boxOf(cell(14 + 2 * i))), ends = [`${OW}|0|0`, `${OW}|2|0`];
    PC.place(cell(21), "shuffle");
    p.location = { x: 21.5, y: 64, z: 8.5 };
    const turnsAway = () => { p.view = { x: 0, y: 0, z: -1 }; const before = PC.stats.shuffles; seconds(5); return PC.stats.shuffles - before; };
    /** All ten hold the same, before and after. */
    const visit = () => {
        for (const box of firsts) for (let n = 27; n < 34; n++) box.setItem(n, n === 27 ? undefined : new G.ItemStack("minecraft:diamond", n - 27));
        looksPast(p, cell(21));
        taps(p, cell(21));
        for (const box of firsts) put(box, 27, "cake");
        seconds(1.5);
    };
    try {
        for (const c of ends) G.unloaded.add(c);
        visit();
        assert.equal(turnsAway(), 0);
        G.unloaded.clear();
        seconds(2);
        assert.equal(PC.stats.shuffles, 1, "as soon as its ends are there");
    } finally { G.unloaded.clear(); }
});

scene("the chest beside the open one isn't meant: no hint, and what somebody has sorted there stays", async () => {
    const p = person("Owner"), friend = person("Friend"), PC = await open(p, friend), cell = row(8, 9, 10), hints = () => read(p).filter((k) => k.startsWith("hint"));
    for (const x of [11, 10]) G.putChest(OW, x, 64, 10);
    PC.place(cell(10), "shuffle"); // the second half of 10|11
    put(boxOf(cell(8)), 0, "stick"); // 8|9 is an ordinary one
    const sort = (from) => { for (let i = 0; i < 6; i++) put(boxOf(cell(10)), 27 + i, "diamond", 1 + ((i + from) % 6)); };
    const opens = (player, x, sneaks) => { looksPast(player, cell(x)); taps(player, cell(x), sneaks); };
    const shuts = (player, x) => { shutsAt(player, cell(x)); player.view = { x: 0, y: 0, z: -1 }; };
    opens(friend, 10, true); // sneaking: it leaves everything as it is
    opens(p, 9);
    seconds(1.5);
    sort(0);
    shuts(friend, 10);
    shuts(p, 9);
    seconds(5);
    assert.equal(PC.stats.shuffles, 0, "nobody has opened it standing");
    opens(friend, 10);
    seconds(1.5);
    sort(1);
    shuts(friend, 10);
    seconds(5);
    assert.equal(PC.stats.shuffles, 1);
    read(p);
    for (const [x, told] of [[9, []], [11, ["hint.shuffle"]]]) { // nothing lies elsewhere in the ordinary one
        opens(p, x);
        seconds(1.5);
        shuts(p, x);
        seconds(3);
        assert.deepEqual(hints(), told, `${x}`);
    }
});

scene("whoever looks at either half of a double chest looks at the chest", async () => {
    const p = person("Close by"), PC = await open(p), cell = (x) => new G.Block(G.dimOf(OW), x, 64, 10), { angleTo } = await import(pathToFileURL(join(SCRIPTS, "habits.js")).href);
    /** As close as they can come, the ordinary half beside the middle of the screen, where a finger taps it. */
    const pose = () => {
        p.location = { x: 9.9, y: 64, z: 9.7 };
        looksPast(p, cell(9), 55); // so far round, which is less in the eyes of somebody who looks down at it
        const off = [8, 9].map((x) => angleTo(p.getHeadLocation(), p.view, { x: x + 0.5, y: 64.5, z: 10.5 }));
        assert.ok(off[0] > 55 && off[1] < 40, `the pose proves something: ${off}`);
    };
    for (const x of [9, 8]) G.putChest(OW, x, 64, 10);
    const box = boxOf(cell(8)), away = () => { p.view = { x: 0, y: 0, z: -1 }; };
    PC.place(cell(8), "shuffle");
    pose();
    taps(p, cell(9));
    seconds(2);
    for (let i = 0; i < 6; i++) box.setItem(27 + i, new G.ItemStack("minecraft:diamond", i + 1));
    shutsAt(p, cell(9));
    seconds(10);
    assert.equal(PC.stats.shuffles, 0, "it is in plain view");
    away();
    for (let n = 0; n < 60 && !PC.stats.shuffles; n++) G.step();
    assert.deepEqual([PC.stats.shuffles, picture()], [1, "chew"]);
    pose();
    for (let n = 0; n < 4; n++) G.step();
    assert.equal(picture(), undefined, "turned round to the ordinary half: a chest like any other");

    PC.place(cell(8), "bite");
    pose();
    seconds(120);
    assert.equal(PC.stats.peeks, 0, "no eye in plain view");
    away();
    for (let n = 0; n < 2400 && picture() !== "peek"; n++) G.step();
    assert.equal(picture(), "peek");
    pose();
    for (let n = 0; n < 4; n++) G.step();
    assert.notEqual(picture(), "peek");
});

scene("whoever opens the chest once more reads the hint after that, not behind the window", async () => {
    const p = person("Curious"), PC = await open(p), cell = row(8, 9, 10), box = boxOf(cell(9)), hint = () => read(p).filter((k) => k.startsWith("hint"));
    PC.place(cell(9), "shuffle");
    p.location = { x: 9, y: 64, z: 8 };
    looksPast(p, cell(8));
    taps(p, cell(8));
    seconds(2);
    for (let i = 0; i < 6; i++) box.setItem(27 + i, new G.ItemStack("minecraft:diamond", i + 1));
    shutsAt(p, cell(8));
    p.view = { x: 0, y: 0, z: -1 };
    seconds(3);
    assert.equal(PC.stats.shuffles, 1);
    looksPast(p, cell(8));
    seconds(1);
    read(p);
    for (const again of [6, 12, 18]) { // looks, closes it, looks once more
        taps(p, cell(8));
        seconds(2);
        shutsAt(p, cell(8));
        for (let n = 0; n < again; n++) G.step();
        assert.deepEqual(hint(), [], `closed for ${again} ticks`);
    }
    taps(p, cell(9));
    seconds(6);
    assert.deepEqual(hint(), [], "the window is open");
    shutsAt(p, cell(9));
    seconds(2);
    assert.deepEqual(hint(), ["hint.shuffle"]);
});

scene("closed and opened again in one tick is open, through either half, and not the chest beside it", async () => {
    const p = person("Quick"), friend = person("Friend"), PC = await open(p, friend), cell = row(8, 11, 10), openAt = () => [8, 9, 10, 11].map((x) => PC.eyes.open(cell(x)));
    for (const x of [8, 11]) PC.place(cell(x), "bite");
    for (const tapped of [8, 9]) {
        for (const who of [p, friend]) PC.eyes.leaveAlone(who, who === p ? 24000 : 0); // it bites the friend
        taps(p, cell(tapped));
        seconds(2);
        taps(p, cell(tapped)); // both reach the server in the same tick, and the game tells of the first window at the end of it
        shutsAt(p, cell(tapped ^ 1));
        for (let n = 0; n < 6; n++) { seconds(1); assert.deepEqual(openAt(), [true, true, false, false], `tapped ${tapped}`); }
        assert.ok(taps(friend, cell(8)), "no mouth snaps over an open chest");
        assert.ok(!taps(friend, cell(11)), "the one beside it isn't open");
        seconds(2);
        shutsAt(p, cell(tapped));
        seconds(1);
        PC.viewers.delete(friend.id);
        assert.deepEqual(openAt(), [false, false, false, false]);
    }
});
