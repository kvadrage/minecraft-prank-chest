// Research 9: message form (button1/button2), cancel with reason busy (the add-on re-shows), close with data "null".
import { connect, consoleCmd, consoleQuery, wait, selectSlot, sendItemUse, formResponse, j, until } from "./lib.mjs";
const name = "BotRes";
const bot = connect({ name, log: false });
bot.c.on("text", (p) => console.log("TEXT", (p.message ?? "").slice(0, 160)));
bot.c.on("modal_form_request", (p) => { const d = JSON.parse(p.data); console.log("FORM_REQUEST", p.form_id, d.type, j(d.title), d.type === "modal" ? p.data.slice(0, 600) : ""); });
await bot.spawnedP;
await wait(1500);
consoleCmd(`tp ${name} 88.5 -60 30.5`);
consoleCmd(`clear ${name}`);
consoleCmd(`op ${name}`);
consoleCmd(`prankchest:book ${name}`);
const book = await bot.waitSlot("prankchest:book");
selectSlot(bot, book);
await wait(300);
const nextForm = async (label, ms = 5000) => {
  const n = bot.forms.length;
  const f = await until(() => bot.forms.length > n && bot.forms[bot.forms.length - 1], ms);
  console.log(`== ${label}:`, f ? `form ${f.id} type ${f.data.type}` : "NO FORM");
  return f;
};
const btnIndex = (f, key) => f.data.elements.filter((e) => e.type === "button").findIndex((b) => j(b.text).includes(key));
sendItemUse(bot, { action: "click_air", face: 255 });
let f = await nextForm("main");
// 1) busy: the add-on waits 5 ticks and shows the same form again
const t0 = Date.now();
formResponse(bot, f.id, undefined, "busy");
f = await nextForm("after cancel busy");
console.log("re-shown after", Date.now() - t0, "ms, title", j(f?.data.title));
// 2) settings → reset → message form
formResponse(bot, f.id, String(btnIndex(f, "prankchest.book.btn.settings")));
f = await nextForm("settings");
formResponse(bot, f.id, String(btnIndex(f, "prankchest.settings.btn.reset")));
f = await nextForm("reset confirm");
console.log("message form fields", j({ b1: f.data.button1, b2: f.data.button2 }));
formResponse(bot, f.id, "true"); // button1 = "No"
f = await nextForm("after button1 (true)");
formResponse(bot, f.id, String(btnIndex(f, "prankchest.settings.btn.reset")));
f = await nextForm("reset confirm again");
formResponse(bot, f.id, "false"); // button2 = "Yes"
f = await nextForm("after button2 (false)");
console.log(await consoleQuery("prankchest:delay", 800));
// 3) close with data "null" (old-style close)
formResponse(bot, f.id, "null");
f = await nextForm("after data null (expect none)", 2500);
await wait(300);
bot.close();
process.exit(0);
