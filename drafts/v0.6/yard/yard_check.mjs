// Plays the yard with a real client's packets: bite, bone, and what the shuffle chests do after somebody has moved something.
//   YARD=1 TAG=-yard PORT=19142 drafts/v0.6/scene.sh start bots
//   E2E_BOT_PORT=19142 BDS_CONTAINER=prankchest-draft-bots-yard BOT_PROTOCOL=1.26.60 node drafts/v0.6/yard/yard_check.mjs
import { sleep, serverLog, consoleCmd } from "../../../tests/e2e/bot/lib.mjs";
import { blockHash, selectSlot } from "../../../tests/e2e/bot/items.mjs";
import { Hands, check, finish } from "../film/hands.mjs";

let seq = Date.now() % 1e6;
async function look() {
    const id = String(++seq), got = serverLog.waitFor((l) => l.includes(`YARD {"id":"${id}"`), 8000);
    consoleCmd(`scriptevent yard:look ${id}`);
    const l = await got;
    return JSON.parse(l.slice(l.indexOf("YARD ") + 5));
}
const chest = async (x) => (await look()).out.find((c) => c.x === x);
const cells = (c, from = 0, to = 27) => c.slots.filter(([i]) => i >= from && i < to).map(([i]) => i - from).join();
const things = (c) => c.slots.map(([, id, n]) => `${id}*${n}`).sort().join();
const SMILE = "2,6,10,16,20,21,22,23,24"; // the picture for nine stacks

serverLog.start();
await sleep(400);
const bot = new Hands("DraftBot");
await bot.connect();
await sleep(2500);
{
    const p = (await look()).players[0];
    check("a visitor stands in front of the wall and has a bone", Math.abs(p.at.x - 199.5) < 0.1 && Math.abs(p.at.z - 201.5) < 0.1 && bot.findSlot("minecraft:bone") === 1, p);
    check("they are told what this is", bot.chat.some((c) => JSON.stringify(c).includes("Пробный дворик")) || (await sleep(1500), bot.chat.some((c) => JSON.stringify(c).includes("Пробный дворик"))));
}
const slots = [], pending = new Map();
let w, request = -1, windows = 0;
bot.packetHooks.push((n, p) => {
    if (n === "container_open") { w = String(p.window_id); windows++; }
    else if (n === "inventory_content" && String(p.window_id) === w) p.input.forEach((it, i) => { slots[i] = it.network_id ? it : null; });
    else if (n === "item_stack_response") for (const r of p.responses) { pending.get(r.request_id)?.(r.status === "ok" ? r : undefined); pending.delete(r.request_id); }
});
const spot = (type, slot, id) => ({ slot_type: { container_id: type }, slot, stack_id: id ?? 0 });
function click(type_id, count, source, destination) {
    const id = (request -= 2);
    bot.client.queue("item_stack_request", { requests: [{ request_id: id, actions: [{ type_id, legacy_type_id: { take: 0, place: 1 }[type_id], count, source, destination }], custom_names: [], cause: -1 }] });
    return Promise.race([new Promise((r) => pending.set(id, r)), sleep(600)]);
}
async function stand(x) { consoleCmd(`tp DraftBot ${x + 0.5} -60 203.2 0 30`); await sleep(600); }
/** Tap the chest at x and say whether its window opened. */
async function tap(x, wait = 700) { const t = Date.now(), n = windows; await bot.tap({ x, y: -60, z: 205 }); await sleep(wait); return { opened: windows > n, t }; }
/** In the open window: the stack of slot `from` goes to slot `to`. */
async function move(from, to) {
    const s = slots[from], r = await click("take", s.count, spot("container", from, s.stack_id), spot("cursor", 0));
    const id = r?.containers?.find((c) => c.slot_type.container_id === "cursor")?.slots[0].item_stack_id;
    return !!r && !!(await click("place", s.count, spot("cursor", 0, id), spot("container", to)));
}
async function away(t, ms = 3800) { bot.closeWindows(t); await sleep(1100); bot.yaw = 180; bot.pitch = 0; await sleep(ms); }

