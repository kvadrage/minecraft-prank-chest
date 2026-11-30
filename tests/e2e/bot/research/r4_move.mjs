// Research 4: is player_auth_input accepted (server-side position follows the bot)?
import { connect, consoleCmd, wait, j } from "./lib.mjs";
import { execSync } from "node:child_process";
const name = "BotRes";
const bot = connect({ name, log: false });
bot.c.on("correct_player_move_prediction", (p) => console.log("CORRECT", j(p).slice(0, 300)));
bot.c.on("move_player", (p) => console.log("MOVE_PLAYER", p.runtime_id, p.mode, j(p.position)));
await bot.spawnedP;
await wait(1500);
consoleCmd(`tp ${name} 88.5 -60 30.5`);
await wait(1000);
const lastLog = () => execSync("docker logs prankchest-bds 2>&1 | tail -3").toString().trim().split("\n").pop().replace(/^\[[^\]]*\] /, "");
const where = async (label) => {
  for (const x of [88.5, 89.5, 90.5]) {
    consoleCmd(`testfor @a[name=${name},x=${x},y=-60,z=30.5,r=0.3]`);
    await wait(300);
    console.log(label, "x", x, "→", lastLog());
  }
};
await where("before");
// walk 1 block in +x over 10 ticks
for (let i = 0; i < 10; i++) { bot.pos = { ...bot.pos, x: bot.pos.x + 0.1 }; await wait(50); }
await wait(800);
await where("after +1");
console.log("bot pos", j(bot.pos), "tick", String(bot.tick));
bot.close();
process.exit(0);
