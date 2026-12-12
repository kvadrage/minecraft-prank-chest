// V6: which yaw decides the placed chest's facing — the last player_auth_input before the click, or the click packet's own.
import { connectBot, consoleCmd, consoleQuery, logMark, logSince, wait, until, j, selectSlot, useData, useOnBlock, lookAt, blockHash } from "./ver_lib.mjs";
const N = "BotVer", X = 74, Y = -60, Z = 29, CX = 76;
const out = (k, v) => console.log(`${k}: ${typeof v === "string" ? v : j(v)}`);
const q = async (c, ms = 500) => (await consoleQuery(c, ms)).filter((l) => !/^\s*$/.test(l)).join(" | ");
const DIRS = Object.fromEntries(["north", "south", "east", "west"].map((d) => [blockHash("minecraft:chest", { "minecraft:cardinal_direction": d }), d]));
const STONE = blockHash("minecraft:stone"), floor = { x: CX, y: Y - 1, z: Z }, k = `${CX},${Y},${Z}`;
const bot = connectBot(N);
await bot.spawned;
await wait(1500);
consoleCmd(`tp ${N} ${X + 0.5} ${Y} ${Z + 0.5}`);
consoleCmd(`clear ${N}`);
consoleCmd(`fill ${X - 2} ${Y} ${Z - 1} ${X + 4} ${Y + 1} ${Z + 1} air`);
await wait(800);
consoleCmd(`give ${N} prankchest:prank_chest 6`);
await until(() => bot.findSlot("prankchest:prank_chest") === 0, 3000);
selectSlot(bot, 0);
await wait(500);
async function trial(label, fn) {
  bot.yaw = 0; bot.pitch = 30; // server learns "looking +z" first
  await wait(500);
  bot.blocks.delete(k);
  await fn();
  const rid = await until(() => bot.blocks.get(k), 2000);
  out(label, DIRS[rid] ?? `? ${rid}`);
  consoleCmd(`setblock ${CX} ${Y} ${Z} air`);
  await wait(1200);
}
await trial("A lookAt(+x) then click at once (inventory_transaction)", async () => useOnBlock(bot, floor, 1, { rid: STONE }));
await trial("B lookAt(+x), wait 300 ms, click (inventory_transaction)", async () => { lookAt(bot, { x: CX + 0.5, y: Y, z: Z + 0.5 }); await wait(300); useOnBlock(bot, floor, 1, { rid: STONE }); });
await trial("C lookAt(+x) + click in the same player_auth_input", async () => {
  lookAt(bot, { x: CX + 0.5, y: Y, z: Z + 0.5 });
  bot.pending.push({ flags: { item_interact: true }, fields: { transaction: { legacy: { legacy_request_id: 0 }, actions: [], data: useData(bot, "click_block", floor, 1, { x: 0.5, y: 1, z: 0.5 }, STONE) } } });
  await wait(100);
});
consoleCmd(`clear ${N}`);
await wait(500);
out("status", await q("prankchest:status", 600));
bot.close();
await wait(500);
process.exit(0);