{ // the biting chest, single and double
    for (const x of [205, 202]) {
        await stand(x);
        const one = await tap(x, 1500), hurt = bot.since(one.t).some((l) => l.n === "add_entity"), health = (await look()).players[0].health;
        await stand(x);
        const two = await tap(x);
        check(`chest ${x}: a bite, the window stays shut, no health lost; the next tap opens it`, !one.opened && hurt && health === 20 && two.opened, { one, hurt, health, two });
        bot.closeWindows(two.t);
        await sleep(300);
    }
    check("after the first bite they are told", bot.chat.some((c) => JSON.stringify(c).includes("кусается")));
    await sleep(15500);
    await stand(205);
    await selectSlot(bot, 1);
    const bone = await tap(205, 500), act = (await chest(205)).act;
    await sleep(1800);
    consoleCmd("clear DraftBot bone"); // selectSlot() can't choose an empty slot
    await stand(205);
    const after = await tap(205);
    check("a bone: it licks, nothing opens; then it lets them in", !bone.opened && act === "lick" && after.opened, { bone, act, after });
    bot.closeWindows(after.t);
    await sleep(300);
}
{ // the shuffle chest
    await stand(197);
    let before = await chest(197), t = await tap(197);
    await away(t.t);
    check("opened and shut again, nothing changed: it leaves everything in place", t.opened && cells(await chest(197)) === cells(before), await chest(197));
    await stand(197);
    bot.sneaking = true;
    await sleep(300);
    t = await tap(197);
    const sneaked = await move(0, 12);
    bot.sneaking = false;
    await away(t.t);
    check("opened sneaking: it stays as it was left", t.opened && sneaked && cells(await chest(197)) === "1,2,3,4,5,6,7,8,12", { t, sneaked, cells: cells(await chest(197)) });
    await stand(197);
    t = await tap(197);
    const moved = await move(1, 13);
    await sleep(2500);
    const open = cells(await chest(197));
    check("not while the window is open", moved && open === "2,3,4,5,6,7,8,12,13", { moved, open });
    await away(t.t);
    const after = await chest(197);
    check("shut and turned away: a smile, the same nine stacks", cells(after) === SMILE && things(after) === things(before), after);
    // the double one: only the upper three rows are its own
    await stand(194);
    before = await chest(194);
    t = await tap(194);
    const m2 = await move(0, 20);
    await away(t.t);
    const big = await chest(194);
    check("double chest: the upper three rows are a smile, the lower three as they were", m2 && cells(big) === SMILE && cells(big, 27, 54) === cells(before, 27, 54) && things(big) === things(before), big);
    await stand(197); // something moved, shut, opened again without a change, then turned away
    t = await tap(197);
    const m4 = await move(2, 0);
    bot.closeWindows(t.t);
    await sleep(500);
    t = await tap(197);
    await away(t.t);
    check("opened a second time before it was unseen: the first change still counts", m4 && t.opened && cells(await chest(197)) === SMILE, await chest(197));
    await stand(193); // the other half's block arms it too
    t = await tap(193);
    const m3 = await move(2, 0);
    await away(t.t);
    const via = await chest(194);
    check("opened at the other block: the same", t.opened && m3 && cells(via) === SMILE && things(via) === things(before), via);
}
{ // the button puts everything back
    await stand(199);
    await bot.tap({ x: 199, y: -59, z: 205 }, 2, "north", false, blockHash("minecraft:wooden_button", { button_pressed_bit: false, facing_direction: 2 }));
    await sleep(1200);
    const all = (await look()).out;
    check("the button: everything as in the beginning", all.length === 4 && all.every((c) => cells(c) === "0,1,2,3,4,5,6,7,8"), all.map((c) => [c.x, cells(c)]));
}
const errors = serverLog.lines.filter((l) => /\[Scripting\].*(Error|error)/.test(l));
check("no error in the log", !errors.length, errors.slice(0, 3));
bot.close();
finish();
