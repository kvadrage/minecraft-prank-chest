// What a tap on a chest does with every kind of thing in the hand, standing and sneaking; a button that stays down;
// what a hit costs worn armour. Mostly questions to the engine (INFO), so that the texts promise only what is true.
//   E2E_BOT_PORT=… BDS_CONTAINER=… BOT_PROTOCOL=… node drafts/v0.6/film/hand_check.mjs
import { sleep, serverLog, consoleCmd } from "../../../tests/e2e/bot/lib.mjs";
import { selectSlot } from "../../../tests/e2e/bot/items.mjs";
import { Hands, check, direct, finish, saw, show } from "./hands.mjs";

serverLog.start();
await sleep(400);
const bot = new Hands("DraftBot");
await bot.connect();
await sleep(1200);
await direct("mode", { mode: "Survival" });
consoleCmd("gamerule naturalregeneration false");
const opened = (t) => bot.since(t).filter((l) => l.n === "container_open").length;
const stand = (C) => direct("tp", { name: bot.name, x: C.x + 0.5, z: C.z - 1.8, yaw: 0, pitch: 30 });

const THINGS = ["", "iron_sword", "iron_axe", "bread", "golden_apple", "bone", "ender_pearl", "shield", "torch", "cobblestone", "chest", "water_bucket"]; // water last: it flows
const seen = {}, ARMOUR = process.env.ONLY === "armour";
for (const sneaking of ARMOUR ? [] : [false, true]) {
    for (const [i, thing] of THINGS.entries()) {
        const C = { x: i * 4, y: -60, z: sneaking ? 40 : 30 }, n = { ...C, z: C.z - 1 };
        await direct("chest", C);
        consoleCmd("clear DraftBot");
        await sleep(120);
        if (thing) consoleCmd(`replaceitem entity DraftBot slot.hotbar 0 ${thing} 5`);
        await stand(C);
        bot.sneaking = sneaking;
        await sleep(350);
        await selectSlot(bot, 0);
        const t = Date.now();
        await bot.tap(C);
        await sleep(450);
        const front = (await direct("block", n)).type.replace("minecraft:", ""), left = (await direct("total", { ...C, name: bot.name })).n;
        (seen[thing || "nothing"] ??= {})[sneaking ? "sneaking" : "standing"] = opened(t) ? "opens" : front !== "air" ? `puts ${front} in front` : `nothing (${show(left)})`;
        bot.closeWindows(t);
        await sleep(150);
        if (front !== "air") consoleCmd(`setblock ${n.x} ${n.y} ${n.z} air`);
    }
}
bot.sneaking = false;
for (const [k, v] of Object.entries(seen)) console.log("INFO", k.padEnd(13), "standing:", v.standing.padEnd(12), "sneaking:", v.sneaking);
if (!ARMOUR) check("standing opens it whatever is in the hand", Object.values(seen).every((v) => v.standing === "opens"));
if (!ARMOUR) check("sneaking opens it with an empty hand", seen.nothing.sneaking === "opens");

if (!ARMOUR) { // the button stays down after a tap that opened the chest: does the engine tell us again?
    const C = { x: 4, y: -60, z: 50 }, got = {};
    consoleCmd("clear DraftBot");
    for (const wait of [2, 4, 6, 8]) {
        await direct("chest", C);
        await stand(C);
        await sleep(400);
        const l = serverLog.lines.length, t = Date.now();
        await bot.tap(C);
        await sleep(wait * 50);
        await bot.tap(C, 2, "north", true);
        await sleep(500);
        got[wait] = [saw(l, "tap").map((e) => e.first), opened(t)];
        bot.closeWindows(t);
        await sleep(300);
    }
    console.log("INFO the button stays down, again after n ticks: [taps the script hears, windows]", show(got));
}
{ // armour
    for (const cause of ["contact", "magic", "none", "override", "entityAttack"]) {
        const wait = serverLog.waitFor((l) => l.includes(`"cause":"${cause}"`) && l.includes("wear"), 9000);
        await direct("armour", { name: bot.name, cause });
        const r = JSON.parse((await wait).split("DRAFT ")[1]);
        console.log("INFO five hits of half a heart in iron armour,", cause.padEnd(9), "health", r.health, "wear", show(r.wear), show(r.hit));
        await sleep(300);
    }
}
consoleCmd("gamerule naturalregeneration true");
bot.close();
finish();
