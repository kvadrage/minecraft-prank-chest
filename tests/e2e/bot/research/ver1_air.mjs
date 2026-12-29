// V1: P-Book used in the air (click_air) → modal_form_request + "[PrankChest] form main"; preconditions; give syntax.
import { connectBot, consoleCmd, consoleQuery, logMark, logSince, wait, until, j, selectSlot, useAir, useAirAuth, cancelForm, nextForm } from "./ver_lib.mjs";
const N = "BotVer", X = 74, Y = -60, Z = 29;
const out = (k, v) => console.log(`${k}: ${typeof v === "string" ? v : j(v)}`);
const bot = connectBot(N);
await bot.spawned;
await wait(1500);
out("perm", bot.perm);
out("hashes", bot.hashes);
out("items", { dirt: bot.ids.get("minecraft:dirt"), chest: bot.ids.get("minecraft:chest"), book: bot.ids.get("prankchest:book"), prank: bot.ids.get("prankchest:prank_chest"), n: bot.items.size });
out("startGame", bot.startGame);
consoleCmd(`tp ${N} ${X + 0.5} ${Y} ${Z + 0.5}`);
consoleCmd(`clear ${N}`);
consoleCmd(`deop ${N}`);
out("floor", (await consoleQuery(`testforblock ${X} ${Y - 1} ${Z} stone`, 600)).join(" | "));
out("debug on", (await consoleQuery('scriptevent prankchest_test:bot {"id":1,"op":"settings","set":{"debug":true}}', 500)).join(" | ")); // no command of ours switches the log on
out("status0", (await consoleQuery("prankchest:status", 600)).join(" | "));
out("give book (vanilla give)", (await consoleQuery(`give ${N} prankchest:book 1`, 600)).join(" | "));
consoleCmd(`give ${N} minecraft:dirt 1`);
await until(() => bot.findSlot("minecraft:dirt") >= 0, 3000);
out("book cmd", (await consoleQuery(`prankchest:book ${N}`, 800)).join(" | "));
await until(() => bot.findSlot("prankchest:book") >= 0, 3000);
const book = bot.findSlot("prankchest:book");
out("inv", bot.inv.slice(0, 4).map((it) => it && `${bot.nameOf(it)}x${it.count}#${it.stack_id}`));
out("selected (server-forced)", bot.selected);

// F1 negative: no mob_equipment — claim the book slot in the transaction while the server holds slot 0 (dirt)
let t = Date.now(), n = bot.forms.length, m = logMark();
useAir(bot, 255, { hotbarSlot: book, heldItem: bot.inv[book] });
await wait(1500);
out("F1 no-select: form?", bot.forms.length > n);
out("F1 packets", bot.since(t).map((x) => `${x.name}${x.name === "player_hotbar" ? j(x.p) : x.name === "inventory_content" ? "(w" + x.p.window_id + ")" : ""}`).join(","));
out("F1 log", logSince(m).filter((l) => /PrankChest|form/.test(l)).join(" | "));
bot.selected = 0; // adopt whatever the server forced (player_hotbar handler already did)

// C: select + click_air face 255
selectSlot(bot, book);
await wait(400);
out("testfor mainhand book", (await consoleQuery(`testfor @a[name=${N},hasitem={item=prankchest:book,location=slot.weapon.mainhand}]`, 500)).join(" | "));
for (const [label, fn] of [["C face255", () => useAir(bot, 255)], ["D face-1", () => useAir(bot, -1)], ["E auth_input", () => useAirAuth(bot)]]) {
  await wait(800); // > 10 ticks debounce
  t = Date.now(); n = bot.forms.length; m = logMark();
  fn();
  const f = await nextForm(bot, n, 3000);
  await wait(300);
  out(`${label}: form`, f ? { id: f.id, type: f.data.type, title: f.data.title, nButtons: (f.data.elements ?? []).filter((e) => e.type === "button").length, keys: Object.keys(f.data) } : null);
  out(`${label}: log`, logSince(m).filter((l) => /PrankChest/.test(l)).join(" | "));
  if (f) { cancelForm(bot, f.id, "closed"); await wait(300); }
}
// G: no auth-input stream while using (stop the stream, then use)
bot.stopAuth();
await wait(1500);
t = Date.now(); n = bot.forms.length; m = logMark();
useAir(bot, 255);
let f = await nextForm(bot, n, 2500);
out("G no-auth-stream: form?", !!f);
out("G log", logSince(m).filter((l) => /PrankChest/.test(l)).join(" | "));
if (f) cancelForm(bot, f.id);
bot.startAuth();
await wait(1500);
n = bot.forms.length; m = logMark();
useAir(bot, 255);
f = await nextForm(bot, n, 2500);
out("G2 stream resumed: form?", !!f);
if (f) cancelForm(bot, f.id);
out("first form raw", bot.forms[0] && j(bot.forms[0].data).slice(0, 900));
consoleCmd(`clear ${N}`);
await wait(500);
bot.close();
await wait(500);
process.exit(0);
