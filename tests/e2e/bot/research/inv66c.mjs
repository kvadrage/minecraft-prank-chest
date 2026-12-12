import { Bot, sleep, consoleCmd } from "../lib.mjs";
const b = new Bot("BotInv3");
const p0 = b.connect();
setTimeout(() => {
  b.client.on("inventory_content", (p) => console.log("IC", p.window_id, typeof p.window_id, p.input?.length, p.input?.[0]?.network_id));
  b.client.on("inventory_slot", (p) => console.log("IS", p.window_id, p.slot, p.item?.network_id));
}, 10);
await p0;
await sleep(1500);
consoleCmd("prankchest:book BotInv3");
await sleep(2500);
console.log("hotbar", b.inv.slice(0, 3).map((it) => it && it.network_id));
b.close(); process.exit(0);
