// V4: join packets, /give packets, placement without mob_equipment / without lookAt, wrong stack id, replaceitem,
// page-turn sound, position claims, command_request before the loading screen, count-0 request (kick).
import { connectBot, consoleCmd, consoleQuery, logMark, logSince, wait, until, j, selectSlot, useAir, useOnBlock, moveItem, closeContainer, answerForm, cancelForm, nextForm, buttonIndex, blockHash } from "./ver_lib.mjs";
const N = "BotVer", X = 74, Y = -60, Z = 29, CX = 76;
const out = (k, v) => console.log(`${k}: ${typeof v === "string" ? v : j(v)}`);
const q = async (c, ms = 500) => (await consoleQuery(c, ms)).filter((l) => !/^\s*$/.test(l)).join(" | ");
const plog = (m) => logSince(m).filter((l) => /PrankChest/.test(l)).join(" | ") || "-";
const H = { stone: blockHash("minecraft:stone"), chestW: blockHash("minecraft:chest", { "minecraft:cardinal_direction": "west" }) };
let bot = connectBot(N);
const t0 = Date.now();
await bot.spawned;
await wait(1500);
out("a join player_hotbar", bot.since(t0, "player_hotbar").map((x) => j(x.p)));
out("a inventory_content container fields", [...new Set(bot.since(t0, "inventory_content").map((x) => `w${x.p.window_id}:${j(x.p.container)}:${x.p.input.length}`))]);
consoleCmd(`tp ${N} ${X + 0.5} ${Y} ${Z + 0.5}`);
consoleCmd(`clear ${N}`);
consoleCmd(`deop ${N}`);
consoleCmd(`fill ${X - 2} ${Y} ${Z - 1} ${X + 4} ${Y + 1} ${Z + 1} air`);
consoleCmd('scriptevent prankchest_test:bot {"id":1,"op":"settings","set":{"debug":true}}'); // no command of ours switches the log on
await wait(1200);
// b. /give packets
let t = Date.now();
consoleCmd(`give ${N} minecraft:dirt 2`);
await wait(1200);
out("b give packets", bot.since(t).filter((x) => /inventory|sound/.test(x.name)).map((x) => x.name === "inventory_transaction"
  ? `inv_tx(${x.p.transaction.transaction_type}: ${x.p.transaction.actions.map((a) => `${a.source_type}${a.inventory_id !== undefined ? "/" + j(a.inventory_id) : ""}#${a.slot} ${bot.nameOf(a.old_item) ?? "air"}→${bot.nameOf(a.new_item) ?? "air"}x${a.new_item?.count ?? 0} sid ${a.new_item?.stack_id ?? "-"}`).join("; ")})`
  : x.name === "inventory_content" ? `inventory_content(w${x.p.window_id})` : x.name === "level_sound_event" ? `lse(${x.p.sound_id})` : x.name).join(", "));
