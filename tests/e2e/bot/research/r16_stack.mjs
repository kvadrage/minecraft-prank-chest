// Research 16: inventory bookkeeping with item_stack_request/response — open the prank chest with an empty hand,
// take the stack to the cursor (like a mouse), place it into hotbar slot 5, verify on the server, close, clean up.
import { connect, consoleCmd, consoleQuery, wait, selectSlot, sendItemUse, moveItem, lookAt, blockHash, j, until } from "./lib.mjs";
const name = "BotRes";
const bot = connect({ name, log: false });
bot.c.on("item_stack_response", (p) => console.log("ITEM_STACK_RESPONSE", j(p.responses.map((r) => ({ s: r.status, id: r.request_id, c: r.containers?.map((c) => [c.slot_type.container_id, c.slots.map((x) => `${x.slot}:${x.count}#${x.item_stack_id}`)]) })))));
bot.c.on("inventory_slot", (p) => console.log("INV_SLOT", p.window_id, p.slot, bot.nameOf(p.item), p.item?.count ?? 0));
bot.c.on("container_open", (p) => console.log("CONTAINER_OPEN", j(p)));
await bot.spawnedP;
await wait(1500);
const X = 88, Y = -60, Z = 30;
const chest = { x: X + 2, y: Y, z: Z };
consoleCmd(`tp ${name} ${X + 0.5} ${Y} ${Z + 0.5}`);
consoleCmd(`clear ${name}`);
consoleCmd(`deop ${name}`);
consoleCmd(`give ${name} minecraft:stick 1`);
await bot.waitSlot("minecraft:stick");
consoleCmd(`setblock ${chest.x} ${chest.y} ${chest.z} chest ["minecraft:cardinal_direction"="west"]`);
await wait(300);
consoleCmd(`replaceitem block ${chest.x} ${chest.y} ${chest.z} slot.container 0 copper_ingot 3`);
await wait(500);
console.log("chest rid from update_block", bot.blocks.get(`${chest.x},${chest.y},${chest.z}`), "hash", blockHash("minecraft:chest", { "minecraft:cardinal_direction": "west" }));
console.log("chest there?", await consoleQuery(`testforblock ${chest.x} ${chest.y} ${chest.z} chest`));
selectSlot(bot, 8); // empty hand
lookAt(bot, { x: chest.x, y: chest.y + 0.5, z: chest.z + 0.5 });
await wait(300);
sendItemUse(bot, { action: "click_block", block: chest, face: 4, clickPos: { x: 0, y: 0.5, z: 0.5 }, blockRuntimeId: bot.blocks.get(`${chest.x},${chest.y},${chest.z}`) ?? blockHash("minecraft:chest", { "minecraft:cardinal_direction": "west" }) });
const win = await until(() => [...bot.windows.entries()].find(([, w]) => w.type === "container" && w.slots.length), 3000);
if (!win) { console.log("chest did not open"); bot.close(); process.exit(1); }
await wait(300);
console.log("open:", win && win[0], "contents", win && win[1].slots.map((s, i) => (s ? `${i}:${bot.nameOf(s)}x${s.count}#${s.stack_id}` : null)).filter(Boolean).join(" "));
const r1 = await moveItem(bot, "take", { type: "container", slot: 0 }, { type: "cursor", slot: 0 });
console.log("take →", r1.status, "cursor", bot.cursor && `${bot.nameOf(bot.cursor)}x${bot.cursor.count}#${bot.cursor.stack_id}`);
const r2 = await moveItem(bot, "place", { type: "cursor", slot: 0 }, { type: "hotbar_and_inventory", slot: 5 });
console.log("place →", r2.status, "inv", bot.dumpInv(), "cursor", bot.cursor);
// a request with a wrong stack id is rejected
const bad = new Promise((res) => { bot.requests.set(-999, { predicted: [], resolve: res }); });
bot.c.queue("item_stack_request", { requests: [{ request_id: -999, actions: [{ type_id: "place", count: 1, source: { slot_type: { container_id: "hotbar_and_inventory" }, slot: 0, stack_id: 12345 }, destination: { slot_type: { container_id: "container" }, slot: 3, stack_id: 0 } }], custom_names: [], cause: -1 }] });
console.log("wrong stack id →", (await bad).status);
bot.c.queue("container_close", { window_id: Number(win[0]), window_type: "container", server: false });
await wait(600);
console.log("server: copper in hotbar slot 5?", await consoleQuery(`testfor @a[name=${name},hasitem={item=copper_ingot,location=slot.hotbar,slot=5,quantity=3}]`));
consoleCmd(`setblock ${chest.x} ${chest.y} ${chest.z} air`);
consoleCmd(`clear ${name}`);
await wait(500);
bot.close();
process.exit(0);
