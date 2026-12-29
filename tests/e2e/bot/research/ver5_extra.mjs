// V5: chat before the loading screen, mob_equipment slot -1, more item ids, click_block through player_auth_input,
// chest facing taken from the bot's yaw, resync packets after a successful placement.
import { connectBot, consoleCmd, consoleQuery, logMark, logSince, wait, until, j, selectSlot, useData, useOnBlock, blockHash, AIR } from "./ver_lib.mjs";
const N = "BotVer", X = 74, Y = -60, Z = 29, CX = 76;
const out = (k, v) => console.log(`${k}: ${typeof v === "string" ? v : j(v)}`);
const q = async (c, ms = 500) => (await consoleQuery(c, ms)).filter((l) => !/^\s*$/.test(l)).join(" | ");
const plog = (m) => logSince(m).filter((l) => /PrankChest/.test(l)).join(" | ") || "-";
const names = (bot, t) => bot.since(t).filter((x) => !["correct_player_move_prediction", "move_player"].includes(x.name)).map((x) => x.name === "update_block" ? `ub@${x.p.position.x},${x.p.position.y},${x.p.position.z}` : x.name === "inventory_content" ? `ic(w${x.p.window_id})` : x.name).join(",");
const DIRS = Object.fromEntries(["north", "south", "east", "west"].map((d) => [blockHash("minecraft:chest", { "minecraft:cardinal_direction": d }), d]));
const bot = connectBot(N, { loadingScreen: [] });
await bot.spawned;
await wait(1500);
out("ids", { stick: bot.ids.get("minecraft:stick"), shield: bot.ids.get("minecraft:shield"), iron: bot.ids.get("minecraft:iron_ingot"), copper: bot.ids.get("minecraft:copper_ingot") });
let t = Date.now();
bot.c.queue("text", { type: "chat", category: "authored", needs_translation: false, source_name: N, message: "verbot chat test", xuid: "", platform_chat_id: "", has_filtered_message: false });
await wait(1500);
out("chat before loading screen → echo", bot.since(t, "text").map((x) => j({ type: x.p.type, src: x.p.source_name, msg: x.p.message })));
bot.loadingScreen(1); bot.loadingScreen(2);
try { bot.c.queue("mob_equipment", { runtime_entity_id: bot.runtimeId, item: AIR, slot: -1, selected_slot: -1, window_id: "inventory" }); out("slot -1", "no error"); }
catch (e) { out("slot -1", `${e.name}: ${e.message}`.slice(0, 160)); }
await wait(500);
consoleCmd(`tp ${N} ${X + 0.5} ${Y} ${Z + 0.5}`);
consoleCmd(`clear ${N}`);
consoleCmd(`deop ${N}`);
consoleCmd(`fill ${X - 2} ${Y} ${Z - 1} ${X + 4} ${Y + 1} ${Z + 1} air`);
consoleCmd('scriptevent prankchest_test:bot {"id":1,"op":"settings","set":{"debug":true}}'); // no command of ours switches the log on
await wait(800);
consoleCmd(`give ${N} minecraft:dirt 3`);
await until(() => bot.findSlot("minecraft:dirt") === 0, 3000);
consoleCmd(`give ${N} prankchest:prank_chest 4`);
await until(() => bot.findSlot("prankchest:prank_chest") === 1, 3000);
// 1. click_block inside player_auth_input (item_interact)
selectSlot(bot, 0);
await wait(500);
t = Date.now();
const blk = { x: X - 1, y: Y - 1, z: Z };
bot.pending.push({ flags: { item_interact: true }, fields: { transaction: { legacy: { legacy_request_id: 0 }, actions: [], data: useData(bot, "click_block", blk, 1, { x: 0.5, y: 1, z: 0.5 }, blockHash("minecraft:stone")) } } });
await wait(1200);
out("1 auth_input click_block dirt placed?", await q(`testforblock ${X - 1} ${Y} ${Z} dirt`));
out("1 packets", names(bot, t));
out("1 dirt count", bot.inv[0]?.count);
// 2. same via inventory_transaction for comparison
t = Date.now();
useOnBlock(bot, { x: X - 1, y: Y - 1, z: Z + 1 }, 1, { rid: blockHash("minecraft:stone") });
await wait(1200);
out("2 inventory_transaction click_block dirt placed?", await q(`testforblock ${X - 1} ${Y} ${Z + 1} dirt`));
out("2 packets", names(bot, t));
// 3. facing: prank chest placed with yaw 0 (bot looks +z) / yaw 90 (looks -x) / lookAt (looks +x)
selectSlot(bot, 1);
await wait(500);
for (const [label, yaw] of [["yaw 0 (+z)", 0], ["yaw 90 (-x)", 90], ["yaw 180 (-z)", 180], ["lookAt (+x)", null]]) {
  const k = `${CX},${Y},${Z}`;
  bot.blocks.delete(k);
  const m = logMark();
  if (yaw !== null) { bot.yaw = yaw; bot.pitch = 30; await wait(300); useOnBlock(bot, { x: CX, y: Y - 1, z: Z }, 1, { rid: blockHash("minecraft:stone"), look: false }); }
  else useOnBlock(bot, { x: CX, y: Y - 1, z: Z }, 1, { rid: blockHash("minecraft:stone") });
  const rid = await until(() => bot.blocks.get(k), 2000);
  await wait(400);
  out(`3 ${label} chest facing`, { rid, dir: DIRS[rid] ?? "?", registered: /Registered/.test(plog(m)) });
  consoleCmd(`setblock ${CX} ${Y} ${Z} air`);
  await wait(1200);
}
consoleCmd(`fill ${X - 2} ${Y} ${Z - 1} ${X + 4} ${Y + 1} ${Z + 1} air`);
consoleCmd(`clear ${N}`);
consoleCmd("scriptevent prankchest:debug off");
await wait(1500);
out("final status", await q("prankchest:status", 600));
bot.close();
await wait(500);
process.exit(0);
