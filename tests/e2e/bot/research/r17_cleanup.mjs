// Cleanup after the research runs: restore the test area and the add-on settings (debug off, delay 50 s, sound off).
import { connect, consoleCmd, consoleQuery, wait } from "./lib.mjs";
const name = "BotRes";
const bot = connect({ name, log: false });
await bot.spawnedP;
await wait(1500);
consoleCmd(`tp ${name} 88.5 -60 30.5`);
await wait(800);
console.log(await consoleQuery("prankchest:scan 8", 600));
console.log(await consoleQuery("fill 85 -60 29 91 -59 31 air", 500));
console.log(await consoleQuery("scriptevent prankchest:debug off", 500));
console.log(await consoleQuery("prankchest:delay", 500));
console.log(await consoleQuery("prankchest:sound", 500));
console.log(await consoleQuery(`clear ${name}`, 500));
await wait(1500);
console.log(await consoleQuery("prankchest:status", 600));
bot.close();
process.exit(0);
