// A bite that hurts for a moment and costs nothing: the half heart comes back. What does the player's game hear of it?
// And a few questions about players: what they remember, what a tap of a visitor or a spectator does.
//   E2E_BOT_PORT=… BDS_CONTAINER=… BOT_PROTOCOL=… node drafts/v0.6/film/sting_check.mjs
import { sleep, serverLog, consoleCmd } from "../../../tests/e2e/bot/lib.mjs";
import { Hands, check, direct, finish, saw, show } from "./hands.mjs";

serverLog.start();
await sleep(400);
const bot = new Hands("DraftBot");
await bot.connect();
await sleep(1200);
await direct("mode", { mode: "Survival" });
consoleCmd("gamerule naturalregeneration false");
await direct("tp", { name: bot.name, x: 10.5, y: -60, z: 20.5, yaw: 0, pitch: 0 });
await sleep(400);
const heard = (t) => bot.since(t).flatMap((l) => {
    if (l.n === "entity_event" && String(l.p.runtime_entity_id) === String(bot.runtimeId)) return [`event ${l.p.event_id}`];
    if (l.n === "update_attributes" && String(l.p.runtime_entity_id) === String(bot.runtimeId)) return l.p.attributes.filter((a) => /health|absorption/.test(a.name)).map((a) => `${a.name.replace("minecraft:", "")} ${a.current}`);
    if (l.n === "set_health") return [`set_health ${l.p.health}`];
    return [];
});
for (const [name, args] of [["at once", {}], ["2 ticks later", { after: 2 }], ["10 ticks later", { after: 10 }], ["with four hearts", { health: 8, after: 2 }], ["with golden hearts", { effect: "absorption", after: 2 }]]) {
    consoleCmd("effect DraftBot clear");
    await sleep(700);
    const t = Date.now(), got = serverLog.waitFor((l) => l.includes('"low":'), 9000);
    await direct("sting", { name: bot.name, ...args });
    const r = JSON.parse((await got).split("DRAFT ")[1]);
    await sleep(400);
    console.log("INFO", name.padEnd(20), show({ before: r.before, hit: r.hit, low: r.low, now: r.now }), "the game hears:", heard(t).join(", ") || "nothing");
    if (name === "at once" || name === "2 ticks later") check(`${name}: the hurt is seen, the hearts are back`, heard(t).some((x) => /hurt/.test(x)) && r.now === r.before, r);
}
{ // whom must a chest not play with? Taps of spectators arrive too (and of visitors: seen in another add-on)
    const C = { x: 10, y: -60, z: 30 }, level = (await direct("player", { name: bot.name })).level;
    for (const mode of ["Survival", "Adventure", "Spectator"]) {
        await direct("chest", { ...C, kind: "bite" });
        await direct("mode", { mode });
        await direct("tp", { name: bot.name, x: C.x + 0.5, z: C.z - 1.8, yaw: 0, pitch: 30 });
        await sleep(600);
        const l = serverLog.lines.length, t = Date.now(), opened = () => bot.since(t).filter((x) => x.n === "container_open").length;
        await bot.tap(C);
        await sleep(1500);
        const bitten = saw(l, "hurt").length;
        await bot.tap(C);
        await sleep(600);
        console.log("INFO", `level ${level}, ${mode}:`, "the script hears", saw(l, "tap").length, "of 2 taps, bites", bitten, "windows", opened());
        bot.closeWindows(t);
    }
    await direct("mode", { mode: "Survival" });
}
consoleCmd("gamerule naturalregeneration true");
bot.close();
finish();
