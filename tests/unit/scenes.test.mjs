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

scene("nobody can switch the verbose log on; one that an older version left on can be ended", async () => {
    const host = person("Host", true), SETTINGS = "prankchest:settings";
    G.props.set(SETTINGS, '{"v":2,"delay":600,"debug":true}');
    const PC = await open(host), said = () => G.log.splice(0).filter((l) => l.startsWith(`chat ${host.id} `)).length;
    const tell = (message) => { G.system.afterEvents.scriptEventReceive.fire({ id: "prankchest:debug", message, sourceType: "Entity", sourceEntity: host }); return [PC.settings.debug, said()]; };
    said();
    assert.deepEqual([tell("on"), tell("off\u00a0"), tell("off"), tell("off")], [[true, 0], [true, 0], [false, 1], [false, 0]], "a probe is no command");
    for (const word of ["on", "true", "1", "ON", ""]) assert.deepEqual(tell(word), [false, 0], word); // the first three did it up to 0.6.2
    seconds(1);
    assert.equal(G.props.get(SETTINGS), '{"v":2,"delay":600}');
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
    const p = person("Owner", true), PC = await open(p), cell = row(14, 33, 4), lies = () => [18, 20, 22, 24].map((x) => boxOf(cell(x)).getItem(0).typeId.replace("minecraft:", ""));
    const { useFormClasses } = await import(pathToFileURL(join(SCRIPTS, "book.js")).href);
    let text;
    class Page { title() { return this; } body(b) { text = JSON.stringify(b); return this; } button() { return this; } async show() { return { canceled: true }; } }
    useFormClasses({ ActionFormData: Page });
    /** What the chest check says about it. */
    const says = async (x) => { await PC.book.openInspect(p, PC.inspectInfo(cell(x), p)); return [...text.matchAll(/prankchest\.((?:inspect|check)\.\w+)/g)].map((m) => m[1]); };
    for (const x of [21, 22]) PC.registerChest(cell(x));
    PC.settings.delay = 20;
    for (let x = 14; x <= 33; x += 2) boxOf(cell(x)).setItem(0, new G.ItemStack("minecraft:diamond", 1));
    try {
        for (const far of ["|0|0", "|2|0"]) G.unloaded.add(OW + far);
        seconds(5);
        assert.deepEqual([lies(), PC.inspectInfo(cell(21)).unsure], [["diamond", "diamond", "diamond", "diamond"], true]);
        assert.deepEqual(await says(21), ["inspect.prank", "inspect.unloaded"], "nothing about what waits: that isn't known now");
        G.unloaded.delete(OW + "|0|0");
        seconds(5);
        assert.deepEqual([lies(), PC.inspectInfo(cell(21)).unsure], [["diamond", "gold_ingot", "gold_ingot", "diamond"], false], "each its own, and each once");
        assert.deepEqual(await says(21), ["inspect.double_one", "inspect.none_waiting", "inspect.settled"]);
    } finally {
        G.unloaded.clear();
        useFormClasses(undefined);
    }
});

