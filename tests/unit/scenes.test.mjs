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
const SCRIPTS = join(process.env.E2E_SOURCE || fileURLToPath(new URL("../..", import.meta.url)), "src/behavior_pack/scripts"); // all.mjs tests a copy
const OW = "minecraft:overworld", BOOK = "prankchest:book";

let loads = 0;
const commands = new Map();
/** The world is opened, and the add-on has made sure that it is alone in it. */
async function open(...players) {
    commands.clear();
    const { __internals } = await import(`${pathToFileURL(join(SCRIPTS, "main.js")).href}?scene=${++loads}`);
    G.system.beforeEvents.startup.fire({ customCommandRegistry: { registerEnum() {}, registerCommand: (c, run) => commands.set(c.name, run) } });
    G.world.afterEvents.worldLoad.fire({});
    for (const p of players) enter(p);
    seconds(6);
    return __internals;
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
const fill = (p) => { for (let i = 0; i < p.inv.size; i++) p.inv.setItem(i, new G.ItemStack("minecraft:cobblestone", 64)); };
const books = (p) => Array.from({ length: p.inv.size }, (_, i) => p.inv.getItem(i)?.typeId).filter((id) => id === BOOK).length;
/** What has been said to somebody since the last call, as text keys. */
const read = (p) => {
    const lines = G.log.filter((l) => l.startsWith(`chat ${p.id} `)).map((l) => JSON.parse(l.slice(`chat ${p.id} `.length)).translate.replace("prankchest.", ""));
    G.log.splice(0, G.log.length, ...G.log.filter((l) => !l.startsWith(`chat ${p.id} `)));
    return lines;
};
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

scene("an operator who was promised the first P-Book gets one, though another operator was quicker", async () => {
    const host = person("Host", true), friend = person("Friend", true);
    fill(host);
    await open(host);
    assert.deepEqual([books(host), read(host).filter((k) => k.startsWith("book."))], [0, ["book.full"]]);
    enter(friend);
    seconds(5);
    assert.deepEqual([books(friend), read(friend).filter((k) => k.startsWith("book."))], [1, ["book.welcome"]]);
    host.inv.setItem(7, undefined);
    seconds(5);
    assert.deepEqual([books(host), read(host), books(friend)], [1, ["book.got"], 1]);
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
});
