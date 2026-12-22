// Does the chest still work while the picture stands in its cell? Do things with insides survive a shuffle?
// Who does the engine say has a chest open? (server: drafts/v0.6/scene.sh start bots)
//   E2E_BOT_PORT=19141 BDS_CONTAINER=prankchest-draft-bots BOT_PROTOCOL=1.26.60 node drafts/v0.6/film/cell_check.mjs
import { sleep, serverLog, consoleCmd } from "../../../tests/e2e/bot/lib.mjs";
import { blockHash, selectSlot } from "../../../tests/e2e/bot/items.mjs";
import { Hands, check, direct, finish, saw, show } from "./hands.mjs";

serverLog.start();
await sleep(400);
const bot = new Hands("DraftBot");
await bot.connect();
await sleep(1200);
await direct("mode", { mode: "Survival" });
consoleCmd("clear DraftBot");
consoleCmd("give DraftBot cobblestone 20");
const go = (x, z, yaw = 0, y = -60) => direct("tp", { name: bot.name, x, y, z, yaw, pitch: 30 });
const opened = (t) => bot.since(t).filter((l) => l.n === "container_open");
await go(20.5, 18.2);
await sleep(700);

{ // 1. the chest under the picture opens from every side
    const C = { x: 20, y: -60, z: 20 };
    await direct("chest", { ...C, items: [[0, "minecraft:diamond", 3]] }); // of no kind: nobody takes the picture away
    await direct("act", { ...C, act: "peek" });
    const got = {};
    for (const [side, face, x, z, yaw] of [["front", 2, 20.5, 18.2, 0], ["top", 1, 20.5, 18.4, 0], ["left", 5, 22.4, 20.5, 90], ["right", 4, 18.6, 20.5, -90], ["back", 3, 20.5, 22.6, 180]]) {
        await go(x, z, yaw);
        await sleep(350);
        const t = Date.now();
        await bot.tap(C, face);
        await sleep(500);
        got[side] = [opened(t).length, (await direct("faces")).faces.length];
        bot.closeWindows(t);
        await sleep(250);
    }
    check("the chest opens from every side while the picture stands", Object.values(got).every(([o, f]) => o === 1 && f === 1), got);
    await direct("hide", C);
}
{ // 2. hoppers work under and over the picture
    const at = { under: [24, -59], over: [26, -60], underBare: [28, -59], overBare: [30, -60] }; // chest cells; bare = no picture
    for (const [k, [x, y]] of Object.entries(at)) {
        const under = y === -59, hopper = { x, y: under ? -60 : -59, z: 20 };
        consoleCmd(`setblock ${x} -58 20 air`);
        await direct("chest", { x, y, z: 20, items: under ? [[0, "minecraft:diamond", 9]] : [] });
        if (!k.endsWith("Bare")) await direct("act", { x, y, z: 20, act: "peek" });
        consoleCmd(`setblock ${hopper.x} ${hopper.y} ${hopper.z} hopper ["facing_direction"=0]`);
        if (!under) consoleCmd(`replaceitem block ${hopper.x} ${hopper.y} ${hopper.z} slot.container 0 diamond 9`);
    }
    await sleep(2600);
    const n = {};
    for (const [k, [x, y]] of Object.entries(at)) n[k] = (await direct("box", { x, y, z: 20 })).items.reduce((s, i) => s + i[2], 0);
    check("a hopper under it pulls, a hopper over it pushes, as fast as without the picture", n.under < 6 && n.over > 3 && Math.abs(n.under - n.underBare) < 3 && Math.abs(n.over - n.overBare) < 3, n);
    for (const [x, y] of Object.values(at)) await direct("hide", { x, y, z: 20 });
}
{ // 3. the chest is gone, the picture is still there: can somebody build in that cell?
    const res = {};
    await selectSlot(bot, bot.findSlot("minecraft:cobblestone"));
    for (const [k, x, face] of [["with the picture", 34, true], ["without", 38, false]]) {
        const C = { x, y: -60, z: 20 }, floor = await direct("block", { ...C, y: -61 });
        await direct("chest", C);
        if (face) await direct("act", { ...C, act: "peek" });
        await go(x + 0.5, 17.9);
        await sleep(400);
        consoleCmd(`setblock ${x} -60 20 air`);
        await sleep(150);
        await bot.tap({ x, y: -61, z: 20 }, 1, "north", false, blockHash(floor.type, floor.states));
        await sleep(400);
        res[k] = [(await direct("block", C)).type, (await direct("faces")).faces.length];
        await direct("hide", C);
    }
    // so the picture has to go in the same tick as the chest
    check("a picture left over keeps others from building in its cell", res["with the picture"][0] === "minecraft:air" && res.without[0] === "minecraft:cobblestone", res);
}
{ // 4. sneaking with a block in the hand: the block goes in front of the chest, as always; standing: a bite, no block
    const C = { x: 42, y: -60, z: 20 }, cobble = () => bot.inv.reduce((n, i) => n + (bot.nameOf(i) === "minecraft:cobblestone" ? i.count : 0), 0);
    await direct("chest", { ...C, kind: "bite", items: [[0, "minecraft:diamond", 3]] });
    await go(42.5, 17.5);
    await sleep(400);
    let l = serverLog.lines.length, t = Date.now();
    await bot.tap(C);
    await sleep(1300);
    const bitten = [saw(l, "hurt").length, (await direct("block", { ...C, z: 19 })).type, opened(t).length];
    await direct("calm", C);
    await go(42.5, 17.5);
    bot.sneaking = true;
    await sleep(500);
    l = serverLog.lines.length; t = Date.now();
    await bot.tap(C);
    await sleep(700);
    const sneaking = [saw(l, "hurt").length, (await direct("block", { ...C, z: 19 })).type, opened(t).length];
    bot.sneaking = false;
    check("a block in the hand: standing = a bite and no block, sneaking = the block in front, no bite, no window",
        show([bitten, sneaking]) === show([[1, "minecraft:air", 0], [0, "minecraft:cobblestone", 0]]), { bitten, sneaking, left: cobble() });
}
{ // 5. things with insides: the same after five shuffles, item by item as a client gets them
    const B = { x: 50, y: -60, z: 20 };
    /** One stack as a client gets it. Bundles without their passing ids; what is in them is bundle_check.mjs's business. */
    const plain = (it) => {
        const c = structuredClone({ ...it, stack_id: undefined, has_stack_id: undefined }), v = c.extra?.nbt?.nbt?.value;
        if (v?.storage_item_component_content || v?.bundle_id) for (const k of ["bundle_id", "bundle_weight", "storage_item_component_content"]) delete v[k];
        return show(c);
    };
    const made = await direct("box12", B);
    console.log("INFO the box", show(made.items.map((i) => i[1])));
    await go(50.5, 18.2);
    await sleep(500);
    const look = async () => {
        const t = Date.now();
        await bot.tap(B);
        await sleep(700);
        const pk = bot.since(t), w = pk.find((l) => l.n === "container_open")?.p.window_id;
        const main = pk.filter((l) => l.n === "inventory_content" && String(l.p.window_id) === String(w)).at(-1);
        bot.closeWindows(t);
        await sleep(300);
        return (main?.p.input ?? []).map((it) => (it.network_id ? plain(it) : ""));
    };
    const a = await look();
    for (let i = 0; i < 5; i++) await direct("rearrange", B);
    const b = await look(), sorted = (x) => show([...x].sort());
    check("twelve awkward stacks (books, maps, a locked and a worn one …) are the same after five shuffles, only elsewhere", a.filter(Boolean).length === 12 && sorted(a) === sorted(b) && show(a) !== show(b),
        sorted(a) === sorted(b) ? undefined : { gone: a.filter((x) => !b.includes(x)), came: b.filter((x) => !a.includes(x)) });
}
{ // 6. which half the engine names, and what it says when somebody leaves with the window open
    await direct("double", { x: 56, y: -60, z: 20 });
    await go(57, 18.2);
    await sleep(500);
    const named = {};
    for (const x of [56, 57]) {
        const t = Date.now(), l = serverLog.lines.length;
        await bot.tap({ x, y: -60, z: 20 });
        await sleep(600);
        named[x] = { window: opened(t).map((o) => o.p.coordinates.x), event: saw(l, "blockContainerOpened").map((e) => e.at.x) };
        bot.closeWindows(t);
        await sleep(400);
        named[x].closed = saw(l, "blockContainerClosed").map((e) => e.at.x);
    }
    console.log("INFO a double chest at 56|57, tapped at:", show(named));
    let l = serverLog.lines.length;
    await bot.tap({ x: 56, y: -60, z: 20 });
    await sleep(500);
    consoleCmd("kill DraftBot");
    await sleep(900);
    console.log("INFO dies with the window open:", show(saw(l).filter((e) => /Container/.test(e.what))));
}
bot.close();
await sleep(500);
{
    const gone = new Hands("DraftGone");
    await gone.connect();
    await sleep(1200);
    await direct("tp", { name: gone.name, x: 57, y: -60, z: 18.2, yaw: 0, pitch: 30 });
    await sleep(600);
    const l = serverLog.lines.length;
    await gone.tap({ x: 57, y: -60, z: 20 });
    await sleep(500);
    gone.close();
    await sleep(1500);
    console.log("INFO leaves the world with the window open:", show(saw(l).filter((e) => /Container/.test(e.what))));
}
finish();
