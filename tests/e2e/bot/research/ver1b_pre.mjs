// V1b: preconditions — hotbar select vs transaction slot, loading screen, auth stream, reconnect with the same name.
import { connectBot, consoleCmd, consoleQuery, logMark, logSince, wait, until, j, selectSlot, useAir, cancelForm, nextForm } from "./ver_lib.mjs";
const N = "BotVer", X = 74, Y = -60, Z = 29;
const out = (k, v) => console.log(`${k}: ${typeof v === "string" ? v : j(v)}`);
const q = async (c, ms = 500) => (await consoleQuery(c, ms)).filter((l) => !/^\s*$/.test(l)).join(" | ");
const mainhand = async (id) => q(`testfor @a[name=${N},hasitem={item=${id},location=slot.weapon.mainhand}]`);
const pkSummary = (bot, t) => bot.since(t).map((x) => `${x.name}${x.name === "player_hotbar" ? j(x.p) : x.name === "inventory_content" ? "(w" + x.p.window_id + ")" : x.name === "update_block" ? "@" + j(x.p.position) : ""}`).join(",");
async function tryUse(bot, label, o) {
  await wait(800);
  const t = Date.now(), n = bot.forms.length, m = logMark();
  useAir(bot, 255, o);
  const f = await nextForm(bot, n, 2000);
  await wait(300);
  out(`${label}: form`, !!f);
  out(`${label}: pk`, pkSummary(bot, t) || "-");
  out(`${label}: log`, logSince(m).filter((l) => /PrankChest/.test(l)).join(" | ") || "-");
  if (f) { cancelForm(bot, f.id); await wait(200); }
  return !!f;
}

// ── Part 1: normal connection
let bot = connectBot(N);
await bot.spawned;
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
out("inv", bot.inv.slice(0, 4).map((it) => it && `${bot.nameOf(it)}x${it.count}`));
out("server selected", bot.selected);
out("mainhand dirt (before)", await mainhand("dirt"));
await tryUse(bot, "P1 no select, tx slot 2 + book", { hotbarSlot: 2, heldItem: bot.inv[2] });
out("P1 after: mainhand dirt", await mainhand("dirt"));
out("P1 after: mainhand iron", await mainhand("iron_ingot"));
await tryUse(bot, "P2 tx slot 2 + held dirt (mismatch)", { hotbarSlot: 2, heldItem: bot.inv[0] });
out("P2 after: mainhand dirt", await mainhand("dirt"));
await tryUse(bot, "P3 tx slot 0 + held book (mismatch)", { hotbarSlot: 0, heldItem: bot.inv[2] });
out("P3 after: mainhand dirt", await mainhand("dirt"));
selectSlot(bot, 1);
await wait(400);
out("P4 select 1: mainhand iron", await mainhand("iron_ingot"));
out("P4 select 1: mainhand dirt", await mainhand("dirt"));
await tryUse(bot, "P5 selected iron, tx slot 2 + book", { hotbarSlot: 2, heldItem: bot.inv[2] });
out("P5 after: mainhand iron", await mainhand("iron_ingot"));
selectSlot(bot, 2);
await wait(400);
await tryUse(bot, "P6 selected book, normal use", {});
// ── Part 2: immediate reconnect with the same name
bot.close();
await wait(300);
bot = connectBot(N);
let kick = null;
bot.c.on("kick", (k) => { kick = k; });
const ok = await Promise.race([bot.spawned.then(() => "spawned"), wait(12000).then(() => "timeout")]);
out("R1 immediate reconnect", { ok, kick, kicked: bot.kicked });
try { bot.close(); } catch { /* */ }
await wait(9000);
// ── Part 3: loading screen
bot = connectBot(N, { loadingScreen: [], authInput: true });
const ok3 = await Promise.race([bot.spawned.then(() => "spawned"), wait(15000).then(() => "timeout")]);
out("L0 connect (no loading screen)", { ok3, kicked: bot.kicked });
await wait(1500);
consoleCmd(`tp ${N} ${X + 0.5} ${Y} ${Z + 0.5}`);
await until(() => bot.findSlot("prankchest:book") >= 0, 3000);
out("L0 inv", bot.inv.slice(0, 4).map((it) => it && `${bot.nameOf(it)}x${it.count}`));
selectSlot(bot, 1);
await wait(500);
out("L0 select 1 (iron) before loading screen: mainhand iron", await mainhand("iron_ingot"));
out("L0 pos", bot.pos);
selectSlot(bot, 2);
await wait(400);
await tryUse(bot, "L0 use w/o loading screen", {});
bot.loadingScreen(1);
await wait(800);
selectSlot(bot, 1);
await wait(500);
out("L1 after type 1: mainhand iron", await mainhand("iron_ingot"));
selectSlot(bot, 2);
await wait(400);
await tryUse(bot, "L1 use after type 1 only", {});
bot.loadingScreen(2);
await wait(800);
selectSlot(bot, 1);
await wait(500);
out("L2 after type 2: mainhand iron", await mainhand("iron_ingot"));
selectSlot(bot, 2);
await wait(400);
await tryUse(bot, "L2 use after type 2", {});
consoleCmd(`clear ${N}`);
await wait(500);
bot.close();
await wait(500);
process.exit(0);
