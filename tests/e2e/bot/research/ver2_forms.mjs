// V2: forms as an operator — action index, custom form values, message form buttons, close, busy, malformed "null".
import { connectBot, consoleCmd, consoleQuery, logMark, logSince, wait, until, j, selectSlot, useAir, answerForm, cancelForm, nextForm, buttons, buttonIndex } from "./ver_lib.mjs";
const N = "BotVer", X = 74, Y = -60, Z = 29;
const out = (k, v) => console.log(`${k}: ${typeof v === "string" ? v : j(v)}`);
const q = async (c, ms = 500) => (await consoleQuery(c, ms)).filter((l) => !/^\s*$/.test(l)).join(" | ");
const keys = (f) => buttons(f).map((b) => (b.text.rawtext ?? []).map((r) => r.translate ?? r.text).join("+"));
const tr = (bot, t) => bot.since(t, "text").map((x) => j(x.p.parameters ? { m: x.p.message, p: x.p.parameters } : x.p.message)).join(" ; ");
const bot = connectBot(N);
await bot.spawned;
await wait(1500);
consoleCmd(`tp ${N} ${X + 0.5} ${Y} ${Z + 0.5}`);
consoleCmd(`clear ${N}`);
out("op", await q(`op ${N}`, 800));
out("perm after op", bot.perm);
consoleCmd(`prankchest:book ${N}`);
await until(() => bot.findSlot("prankchest:book") >= 0, 3000);
selectSlot(bot, bot.findSlot("prankchest:book"));
await wait(500);
let n = bot.forms.length, m = logMark(), t = Date.now();
useAir(bot);
let f = await nextForm(bot, n);
out("main(op) buttons", keys(f));
// 1. action button index → delay page
n = bot.forms.length; m = logMark();
answerForm(bot, f.id, buttonIndex(f, "prankchest.book.btn.delay"));
f = await nextForm(bot, n);
out("1 delay page", { id: f?.id, title: f?.data.title, buttons: f && keys(f) });
out("1 log", logSince(m).filter((l) => /PrankChest/.test(l)).join(" | "));
// 2. custom… → custom form ["30"]
n = bot.forms.length; m = logMark();
answerForm(bot, f.id, buttonIndex(f, "prankchest.delay.custom"));
f = await nextForm(bot, n);
out("2 custom form", j(f?.data).slice(0, 500));
n = bot.forms.length; m = logMark(); t = Date.now();
answerForm(bot, f.id, ["30"]);
f = await nextForm(bot, n);
await wait(300);
out("2 after ['30'] next form", f && { title: f.data.title });
out("2 text to player", tr(bot, t));
out("2 log", logSince(m).filter((l) => /PrankChest/.test(l)).join(" | "));
out("2 console delay", await q("prankchest:delay", 600));
// 3. close (X) on the delay page → nothing re-shown
n = bot.forms.length; m = logMark();
cancelForm(bot, f.id, "closed");
const again = await nextForm(bot, n, 2000);
out("3 close → re-shown?", !!again);
// 4. busy → re-shown with a new form_id
useAir(bot); // debounce: > 10 ticks since last open (we waited 2 s)
f = await nextForm(bot, n);
out("4 main again", f?.id);
n = bot.forms.length; t = Date.now();
cancelForm(bot, f.id, "busy");
const f2 = await nextForm(bot, n, 3000);
out("4 busy → re-shown", f2 && { oldId: f.id, newId: f2.id, ms: f2.t - t, sameTitle: j(f2.data.title) === j(f.data.title) });
f = f2;
// 5. message form: settings → reset → button1 (true = No) → settings again
n = bot.forms.length;
answerForm(bot, f.id, buttonIndex(f, "prankchest.book.btn.settings"));
f = await nextForm(bot, n);
out("5 settings buttons", keys(f));
n = bot.forms.length;
answerForm(bot, f.id, buttonIndex(f, "prankchest.settings.btn.reset"));
f = await nextForm(bot, n);
out("5 reset form", j(f?.data).slice(0, 400));
n = bot.forms.length; t = Date.now();
answerForm(bot, f.id, true);
f = await nextForm(bot, n);
await wait(300);
out("5 true (button1) → next", `${f && j(f.data.title)} text: ${tr(bot, t)}`);
out("5 delay after No", await q("prankchest:delay", 600));
// 6. reset → false (button2 = Yes)
n = bot.forms.length;
answerForm(bot, f.id, buttonIndex(f, "prankchest.settings.btn.reset"));
f = await nextForm(bot, n);
n = bot.forms.length; t = Date.now();
answerForm(bot, f.id, false);
f = await nextForm(bot, n);
await wait(300);
out("6 false (button2) → next", f && j(f.data.title));
out("6 text", tr(bot, t));
out("6 delay after Yes", await q("prankchest:delay", 600));
// 7. malformed: data "null"
m = logMark(); n = bot.forms.length;
bot.c.queue("modal_form_response", { form_id: f.id, has_response_data: true, data: "null", has_cancel_reason: false });
await wait(1200);
out("7 data 'null' log", logSince(m).filter((l) => /Form|form|PrankChest/i.test(l)).join(" | ") || "-");
out("7 re-shown?", bot.forms.length > n);
out("form_ids seen", bot.forms.map((x) => x.id));
consoleCmd(`deop ${N}`);
consoleCmd(`clear ${N}`);
await wait(500);
bot.close();
await wait(500);
process.exit(0);
