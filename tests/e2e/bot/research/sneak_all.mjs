// Which things in the hand let somebody who sneaks open a chest? Tries every item that isn't a block or a spawn egg, one after the
// other, on a normal chest; several bots side by side, about four minutes. The answer is OPENS_SNEAKING in habits.js, so run this
// again when a new game version may have changed it:
//   BDS_VERSION=1.26.13.1 E2E_RUN=sneak E2E_BOT_PORT=19170 tests/e2e/run.sh --bots --keep
//   BDS_CONTAINER=prankchest-bds-sneak E2E_BOT_PORT=19170 BOT_PROTOCOL=1.26.10 node tests/e2e/bot/research/sneak_all.mjs
// BOTS=4 (how many), ONLY="iron_hoe,shears" (these alone).
import { hook, serverLog, sleep } from "../lib.mjs";
import { selectSlot } from "../items.mjs";
import { Hands } from "../hands.mjs";

const { BOTS = 4, ONLY } = process.env;
const opens = [], shut = [], notSneaking = [], missing = [];
let todo;

async function tryAll(k) {
    await sleep(1500 * k);
    const bot = new Hands(`Sneak${k}`), x = 8 + 16 * k, z = 40;
    await bot.connect();
    await sleep(1500);
    // block items have ids below 256; copper gear on 1.21.100 is behind an experiment and vanishes from the hand
    todo ??= ONLY ? ONLY.split(",").map((s) => `minecraft:${s}`)
        : [...bot.items].filter(([n, id]) => n > 255 && id.startsWith("minecraft:") && !/_spawn_egg$|:spawn_egg$/.test(id)).map(([, id]) => id).sort();
    if (!k) console.log(`${todo.length} items`);
    const again = async () => { // a fresh chest, and the bot back in front of it
        await hook("kind", { x, z, kind: "normal", items: [] });
        await hook("tp", { name: bot.name, x, z: z - 2, yaw: 0, pitch: 30 });
        bot.look(0, 30);
        await sleep(300);
    };
    const opened = async () => {
        const t = Date.now();
        await bot.tap({ x, y: -60, z });
        await sleep(420);
        const window = !!bot.windows(t);
        bot.closeWindows(t);
        bot.sneaking = false;
        await sleep(150);
        await again();
        return window;
    };
    let batch = [];
    const control = async () => { // an empty hand opens it: this chest and this player are still in order
        await hook("give", { name: bot.name, clear: true, slot: 0, select: 0 });
        for (let i = 0; i < 30 && bot.inv[0]; i++) await sleep(50);
        bot.sneaking = true;
        await sleep(250);
        const ok = await opened();
        if (!ok) {
            console.log(`!! the control failed for ${bot.name} after ${batch.join()}: another bot tries them again`);
            todo.push(...batch);
        }
        batch = [];
        return ok;
    };
    await again();
    for (let id, n = 1; (id = todo.shift()); n++) {
        if (n % 12 === 0 && !(await control())) { todo.push(id); return; }
        batch.push(id);
        await hook("give", { name: bot.name, clear: true, item: id, n: 1, slot: 0, select: 0 }).catch(() => {});
        for (let i = 0; i < 20 && !bot.inv[0]; i++) await sleep(50);
        if (!bot.inv[0]) { missing.push(id); continue; }
        await selectSlot(bot, 0);
        bot.sneaking = true;
        let sneaks = false;
        for (let i = 0; i < 30 && !sneaks; i++) {
            sneaks = (await hook("state", { name: bot.name, x, z })).sneaking;
            if (!sneaks) await sleep(50);
        }
        if (!sneaks) notSneaking.push(id);
        (await opened() ? opens : shut).push(id.slice("minecraft:".length));
    }
    if (batch.length) await control();
    bot.close();
}

serverLog.start();
await sleep(300);
await Promise.all(Array.from({ length: +BOTS }, (_, k) => tryAll(k)));
console.log(JSON.stringify({ opens: [...new Set(opens)].sort(), shut: ONLY ? shut : new Set(shut).size, notSneaking, missing }));
serverLog.stop();
process.exit(0);