consoleCmd(`give ${N} prankchest:prank_chest 5`);
await until(() => bot.findSlot("prankchest:prank_chest") === 1, 3000);
out("inv", bot.inv.slice(0, 3).map((it) => it && `${bot.nameOf(it)}x${it.count}`));
out("selected", bot.selected);
// c1. place without mob_equipment: server holds slot 0 (dirt); tx says slot 1 + prank chest
t = Date.now(); let m = logMark();
useOnBlock(bot, { x: CX, y: Y - 1, z: Z }, 1, { rid: H.stone, hotbarSlot: 1, heldItem: bot.inv[1] });
await wait(1200);
out("c1 no-select place: chest?", await q(`testforblock ${CX} ${Y} ${Z} chest`));
out("c1 log", plog(m));
out("c1 mainhand dirt?", await q(`testfor @a[name=${N},hasitem={item=dirt,location=slot.weapon.mainhand}]`));
out("c1 dirt anywhere placed?", await q(`testforblock ${CX} ${Y} ${Z} dirt`));
consoleCmd(`setblock ${CX} ${Y} ${Z} air`);
await wait(1500);
// c2. place with select but WITHOUT lookAt (yaw/pitch stay 0 → looking +z, horizontal)
selectSlot(bot, 1);
bot.yaw = 0; bot.pitch = 0;
await wait(600);
t = Date.now(); m = logMark();
useOnBlock(bot, { x: CX, y: Y - 1, z: Z }, 1, { rid: H.stone, look: false });
await wait(1200);
out("c2 no-lookAt place: chest?", await q(`testforblock ${CX} ${Y} ${Z} chest`));
out("c2 log", plog(m));
// c3. click_block with face 1 but click_pos {0,0,0} (not on the face)
consoleCmd(`setblock ${CX} ${Y} ${Z} air`);
await wait(1500);
m = logMark();
useOnBlock(bot, { x: CX, y: Y - 1, z: Z }, 1, { rid: H.stone, clickPos: { x: 0, y: 0, z: 0 } });
await wait(1200);
out("c3 click_pos 0,0,0 place: chest?", await q(`testforblock ${CX} ${Y} ${Z} chest`));
out("c3 log", plog(m));
consoleCmd(`setblock ${CX} ${Y} ${Z} air`);
await wait(1500);
// final chest for e/f
useOnBlock(bot, { x: CX, y: Y - 1, z: Z }, 1, { rid: H.stone });
await wait(1200);
out("chest placed", await q(`testforblock ${CX} ${Y} ${Z} chest`));
// f. replaceitem into the chest (console, cheats off)
out("f replaceitem", await q(`replaceitem block ${CX} ${Y} ${Z} slot.container 5 minecraft:stick 4`));
// e. open, wrong stack id
selectSlot(bot, 5);
await wait(400);
useOnBlock(bot, { x: CX, y: Y, z: Z }, 4, { rid: H.chestW });
const win = await until(() => bot.container(), 3000);
await wait(500);
out("e window slot 5", win && `${bot.nameOf(win[1].slots[5])}x${win[1].slots[5]?.count} sid ${win[1].slots[5]?.stack_id}`);
const real = win[1].slots[5];
win[1].slots[5] = { ...real, stack_id: real.stack_id + 999 };
const r = await Promise.race([moveItem(bot, "take", { type: "container", slot: 5 }, { type: "hotbar_and_inventory", slot: 6 }), wait(3000).then(() => null)]);
out("e wrong stack id response", r && { status: r.status, containers: r.containers?.length });
win[1].slots[5] = real;
const r2 = await moveItem(bot, "take", { type: "container", slot: 5 }, { type: "hotbar_and_inventory", slot: 6 });
out("e right stack id response", { status: r2.status, hotbar6: bot.inv[6] && `${bot.nameOf(bot.inv[6])}x${bot.inv[6].count}` });
out("e testfor stick hotbar 6", await q(`testfor @a[name=${N},hasitem={item=stick,location=slot.hotbar,slot=6,quantity=4}]`));
closeContainer(bot);
await wait(600);
// g. page-turn sound (op): book → main → "how"
consoleCmd(`op ${N}`);
consoleCmd(`prankchest:book ${N}`);
await until(() => bot.findSlot("prankchest:book") >= 0, 3000);
selectSlot(bot, bot.findSlot("prankchest:book"));
await wait(500);
let n = bot.forms.length;
useAir(bot);
let f = await nextForm(bot, n);
n = bot.forms.length; t = Date.now();
answerForm(bot, f.id, buttonIndex(f, "prankchest.book.btn.how"));
f = await nextForm(bot, n);
await wait(300);
out("g page turn sounds", bot.sounds.filter((s) => s.t >= t).map((s) => `${s.kind}:${s.name}@${s.x},${s.y},${s.z} vol ${s.volume}`));
out("g bot eye pos", bot.pos);
if (f) cancelForm(bot, f.id);
// h. position claim: claim +2 x without moving
const before = { ...bot.pos };
t = Date.now();
bot.pos = { ...bot.pos, x: bot.pos.x + 2 };
await wait(1500);
out("h corrections", bot.since(t, "correct_player_move_prediction").slice(0, 2).map((x) => j({ pos: x.p.position, type: x.p.prediction_type })));
out("h server sees bot at x 74.5?", await q(`testfor @a[name=${N},x=74,y=-61,z=29,dx=1,dy=2,dz=1]`));
out("h server sees bot at x 76.5?", await q(`testfor @a[name=${N},x=76,y=-61,z=29,dx=1,dy=2,dz=1]`));
out("h bot.pos now", bot.pos);
bot.pos = before;
await wait(800);
// cleanup chest
consoleCmd(`setblock ${CX} ${Y} ${Z} air`);
consoleCmd(`deop ${N}`);
// i. count-0 request → kick?
let kick = null;
bot.c.on("kick", (k) => { kick = k; });
bot.c.queue("item_stack_request", { requests: [{ request_id: bot.nextReq, actions: [{ type_id: "take", count: 0, source: { slot_type: { container_id: "hotbar_and_inventory" }, slot: 7, stack_id: 0 },
  destination: { slot_type: { container_id: "cursor" }, slot: 0, stack_id: 0 } }], custom_names: [], cause: -1 }] });
await wait(2500);
out("i count-0 request", { kick });
consoleCmd(`clear ${N}`);
consoleCmd("scriptevent prankchest:debug off");
bot.close();
await wait(9000);
// j. command_request before the loading screen (op), no auth stream
bot = connectBot(N, { loadingScreen: [], authInput: false });
let cmdOut = [];
bot.c.on("command_output", (p) => cmdOut.push(j(p.output).slice(0, 200)));
await bot.spawned;
await wait(1500);
consoleCmd(`op ${N}`);
await wait(1500);
bot.c.queue("command_request", { command: "/prankchest:status", origin: { type: "player", uuid: bot.c.profile.uuid, request_id: "", player_entity_id: 0n }, internal: false, version: "latest" });
bot.c.queue("text", { type: "chat", category: "authored", needs_translation: false, source_name: N, message: "verbot chat test", xuid: "", platform_chat_id: "", has_filtered_message: false });
await wait(1500);
out("j command_output (no loading screen)", cmdOut);
out("j chat in server log", (await q("list", 400)));
consoleCmd(`deop ${N}`);
await wait(300);
bot.close();
await wait(500);
process.exit(0);