scene("a chest turned where it stands keeps its other half, and the neighbours keep their things", async () => {
    // By a command or another add-on: the game leaves the two of them together. a|b and c|d are double chests, a looks to the west now.
    // 14 to 17 as well: of two P-Chests the one with the smaller key runs the clock, and as text 10 comes before 9.
    const { otherHalf } = await import(pathToFileURL(join(SCRIPTS, "blocks.js")).href);
    for (const a of [8, 14]) {
        const PC = await open(), cell = row(a, a + 3, 4), [b, c, d] = [a + 1, a + 2, a + 3], names = () => [a, b, c, d].map((x) => otherHalf(cell(x))?.location.x ?? null);
        cell(a).data.facing = "west";
        PC.settings.delay = 100;
        boxOf(cell(c)).setItem(3, new G.ItemStack("minecraft:iron_ingot", 5));
        for (const x of [b, c]) PC.registerChest(cell(x)); // two P-Chests side by side; what lay in there is safe
        assert.deepEqual(names(), [null, null, d, c]);
        seconds(2);
        boxOf(cell(b)).setItem(0, new G.ItemStack("minecraft:diamond", 1));
        seconds(2);
        boxOf(cell(c)).setItem(30, new G.ItemStack("minecraft:diamond", 1));
        seconds(20);
        assert.deepEqual([3, 30].map((s) => boxOf(cell(d)).getItem(s)?.typeId), ["minecraft:iron_ingot", "minecraft:gold_ingot"], "the double chest beside it goes on as ever");
        assert.equal(boxOf(cell(c)).getItem(0), undefined);
        assert.equal(boxOf(cell(a)).getItem(0).typeId, "minecraft:diamond", "nobody can tell what belongs to b: it is left alone");
        cell(a).data.facing = "north"; // turned back
        assert.deepEqual(names(), [b, a, d, c]);
        seconds(20);
        assert.deepEqual([boxOf(cell(a)).getItem(0).typeId, boxOf(cell(d)).getItem(3).typeId, boxOf(cell(d)).getItem(30).typeId], ["minecraft:gold_ingot", "minecraft:iron_ingot", "minecraft:gold_ingot"]);
        close();
        G.blocks.clear();
        G.props.clear();
    }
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

scene("a double chest reads as two single ones: a P-Chest with somebody beside it believes that after a second, and not before", async () => {
    // It is looked at in every tick then, and more than one odd tick would be enough.
    const p = person("Close by"), PC = await open(p), cell = row(8, 9, 4), knows = () => { const { half, sz } = PC.registry.get(`${OW}|9|64|4`); return [half, sz]; };
    p.location = { x: 9, y: 64, z: 6 };
    PC.place(cell(9), "worse"); // the second half
    seconds(2);
    for (const x of [8, 9]) cell(x).data.mate = undefined;
    for (let n = 0; n < 18; n++) G.step();
    assert.deepEqual(knows(), [1, 54]);
    for (let n = 0; n < 6; n++) G.step();
    assert.deepEqual(knows(), [0, 27]);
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

scene("a chest behind it is broken in just the tick in which a double chest reads as two: that is forgotten as soon as it reads as one again", async () => {
    const PC = await open(), cell = row(8, 9, 4), chunks = [`${OW}|0|0`], behind = new G.Block(G.dimOf(OW), 9, 64, 5);
    PC.place(cell(9), "shuffle");
    for (let phase = 0; phase < 20; phase++) {
        for (const broken of [true, false]) { // and then they come back once more
            if (broken) G.putChest(OW, 9, 64, 5);
            G.goAway(chunks);
            for (let n = 0; n < (broken ? 30 : 31); n++) G.step(); // 161 ticks each time, see above
            G.comeBack(chunks);
            G.step();
            assert.equal(boxOf(cell(9)).size, 27);
            if (broken) {
                G.removeBlock(OW, 9, 64, 5);
                G.world.afterEvents.playerBreakBlock.fire({ dimension: G.dimOf(OW), block: behind, player: undefined, brokenBlockPermutation: { type: { id: "minecraft:chest" } } });
            }
            for (let n = 0; n < 49; n++) G.step();
        }
        assert.equal(PC.tricks.all.get(`${OW}|9|64|4`).half, 1, `phase ${phase}`);
    }
});

scene("something behind it goes just before it is looked at, in the tick in which a double chest reads as two: that wasn't its other half", async () => {
    for (const how of ["a chest is broken", "a piston moves a stone"]) {
        const PC = await open(), at = (x, z) => new G.Block(G.dimOf(OW), x, 64, z), chunks = [`${OW}|0|0`];
        PC.settings.delay = 40;
        for (const z of [2, 10]) for (const x of [8, 9]) build(x, 64, z);
        PC.place(at(9, 2), "shuffle");
        PC.place(at(9, 10), "worse");
        put(boxOf(at(9, 10)), 30, "diamond");
        seconds(6);
        for (let phase = 0; phase < 40; phase++) {
            G.goAway(chunks);
            for (let n = 0; n < 30; n++) G.step();
            G.comeBack(chunks);
            G.system.runTimeout(() => { // the next tick, before anything else in it
                for (const z of [2, 10]) {
                    if (how === "a chest is broken") G.world.afterEvents.playerBreakBlock.fire({ dimension: G.dimOf(OW), block: at(9, z + 1), player: undefined, brokenBlockPermutation: { type: { id: "minecraft:chest" } } });
                    else G.world.afterEvents.pistonActivate.fire({ dimension: G.dimOf(OW), isExpanding: true, block: at(9, z + 3), piston: { getAttachedBlocksLocations: () => [{ x: 9, y: 64, z: z + 1 }] } });
                }
            }, 1);
            for (let n = 0; n < 51; n++) G.step(); // 81 ticks each time: one later every time
            assert.deepEqual([PC.tricks.all.get(`${OW}|9|64|2`).half, PC.registry.get(`${OW}|9|64|10`).half], [1, 1], `${how}, ${phase}`);
        }
        seconds(4);
        assert.equal(boxOf(at(9, 10)).getItem(30).typeId, "minecraft:gold_ingot", `${how}: once`);
        close();
        G.blocks.clear();
        G.props.clear();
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

scene("a piston at work beside a double chest while its chunks come back proves nothing about the other half", async () => {
    // The event doesn't say what the piston has moved. Here it is a stone, and the chunk of our half is there first.
    const at = (x, z) => new G.Block(G.dimOf(OW), x, 64, z), PC = await open(), [here, there] = [`${OW}|1|0`, `${OW}|0|0`];
    PC.settings.delay = 40;
    for (const z of [2, 5, 8]) for (const x of [15, 16]) build(x, 64, z);
    PC.place(at(16, 2), "shuffle");
    PC.place(at(16, 5), "worse");
    for (const x of [15, 16]) PC.place(at(x, 8), "worse");
    put(boxOf(at(15, 5)), 30, "diamond");
    seconds(6);
    const moves = (z) => G.world.afterEvents.pistonActivate.fire({ dimension: G.dimOf(OW), isExpanding: true, block: at(19, z), piston: { getAttachedBlocksLocations: () => [{ x: 17, y: 64, z }] } });
    let every = 1;
    const run = (n) => { for (let i = 0; i < n; i++) { G.step(); if (every && G.system.currentTick % every === 0) for (const z of [2, 5, 8]) moves(z); } };
    for (let round = 0; round < 60; round++) {
        every = [1, 4, 7, 10, 0][round % 5]; // 0: the machine stands still, and nothing is left of what was believed before
        put(boxOf(at(15, 8)), 3, "diamond");
        G.goAway([here, there]);
        run(30 + round);
        G.comeBack([here]);
        run(25 + (round * 7) % 20);
        G.comeBack([there]);
        run(70);
        assert.deepEqual([PC.tricks.all.get(`${OW}|16|64|2`).half, PC.registry.get(`${OW}|16|64|5`).half], [1, 1], `round ${round}`);
        assert.deepEqual([30, 3].map((s, i) => boxOf(at(15, [5, 8][i])).getItem(s).typeId), ["minecraft:gold_ingot", "minecraft:gold_ingot"], `round ${round}: once, and what waits has its turn`);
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

scene("two P-Chests that are one double chest are taken apart by the game for a second or two: once is enough, whichever has noticed", async () => {
    const at = (x, z) => new G.Block(G.dimOf(OW), x, 64, z), rows = Array.from({ length: 20 }, (_, n) => n * 3); // each pair is looked at in another tick
    const mates = (together) => { for (const z of rows) for (const x of [15, 16]) G.blocks.get(`${OW}|${x}|64|${z}`).mate = together ? `${OW}|${31 - x}|64|${z}` : undefined; };
    for (const order of [[15, 16], [16, 15]]) for (let apart = 20; apart <= 44; apart += 3) {
        const PC = await open();
        PC.settings.delay = 60;
        for (const z of rows) {
            for (const x of order) { build(x, 64, z); PC.place(at(x, z), "worse"); }
            for (const slot of [0, 27]) put(boxOf(at(15, z)), slot, "diamond", slot + 1);
        }
        seconds(6);
        mates(false);
        for (let n = 0; n < apart; n++) G.step();
        mates(true);
        seconds(8);
        for (const z of rows) assert.deepEqual(lying([at(15, z)]).map((l) => l.split(":")[1]), ["0 gold_ingot", "27 gold_ingot"], `${order} apart for ${apart} ticks, z ${z}`);
        close();
        G.blocks.clear();
        G.props.clear();
    }
});

scene("the game pairs two chests again and nobody can tell whose things are whose, or somebody builds beside them just then: nothing gets worse twice", async () => {
    const at = (x, z) => new G.Block(G.dimOf(OW), x, 64, z), mates = (z, together) => { for (const x of [15, 16]) G.blocks.get(`${OW}|${x}|64|${z}`).mate = together ? `${OW}|${31 - x}|64|${z}` : undefined; };
    for (let phase = 0; phase < 20; phase += 3) {
        const PC = await open();
        PC.settings.delay = 200;
        // z 2: the very same in both, but the one has had its turn and the other hasn't. z 6: a normal one, ours beside it, and a third one comes
        for (const x of [16, 15]) { build(x, 64, 2); PC.place(at(x, 2), "worse"); }
        put(boxOf(at(15, 2)), 0, "diamond", 2);
        build(15, 64, 6);
        put(boxOf(at(15, 6)), 0, "diamond", 2);
        build(16, 64, 6);
        PC.place(at(16, 6), "worse");
        seconds(12);
        for (let n = 0; n < phase; n++) G.step();
        put(boxOf(at(15, 2)), 27, "gold_ingot", 2);
        seconds(1);
        for (const z of [2, 6]) mates(z, false);
        seconds(3);
        for (const z of [2, 6]) mates(z, true);
        build(17, 64, 6);
        seconds(14);
        assert.deepEqual([[15, 2], [15, 6]].map(([x, z]) => boxOf(at(x, z)).getItem(0).typeId), ["minecraft:gold_ingot", "minecraft:diamond"], `phase ${phase}`);
        close();
        G.blocks.clear();
        G.props.clear();
    }
});

scene("the game takes a double chest apart a second time: which half is ours, nobody knows by then, so nothing in it gets worse twice", async () => {
    const at = (x, z) => new G.Block(G.dimOf(OW), x, 64, z), rows = Array.from({ length: 20 }, (_, n) => n * 3); // each is looked at in another tick
    const mates = (together) => { for (const z of rows) for (const x of [15, 16]) G.blocks.get(`${OW}|${x}|64|${z}`).mate = together ? `${OW}|${31 - x}|64|${z}` : undefined; };
    for (const both of [false, true]) for (const [first, second] of [[15, 16], [16, 15]]) {
        const PC = await open();
        PC.settings.delay = 100;
        for (const z of rows) {
            for (const x of [first, second]) { build(x, 64, z); if (both || x === second) PC.place(at(x, z), "worse"); }
            put(boxOf(at(15, z)), 27, "diamond", 2); // the second half's own first slot
        }
        seconds(8);
        for (const together of [false, true]) { mates(together); seconds(3); }
        for (const z of rows) put(boxOf(at(15, z)), 0, "gold_ingot", 2); // in the first half the same lies in the same place now, and its time is running
        seconds(2);
        mates(false);
        seconds(8);
        for (const z of rows) assert.deepEqual(lying([at(second, z)]).map((l) => l.split(":")[1]), ["0 gold_ingot"], `${both ? "both ours" : "a normal one and ours"}, ${second} was the second one, z ${z}`);
        close();
        G.blocks.clear();
        G.props.clear();
    }
});

scene("an older version may have written down the wrong half: what has had its turn stays as it is when the other half is broken", async () => {
    // 0.6.2 and before took one odd tick for the end of the other half (see otherHalfGone), and after that the record of a second half
    // said 0. Since 0.6.3 the record of a first half has a "c" beside it, so that the two can be told apart
    const [theirs, mine] = [15, 16].map((x) => new G.Block(G.dimOf(OW), x, 64, 4)), prop = `prankchest:chest|${OW}|16|64|4`;
    for (const n of [1, 2, 5]) { // fewer than those that have had their turn, just as many, more
        let PC = await open();
        PC.settings.delay = 100;
        for (const x of [15, 16]) build(x, 64, 4);
        PC.place(mine, "worse");
        put(boxOf(mine), 30, "diamond", 2);
        seconds(8);
        close();
        const saved = JSON.parse(G.props.get(prop));
        assert.equal(saved.h, 1);
        G.props.set(prop, JSON.stringify({ ...saved, h: 0 }));
        PC = await open();
        PC.settings.delay = 100;
        put(boxOf(mine), 3, "gold_ingot", n); // in the other half, in the same place: its time is running
        seconds(2);
        G.removeBlock(OW, 15, 64, 4);
        G.world.afterEvents.playerBreakBlock.fire({ dimension: G.dimOf(OW), block: theirs, player: undefined, brokenBlockPermutation: { type: { id: "minecraft:chest" } } });
        seconds(8);
        assert.deepEqual(lying([mine]).map((l) => l.split(":")[1]), ["3 gold_ingot"], `${n} of them`);
        close();
        G.blocks.clear();
        G.props.clear();
    }
});

scene("a P-Chest that was there first knows it, also after the world was closed: what is put in just before the other half goes has its turn", async () => {
    const [mine, theirs] = [20, 21].map((x) => new G.Block(G.dimOf(OW), x, 64, 4));
    for (const closed of [false, true]) for (const wait of [0, 1, 7]) {
        let PC = await open();
        PC.settings.delay = 100;
        build(20, 64, 4);
        PC.place(mine, "worse");
        build(21, 64, 4);
        put(boxOf(mine), 3, "diamond", 2);
        seconds(8);
        put(boxOf(mine), 4, "diamond"); // its time is running
        seconds(2);
        if (closed) {
            close();
            assert.deepEqual([JSON.parse(G.props.get(`prankchest:chest|${OW}|20|64|4`))].map((r) => [r.z, r.h, r.c]), [[54, 0, 1]]);
            PC = await open();
            PC.settings.delay = 100;
            seconds(2);
        }
        for (let n = 0; n < wait; n++) G.step();
        put(boxOf(mine), 5, "diamond"); // nobody has looked since
        G.removeBlock(OW, 21, 64, 4);
        G.world.afterEvents.playerBreakBlock.fire({ dimension: G.dimOf(OW), block: theirs, player: undefined, brokenBlockPermutation: { type: { id: "minecraft:chest" } } });
        seconds(8);
        assert.deepEqual(lying([mine]).map((l) => l.split(":")[1]), ["3 gold_ingot", "4 gold_ingot", "5 gold_ingot"], `${closed ? "closed in between, " : ""}${wait} ticks later`);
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
    // the same in a gap in a long row of chests with nothing in them, where nobody can tell which of them the second one has joined
    for (const [first, second, both] of [[40, 41, false], [41, 40, false], [40, 41, true], [41, 40, true]]) for (const slot of [3, 30]) for (const wait of [0, 45]) {
        const PC = await open(), cell = row(0, 39, 4);
        PC.settings.delay = 40;
        row(42, 81, 4);
        build(first, 64, 4);
        PC.place(cell(first), "worse");
        seconds(1);
        build(second, 64, 4);
        if (both) PC.place(cell(second), "worse");
        for (let n = 0; n < wait; n++) G.step();
        put(boxOf(cell(40)), slot, "diamond");
        seconds(6);
        assert.deepEqual(lying([cell(40)]).map((l) => l.split(":")[1]), [`${slot} gold_ingot`], `in a long row: ${first}, then ${second}, ${both ? "both ours" : "a normal one"}, ${wait} ticks later`);
        close();
        G.blocks.clear();
        G.props.clear();
    }
});

scene("a chest gets its other half in the last moment before the world is closed: nothing gets worse twice, and it goes on", async () => {
    for (const [first, second] of [["worse", "worse"], ["worse", undefined], [undefined, "worse"]]) for (const left of [true, false]) for (const later of [0, 1, 2]) {
        const cell = (x) => new G.Block(G.dimOf(OW), x, 64, 4), order = left ? [8, 9] : [9, 8], what = `${first}, then ${second} on the ${left ? "right" : "left"}, closed ${later} ticks later`;
        let PC = await open();
        PC.settings.delay = 40;
        build(order[0], 64, 4);
        if (first) PC.place(cell(order[0]), first);
        put(boxOf(cell(order[0])), 3, "diamond");
        seconds(6);
        const had = first ? "gold_ingot" : "diamond"; // has had its turn, or lay there before
        build(order[1], 64, 4);
        if (second) PC.place(cell(order[1]), second);
        for (let n = 0; n < later; n++) G.step();
        close();
        PC = await open();
        PC.settings.delay = 40;
        seconds(6);
        assert.deepEqual(lying([cell(8)]).map((l) => l.split(":")[1]), [`3 ${had}`], what);
        put(boxOf(cell(8)), 30, "diamond");
        seconds(6);
        assert.deepEqual(lying([cell(8)]).map((l) => l.split(":")[1]), [`3 ${had}`, "30 gold_ingot"], `${what}: what is put in now`);
        close();
        G.blocks.clear();
        G.props.clear();
    }
});

scene("a double chest full of the very same thing: when one half is broken, only what was waiting there gets worse", async () => {
    const cell = (x) => new G.Block(G.dimOf(OW), x, 64, 4), GOLD = "gold_ingot";
    for (const oursFirst of [true, false]) for (const waiting of [[5, 40], [5], [40]]) { // in the upper half, in the lower one
        const PC = await open(), own = oursFirst ? 0 : 27;
        PC.settings.delay = 100;
        for (const x of oursFirst ? [9, 8] : [8, 9]) { build(x, 64, 4); if (x === 9) PC.place(cell(9), "worse"); }
        for (let slot = 0; slot < 54; slot++) put(boxOf(cell(9)), slot, "diamond", 64);
        seconds(8);
        for (const slot of waiting) boxOf(cell(9)).setItem(slot, undefined);
        seconds(1);
        for (const slot of waiting) put(boxOf(cell(9)), slot, GOLD, 64);
        seconds(2);
        G.removeBlock(OW, 8, 64, 4);
        G.world.afterEvents.playerBreakBlock.fire({ dimension: G.dimOf(OW), block: cell(8), player: undefined, brokenBlockPermutation: { type: { id: "minecraft:chest" } } });
        seconds(8);
        const worse = Array.from({ length: 27 }, (_, slot) => boxOf(cell(9)).getItem(slot).typeId).flatMap((id, slot) => (id === `minecraft:${GOLD}` ? [] : [slot + own]));
        assert.deepEqual(worse, waiting.filter((slot) => slot >= own && slot < own + 27), `ours ${oursFirst ? "first" : "second"}, waiting: ${waiting}`);
        close();
        G.blocks.clear();
        G.props.clear();
    }
});

scene("a chest full of things that a command puts beside a P-Chest: nobody can say what lay where, so only what comes later gets worse", async () => {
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
        assert.deepEqual(lying([cell(8)]).map((l) => l.split(":")[1]), ["3 gold_ingot", "4 iron_ingot", "30 diamond", "40 gold_ingot"], `phase ${phase}`);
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
            build(joins, 64, 4);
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
    const cell = row(15, 32, 4), firsts = Array.from({ length: 9 }, (_, i) => cell(15 + 2 * i)), all = () => [...new Set(firsts.map((c) => lying([c]).map((l) => l.split(":")[1]).join()))];
    for (let x = 15; x <= 32; x++) PC.registerChest(cell(x));
    for (const [slot, closed] of [false, true].entries()) {
        for (const c of firsts) put(boxOf(c), slot, "diamond", 8); // all of them hold the same
        seconds(2); // … and it still waits when the ends go
        for (const c of ["0", "2"]) G.unloaded.add(`${OW}|${c}|0`);
        try {
            seconds(10);
            assert.ok(boxOf(cell(17)).getItem(slot).typeId === "minecraft:diamond", "it waits for longer than the delay");
            if (closed) close();
        } finally { G.unloaded.clear(); }
        if (closed) PC = await open();
        seconds(20);
        assert.deepEqual(all(), [["0 gold_ingot", "1 gold_ingot"].slice(0, slot + 1).join()], "one step, in every one of them");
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
    for (const [what, long, ours, most] of [["both halves of each are ours", 64, () => true, 200], ["one of each, and beside it one of the next", 64, (x) => x % 4 === 1 || x % 4 === 2, 90],
        ["so long that nobody in the middle can tell the pairs", 100, () => true, 400]]) {
        const p = person("Walker"), PC = await open(p), cell = row(0, long - 1, 6), dim = G.dimOf(OW), real = dim.getBlock;
        for (let x = 0; x < long; x++) if (ours(x)) PC.registerChest(cell(x));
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
        // some of them further down, and room among the first nine: another one there, in the hand
        p.inv.setItem(20, new G.ItemStack("prankchest:biting_chest", 5));
        p.selectedSlotIndex = 1;
        await take("bite");
        assert.deepEqual([has(3), p.selectedSlotIndex, p.inv.getItem(20).amount], ["prankchest:biting_chest", 3, 5]);
        // no room among the first nine: it changes places with the book, and nothing else moves
        for (const i of [3, 20]) p.inv.setItem(i, undefined);
        for (let i = 0; i < 9; i++) if (i !== 1) p.inv.setItem(i, new G.ItemStack("minecraft:stone", i + 1));
        const others = () => Array.from({ length: 9 }, (_, i) => p.inv.getItem(i)).map((it, i) => (i === 1 ? "" : `${it?.typeId}*${it?.amount}`)).join(), was = others();
        p.selectedSlotIndex = 1;
        await take("bite");
        assert.deepEqual([has(1), has(9), p.selectedSlotIndex, others()], ["prankchest:biting_chest", "prankchest:book", 1, was]);
        // the hand holds something else by now: that stays there, the next tap can't open the book anyway
        p.inv.setItem(1, new G.ItemStack("minecraft:stone"));
        p.selectedSlotIndex = 4;
        await take("shuffle");
        assert.deepEqual([has(4), has(10), p.selectedSlotIndex], ["minecraft:stone", "prankchest:shuffle_chest", 4]);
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
        const unsure = () => [21, 20, 24].map((x) => PC.inspectInfo(cell(x), p).unsure); // itself, the chest beside it, one further on
        for (const c of ends) G.unloaded.add(c);
        visit();
        assert.equal(turnsAway(), 0);
        assert.deepEqual(unsure(), [true, true, false], "the chest check says why");
        G.unloaded.clear();
        assert.deepEqual(unsure(), [false, false, false]);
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

scene("the eye looks out for whoever is near, at every angle to the chest", async () => {
    const p = person("Close by"), PC = await open(p), cell = new G.Block(G.dimOf(OW), 40, 64, 40);
    G.putChest(OW, 40, 64, 40);
    PC.place(cell, "bite");
    const places = [], sees = () => PC.eyes.sees({ player: p, head: p.getHeadLocation() }, { x: 40, y: 64, z: 40 });
    for (let a = 0; a < 360; a += 10) for (const far of [1.4, 2.6, 4, 5.3, 6.6]) places.push([40.5 + far * Math.cos((a * Math.PI) / 180), 40.5 + far * Math.sin((a * Math.PI) / 180)]);
    const blind = places.filter(([x, z]) => { p.location = { x, y: 64, z }; return !sees(); });
    assert.deepEqual(blind, [], "they could see it if they turned round");
    p.location = { x: 44.5, y: 64, z: 44.5 };
    assert.equal(sees(), true);
    for (const y of [64, 65]) G.setBlock(OW, 42, y, 42, "minecraft:stone");
    assert.equal(sees(), false, "a pillar stands in between");
    p.location = { x: 36.5, y: 64, z: 36.5 };
    p.view = { x: 0, y: 0, z: -1 };
    for (let n = 0; n < 2400 && picture() !== "peek"; n++) G.step();
    assert.equal(picture(), "peek", "behind the back of somebody at an angle to it");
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
    for (const again of [6, 12, 18]) for (const how of ["stands still", "turns to the next chest", "turns, in an older game"]) { // looks, closes it, looks once more
        looksPast(p, cell(8));
        taps(p, cell(8));
        seconds(2);
        if (how !== "turns, in an older game") shutsAt(p, cell(8)); // the game says so
        if (how !== "stands still") p.view = { x: -0.6, y: -0.5, z: 0.62 };
        for (let n = 0; n < again; n++) G.step();
        assert.deepEqual(hint(), [], `closed for ${again} ticks, ${how}`);
    }
    looksPast(p, cell(8));
    taps(p, cell(9));
    seconds(6);
    assert.deepEqual(hint(), [], "the window is open");
    shutsAt(p, cell(9));
    seconds(2);
    assert.deepEqual(hint(), ["hint.shuffle"]);
    // whoever is taken far away at once reads it there
    p.setDynamicProperty("prankchest:you", undefined); // as if they had never read it
    taps(p, cell(9));
    seconds(2);
    shutsAt(p, cell(9));
    p.location = { x: 200, y: 64, z: 8 };
    for (let n = 0; n < 4; n++) G.step();
    assert.deepEqual([hint(), PC.viewers.has(p.id)], [["hint.shuffle"], false]);
});

scene("closed and opened again in one tick is open, through either half, and not the chest beside it", async () => {
    const p = person("Quick"), friend = person("Friend"), PC = await open(p, friend), cell = row(8, 11, 10), openAt = () => [8, 9, 10, 11].map((x) => PC.eyes.open(cell(x)));
    for (const x of [8, 11]) PC.place(cell(x), "bite");
    for (const tapped of [8, 9]) {
        assert.ok(taps(p, cell(tapped), true)); // whoever sneaks can open it
        seconds(2);
        assert.ok(taps(p, cell(tapped), true)); // both reach the server in the same tick, and the game tells of the first window at the end of it
        shutsAt(p, cell(tapped ^ 1));
        for (let n = 0; n < 6; n++) { seconds(1); assert.deepEqual(openAt(), [true, true, false, false], `tapped ${tapped}`); }
        assert.ok(taps(friend, cell(8)), "no mouth snaps over an open chest");
        assert.ok(!taps(friend, cell(11)), "the one beside it isn't open");
        seconds(2);
        shutsAt(p, cell(tapped));
        seconds(1);
        PC.viewers.delete(friend.id);
        assert.deepEqual(openAt(), [false, false, false, false]);
        seconds(31); // it has forgotten the friend
    }
});

/** Reads the P-Book and presses these buttons one after the other (a word in the label is enough). → Every page: its texts and its buttons, as keys. */
async function reads(run, ...press) {
    const { useFormClasses } = await import(pathToFileURL(join(SCRIPTS, "book.js")).href), pages = [];
    const keys = (message) => [...JSON.stringify(message).matchAll(/"translate":"(?:prankchest\.)?([^"]+)"/g)].map((m) => m[1]);
    class Page {
        constructor() { pages.push({ text: [], buttons: [] }); }
        title() { return this; }
        body(body) { pages.at(-1).text = keys(body); return this; }
        button(label) { pages.at(-1).buttons.push(keys(label).join(" ")); return this; }
        async show() {
            const selection = press.length ? pages.at(-1).buttons.findIndex((b) => b.includes(press[0])) : -1;
            assert.ok(selection >= 0 || !press.length, `no button "${press[0]}" among: ${pages.at(-1).buttons.join(", ")}`);
            press.shift();
            return selection < 0 ? { canceled: true } : { canceled: false, selection };
        }
    }
    useFormClasses({ ActionFormData: Page });
    try { await run(); } finally { useFormClasses(undefined); }
    return pages;
}

scene("P-Chests are switched off in the P-Book, and on again: nothing gets worse in between, and what lies there by then stays as it is", async () => {
    const host = person("Host", true), guest = person("Guest"), far = `${OW}|2|0`;
    let PC = await open(host, guest);
    const at = (x) => new G.Block(G.dimOf(OW), x, 64, 2), put = (x, slot, id) => boxOf(at(x)).setItem(slot, new G.ItemStack(`minecraft:${id}`, 3));
    for (const x of [2, 6, 7, 40]) G.putChest(OW, x, 64, 2); // one alone, one that a normal chest has joined, one far away
    for (const x of [2, 7, 40]) PC.registerChest(at(x));
    const slots = [[2, 0], [6, 3], [7, 40], [40, 0]], lies = (all = slots) => all.map(([x, slot]) => boxOf(at(x)).getItem(slot)?.typeId.slice(10));
    for (const [x, slot] of slots) put(x, slot, "diamond");
    seconds(30);
    assert.deepEqual([PC.summary().waiting, lies()], [4, Array(4).fill("diamond")]);

    // whoever is no operator finds no switch
    let [page] = await reads(() => PC.book.openWorse(guest));
    assert.deepEqual([page.text, page.buttons], [["book.intro", "how.1.craft"], ["book.btn.how", "book.btn.wbw", "book.btn.safe", "book.btn.back"]]);
    let seen = await reads(() => PC.book.openWorse(host), "settings.btn.on P-Chest");
    const rest = ["book.btn.delay time.s", "book.btn.how", "book.btn.wbw", "book.btn.safe", "book.btn.back"];
    assert.deepEqual(seen.map((p) => [p.text, p.buttons]), [
        [["book.intro", "book.stats", "time.s", "how.1.craft"], ["settings.btn.on P-Chest", ...rest]],
        [["quiet.off", "settings.again", "book.intro", "how.1.craft"], ["settings.btn.off P-Chest", ...rest]],
    ]);
    [page] = await reads(() => PC.book.openWorse(guest));
    assert.deepEqual([page.text, page.buttons.length], [["quiet.off", "book.intro", "how.1.craft"], 4], "a guest can't switch it on again either");
    assert.deepEqual([PC.summary().waiting, PC.settings.worse], [0, false]);
    seconds(120);
    assert.deepEqual(lies(), Array(4).fill("diamond"), "their time would have come");
    const later = [[2, 1], [6, 4], [7, 41], [40, 1]];
    for (const [x, slot] of later) put(x, slot, "gold_ingot"); // put in while they are off
    seconds(1);

    // the switch lasts, and the settings have it too; one of the chests isn't loaded when they are switched on
    close();
    PC = await open(host, guest);
    assert.equal(PC.settings.worse, false);
    G.goAway([far]);
    seconds(1);
    seen = await reads(() => PC.book.openSettings(host, undefined), "P-Chest");
    assert.deepEqual(seen.map((p) => p.text), [["settings.about", "settings.again"], ["settings.about"]]);
    assert.deepEqual(seen.map((p) => p.buttons.filter((b) => /P-/.test(b))), ["off", "on"].map((v) => [`settings.btn.${v} P-Chest`, "settings.btn.on P-Chomper", "settings.btn.on P-Shuffler"]));
    seconds(60);
    G.comeBack([far]);
    seconds(120);
    assert.deepEqual([lies(), lies(later)], [Array(4).fill("diamond"), Array(4).fill("gold_ingot")], "all of it had its chance");
    // and what is put in from now on gets worse as ever, also of the same kind
    boxOf(at(2)).setItem(0, undefined);
    seconds(1); // else it has only been moved to another slot
    for (const [x, slot] of slots) put(x, slot + 5, "diamond");
    put(2, 0, "diamond");
    seconds(55);
    assert.deepEqual([lies(slots.map(([x, slot]) => [x, slot + 5])), lies()], [Array(4).fill("gold_ingot"), ["gold_ingot", "diamond", "diamond", "diamond"]]);
});

scene("P-Chests are switched on again while somebody stands at one: what they put in the very next moment gets worse", async () => {
    const host = person("Host", true), PC = await open(host), at = new G.Block(G.dimOf(OW), 2, 64, 2), kept = [];
    PC.settings.delay = 40;
    host.location = { x: 2.5, y: 64, z: 4.5 };
    G.putChest(OW, 2, 64, 2);
    PC.registerChest(at);
    for (let phase = 0; phase < 20; phase++) { // it isn't to wait for the look that every chest gets once a second
        PC.switchTo("worse", false);
        boxOf(at).setItem(0, undefined);
        seconds(2);
        while (G.system.currentTick % 20 !== phase) G.step();
        PC.switchTo("worse", true);
        G.step();
        boxOf(at).setItem(0, new G.ItemStack("minecraft:diamond", 1));
        seconds(4);
        if (boxOf(at).getItem(0)?.typeId !== "minecraft:gold_ingot") kept.push(phase);
    }
    assert.deepEqual(kept, []);
});

scene("P-Chests are switched in the first seconds after a load, before this version knows that it is alone: that counts, and is saved", async () => {
    const at = (x) => new G.Block(G.dimOf(OW), x, 64, 2), KEY = "prankchest:settings", far = `${OW}|2|0`; // one chest near, one far away
    const put = (x, slot, id) => boxOf(at(x)).setItem(slot, new G.ItemStack(`minecraft:${id}`, 1)), lies = (x) => [0, 1].map((s) => boxOf(at(x)).getItem(s)?.typeId.slice(10));
    const saved = () => JSON.parse(G.props.get(KEY) ?? "{}").worse;
    let PC = await open();
    for (const x of [2, 40]) {
        G.putChest(OW, x, 64, 2);
        PC.registerChest(at(x));
    }
    PC.settings.delay = 100;
    PC.saveSettings();
    for (const x of [2, 40]) put(x, 0, "diamond");
    seconds(2);
    assert.equal(PC.summary().waiting, 2);
    for (const on of [false, true]) {
        close();
        PC = await load();
        seconds(1);
        assert.equal(PC.guard.role(), "checking");
        PC.switchTo("worse", on);
        assert.equal(saved(), on ? false : undefined, "not yet: another version may be in charge here");
        seconds(6);
        assert.deepEqual([PC.guard.role(), saved()], ["working", on ? undefined : false]);
        close(); // in the second round nobody has been at the one far away since
        PC = await open();
        assert.equal(PC.settings.worse, on);
        G.comeBack([far]);
        seconds(20);
        for (const x of [2, 40]) assert.deepEqual(lies(x), ["diamond", on ? "gold_ingot" : undefined], `the chest at ${x}`);
        if (on) break;
        for (const x of [2, 40]) put(x, 1, "gold_ingot"); // while they are off, and in the next moment the far one is far away and the world closed
        G.goAway([far]);
    }
    boxOf(at(2)).setItem(1, undefined);
    seconds(2);
    put(2, 1, "diamond");
    seconds(20);
    assert.deepEqual(lies(2), ["diamond", "gold_ingot"], "and it does again what it is for");
});

scene("the add-on is taken out of a world and comes back one day: with P-Chests switched off before that, nothing gets worse", async () => {
    // README, "Removing the add-on". Meanwhile the chests are normal ones, and somebody uses them.
    for (const [x, off, expected] of [[2, true, ["gold_ingot", "gold_ingot", "diamond"]], [6, false, ["gold_ingot", "iron_ingot", "gold_ingot"]]]) {
        const host = person("Host", true), at = new G.Block(G.dimOf(OW), x, 64, 2);
        const put = (slot, id) => boxOf(at).setItem(slot, new G.ItemStack(`minecraft:${id}`, 1));
        let PC = await open(host);
        G.putChest(OW, x, 64, 2);
        PC.registerChest(at);
        put(0, "diamond");
        seconds(55); // it has had its turn
        put(1, "gold_ingot");
        seconds(2);
        if (off) PC.switchTo("worse", false);
        close();
        put(2, "diamond"); // the world is played without us
        PC = await open(host);
        if (off) {
            seconds(100);
            PC.switchTo("worse", true);
        }
        seconds(100);
        assert.deepEqual([0, 1, 2].map((s) => boxOf(at).getItem(s)?.typeId.slice(10)), expected, off ? "" : "(the control: with P-Chests on it does)");
        close();
    }
});

scene("a stay with 0.6.3, which doesn't know the switch and works on: back here nothing waits, and what it hasn't come to is safe", async () => {
    const at = new G.Block(G.dimOf(OW), 40, 64, 2), far = `${OW}|2|0`; // nobody is at this chest when the world is opened again
    let PC = await open();
    G.putChest(OW, 40, 64, 2);
    PC.registerChest(at);
    boxOf(at).setItem(0, new G.ItemStack("minecraft:diamond", 1));
    seconds(2);
    assert.match(PC.statusText(), /1 stack\(s\) waiting, delay/);
    close();
    G.props.set("prankchest:settings", JSON.stringify({ v: 2, worse: false })); // what 0.6.3 leaves: the switch as it was, and a stack that waits
    G.goAway([far]);
    PC = await open();
    assert.match(PC.statusText(), /1 prank chest\(s\), prank chests switched off, delay/);
    PC.switchTo("worse", true); // also when they are switched on again before anybody has been there
    assert.match(PC.statusText(), /0 stack\(s\) waiting, delay/);
    G.comeBack([far]);
    seconds(100);
    assert.equal(boxOf(at).getItem(0)?.typeId, "minecraft:diamond");
});

scene("two operators have the same page open: the second press doesn't undo what the first one did, nor what has happened since", async () => {
    const host = person("Host", true), other = person("Other", true), PC = await open(host, other), at = new G.Block(G.dimOf(OW), 2, 64, 2);
    const { useFormClasses } = await import(pathToFileURL(join(SCRIPTS, "book.js")).href), shown = [];
    G.putChest(OW, 2, 64, 2);
    PC.registerChest(at);
    PC.switchTo("worse", false);
    useFormClasses({ ActionFormData: class {
        constructor() { this.labels = []; }
        title() { return this; }
        body() { return this; }
        button(label) { this.labels.push(JSON.stringify(label)); return this; }
        show() { return new Promise((answer) => shown.push((word) => answer(word ? { canceled: false, selection: this.labels.findIndex((l) => l.includes(word)) } : { canceled: true }))); }
    } });
    const settle = async () => { for (let n = 0; n < 20; n++) { G.step(); await new Promise((r) => setImmediate(r)); } };
    try {
        PC.book.openWorse(host);
        PC.book.openWorse(other);
        await settle();
        assert.equal(shown.length, 2);
        shown[0]("settings.btn.off"); // the host switches them on
        await settle();
        assert.equal(PC.settings.worse, true);
        boxOf(at).setItem(0, new G.ItemStack("minecraft:diamond", 1));
        seconds(2);
        assert.equal(PC.summary().waiting, 1);
        shown[1]("settings.btn.off"); // the other one still sees "off" and switches them on, too
        await settle();
        assert.deepEqual([PC.settings.worse, PC.summary().waiting], [true, 1], "on, and the timer goes on");
        for (const close of shown.slice(2)) close();
        await settle();
    } finally { useFormClasses(undefined); }
});

scene("the chest check and the line for whoever places one say that P-Chests are switched off, and nothing that isn't true then", async () => {
    const host = person("Host", true), PC = await open(host), at = (x) => new G.Block(G.dimOf(OW), x, 64, 2);
    //  alone 0 · both halves 3, 4 · beside a normal one 7, 8 · beside a P-Chomper 11, 12 · beside a P-Shuffler 15, 16 · a normal one 19
    for (const x of [0, 3, 4, 7, 8, 11, 12, 15, 16, 19]) G.putChest(OW, x, 64, 2);
    for (const x of [0, 3, 4, 7, 11, 15]) PC.registerChest(at(x));
    PC.place(at(12), "bite");
    PC.place(at(16), "shuffle");
    for (const x of [0, 3, 7, 11, 15]) boxOf(at(x)).setItem(2, new G.ItemStack("minecraft:diamond", 1));
    seconds(2);
    const check = async (x) => (await reads(() => PC.book.openInspect(host, PC.inspectInfo(at(x), host))))[0].text.join(" "), I = "inspect.", C = "check.";
    const places = async () => {
        G.putChest(OW, 30, 64, 2);
        host.inv.setItem(0, new G.ItemStack("prankchest:prank_chest", 1));
        G.log.length = 0;
        G.world.beforeEvents.playerInteractWithBlock.fire({ player: host, block: new G.Block(G.dimOf(OW), 30, 63, 2), blockFace: "Up", itemStack: host.inv.getItem(0), isFirstEvent: true, cancel: false });
        G.world.afterEvents.playerPlaceBlock.fire({ player: host, block: at(30), dimension: G.dimOf(OW) });
        const line = [...(G.log.find((l) => l.startsWith("actionBar")) ?? "").matchAll(/"translate":"(?:prankchest\.)?([^"]+)"/g)].map((m) => m[1]);
        assert.ok(PC.registry.has(at(30).key), "a P-Chest all the same");
        G.removeBlock(OW, 30, 64, 2);
        seconds(2);
        return line.join(" ");
    };
    const waits = `${I}waiting time.s`;
    const expected = { // tapped half → while they are on, while they are off
        0: [`${I}prank ${waits}`, `${I}prank quiet.off`],
        3: [`${I}double_both ${waits}`, `${I}double_both quiet.off`],
        4: [`${I}double_both ${waits}`, `${I}double_both quiet.off`],
        7: [`${I}double_one ${waits}`, `${I}prank quiet.off ${C}other_plain`],
        8: [`${I}double_one ${waits}`, `${C}plain ${C}other_worse_off quiet.off`],
        11: [`${I}prank ${C}other_bites ${waits}`, `${I}prank quiet.off ${C}other_bites`],
        12: [`${C}bite ${C}other_worse ${waits}`, `${C}bite ${C}other_worse_off quiet.off`],
        15: [`${I}prank ${C}other_shuffle ${waits}`, `${I}prank quiet.off ${C}other_shuffle`],
        16: [`${C}shuffle ${C}other_worse ${waits}`, `${C}shuffle ${C}other_worse_off quiet.off`],
        19: [`${I}normal`, `${I}normal`],
    };
    for (const i of [0, 1]) {
        for (const [x, texts] of Object.entries(expected)) assert.equal(await check(Number(x)), texts[i], `chest ${x}, switched ${i ? "off" : "on"}`);
        assert.equal(await places(), i ? "P-Chest quiet.off" : "P-Chest");
        if (!i) PC.switchTo("worse", false);
        seconds(2);
    }
    // the other kinds go on, also beside a P-Chest that is off
    assert.ok(!taps(host, at(12)), "it bites");
    PC.switchTo("worse", true);
    seconds(2);
    // it says that the other half bites only when it does: not while that is switched off, nor with something on either half
    const quiet = async () => [await check(11), await check(12)].map((s) => s.split(` ${I}none`)[0]), other = (why) => [`${I}prank ${C}other_bite quiet.${why}`, `${C}bite quiet.${why} ${C}other_worse`];
    PC.switchTo("bite", false);
    assert.deepEqual(await quiet(), other("off"));
    PC.switchTo("bite", true);
    for (const x of [11, 12]) {
        G.setBlock(OW, x, 65, 2, "minecraft:white_carpet");
        assert.deepEqual(await quiet(), other("lid"), `a carpet on ${x}`);
        G.removeBlock(OW, x, 65, 2);
    }
    assert.equal(await check(0), `${I}prank ${I}none_waiting ${I}settled`);
});

scene("whoever is near enough to hear the snap reads \"Chomp!\" too, also when the bitten one is gone by then", async () => {
    const steve = person("Steve"), near = person("Near"), behind = person("Behind"), far = person("Far"), away = person("Away"), ghost = person("Ghost");
    const everybody = [steve, near, behind, far, away, ghost], PC = await open(...everybody), block = new G.Block(G.dimOf(OW), 8, 64, 8);
    G.putChest(OW, 8, 64, 8);
    PC.place(block, "bite");
    const stands = (p, x, z, y = 64) => { p.location = { x, y, z }; looksPast(p, block); };
    stands(steve, 8.5, 10);
    stands(near, 10, 10);
    stands(behind, 8.5, -4);
    for (const z of [2, 3]) for (const x of [7, 8, 9]) for (const y of [64, 65]) G.setBlock(OW, x, y, z, "minecraft:stone"); // a wall: they hear it all the same
    stands(far, 8.5, 25);
    stands(away, 8.5, 9);
    away.dimension = G.dimOf("minecraft:nether");
    stands(ghost, 9, 9);
    ghost.mode = G.GameMode.Spectator;
    const chomps = () => {
        for (let n = 0; n < 12; n++) G.step();
        const read = (how) => G.log.filter((l) => l.startsWith(how) && l.includes("prankchest.bite.chomp")).map((l) => l.split(" ")[1]).sort(), all = [read("title"), read("actionBar")];
        G.log.length = 0;
        return all;
    };
    G.log.length = 0;
    assert.ok(!taps(steve, block));
    assert.deepEqual(chomps(), [[steve.id], [near, behind].map((p) => p.id).sort()], "each of them once, the bitten one in the middle of the screen");
    seconds(3);
    assert.deepEqual([read(steve), read(near)], [["hint.bite"], []], "only the bitten one is told how to avoid it");
    // bitten, and out of the game before it snaps
    seconds(31);
    assert.ok(!taps(steve, block));
    G.step();
    steve.isValid = false;
    G.players.splice(G.players.indexOf(steve), 1);
    assert.deepEqual(chomps(), [[], [near, behind].map((p) => p.id).sort()]);
});

// ── It bites every time ──
/** A tap with something in the hand, or the button that is still down (first: false). */
const press = (player, block, { item = undefined, first = true, sneaks = false, face = "Up" } = {}) => {
    player.isSneaking = sneaks;
    const ev = { player, block, blockFace: face, itemStack: item && new G.ItemStack(item.includes(":") ? item : `minecraft:${item}`, 1), isFirstEvent: first, cancel: false };
    G.world.beforeEvents.playerInteractWithBlock.fire(ev);
    return !ev.cancel;
};
/** What somebody has seen, heard and felt since the last call: the word in the middle, the picture that jerks, half a heart, the push, a sound of their own. */
const felt = (p) => {
    const all = ["title", "shake", "hurt", "push", "ownSound"].filter((what) => G.log.some((l) => l.startsWith(`${what} ${p.id} `)));
    G.log.splice(0, G.log.length, ...G.log.filter((l) => l.split(" ")[1] !== p.id)); // what the others have felt may be asked next
    return all.join(" ");
};
/** Two single chests that bite at x 8 and 12, a floor under everything, and somebody in front of the first. */
async function biters(...people) {
    const PC = await open(...people), cell = (x, y = 64) => new G.Block(G.dimOf(OW), x, y, 8);
    for (let x = 0; x < 24; x++) for (let z = 0; z < 24; z++) G.setBlock(OW, x, 63, z, "minecraft:stone");
    for (const x of [8, 12]) { G.putChest(OW, x, 64, 8); PC.place(cell(x), "bite"); }
    for (const p of people) { p.location = { x: 8.5, y: 64, z: 10.5 }; looksPast(p, cell(8)); }
    G.log.length = 0;
    return { PC, cell };
}

scene("a chest that bites does it every time, and the next tap opens it", async () => {
    const p = person("Steve"), { PC, cell } = await biters(p);
    for (let n = 1; n <= 12; n++) {
        assert.ok(!taps(p, cell(8)), `visit ${n}: it bites`);
        seconds(1);
        if (n === 1) assert.match(G.log.find((l) => l.startsWith(`title ${p.id} `)) ?? "", /"prankchest\.bite\.chomp".*\{"fadeInDuration":0,"stayDuration":12,"fadeOutDuration":6\}$/, "there at once, for a second");
        assert.deepEqual([PC.stats.bites, felt(p), p.health], [n, "title shake hurt push", 20], `visit ${n}`);
        assert.ok(taps(p, cell(8)), `visit ${n}: it opens`);
        seconds(1 + (n % 3));
        shutsAt(p, cell(8));
        if (n % 2) G.step(); // closed, and tapped again at once
        else seconds(5 * n);
        felt(p);
    }
    // another chest owes them nothing
    assert.ok(!taps(p, cell(8)));
    seconds(1);
    assert.ok(!taps(p, cell(12)));
    seconds(1);
    assert.deepEqual([taps(p, cell(12)), PC.stats.bites], [true, 14]);
});

scene("closed and tapped again, and the server hears both in one tick: that is another visit, so it bites", async () => {
    const p = person("Steve"), { PC, cell } = await biters(p);
    for (let n = 1; n <= 3; n++) {
        assert.ok(!taps(p, cell(8)), `visit ${n}`);
        if (n > 1) shutsAt(p, cell(8)); // the game tells of the closed window at the end of the tick
        seconds(1);
        assert.ok(taps(p, cell(8)), `visit ${n}: opens`);
        seconds(1);
    }
    assert.equal(PC.stats.bites, 3);
});

scene("whoever opens it right after the snap doesn't wait for the end of the show, and reads the hint once they have closed it", async () => {
    const p = person("Steve"), { PC, cell } = await biters(p), hint = () => read(p).filter((k) => k.startsWith("hint"));
    /** The pictures over this one: out of the other an eye may look meanwhile. */
    const faces = () => [...G.entities].filter((e) => e.typeId === "prankchest:face" && e.location.x === 8.5);
    assert.ok(!taps(p, cell(8)));
    for (let n = 0; n < 6; n++) G.step();
    assert.ok(!taps(p, cell(8)), "before the snap nothing opens …");
    for (let n = 0; n < 7; n++) G.step();
    assert.deepEqual([PC.stats.bites, faces().map((e) => e.properties["prankchest:act"])], [1, ["bite"]]);
    assert.ok(taps(p, cell(8)), "… right after it");
    G.step();
    assert.deepEqual(faces(), [], "no picture over the open chest");
    seconds(5);
    assert.deepEqual(hint(), [], "behind the window nobody would read it");
    G.putChest(OW, 16, 64, 8);
    assert.ok(taps(p, cell(16)), "from one chest to the next, before the script knows that they have closed the first");
    seconds(3);
    assert.deepEqual(hint(), [], "nor behind the next one");
    shutsAt(p, cell(16));
    seconds(2);
    assert.deepEqual(hint(), ["hint.bite"]);
    // the next one is bitten while it still chews: a new picture, or on the old one nothing would begin again
    const friend = person("Alex");
    enter(friend);
    friend.location = { x: 8.5, y: 64, z: 10.5 };
    assert.ok(!taps(p, cell(8)));
    for (let n = 0; n < 14; n++) G.step();
    const [first] = faces();
    assert.ok(!taps(friend, cell(8)));
    for (let n = 0; n < 3; n++) G.step();
    assert.deepEqual([PC.stats.bites, !!first, faces().length, faces()[0] === first], [3, true, 1, false]);
    seconds(2);
    assert.deepEqual([hint(), read(friend).filter((k) => k.startsWith("hint"))], [[], ["hint.bite"]]);
});

scene("whoever closes it and is far away in the next moment reads the hint there, also in a world with a P-Chest", async () => {
    const p = person("Steve"), { PC, cell } = await biters(p);
    G.putChest(OW, 20, 64, 8);
    PC.registerChest(cell(20));
    assert.ok(!taps(p, cell(8)));
    for (let n = 0; n < 14; n++) G.step();
    assert.ok(taps(p, cell(8)));
    seconds(3);
    shutsAt(p, cell(8));
    for (let n = 0; n < 5; n++) G.step();
    assert.deepEqual(read(p), [], "not yet");
    p.location = { x: 300, y: 64, z: 300 }; // a portal, a command, an elytra
    seconds(1);
    assert.deepEqual(read(p).filter((k) => k.startsWith("hint")), ["hint.bite"]);
});

scene("the opening after a bite lasts for half a minute, for the bitten one alone, and nobody saves it", async () => {
    const p = person("Steve"), friend = person("Alex"), { PC, cell } = await biters(p, friend);
    for (const [wait, opens] of [[25, true], [32, false]]) {
        assert.ok(!taps(p, cell(8)));
        seconds(wait);
        assert.equal(taps(p, cell(8)), opens, `${wait} seconds later`);
        shutsAt(p, cell(8));
        seconds(32);
    }
    assert.ok(!taps(p, cell(8)));
    seconds(1);
    assert.ok(!taps(friend, cell(8)), "the friend is bitten first, too");
    seconds(1);
    assert.deepEqual([PC.stats.bites, p.getDynamicProperty("prankchest:you")], [5, '{"v":1,"told":["bite"]}']);
});

scene("the peace that 0.6.3 has noted for somebody is over, and forgotten with the next hint", async () => {
    const p = person("Steve"), YOU = "prankchest:you";
    p.setDynamicProperty(YOU, '{"v":1,"calm":23000,"told":["shuffle"]}');
    const { PC, cell } = await biters(p);
    assert.ok(!taps(p, cell(8)), "it bites");
    seconds(2);
    assert.deepEqual([PC.stats.bites, p.getDynamicProperty(YOU)], [1, '{"v":1,"told":["shuffle","bite"]}']);
});

scene("a bite that is cut short was none: the next tap bites", async () => {
    const p = person("Steve"), friend = person("Alex"), { PC, cell } = await biters(p, friend);
    for (const later of [0, 1, 6]) { // somebody who sneaks is as quick, or quicker than the jaws
        assert.ok(!taps(p, cell(8)));
        for (let n = 0; n < later; n++) G.step();
        assert.ok(taps(friend, cell(8), true));
        seconds(2);
        assert.equal(felt(p), "", `opened ${later} ticks after the tap`);
        shutsAt(friend, cell(8));
        seconds(1);
        assert.ok(!taps(p, cell(8)), `${later} ticks: now it bites`);
        seconds(1);
        assert.equal(felt(p), "title shake hurt push");
        assert.ok(taps(p, cell(8)));
        seconds(1);
        shutsAt(p, cell(8));
        seconds(1);
    }
});

scene("everybody feels it: in Creative, with few hearts, from afar and from below, but only those near it are pushed", async () => {
    const p = person("Steve"), { cell } = await biters(p);
    /** @type {[string, () => void, string][]} */
    const ways = [
        ["two blocks away", () => {}, "title shake hurt push"],
        ["five blocks away", () => { p.location = { x: 8.5, y: 64, z: 13.5 }; }, "title shake hurt"],
        ["from two blocks below", () => { p.location = { x: 8.5, y: 62, z: 10 }; }, "title shake hurt"],
        ["three hearts left", () => { p.health = 6; }, "title shake push ownSound"],
        ["in Creative", () => { p.applyDamage = () => false; }, "title shake push ownSound"], // that is what the game says there
        ["in Creative, flying", () => { p.isOnGround = false; p.isFlying = true; }, "title shake ownSound"],
    ];
    for (const [where, first, what] of ways) {
        [p.location, p.health] = [{ x: 8.5, y: 64, z: 10.5 }, 20];
        first();
        const health = p.health;
        assert.ok(!taps(p, cell(8)), where);
        seconds(1);
        if (what.includes("ownSound")) assert.ok(G.log.includes(`ownSound ${p.id} game.player.hurt {"volume":0.6}`), `${where}: the sound of being hurt`);
        assert.deepEqual([felt(p), p.health], [what, health], where);
        assert.ok(taps(p, cell(8)), `${where}: opens`);
        shutsAt(p, cell(8));
        seconds(1);
    }
});

scene("whatever of a bite the game refuses, the rest of it comes, the log says what was missing, and the next tap opens the chest", async () => {
    const p = person("Steve"), { cell } = await biters(p), no = () => { throw new Error("not today"); };
    const warned = /** @type {any} */ (console.warn).mock, said = () => warned.calls.map((c) => c.arguments.join(" ")).filter((l) => l.includes("not today"));
    /** What this player refuses, how many hearts are left, what still comes. @type {[string, any, number, string][]} */
    const ways = [
        ["onScreenDisplay", { setActionBar() {}, setTitle: no }, 20, "shake hurt push"],
        ["runCommand", no, 20, "title hurt push"],
        ["playSound", no, 6, "title shake push"],
        ["applyKnockback", no, 20, "title shake hurt"],
        ["applyDamage", no, 20, "title shake push ownSound"],
        ["spawnParticle", no, 20, "title shake hurt push"], // the sparks: that is the world's
    ];
    for (const [name, value, health, rest] of ways) {
        const whose = name === "spawnParticle" ? G.dimOf(OW) : p;
        [p.location, p.health] = [{ x: 8.5, y: 64, z: 10.5 }, health];
        Object.defineProperty(whose, name, { value, configurable: true });
        warned.resetCalls();
        assert.ok(!taps(p, cell(8)), name);
        seconds(1);
        delete whose[name];
        assert.equal(felt(p), rest, name);
        assert.equal(said().length, 1, `${name}: one line in the log`);
        assert.ok(taps(p, cell(8)), `${name}: opens`);
        shutsAt(p, cell(8));
        seconds(1);
        felt(p);
    }
});

scene("the game keeps the times of a title for all that come after it: a second after our word it gets its own back", async () => {
    const p = person("Steve"), friend = person("Alex"), { cell } = await biters(p, friend), warned = /** @type {any} */ (console.warn).mock;
    /** So many ticks; → when they got a word, and when the times were given back. @returns {[number[], number[]]} */
    const watch = (ticks) => {
        const words = [], back = [];
        for (let i = 1; i <= ticks; i++) {
            G.log.length = 0;
            G.step();
            for (const l of G.log) if (l.startsWith("title ")) words.push(i); else if (l.startsWith("titleTimes ")) back.push(i);
            assert.ok(!G.log.some((l) => /^title(Times)? /.test(l) && l.split(" ")[1] === friend.id), "whoever stands by has another line");
        }
        return [words, back];
    };
    assert.ok(!taps(p, cell(8)));
    const [[word], back] = watch(60);
    assert.deepEqual(back, [word + 24], "once, when the word is gone");
    // bitten by the next one before the first word is gone: that word isn't cut short
    p.location = { x: 10.5, y: 64, z: 10.5 };
    taps(p, cell(8)); // opens
    shutsAt(p, cell(8));
    seconds(1);
    assert.ok(!taps(p, cell(8)));
    for (let i = 0; i < 9; i++) G.step();
    assert.ok(!taps(p, cell(12)));
    const [words, times] = watch(60);
    assert.equal(words.length, 2);
    assert.deepEqual(times, [words[1] + 24]);
    // … and whoever leaves in the meantime does no harm
    seconds(31);
    warned.resetCalls();
    assert.ok(!taps(p, cell(8)));
    for (let i = 0; i < 20; i++) G.step();
    p.isValid = false;
    G.players.splice(G.players.indexOf(p), 1);
    assert.deepEqual(watch(60), [[], []]);
    assert.deepEqual(warned.calls.map((c) => c.arguments.join(" ")).filter((l) => /title|bite/i.test(l)), []);
});

scene("with a bone in the hand it licks, and opens as long as they keep coming with it; without the bone it bites", async () => {
    const p = person("Steve"), { PC, cell } = await biters(p), bone = { item: "bone" }, close = () => { shutsAt(p, cell(8)); seconds(1); }, count = () => [PC.stats.licks, PC.stats.bites];
    assert.ok(!press(p, cell(8), bone));
    seconds(2);
    assert.deepEqual([count(), felt(p)], [[1, 0], ""]);
    for (let n = 0; n < 5; n++) { // five minutes long, once a minute
        assert.ok(press(p, cell(8), bone), `minute ${n}`);
        close();
        seconds(60);
    }
    assert.ok(!press(p, cell(8)), "the bone is put away");
    seconds(1);
    assert.deepEqual(count(), [1, 1]);
    assert.ok(press(p, cell(8)));
    close();
    assert.ok(!press(p, cell(12), bone), "the other chest doesn't know them yet");
    seconds(125);
    assert.ok(!press(p, cell(8), bone), "two minutes without them: it licks again");
    seconds(2);
    assert.deepEqual([count(), press(p, cell(8), bone)], [[3, 1], true]);
    // bitten first, then with a bone: they may open it
    close();
    assert.ok(!press(p, cell(12)));
    seconds(1);
    assert.deepEqual([press(p, cell(12), bone), count()], [true, [3, 2]]);
});

scene("a double chest has one mouth, whichever half they tap, and a chest on top doesn't keep it shut", async () => {
    const p = person("Steve"), PC = await open(p), at = (x, y = 64) => new G.Block(G.dimOf(OW), x, y, 8), visit = (x, y = 64) => {
        p.location = { x: x + 0.5, y: 64, z: 10.5 };
        const before = PC.stats.bites, first = taps(p, at(x, y));
        seconds(1);
        const then = taps(p, at(x, y)), bites = PC.stats.bites - before;
        seconds(1);
        shutsAt(p, at(x, y));
        seconds(1);
        return `${first ? "opens" : "shut"} ${then ? "opens" : "shut"} ${bites}`;
    };
    // 8|9 a P-Chomper beside a normal chest, 11|12 two of them, 14|15 a P-Chomper and a P-Chest, 17|18 normal ones, 20 a single one
    for (const x of [8, 9, 11, 12, 14, 15, 17, 18, 20]) G.putChest(OW, x, 64, 8);
    for (const x of [9, 11, 12, 14, 20]) PC.place(at(x), "bite");
    PC.registerChest(at(15));
    for (const x of [8, 9, 11, 12, 14, 15, 20]) for (const time of ["once", "and again"]) assert.equal(visit(x), "shut opens 1", `${x} ${time}`);
    for (const x of [17, 18]) assert.equal(visit(x), "opens opens 0", `${x}: normal`);
    // bitten at one half, opened at the other
    p.location = { x: 9, y: 64, z: 10.5 };
    for (const [bites, opens] of [[8, 9], [9, 8], [11, 12], [12, 11]]) {
        assert.ok(!taps(p, at(bites)));
        seconds(1);
        assert.ok(taps(p, at(opens)), `${bites} bites, ${opens} opens`);
        seconds(1);
        shutsAt(p, at(opens));
        seconds(1);
        assert.ok(!taps(p, at(opens)), "and that was the one time");
        seconds(1);
        taps(p, at(opens));
        shutsAt(p, at(opens));
        seconds(1);
    }
    // licked at one half, opened at the other
    for (const [licks, opens] of [[11, 12], [8, 9]]) {
        const before = PC.stats.licks;
        p.location = { x: licks + 1, y: 64, z: 10.5 };
        assert.ok(!press(p, at(licks), { item: "bone" }));
        seconds(2);
        assert.ok(press(p, at(opens), { item: "bone" }), `${licks} licks, ${opens} opens`);
        assert.equal(PC.stats.licks, before + 1);
        seconds(1);
        shutsAt(p, at(opens));
        seconds(1);
    }
    // what lies on it
    for (const [on, says] of [["chest", "shut opens 1"], ["trapped_chest", "shut opens 1"], ["ender_chest", "shut opens 1"], ["stone", "opens opens 0"], ["white_carpet", "opens opens 0"], ["barrel", "opens opens 0"]]) {
        for (const x of [20, 9]) {
            if (on === "chest") G.putChest(OW, x, 65, 8); else G.setBlock(OW, x, 65, 8, `minecraft:${on}`);
            assert.equal(visit(x), says, `${on} on ${x}`);
            if (x === 9) assert.equal(visit(8), says, `${on} on the other half`);
            G.removeBlock(OW, x, 65, 8);
        }
    }
});

scene("a picture that begins while the other half is still on its way from the disk is drawn for one block: it ends at once", async () => {
    const p = person("Steve"), { PC, cell } = await biters(p);
    const pictures = () => [...G.entities].filter((e) => e.typeId === "prankchest:face" && e.location.x < 11); // the other one looks out whenever it likes
    G.putChest(OW, 9, 64, 8);
    seconds(1);
    const chunks = [G.chunkOf(cell(8).key)];
    G.goAway(chunks);
    seconds(2);
    G.comeBack(chunks);
    G.step(); // for this one tick each half reads as a single chest
    PC.faces.start(cell(8), "peek", 100);
    assert.deepEqual(pictures().map((e) => e.properties["prankchest:wide"]), [false], "narrow, over a double chest");
    for (let i = 0; i < 3; i++) G.step();
    assert.deepEqual(pictures().length, 0, "nobody sees it for longer than a blink");
    PC.faces.start(cell(8), "peek", 100);
    assert.deepEqual(pictures().map((e) => e.properties["prankchest:wide"]), [true], "and the next one fits");
    for (let i = 0; i < 3; i++) G.step();
    assert.equal(pictures().length, 1, "and stays");
});

scene("one press is one answer: a button that stays down, also over another block, and a device that never says when a press is a new one", async () => {
    const people = ["Steve", "Alex", "Noor", "Efe", "Kai", "Zuri", "Ari", "Sunny", "Makena", "Omar", "Ivy", "Tom", "Lena", "Max"].map((name) => person(name));
    const [p, slides, puts, sneaks, sweeps, first, quick, slow, long, builds, sways, prey, eager, hasty] = people, { RULES } = await import(pathToFileURL(join(SCRIPTS, "habits.js")).href);
    const { PC, cell } = await biters(...people), ground = (x) => cell(x, 63), tick = (n = 4) => { for (let i = 0; i < n; i++) G.step(); }, ITEM = "prankchest:biting_chest";
    const down = (who, block, how = {}) => press(who, block, { first: false, ...how }), feels = "title shake hurt push";
    /** The button stays down for so many ticks, heard every four. → every answer */
    const holds = (who, block, ticks) => Array.from({ length: Math.floor(ticks / 4) }, () => { tick(); return down(who, block); });
    /** Somebody new stands before the chest, and nobody has been bitten yet. */
    const next = (who, x = 8) => { seconds(4); who.location = { x: x + 0.5, y: 64, z: 10.5 }; G.log.length = 0; PC.stats.bites = 0; };

    next(p);
    assert.ok(!press(p, cell(8)));
    assert.deepEqual([...new Set(holds(p, cell(8), 52)), PC.stats.bites], [false, 1], "shut as long as it is the same press");
    seconds(1);
    assert.ok(press(p, cell(8)), "the next one opens it");
    seconds(1);
    shutsAt(p, cell(8));

    // the crosshair slides off it and back, or on to another one: before the snap, and long after it
    for (const [before, over, after, back] of [[2, ground(8), 2, cell(8)], [16, ground(8), 4, cell(8)], [16, ground(10), 4, cell(12)]]) {
        next(slides);
        assert.ok(!press(slides, cell(8)));
        holds(slides, cell(8), before);
        tick(before % 4);
        assert.ok(down(slides, over), "the floor does what it always does");
        tick(after);
        assert.ok(!down(slides, back), `${before} ticks, elsewhere, and back`);
        seconds(1);
        assert.deepEqual([PC.stats.bites, felt(slides)], [1, feels], `${before} ticks: nothing has cut it short`);
        assert.ok(press(slides, cell(8)), "and a new press opens it");
        seconds(1);
        shutsAt(slides, cell(8));
    }

    // from a chest that bites to a normal one beside it, and the other way round: neither opens in the middle of a bite, nor bites over an open window
    G.putChest(OW, 16, 64, 8);
    next(slides, 14);
    assert.ok(press(slides, cell(16)));
    tick();
    assert.ok(down(slides, cell(12)), "whoever has opened the normal one isn't bitten by the next");
    assert.equal(PC.stats.bites, 0);
    shutsAt(slides, cell(16));
    next(slides, 14);
    assert.ok(!press(slides, cell(12)));
    tick();
    assert.ok(!down(slides, cell(16)), "and the normal one doesn't open under a bite");
    seconds(1);
    assert.equal(PC.stats.bites, 1);
    assert.ok(press(slides, cell(16)), "a new press opens it");
    seconds(1);
    shutsAt(slides, cell(16));

    // they place one, and the button is still down over it
    const place = (who, on, x, y, how) => {
        press(who, on, { item: ITEM, ...how });
        who.inv.setItem(0, undefined);
        G.putChest(OW, x, y, 8);
        G.world.afterEvents.playerPlaceBlock.fire({ player: who, block: cell(x, y), dimension: G.dimOf(OW) });
        assert.equal(PC.tricks.all.get(cell(x, y).key)?.kind, "bite");
    };
    next(puts, 4);
    place(puts, ground(4), 4, 64);
    assert.deepEqual([...new Set(holds(puts, cell(4), 12)), PC.stats.bites], [true, 0], "it doesn't bite them for placing it");
    seconds(1);
    shutsAt(puts, cell(4));
    seconds(1);
    assert.ok(!press(puts, cell(4)), "but the next tap is one like any other");
    // … sneaking, on another one, and the other hand is quicker
    next(sneaks, 4);
    place(sneaks, cell(4), 4, 65, { sneaks: true });
    assert.deepEqual([...new Set(holds(sneaks, cell(4, 65), 12)), PC.stats.bites], [true, 0]);
    next(sneaks, 8);
    press(sneaks, cell(8), { item: "hopper", sneaks: true, face: "South" }); // a hopper for it: they sneak, so they are safe until they let go
    assert.deepEqual([...new Set(holds(sneaks, cell(8), 12)), PC.stats.bites], [true, 0]);
    seconds(1);
    shutsAt(sneaks, cell(8));

    // whatever chest they put beside one that bites: the button is still down over the double chest, and that is no tap
    for (const item of ["minecraft:chest", "prankchest:prank_chest", "prankchest:shuffle_chest"]) {
        next(p);
        press(p, ground(9), { item });
        p.inv.setItem(0, undefined);
        G.putChest(OW, 9, 64, 8);
        G.world.afterEvents.playerPlaceBlock.fire({ player: p, block: cell(9), dimension: G.dimOf(OW) });
        assert.deepEqual([...new Set(holds(p, cell(9), 12)), PC.stats.bites], [true, 0], item);
        seconds(1);
        shutsAt(p, cell(9));
        seconds(1);
        assert.ok(!press(p, cell(9)), "but the next tap is one like any other");
        seconds(1);
        G.removeBlock(OW, 9, 64, 8);
        G.world.afterEvents.playerBreakBlock.fire({ player: p, block: cell(9), dimension: G.dimOf(OW), brokenBlockPermutation: { type: { id: "minecraft:chest" } } });
        seconds(1);
    }

    // a press that has placed nothing comes from the floor, or through the gap between two halves: a tap like any other
    next(sweeps);
    assert.ok(press(sweeps, ground(8)));
    assert.deepEqual([...new Set(holds(sweeps, cell(8), 24)), PC.stats.bites, felt(sweeps)], [false, 1, feels], "it bites, and stays shut");

    // … and it doesn't cut a bite short that somebody else is about to get
    next(first);
    quick.location = { ...first.location };
    assert.ok(!press(first, cell(8)));
    assert.ok(press(quick, ground(8), { sneaks: true }));
    tick(5);
    assert.ok(!down(quick, cell(8)), "its mouth is full");
    seconds(1);
    assert.ok(!G.log.some((l) => /^(title|shake|hurt|push|ownSound) /.test(l) && l.split(" ")[1] === quick.id), "and they feel nothing of it"); // before felt(), which empties the log
    assert.deepEqual([PC.stats.bites, felt(first)], [1, feels]);

    // the button has been down for two seconds before it comes to a chest: from its answer on that press lasts as long as any other
    next(long, 12);
    assert.ok(press(long, ground(12)));
    assert.deepEqual([...new Set(holds(long, ground(12), 40))], [true], "the floor");
    assert.deepEqual([...new Set(holds(long, cell(12), 56)), PC.stats.bites], [false, 1], "it doesn't open by itself right after the snap");
    // … and before they place one
    next(puts, 20);
    assert.ok(press(puts, ground(20), { item: ITEM }));
    holds(puts, ground(20), 56);
    place(puts, ground(20), 20, 64, { first: false });
    assert.deepEqual([...new Set(holds(puts, cell(20), 56)), PC.stats.bites], [true, 0], "it doesn't bite them for placing it, however long the button was down");
    // … sneaking, and they let go of that first
    next(puts, 22);
    assert.ok(press(puts, ground(22), { item: ITEM, sneaks: true }));
    for (let n = 0; n < 14; n++) { tick(); down(puts, ground(22), { sneaks: true }); }
    place(puts, ground(22), 22, 64, { first: false, sneaks: true });
    assert.deepEqual([...new Set(holds(puts, cell(22), 56)), PC.stats.bites], [true, 0], "nor then");

    // five taps a second, none of them called the first
    next(slow);
    const answers = [];
    for (let n = 0; n < 50; n++) { answers.push(down(slow, cell(8))); tick(); }
    assert.deepEqual([answers[0], PC.stats.bites], [false, 1]);
    assert.ok(answers.includes(true), "sooner or later it opens");
    assert.ok(answers.indexOf(true) <= 16, `after ${answers.indexOf(true)} taps, about three seconds`);
    shutsAt(slow, cell(8));
    // … also for whoever taps the floor in between
    next(sways);
    const turns = Array.from({ length: 20 }, () => { down(sways, ground(8)); tick(); const opened = down(sways, cell(8)); tick(); return opened; });
    assert.deepEqual([turns[0], PC.stats.bites], [false, 1]);
    assert.ok(turns.includes(true) && turns.indexOf(true) <= 8, `after ${turns.indexOf(true)} taps of the chest, about three seconds`);
    shutsAt(sways, cell(8));

    // bitten with a chest in the hand, and the same press puts it down somewhere: that is no new answer
    next(builds);
    assert.ok(!press(builds, cell(8), { item: ITEM }));
    holds(builds, cell(8), 16);
    tick();
    place(builds, ground(10), 10, 64, { first: false });
    tick();
    assert.ok(!down(builds, cell(8)), "the one that has bitten them doesn't open for that press");

    // its mouth is full, and somebody comes who sneaks, with a press that began on the floor: they are safe, and it opens for them
    next(prey, 12);
    eager.location = { ...prey.location };
    assert.ok(!press(prey, cell(12)));
    tick(2);
    press(eager, ground(12), { sneaks: true });
    tick();
    assert.ok(down(eager, cell(12), { sneaks: true }), "sneaking is safe, at any moment");
    seconds(1);
    assert.ok(!G.log.some((l) => /^(title|shake|hurt|push|ownSound) /.test(l)), "no mouth snaps over an open window, for neither of them");
    shutsAt(eager, cell(12));
    seconds(1);
    assert.ok(!press(prey, cell(12)), "a bite cut short was none: it still owes them nothing");
    seconds(1);
    assert.equal(felt(prey), feels);

    // a second tap just before the snap, in the very tick of it, and just after it: it bites once, and only the last one opens
    for (const [later, opens] of [[RULES.snap - 1, false], [RULES.snap, false], [RULES.snap + 1, false], [RULES.snap + 2, true]]) {
        next(hasty, 4);
        seconds(31); // whatever it owed them is over
        assert.ok(!press(hasty, cell(4)));
        tick(later);
        assert.equal(press(hasty, cell(4)), opens, `${later} ticks after the first`);
        seconds(1);
        assert.deepEqual([PC.stats.bites, felt(hasty)], [1, feels], `${later} ticks: one whole bite`);
        if (!opens) assert.ok(press(hasty, cell(4)));
        seconds(1);
        shutsAt(hasty, cell(4));
    }
});
