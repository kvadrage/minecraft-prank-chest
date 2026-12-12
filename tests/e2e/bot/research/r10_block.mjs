// Research 10: use the held item on a block face — place a prank chest on the floor, tap a chest with the book / hand.
import { connect, consoleCmd, consoleQuery, wait, selectSlot, sendItemUse, formResponse, lookAt, j, until } from "./lib.mjs";
const args = new Set(process.argv.slice(2));
const name = "BotRes";
const bot = connect({ name, log: false });
const blockAt = new Map();
bot.c.on("update_block", (p) => { console.log("UPDATE_BLOCK", j(p.position), p.block_runtime_id, "layer", p.layer); blockAt.set(`${p.position.x},${p.position.y},${p.position.z}`, p.block_runtime_id); });
bot.c.on("text", (p) => console.log("TEXT", (p.message ?? "").slice(0, 200)));
bot.c.on("modal_form_request", (p) => console.log("FORM_REQUEST", p.form_id, p.data.slice(0, 300)));
bot.c.on("container_open", (p) => console.log("CONTAINER_OPEN", j(p)));
bot.c.on("container_close", (p) => console.log("CONTAINER_CLOSE(server)", j(p)));
bot.c.on("block_event", (p) => console.log("BLOCK_EVENT", j(p)));
bot.c.on("level_sound_event", (p) => console.log("LEVEL_SOUND_EVENT", p.sound_id, j(p.position), p.extra_data, p.entity_type));
bot.c.on("play_sound", (p) => console.log("PLAY_SOUND", j(p)));
bot.c.on("inventory_content", (p) => { if (p.window_id !== "inventory" && p.window_id !== "armor" && p.window_id !== "offhand" && p.window_id !== "ui") console.log("INV_CONTENT win", p.window_id, "size", p.input.length, p.input.map((it, i) => (it.network_id ? `${i}:${bot.nameOf(it)}x${it.count}` : null)).filter(Boolean).join(" ")); });
bot.c.on("inventory_slot", (p) => console.log("INV_SLOT", p.window_id, p.slot, bot.nameOf(p.item), p.item?.count ?? 0));
bot.c.on("item_stack_response", (p) => console.log("ITEM_STACK_RESPONSE", j(p).slice(0, 300)));
await bot.spawnedP;
await wait(1500);
const X = 88, Y = -60, Z = 30; // bot feet
consoleCmd(`tp ${name} ${X + 0.5} ${Y} ${Z + 0.5}`);
consoleCmd(`clear ${name}`);
consoleCmd(args.has("op") ? `op ${name}` : `deop ${name}`);
consoleCmd(`fill ${X - 3} ${Y} ${Z - 1} ${X + 3} ${Y + 1} ${Z + 1} air`);
consoleCmd(`give ${name} prankchest:prank_chest 3`);
consoleCmd(`give ${name} minecraft:dirt 4`);
consoleCmd(`prankchest:book ${name}`);
await bot.waitSlot("prankchest:book");
await wait(500);
console.log("floor?", await consoleQuery(`testforblock ${X + 2} ${Y - 1} ${Z} grass_block`), "| air above?", await consoleQuery(`testforblock ${X + 2} ${Y} ${Z} air`));
console.log("INV", bot.dumpInv());

// A) place a prank chest on the floor 2 blocks east (+x): click the top face (1) of the floor block
const pc = await bot.waitSlot("prankchest:prank_chest");
selectSlot(bot, pc);
await wait(300);
const floor = { x: X + 2, y: Y - 1, z: Z };
lookAt(bot, { x: floor.x + 0.5, y: floor.y + 1, z: floor.z + 0.5 });
await wait(200);
sendItemUse(bot, { action: "click_block", block: floor, face: 1, clickPos: { x: 0.5, y: 1, z: 0.5 }, blockRuntimeId: Number(args.has("rid") ? process.env.RID : 0) });
await wait(1200);
console.log("A placed chest?", await consoleQuery(`testforblock ${floor.x} ${floor.y + 1} ${floor.z} chest`), "| INV", bot.dumpInv());
console.log(await consoleQuery("prankchest:status", 600));

// B) place a dirt block on the floor west (-x)
const dirt = await bot.waitSlot("minecraft:dirt");
selectSlot(bot, dirt);
await wait(300);
const floorW = { x: X - 2, y: Y - 1, z: Z };
lookAt(bot, { x: floorW.x + 0.5, y: floorW.y + 1, z: floorW.z + 0.5 });
sendItemUse(bot, { action: "click_block", block: floorW, face: 1, clickPos: { x: 0.5, y: 1, z: 0.5 } });
await wait(1000);
console.log("B placed dirt?", await consoleQuery(`testforblock ${floorW.x} ${floorW.y + 1} ${floorW.z} dirt`), "| INV", bot.dumpInv());

// C) tap the chest (west face 4) with the book
const chest = { x: X + 2, y: Y, z: Z };
const book = await bot.waitSlot("prankchest:book");
selectSlot(bot, book);
await wait(300);
lookAt(bot, { x: chest.x, y: chest.y + 0.5, z: chest.z + 0.5 });
const f0 = bot.forms.length;
sendItemUse(bot, { action: "click_block", block: chest, face: 4, clickPos: { x: 0, y: 0.5, z: 0.5 } });
await wait(1500);
console.log("C book on chest → forms", bot.forms.length - f0, [...bot.windows.keys()].join(","));
if (bot.forms.length > f0) formResponse(bot, bot.forms[bot.forms.length - 1].id, undefined, "closed");
await wait(500);

// D) tap the chest with the dirt in hand (expected: chest opens, no dirt placed)
selectSlot(bot, dirt);
await wait(300);
sendItemUse(bot, { action: "click_block", block: chest, face: 4, clickPos: { x: 0, y: 0.5, z: 0.5 } });
await wait(1500);
const win = [...bot.windows.entries()].find(([k, w]) => w.type === "container");
console.log("D windows", j([...bot.windows.entries()].map(([k, w]) => ({ k, type: w.type, pos: w.pos, n: w.slots.length }))));
if (win) {
  bot.c.queue("container_close", { window_id: Number.isNaN(Number(win[0])) ? win[0] : Number(win[0]), window_type: "container", server: false });
  await wait(800);
}
console.log(await consoleQuery("prankchest:scan 6", 800));
await wait(300);
bot.close();
process.exit(0);
