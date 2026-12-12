// V1c: serverbound_loading_screen — none / type 1 only / type 2 (late) / type 2 only; mob_equipment + use + movement in each state.
import { connectBot, consoleCmd, consoleQuery, logMark, logSince, wait, until, j, selectSlot, useAir, cancelForm, nextForm } from "./ver_lib.mjs";
const N = "BotVer", X = 74, Y = -60, Z = 29;
const out = (k, v) => console.log(`${k}: ${typeof v === "string" ? v : j(v)}`);
const q = async (c, ms = 500) => (await consoleQuery(c, ms)).filter((l) => !/^\s*$/.test(l)).join(" | ");
const mainhand = async (id) => q(`testfor @a[name=${N},hasitem={item=${id},location=slot.weapon.mainhand}]`);
async function state(bot, label) {
  selectSlot(bot, 1);
  await wait(500);
  out(`${label}: select iron → mainhand iron`, await mainhand("iron_ingot"));
  selectSlot(bot, 2);
  await wait(400);
  const t = Date.now(), n = bot.forms.length, m = logMark();
  useAir(bot, 255);
  const f = await nextForm(bot, n, 2000);
  out(`${label}: use book (slot 2 selected) → form`, !!f);
  out(`${label}: pk`, bot.since(t).map((x) => x.name).filter((x) => x !== "update_block").join(",") || "-");
  out(`${label}: log`, logSince(m).filter((l) => /PrankChest/.test(l)).join(" | ") || "-");
  if (f) cancelForm(bot, f.id);
  const corr = bot.since(t, "correct_player_move_prediction").length;
  out(`${label}: correct_player_move_prediction since`, corr);
  await wait(900);
}
async function setup(bot) {
  await wait(1500);
  consoleCmd(`tp ${N} ${X + 0.5} ${Y} ${Z + 0.5}`);
  consoleCmd(`clear ${N}`);
  await wait(300);
  consoleCmd(`give ${N} minecraft:dirt 1`);
  await until(() => bot.findSlot("minecraft:dirt") === 0, 3000);
  consoleCmd(`give ${N} minecraft:iron_ingot 1`);
  await until(() => bot.findSlot("minecraft:iron_ingot") === 1, 3000);
  consoleCmd(`prankchest:book ${N}`);
  await until(() => bot.findSlot("prankchest:book") === 2, 3000);
  out("inv", bot.inv.slice(0, 3).map((it) => it && `${bot.nameOf(it)}x${it.count}`));
}
let bot = connectBot(N, { loadingScreen: [] });
await bot.spawned;
await setup(bot);
await state(bot, "A none");
bot.loadingScreen(1);
await wait(500);
await state(bot, "A type1");
bot.loadingScreen(2);
await wait(500);
await state(bot, "A type1+2(late)");
consoleCmd(`clear ${N}`);
await wait(300);
bot.close();
await wait(9000);
bot = connectBot(N, { loadingScreen: [2] });
await bot.spawned;
await setup(bot);
await state(bot, "B type2 only");
consoleCmd(`clear ${N}`);
await wait(300);
bot.close();
await wait(500);
process.exit(0);
