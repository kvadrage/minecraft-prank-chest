// Research 8: answer server-ui forms (action / custom / message), close, busy.
// Flow (operator): use book → main (action) → [delay button 0] → delay page (action) → "Custom…" → modal (custom form)
//   → send ["30"] → delay set → back to delay page → close → reopen → settings → reset (message form) → button2 (yes) …
import { connect, consoleCmd, consoleQuery, wait, selectSlot, sendItemUse, formResponse, j, until } from "./lib.mjs";
const name = "BotRes";
const bot = connect({ name, log: false });
bot.c.on("text", (p) => console.log("TEXT", p.type, (p.message ?? "").slice(0, 200), j(p.parameters ?? [])));
bot.c.on("play_sound", (p) => console.log("PLAY_SOUND", j(p)));
bot.c.on("modal_form_request", (p) => console.log("FORM_REQUEST", p.form_id, p.data.slice(0, 3000)));
await bot.spawnedP;
await wait(1500);
consoleCmd(`tp ${name} 88.5 -60 30.5`);
consoleCmd(`clear ${name}`);
consoleCmd(`op ${name}`);
await wait(500);
consoleCmd(`prankchest:book ${name}`);
await wait(1200);
const book = await bot.waitSlot("prankchest:book");
selectSlot(bot, book);
await wait(300);
const nextForm = async (label) => {
  const n = bot.forms.length;
  const f = await until(() => bot.forms.length > n && bot.forms[bot.forms.length - 1], 5000);
  console.log(`== ${label}:`, f ? `form ${f.id} type ${f.data.type}` : "NO FORM");
  return f;
};
sendItemUse(bot, { action: "click_air", face: 255 });
let f = await nextForm("main");
const step = process.argv[2] ?? "all";
// action form: button 0 = Delay (operator)
formResponse(bot, f.id, "0");
f = await nextForm("after main→button 0 (delay)");
// the delay page: find "Custom…" button index
const btns = f.data.buttons ?? f.data.elements?.filter((e) => e.type === undefined || e.type === "button") ?? [];
console.log("delay buttons", btns.length, j(btns.map((b) => b.text)).slice(0, 600));
const customIdx = btns.findIndex((b) => j(b.text).includes("prankchest.delay.custom"));
formResponse(bot, f.id, String(customIdx));
f = await nextForm(`after delay→button ${customIdx} (custom)`);
formResponse(bot, f.id, ["30"]);
f = await nextForm("after custom [\"30\"]");
// close the delay page with the X (no data, cancel_reason closed)
formResponse(bot, f.id, undefined, "closed");
f = await nextForm("after close (expect none)");
console.log(await consoleQuery("prankchest:delay", 800));
await wait(400);
bot.close();
process.exit(0);
