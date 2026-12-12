// Research 3: does mob_equipment change the server's selected slot? (checked with testfor hasitem mainhand)
import { connect, consoleCmd, wait, selectSlot, j, AIR } from "./lib.mjs";
import { execSync } from "node:child_process";
const name = "BotRes";
const bot = connect({ name, log: false });
await bot.spawnedP;
await wait(1500);
consoleCmd(`tp ${name} 88.5 -60 30.5`);
consoleCmd(`clear ${name}`);
await wait(500);
consoleCmd(`give ${name} minecraft:dirt 5`);
consoleCmd(`give ${name} prankchest:prank_chest 3`);
consoleCmd(`give ${name} minecraft:stick 2`);
await wait(1500);
console.log("INV", bot.dumpInv());
const lastLog = () => execSync("docker logs prankchest-bds 2>&1 | tail -3").toString().trim().split("\n").pop();
const check = async (label) => {
  for (const id of ["minecraft:dirt", "prankchest:prank_chest", "minecraft:stick"]) {
    consoleCmd(`testfor @a[name=${name},hasitem={item=${id},location=slot.weapon.mainhand}]`);
    await wait(300);
    console.log(label, id, "→", lastLog().replace(/^\[[^\]]*\] /, ""));
  }
};
await check("initial");
const variant = process.argv[2] ?? "a";
const slot = bot.findSlot("prankchest:prank_chest");
if (variant === "a") selectSlot(bot, slot);
if (variant === "b") bot.c.queue("mob_equipment", { runtime_entity_id: bot.runtimeId, item: bot.inv[slot], slot, selected_slot: slot, window_id: "inventory" });
if (variant === "c") bot.c.queue("player_hotbar", { selected_slot: slot, window_id: "inventory", select_slot: true });
await wait(800);
await check(`after select ${slot} (${variant})`);
bot.close();
process.exit(0);
