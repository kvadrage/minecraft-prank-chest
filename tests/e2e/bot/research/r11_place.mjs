// Research 11: why click_block placement on the floor fails — block_runtime_id vs look direction.
import { connect, consoleCmd, consoleQuery, wait, selectSlot, sendItemUse, lookAt, j } from "./lib.mjs";
const name = "BotRes";
const bot = connect({ name, log: false });
const rid = new Map();
bot.c.on("update_block", (p) => { rid.set(`${p.position.x},${p.position.y},${p.position.z}`, p.block_runtime_id); console.log("UPDATE_BLOCK", j(p.position), p.block_runtime_id); });
bot.c.on("level_sound_event", (p) => { if (p.sound_id !== "Pop") console.log("LEVEL_SOUND_EVENT", p.sound_id, j(p.position), p.extra_data); });
await bot.spawnedP;
await wait(1500);
const X = 88, Y = -60, Z = 30;
consoleCmd(`tp ${name} ${X + 0.5} ${Y} ${Z + 0.5}`);
consoleCmd(`clear ${name}`);
consoleCmd(`fill ${X - 3} ${Y} ${Z - 1} ${X + 3} ${Y + 1} ${Z + 1} air`);
consoleCmd(`give ${name} minecraft:dirt 10`);
const dirt = await bot.waitSlot("minecraft:dirt");
selectSlot(bot, dirt);
await wait(500);
const tryPlace = async (label, floor, o) => {
  lookAt(bot, { x: floor.x + 0.5, y: floor.y + 1, z: floor.z + 0.5 });
  await wait(150); // let one auth input carry the new rotation
  sendItemUse(bot, { action: "click_block", block: floor, face: 1, clickPos: { x: 0.5, y: 1, z: 0.5 }, ...o });
  await wait(900);
  console.log(`${label}:`, await consoleQuery(`testforblock ${floor.x} ${floor.y + 1} ${floor.z} dirt`), "| count", bot.inv[dirt]?.count);
};
await tryPlace("rid 0 (east)", { x: X + 2, y: Y - 1, z: Z }, { blockRuntimeId: 0 });
const k = `${X + 2},${Y - 1},${Z}`;
const real = rid.get(k);
console.log("server says floor rid", real, "as u32", real >>> 0);
await tryPlace("rid real u32 (east)", { x: X + 2, y: Y - 1, z: Z }, { blockRuntimeId: real >>> 0 });
await tryPlace("rid real u32 (z+2)", { x: X, y: Y - 1, z: Z + 1 }, { blockRuntimeId: real >>> 0 });
bot.close();
process.exit(0);
