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

scene("same-facing doubles pair by row ends in both axes, including reverse placement", async () => {
    const { otherHalf, halves } = await import(pathToFileURL(join(SCRIPTS, "blocks.js")).href);
    for (const facing of ["north", "south", "east", "west"]) {
        G.blocks.clear();
        const coords = (n) => ["east", "west"].includes(facing) ? [4, 64, n] : [n, 64, 4];
        const cell = (n) => new G.Block(G.dimOf(OW), ...coords(n));
        for (const n of [1, 0, 2, 3, 5, 4, 7, 6]) G.putChest(OW, ...coords(n), facing);
        for (let n = 0; n < 8; n++) {
            const b = cell(n);
            assert.equal(otherHalf(b)?.key, cell(n ^ 1).key, facing + " " + n);
            assert.deepEqual(halves(b).map((h) => h.key), [b.key, cell(n ^ 1).key]);
        }
    }
});

scene("unloaded ends of an identical row pause destructive changes until a partner is known", async () => {
    const PC = await open();
    const cell = (x) => new G.Block(G.dimOf(OW), x, 64, 4);
    const box = (x) => cell(x).getComponent("minecraft:inventory").container;
    for (let x = 14; x <= 33; x++) G.putChest(OW, x, 64, 4);
    PC.registerChest(cell(21));
    PC.settings.delay = 20;
    for (let x = 14; x <= 33; x += 2) box(x).setItem(0, new G.ItemStack("minecraft:diamond", 1));
    try {
        G.unloaded.add(OW + "|0|0");
        G.unloaded.add(OW + "|2|0");
        assert.equal(PC.inspectInfo(cell(21)).unknownPair, true);
        seconds(5);
        assert.equal(box(21).getItem(0).typeId, "minecraft:diamond");
        G.unloaded.delete(OW + "|0|0");
        assert.equal(PC.inspectInfo(cell(21)).unknownPair, false);
        seconds(5);
        assert.equal(box(20).getItem(0).typeId, "minecraft:gold_ingot");
        assert.equal(box(22).getItem(0).typeId, "minecraft:diamond");
    } finally { G.unloaded.clear(); }
});

scene("the book checks Creative and build permissions again at the answer", async () => {
    const p = person("Reader"), PC = await open(p);
    const { useFormClasses } = await import(pathToFileURL(join(SCRIPTS, "book.js")).href);
    let first, beforeAnswer;
    class Page {
        title() { first = undefined; return this; }
        body() { return this; }
        button(label) { first ??= label.translate; return this; }
        async show() {
            beforeAnswer?.();
            return first === "prankchest.book.take.bite" ? { canceled: false, selection: 0 } : { canceled: true };
        }
    }
    useFormClasses({ ActionFormData: Page });
    try {
        for (const mode of ["Survival", "Adventure", "Spectator", "Creative"]) {
            p.mode = G.GameMode[mode];
            for (const role of ["Visitor", "Custom", "Member", "Operator"]) {
                p.playerPermissionLevel = G.PlayerPermissionLevel[role];
                const granted = mode === "Creative" && ["Member", "Operator"].includes(role);
                await PC.book.openKind(p, "bite");
                assert.equal(first === "prankchest.book.take.bite", granted, mode + " " + role);
                assert.equal(p.inv.getItem(0)?.typeId, granted ? "prankchest:biting_chest" : undefined);
                p.inv.setItem(0, undefined);
            }
        }
        beforeAnswer = () => { p.playerPermissionLevel = G.PlayerPermissionLevel.Visitor; };
        await PC.book.openKind(p, "bite");
        assert.equal(first, "prankchest.book.take.bite");
        assert.equal(p.inv.getItem(0), undefined);
    } finally { useFormClasses(undefined); }
});

scene("a quick take through the other half is remembered and only the right viewer closes", async () => {
    let closed;
    G.world.afterEvents.blockContainerClosed = { subscribe(fn) { closed = fn; }, clear() {} };
    try {
        const first = person("First"), second = person("Second"), PC = await open(first, second);
        const cell = (x) => new G.Block(G.dimOf(OW), x, 64, 10);
        for (const x of [8, 9, 10, 11]) G.putChest(OW, x, 64, 10);
        PC.place(cell(9), "shuffle");
        const box = cell(8).getComponent("minecraft:inventory").container;
        for (let n = 0; n < 6; n++) box.setItem(27 + n, new G.ItemStack("minecraft:diamond", n + 1));
        for (const player of [first, second]) {
            G.world.beforeEvents.playerInteractWithBlock.fire({ player, block: cell(8), isFirstEvent: true });
            player.view = { x: 0, y: 0, z: -1 };
        }
        box.setItem(27, undefined); // before the next system.run
        const closeAt = (entity, x) => closed({ closeSource: { entity }, block: cell(x) });
        closeAt(first, 10);
        assert.ok(!PC.viewers.get(first.id).over, "a neighbour is a different chest");
        closeAt(first, 9);
        assert.ok(PC.viewers.get(first.id).over, "the closing event can name the other half");
        G.step();
        closeAt(second, 8);
        const before = PC.stats.shuffles;
        seconds(4);
        assert.equal(PC.stats.shuffles - before, 1);
        assert.equal(PC.eyes.open(cell(9)), false);
        assert.ok(Array.from({ length: 27 }, (_, i) => box.getItem(i)).every((it) => !it));
    } finally { delete G.world.afterEvents.blockContainerClosed; }
});
