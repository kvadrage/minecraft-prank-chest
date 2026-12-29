// V3: block ids, click_block placement (dirt, prank chest), registration, rid-0 rejection, book taps (op/member),
// chest open/close, item_stack_request, downgrade + sounds.
import { connectBot, consoleCmd, consoleQuery, logMark, logSince, wait, until, j, selectSlot, useAir, useOnBlock, moveItem, closeContainer, answerForm, cancelForm, nextForm, buttons, blockHash } from "./ver_lib.mjs";
const N = "BotVer", X = 74, Y = -60, Z = 29; // bot feet at X+.5, Y, Z+.5
const CX = 76; // chest at CX, Y, Z
const out = (k, v) => console.log(`${k}: ${typeof v === "string" ? v : j(v)}`);
const q = async (c, ms = 500) => (await consoleQuery(c, ms)).filter((l) => !/^\s*$/.test(l)).join(" | ");
const pk = (bot, t, skip = []) => bot.since(t).filter((x) => !skip.includes(x.name)).map((x) => {
  const p = x.p;
  switch (x.name) {
    case "update_block": return `update_block@${p.position.x},${p.position.y},${p.position.z}=${p.block_runtime_id}`;
    case "inventory_content": return `inventory_content(w${p.window_id},${p.input.length})`;
    case "inventory_slot": return `inventory_slot(w${p.window_id}#${p.slot}=${bot.nameOf(p.item)}x${p.item?.count ?? 0})`;
    case "container_open": return `container_open${j({ w: p.window_id, type: p.window_type, at: p.coordinates, rid: p.runtime_entity_id })}`;
    case "container_close": return `container_close${j(p)}`;
    case "block_event": return `block_event${j(p)}`;
    case "level_sound_event": return `lse(${p.sound_id}@${p.position.x},${p.position.y},${p.position.z} extra ${p.extra_data})`;
    case "play_sound": return `play_sound${j(p)}`;
    case "modal_form_request": return `form#${p.form_id}`;
    case "player_hotbar": return `player_hotbar${j(p)}`;
    case "item_stack_response": return `isr${j(p.responses.map((r) => ({ s: r.status, id: r.request_id, c: r.containers?.map((c) => ({ t: c.slot_type.container_id, s: c.slots.map((s) => [s.slot, s.count, s.item_stack_id]) })) })))}`;
    case "inventory_transaction": return `inv_tx(${p.transaction.transaction_type})`;
    default: return x.name;
  }
}).join(", ");
const plog = (m) => logSince(m).filter((l) => /PrankChest|placed|Registered/.test(l)).join(" | ") || "-";
const bot = connectBot(N);
await bot.spawned;
await wait(1500);
out("status before", await q("prankchest:status", 600));
consoleCmd(`tp ${N} ${X + 0.5} ${Y} ${Z + 0.5}`);
consoleCmd(`clear ${N}`);
consoleCmd(`deop ${N}`);
consoleCmd(`fill ${X - 2} ${Y} ${Z - 1} ${X + 4} ${Y + 1} ${Z + 1} air`);
consoleCmd('scriptevent prankchest_test:bot {"id":1,"op":"settings","set":{"debug":true}}'); // no command of ours switches the log on
await wait(1200);

// ── 1. Block network ids: blockHash vs update_block (setblock next to the bot)
const H = { air: blockHash("minecraft:air"), stone: blockHash("minecraft:stone"), dirt: blockHash("minecraft:dirt"),
  chestW: blockHash("minecraft:chest", { "minecraft:cardinal_direction": "west" }), chestN: blockHash("minecraft:chest", { "minecraft:cardinal_direction": "north" }),
  chestE: blockHash("minecraft:chest", { "minecraft:cardinal_direction": "east" }), chestS: blockHash("minecraft:chest", { "minecraft:cardinal_direction": "south" }) };
