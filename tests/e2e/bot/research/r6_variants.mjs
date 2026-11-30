// Research 6: which client packets does BDS act on? chat, hotbar select, movement — with variants.
// usage: node r6_variants.mjs [tick0] [loading] [nofirstauth] ...
import { connect, consoleCmd, wait, selectSlot, j } from "./lib.mjs";
import { execSync } from "node:child_process";
const opts = new Set(process.argv.slice(2));
const name = "BotRes";
const bot = connect({ name, log: false });
bot.c.on("text", (p) => console.log("TEXT", p.type, (p.message ?? "").slice(0, 120), p.source_name ?? ""));
bot.c.on("correct_player_move_prediction", (p) => console.log("CORRECT", j(p).slice(0, 200)));
bot.c.on("player_hotbar", (p) => console.log("PLAYER_HOTBAR", j(p)));
bot.c.on("disconnect", (p) => console.log("DISCONNECT", j(p)));
if (opts.has("tick0")) bot.c.on("start_game", () => { bot.tick = 0n; });
await bot.spawnedP;
if (opts.has("loading")) {
  bot.c.queue("serverbound_loading_screen", { type: 1 });
  bot.c.queue("serverbound_loading_screen", { type: 2 });
  console.log("sent loading screen 1,2");
}
await wait(1500);
const lastLog = () => execSync("docker logs prankchest-bds 2>&1 | tail -3").toString().trim().split("\n").pop().replace(/^\[[^\]]*\] /, "");
const q = async (sel) => { consoleCmd(`testfor @a[name=${name},${sel}]`); await wait(300); return lastLog(); };
consoleCmd(`tp ${name} 88.5 -60 30.5`);
consoleCmd(`clear ${name}`);
await wait(500);
consoleCmd(`give ${name} minecraft:dirt 5`);
consoleCmd(`give ${name} minecraft:stick 2`);
await wait(1200);
console.log("INV", bot.dumpInv());
bot.c.queue("text", { needs_translation: false, category: "authored", type: "chat", source_name: name, message: "hello from bot", xuid: "", platform_chat_id: "", has_filtered_message: false });
await wait(500);
selectSlot(bot, 1);
await wait(600);
console.log("select stick:", await q("hasitem={item=minecraft:stick,location=slot.weapon.mainhand}"));
bot.yaw = -90; // facing +x
for (let i = 0; i < 10; i++) {
  bot.pos = { ...bot.pos, x: bot.pos.x + 0.1 };
  bot.pending.push({ fields: { move_vector: { x: 0, z: 1 }, delta: { x: 0.1, y: 0, z: 0 }, raw_move_vector: { x: 0, z: 1 }, analogue_move_vector: { x: 0, z: 0 } }, flags: { up: true } });
  await wait(50);
}
await wait(800);
console.log("moved to 89.5:", await q("x=89.5,y=-60,z=30.5,r=0.3"), "| still 88.5:", await q("x=88.5,y=-60,z=30.5,r=0.3"));
bot.close();
process.exit(0);
