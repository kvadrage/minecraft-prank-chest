// Research 13: place a prank chest (click_block), chest check with the book (op), open the chest (non-op / hand),
// put an item in with item_stack_request, wait for the downgrade sound (dimension.playSound random.break), close.
import { connect, consoleCmd, consoleQuery, wait, selectSlot, sendItemUse, formResponse, lookAt, blockHash, j, until } from "./lib.mjs";
const name = "BotRes";
const bot = connect({ name, log: false });
const ev = [];
bot.c.on("update_block", (p) => console.log("UPDATE_BLOCK", j(p.position), p.block_runtime_id));
bot.c.on("modal_form_request", (p) => console.log("FORM_REQUEST", p.form_id, p.data.slice(0, 400)));
bot.c.on("container_open", (p) => console.log("CONTAINER_OPEN", j(p)));
bot.c.on("container_close", (p) => console.log("CONTAINER_CLOSE(server)", j(p)));
bot.c.on("block_event", (p) => console.log("BLOCK_EVENT", j(p)));
bot.c.on("level_sound_event", (p) => { if (p.sound_id !== "Pop") console.log("LEVEL_SOUND_EVENT", p.sound_id, j(p.position), p.extra_data, p.entity_type, p.is_global); });
bot.c.on("play_sound", (p) => console.log("PLAY_SOUND", j(p), "→ block", Math.floor(p.coordinates.x / 8), Math.floor(p.coordinates.y / 8), Math.floor(p.coordinates.z / 8)));
bot.c.on("inventory_content", (p) => { if (!["inventory", "armor", "offhand", "ui"].includes(p.window_id)) console.log("INV_CONTENT win", p.window_id, j(p.container), "size", p.input.length, p.input.map((it, i) => (it.network_id ? `${i}:${bot.nameOf(it)}x${it.count}#${it.stack_id}` : null)).filter(Boolean).join(" ")); });
bot.c.on("inventory_slot", (p) => console.log("INV_SLOT", p.window_id, j(p.container), p.slot, bot.nameOf(p.item), p.item?.count ?? 0));
bot.c.on("item_stack_response", (p) => console.log("ITEM_STACK_RESPONSE", j(p).slice(0, 500)));
bot.c.on("text", (p) => { if (!p.message?.includes("commands.")) console.log("TEXT", (p.message ?? "").slice(0, 200)); });
await bot.spawnedP;
await wait(1500);
const X = 88, Y = -60, Z = 30;
consoleCmd(`tp ${name} ${X + 0.5} ${Y} ${Z + 0.5}`);
consoleCmd(`clear ${name}`);
consoleCmd(`op ${name}`);
consoleCmd(`fill ${X - 3} ${Y - 1} ${Z - 1} ${X + 3} ${Y - 1} ${Z + 1} stone`);
consoleCmd(`fill ${X - 3} ${Y} ${Z - 1} ${X + 3} ${Y + 1} ${Z + 1} air`);
consoleCmd(`give ${name} prankchest:prank_chest 2`);
consoleCmd(`give ${name} minecraft:iron_ingot 3`);
consoleCmd(`prankchest:book ${name}`);
await bot.waitSlot("prankchest:book");
await bot.waitSlot("minecraft:iron_ingot");
await wait(500);
console.log("INV", bot.dumpInv());

// A) place the prank chest: click the top face of the stone floor 2 blocks east
const pc = await bot.waitSlot("prankchest:prank_chest");
selectSlot(bot, pc);
const floor = { x: X + 2, y: Y - 1, z: Z };
const chest = { x: X + 2, y: Y, z: Z };
lookAt(bot, { x: floor.x + 0.5, y: floor.y + 1, z: floor.z + 0.5 });
await wait(200);
sendItemUse(bot, { action: "click_block", block: floor, face: 1, clickPos: { x: 0.5, y: 1, z: 0.5 }, blockRuntimeId: blockHash("minecraft:stone") });
await wait(1200);
console.log("A chest?", await consoleQuery(`testforblock ${chest.x} ${chest.y} ${chest.z} chest`), "| chest rid seen", bot.blocks.get(`${chest.x},${chest.y},${chest.z}`), "| INV", bot.dumpInv());
console.log(await consoleQuery("prankchest:status", 600));

// B) operator taps the chest with the book → chest check form
const book = await bot.waitSlot("prankchest:book");
selectSlot(bot, book);
lookAt(bot, { x: chest.x, y: chest.y + 0.5, z: chest.z + 0.5 });
await wait(200);
let f0 = bot.forms.length;
sendItemUse(bot, { action: "click_block", block: chest, face: 4, clickPos: { x: 0, y: 0.5, z: 0.5 } });
await until(() => bot.forms.length > f0, 3000);
console.log("B op book tap → form", bot.forms.length > f0 ? j(bot.forms.at(-1).data.title) : "none");
if (bot.forms.length > f0) formResponse(bot, bot.forms.at(-1).id, undefined, "closed");
await wait(400);

// C) non-operator taps the chest with the book → the chest opens
consoleCmd(`deop ${name}`);
await wait(600);
f0 = bot.forms.length;
sendItemUse(bot, { action: "click_block", block: chest, face: 4, clickPos: { x: 0, y: 0.5, z: 0.5 } });
const open1 = await until(() => [...bot.windows.entries()].find(([, w]) => w.type === "container"), 3000);
console.log("C non-op book tap → forms", bot.forms.length - f0, "window", j(open1));
const closeWin = async (win) => {
  bot.c.queue("container_close", { window_id: win[0] === "first" ? "first" : Number(win[0]), window_type: "container", server: false });
  await wait(600);
  bot.windows.delete(win[0]);
};
if (open1) await closeWin(open1);

// D) open with the iron ingot in hand, put the ingots in (item_stack_request place), wait for the downgrade
consoleCmd("prankchest:delay 1");
consoleCmd("prankchest:sound on");
const iron = await bot.waitSlot("minecraft:iron_ingot");
selectSlot(bot, iron);
await wait(300);
sendItemUse(bot, { action: "click_block", block: chest, face: 4, clickPos: { x: 0, y: 0.5, z: 0.5 } });
const open2 = await until(() => [...bot.windows.entries()].find(([, w]) => w.type === "container"), 3000);
console.log("D window", j(open2 && { id: open2[0], type: open2[1].type, pos: open2[1].pos }));
await wait(400);
const it = bot.inv[iron];
bot.c.queue("item_stack_request", { requests: [{ request_id: -1, actions: [{ type_id: "place", count: it.count,
  source: { slot_type: { container_id: "hotbar_and_inventory" }, slot: iron, stack_id: it.stack_id },
  destination: { slot_type: { container_id: "container" }, slot: 0, stack_id: 0 } }], custom_names: [], cause: -1 }] });
await wait(3500);
console.log("D INV", bot.dumpInv(), "| chest slots", open2 && bot.windows.get(open2[0])?.slots.map((s, i) => (s ? `${i}:${bot.nameOf(s)}x${s.count}` : null)).filter(Boolean).join(" "));
if (open2) await closeWin(open2);
consoleCmd("prankchest:delay 50");
consoleCmd("prankchest:sound off");
await wait(500);
console.log(await consoleQuery("prankchest:status", 600));
bot.close();
process.exit(0);