out("hash", H);
const probe = { x: X + 3, y: Y + 1, z: Z + 1 }, pkey = `${probe.x},${probe.y},${probe.z}`;
const seen = {};
for (const [name, cmd] of [["dirt", "dirt"], ["stone", "stone"], ["chestN", 'chest ["minecraft:cardinal_direction"="north"]'], ["chestE", 'chest ["minecraft:cardinal_direction"="east"]'], ["air", "air"]]) {
  bot.blocks.delete(pkey);
  consoleCmd(`setblock ${probe.x} ${probe.y} ${probe.z} ${cmd}`);
  seen[name] = await until(() => bot.blocks.get(pkey), 2000);
}
out("update_block ids", seen);
out("hash matches", Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, v === H[k]])));

// ── 2. Give items
consoleCmd(`give ${N} minecraft:dirt 2`);
await until(() => bot.findSlot("minecraft:dirt") === 0, 3000);
consoleCmd(`give ${N} prankchest:prank_chest 2`);
await until(() => bot.findSlot("prankchest:prank_chest") === 1, 3000);
consoleCmd(`give ${N} minecraft:iron_ingot 3`);
await until(() => bot.findSlot("minecraft:iron_ingot") === 2, 3000);
consoleCmd(`prankchest:book ${N}`);
await until(() => bot.findSlot("prankchest:book") === 3, 3000);
out("inv", bot.inv.slice(0, 5).map((it) => it && `${bot.nameOf(it)}x${it.count}`));

// ── 3. dirt from the hotbar onto the stone floor (click 73,-61,29 top)
selectSlot(bot, 0);
await wait(400);
let t = Date.now(), m = logMark();
useOnBlock(bot, { x: X - 1, y: Y - 1, z: Z }, 1, { rid: H.stone });
await wait(900);
out("3 dirt place pk", pk(bot, t, ["correct_player_move_prediction", "move_player"]));
out("3 testforblock dirt", await q(`testforblock ${X - 1} ${Y} ${Z} dirt`));
out("3 hotbar dirt count", bot.inv[0]?.count);

// ── 4. prank chest with rid 0 (wrong) → rejected
selectSlot(bot, 1);
await wait(400);
t = Date.now(); m = logMark();
useOnBlock(bot, { x: CX, y: Y - 1, z: Z }, 1, { rid: 0 });
await wait(1000);
out("4 rid0 pk", pk(bot, t, ["correct_player_move_prediction", "move_player"]));
out("4 rid0 log", plog(m));
out("4 rid0 testforblock chest", await q(`testforblock ${CX} ${Y} ${Z} chest`));
await wait(600);

// ── 5. prank chest, correct rid → placed + registered
t = Date.now(); m = logMark();
useOnBlock(bot, { x: CX, y: Y - 1, z: Z }, 1, { rid: H.stone });
await wait(1200);
out("5 place pk", pk(bot, t, ["correct_player_move_prediction", "move_player"]));
out("5 place log", plog(m));
out("5 testforblock chest", await q(`testforblock ${CX} ${Y} ${Z} chest`));
out("5 chest rid (update_block)", { rid: bot.blocks.get(`${CX},${Y},${Z}`), isWest: bot.blocks.get(`${CX},${Y},${Z}`) === H.chestW });
out("5 status", await q("prankchest:status", 600));
out("5 scan", await q("scriptevent prankchest:scan 4", 800));
out("5 hotbar prank count", bot.inv[1] && bot.inv[1].count);

