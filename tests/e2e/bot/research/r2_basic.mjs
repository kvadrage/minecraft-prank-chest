// Research 2: teleport, receive items, select slot, use the book in the air.
import { connect, consoleCmd, wait, selectSlot, sendItemUse, j, until, EYE } from "./lib.mjs";
const name = "BotRes";
const bot = connect({ name });
await bot.spawnedP;
await wait(1500);
consoleCmd(`tp ${name} 88.5 -60 30.5`);
await wait(1000);
consoleCmd(`clear ${name}`);
await wait(500);
consoleCmd(`give ${name} minecraft:dirt 5`);
consoleCmd(`prankchest:book ${name}`);
consoleCmd(`give ${name} prankchest:prank_chest 3`);
await wait(1500);
console.log("INV", bot.dumpInv(), "pos", j(bot.pos));
const book = bot.findSlot("prankchest:book");
console.log("book slot", book);
if (book < 0) { bot.close(); process.exit(1); }
selectSlot(bot, book);
await wait(500);
const mode = process.argv[2] ?? "tx";
const f0 = bot.forms.length;
if (mode === "tx") {
  sendItemUse(bot, { action: "click_air", face: 255 });
} else if (mode === "tx-1") {
  sendItemUse(bot, { action: "click_air", face: -1 });
}
const got = await until(() => bot.forms.length > f0, 4000);
console.log("FORM after use-air:", !!got);
await wait(500);
bot.close();
process.exit(0);
