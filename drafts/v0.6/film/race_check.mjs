// Somebody clicks in the window of a chest that is rearranged every tick. The design never shuffles an open chest; this is
// the net under it: nothing may be lost or doubled even then.
//   E2E_BOT_PORT=… BDS_CONTAINER=… BOT_PROTOCOL=… node drafts/v0.6/film/race_check.mjs
import { sleep, serverLog, consoleCmd } from "../../../tests/e2e/bot/lib.mjs";
import { Hands, check, direct, finish } from "./hands.mjs";

serverLog.start();
await sleep(400);
const bot = new Hands("DraftBot"), C = { x: 20, y: -60, z: 60 };
await bot.connect();
await sleep(1200);
await direct("mode", { mode: "Survival" });
consoleCmd("clear DraftBot");
const ids = ["diamond", "iron_ingot", "bread", "torch", "oak_log", "coal", "apple", "stone", "stick", "emerald", "gold_ingot", "string"];
await direct("chest", { ...C, items: ids.map((n, i) => [i, `minecraft:${n}`, 10 + i]) });
await direct("tp", { name: bot.name, x: 20.5, z: 58.2, yaw: 0, pitch: 30 });
await sleep(700);
const before = (await direct("total", { ...C, name: bot.name })).n;

const slots = []; // what the client believes is in the window
let cursor = null, w, ok = 0, refused = 0, request = -1;
bot.packetHooks.push((n, p) => {
    if (n === "container_open") w = String(p.window_id);
    else if (n === "inventory_content" && String(p.window_id) === w) p.input.forEach((it, i) => { slots[i] = it.network_id ? it : null; });
    else if (n === "inventory_slot" && String(p.window_id) === w) slots[p.slot] = p.item?.network_id ? p.item : null;
    else if (n === "inventory_slot" && String(p.window_id) === "ui" && p.slot === 0) cursor = p.item?.network_id ? p.item : null;
    else if (n === "item_stack_response") for (const r of p.responses) { if (r.status === "ok") ok++; else refused++; pending.get(r.request_id)?.(r.status === "ok" ? r : undefined); pending.delete(r.request_id); }
});
const pending = new Map();
const spot = (type, slot, id) => ({ slot_type: { container_id: type }, slot, stack_id: id ?? 0 });
function click(type_id, count, source, destination) {
    const id = (request -= 2);
    // protocol 1.26.60 names the action twice; without the second one the server throws the bot out
    bot.client.queue("item_stack_request", { requests: [{ request_id: id, actions: [{ type_id, legacy_type_id: { take: 0, place: 1 }[type_id], count, source, destination }], custom_names: [], cause: -1 }] });
    return Promise.race([new Promise((r) => pending.set(id, r)), sleep(400)]);
}
const newId = (r, type) => r?.containers?.find((c) => c.slot_type.container_id === type)?.slots[0];
await bot.tap(C);
await sleep(700);
const opened = w !== undefined && slots.filter(Boolean).length === ids.length;
await direct("storm", { ...C, ticks: 260 });
const end = Date.now() + 13500;
let taken = 0, put = 0;
while (Date.now() < end) { // take a stack or a part of it, put it down somewhere else, as fast as the server answers
    if (!cursor) {
        const full = slots.flatMap((s, i) => (s ? [i] : [])), i = full[Math.floor(Math.random() * full.length)], s = slots[i];
        const n = Math.random() < 0.5 ? s.count : Math.ceil(s.count / 2), r = await click("take", n, spot("container", i, s.stack_id), spot("cursor", 0));
        if (r) { taken++; cursor = { ...s, count: n, stack_id: newId(r, "cursor")?.item_stack_id }; }
    } else {
        const free = slots.flatMap((s, i) => (s ? [] : [i])), i = free[Math.floor(Math.random() * free.length)];
        const r = await click("place", cursor.count, spot("cursor", 0, cursor.stack_id), spot("container", i));
        if (r) { put++; cursor = null; }
    }
    await sleep(10);
}
await sleep(400);
bot.closeWindows(0);
await sleep(700);
const after = (await direct("total", { ...C, name: bot.name })).n;
check("the window was open and many clicks got through while it was rearranged", opened && taken > 8 && put > 8, { opened, taken, put, ok, refused });
check("nothing lost, nothing doubled", JSON.stringify(before) === JSON.stringify(after), { before, after });
bot.close();
finish();