// ── 6. book tap as Member → chest opens
selectSlot(bot, 3);
await wait(400);
const chest = { x: CX, y: Y, z: Z };
t = Date.now(); m = logMark();
let nf = bot.forms.length;
useOnBlock(bot, chest, 4, { rid: H.chestW });
await wait(1200);
out("6 member book tap pk", pk(bot, t, ["correct_player_move_prediction", "move_player", "update_block"]));
out("6 member book tap form?", bot.forms.length > nf);
out("6 log", plog(m));
let w = bot.container();
out("6 window", w && { id: w[0], type: w[1].type, pos: w[1].pos, slots: w[1].slots.length });
// item_stack_request: hotbar iron (slot 2) → chest slot 0, 3 items  (with delay 1 s + sound on)
out("delay 1", await q("prankchest:delay 1", 500));
out("sound on", await q("prankchest:sound on", 500));
t = Date.now();
const r = await moveItem(bot, "place", { type: "hotbar_and_inventory", slot: 2 }, { type: "container", slot: 0 });
out("6 isr", { status: r.status, containers: r.containers?.map((c) => ({ t: c.slot_type.container_id, s: c.slots.map((s) => [s.slot, s.count, s.item_stack_id]) })) });
await wait(3500);
out("6 after 3.5 s pk", pk(bot, t, ["correct_player_move_prediction", "move_player", "update_block", "item_stack_response"]));
w = bot.container();
out("6 chest slot0", w && `${bot.nameOf(w[1].slots[0])}x${w[1].slots[0]?.count}`);
// take it back: container 0 → hotbar 2
const r2 = await moveItem(bot, "take", { type: "container", slot: 0 }, { type: "hotbar_and_inventory", slot: 2 });
out("6 take back", { status: r2.status, hotbar2: bot.inv[2] && `${bot.nameOf(bot.inv[2])}x${bot.inv[2].count}` });
out("6 testfor copper hotbar 2", await q(`testfor @a[name=${N},hasitem={item=copper_ingot,location=slot.hotbar,slot=2,quantity=3}]`));
t = Date.now();
closeContainer(bot);
await wait(800);
out("6 close pk", pk(bot, t, ["correct_player_move_prediction", "move_player", "update_block"]));
out("6 restore", [await q("prankchest:delay 50", 500), await q("prankchest:sound off", 500)].join(" ; "));

// ── 7. book tap as Operator → chest check form, no container
out("op", await q(`op ${N}`, 600));
await wait(800);
t = Date.now(); m = logMark(); nf = bot.forms.length;
useOnBlock(bot, chest, 4, { rid: H.chestW });
let f = await nextForm(bot, nf, 3000);
await wait(400);
out("7 op book tap form", f && { title: f.data.title, content: j(f.data.content).slice(0, 300), buttons: buttons(f).length });
out("7 op pk", pk(bot, t, ["correct_player_move_prediction", "move_player", "update_block"]));
out("7 log", plog(m));
if (f) cancelForm(bot, f.id);
await wait(800);
// ── 8. book on the stone floor (op) → main form
t = Date.now(); m = logMark(); nf = bot.forms.length;
useOnBlock(bot, { x: X + 1, y: Y - 1, z: Z }, 1, { rid: H.stone });
f = await nextForm(bot, nf, 3000);
await wait(300);
out("8 book on stone form", f && f.data.title);
out("8 log", plog(m));
if (f) cancelForm(bot, f.id);
out("deop", await q(`deop ${N}`, 600));
await wait(900);
// ── 9. book on stone as member → main form
t = Date.now(); m = logMark(); nf = bot.forms.length;
useOnBlock(bot, { x: X + 1, y: Y - 1, z: Z }, 1, { rid: H.stone });
f = await nextForm(bot, nf, 3000);
await wait(300);
out("9 member book on stone form", f && f.data.title);
if (f) cancelForm(bot, f.id);
// ── 10. empty hand / dirt tap the chest → opens, nothing placed
for (const [label, slot] of [["empty", 5], ["dirt", 0], ["prank_chest", 1]]) {
  selectSlot(bot, slot);
  await wait(500);
  t = Date.now(); m = logMark();
  useOnBlock(bot, chest, 4, { rid: H.chestW });
  await wait(1000);
  out(`10 ${label} tap`, pk(bot, t, ["correct_player_move_prediction", "move_player", "update_block", "inventory_content"]));
  out(`10 ${label} log`, plog(m));
  out(`10 ${label} block west of chest`, await q(`testforblock ${CX - 1} ${Y} ${Z} air`));
  closeContainer(bot);
  await wait(700);
}
// cleanup
out("cleanup", await q(`setblock ${CX} ${Y} ${Z} air`, 300));
consoleCmd(`setblock ${X - 1} ${Y} ${Z} air`);
consoleCmd(`clear ${N}`);
consoleCmd("scriptevent prankchest:debug off");
await wait(1500);
out("status after", await q("prankchest:status", 600));
bot.close();
await wait(500);
process.exit(0);
