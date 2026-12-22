// The face on a double chest: in the middle of the right two blocks, in all directions and in a row of chests; the bite
// there; and the half heart that comes back.
//   E2E_BOT_PORT=… BDS_CONTAINER=… BOT_PROTOCOL=… node drafts/v0.6/film/wide_check.mjs
import { sleep, serverLog, consoleCmd } from "../../../tests/e2e/bot/lib.mjs";
import { Hands, check, direct, finish, saw } from "./hands.mjs";

serverLog.start();
await sleep(400);
const bot = new Hands("DraftBot");
await bot.connect();
await sleep(1200);
await direct("mode", { mode: "Survival" });
consoleCmd("gamerule naturalregeneration false");
await direct("tp", { name: bot.name, x: 14, y: -60, z: 22, yaw: 0, pitch: 20 });
await sleep(400);
const faceOf = async (cell) => {
    await direct("act", { ...cell, act: "rest", ticks: 40 });
    const f = (await direct("faces")).faces[0];
    await direct("hide", cell);
    return f && { x: f.at.x - cell.x, z: f.at.z - cell.z, wide: f.wide, facing: f.facing };
};
const is = (f, x, z, wide) => f && Math.abs(f.x - x) < 0.01 && Math.abs(f.z - z) < 0.01 && f.wide === wide;
for (const [i, facing] of ["north", "south", "east", "west"].entries()) {
    const A = { x: 4 + i * 5, y: -60, z: 30 }, side = /east|west/.test(facing), B = side ? { ...A, z: A.z + 1 } : { ...A, x: A.x + 1 };
    await direct("double", { ...A, facing });
    const a = await faceOf(A), b = await faceOf(B);
    check(`a double chest that looks ${facing}: the face is in the middle, from either half`, side ? is(a, 0.5, 1, true) && is(b, 0.5, 0, true) : is(a, 1, 0.5, true) && is(b, 0, 0.5, true), { a, b });
}
{ // two double chests side by side: each half finds its own other half
    const R = { x: 6, y: -60, z: 36 }, items = [[0, "minecraft:stone", 3]];
    await direct("double", R);
    await direct("double", { ...R, x: R.x + 2 });
    for (const [n, fill] of [["empty", []], ["with things in both", items]]) {
        for (const x of [0, 2]) await direct("put", { ...R, x: R.x + x, items: fill });
        const f = [];
        for (const i of [0, 1, 2, 3]) f.push(await faceOf({ ...R, x: R.x + i }));
        check(`a row of two double chests, ${n}: everybody finds the right half`, is(f[0], 1, 0.5, true) && is(f[1], 0, 0.5, true) && is(f[2], 1, 0.5, true) && is(f[3], 0, 0.5, true), f);
        const left = await direct("box", R);
        check(`… and nothing stays behind in them (${n})`, left.items.length === fill.length, left);
    }
}
{ // the bite on a double chest
    const C = { x: 20, y: -60, z: 40 };
    await direct("double", { ...C, kind: "bite" });
    await direct("tp", { name: bot.name, x: C.x + 0.5, y: -60, z: C.z - 1.8, yaw: 0, pitch: 30 });
    await sleep(500);
    const l = serverLog.lines.length, t = Date.now();
    await bot.tap(C);
    await sleep(250);
    const f = (await direct("faces")).faces[0];
    await sleep(1300);
    const p = await direct("player", { name: bot.name });
    check("a bite: the wide face, one hurt", f?.wide === true && f.act === "bite" && saw(l, "hurt").length === 1 && !bot.since(t).some((x) => x.n === "container_open"), { f, hurt: saw(l, "hurt") });
    check("the half heart is back", p.health === 20, p.health);
    check("the game was told to show the hurt", bot.since(t).some((x) => x.n === "entity_event" && x.p.event_id === "hurt_animation" && String(x.p.runtime_entity_id) === String(bot.runtimeId)));
    await bot.tap({ ...C, x: C.x + 1 });
    await sleep(500);
    check("the other half opens it", bot.since(t).some((x) => x.n === "container_open"));
    bot.closeWindows(t);
}
consoleCmd("gamerule naturalregeneration true");
bot.close();
finish();
