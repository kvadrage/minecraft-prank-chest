#!/usr/bin/env node
// The chests that bite and shuffle, met by REAL clients (bedrock-protocol bots) on the test BDS: started by run.sh --bots.
// What only a client can tell: that a tap opens no window, what the game shows and plays when a chest bites, that a button that
// stays down is one press, that sneaking still puts a block down, how things lie for a computer and for a tablet, that nothing
// gets lost when somebody clicks while it shuffles, that the insides of bundles, books and maps survive.
// On the oldest game it is the only test with a player at all: there are no simulated ones before 1.21.120.
//
// Two bots play at the same time, far enough from each other that neither looks at the other one's chests: BotBit on a
// computer (x < 36), BotPad on a tablet (x > 56). Scenes: hook() → habits_tests.js, `hook`.
import { consoleCmd, hasKey, hook, out, results, scene, serverLog, sleep, textOf } from "./lib.mjs";
import { selectSlot, useItemOn } from "./items.mjs";
import { Hands } from "./hands.mjs";

const Y = -60, CHEST = "minecraft:chest", FACE = "prankchest:face";
const ITEM = { worse: "prankchest:prank_chest", bite: "prankchest:biting_chest", shuffle: "prankchest:shuffle_chest" };
/** What a client says it is. PlatformType: 0 a computer (as the other bots), 1 a phone or a tablet, 2 a console. */
const TABLET_LOGIN = { deviceOS: 2, skinData: { PlatformType: 1 } }, CONSOLE = { deviceOS: 11, skinData: { PlatformType: 2 } };
const json = (x) => JSON.stringify(x, (_, v) => (typeof v === "bigint" ? String(v) : v));
const at = (x, z) => ({ x, y: Y, z });
const NINE = ["diamond", "iron_ingot", "bread", "torch", "oak_log", "coal", "apple", "stone", "stick"].map((n, i) => [i, `minecraft:${n}`, i + 1]);
/** How ten stacks lie on a computer or a console. */
const SMILE = "2,6,10,13,16,20,21,22,23,24";
const things = (items) => json(items.map(([, id, n]) => `${id}*${n}`).sort());
const where = (items) => items.map(([slot]) => slot).join();

/** Two blocks in front of the chest, looking at it. */
async function stand(bot, x, z, yaw = 0) {
    await hook("tp", { name: bot.name, x, z: z - 2, yaw, pitch: 30 });
    bot.look(yaw, 30);
    await sleep(450);
}
/** Puts this into the hand, or empties it. */
async function hold(bot, item, n = 1) {
    await hook("give", { name: bot.name, clear: true, ...(item ? { item, n } : {}), slot: 0, select: 0 });
    for (let i = 0; i < 40 && !!bot.inv[0] !== !!item; i++) await sleep(50);
    if (item) await selectSlot(bot, 0);
    else await sleep(150);
}
const state = (bot, x, z) => hook("state", { name: bot.name, x, z });
/** Waits until this is so. */
async function until(what, ms = 5000) {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(60)) {
        const r = await what();
        if (r) return r;
    }
    return undefined;
}
/** Pictures that came to the client since then, over the chest here (or over the double chest it belongs to). */
const pictures = (bot, ms, x, z) => bot.since(ms, "add_entity").filter((l) => l.p.entity_type === FACE && Math.abs(l.p.position.x - x - 0.5) < 0.6 && Math.abs(l.p.position.z - z - 0.5) < 0.6);
const actionBar = (bot, ms) => bot.since(ms, "set_title").filter((l) => /action_bar/.test(l.p.type)).map((l) => { try { return JSON.parse(l.p.text); } catch { return { text: l.p.text }; } });
const soundsAt = (bot, ms, x, z) => bot.sounds.filter((s) => s.kind === "play_sound" && s.at >= ms && Math.abs(s.x - x) < 1 && Math.abs(s.z - z) < 1).map((s) => s.name);

/** @type {[string, (bot: Hands, t: ReturnType<typeof scene>) => Promise<void>][]} */
const COMPUTER = [
    ["bot bite: the first tap, with bare hands", async (bot, { check }) => {
        const [x, z] = [8, 40];
        await hook("kind", { x, z, kind: "bite", items: NINE });
        await stand(bot, x, z);
        const before = await state(bot, x, z), t = Date.now(), said = bot.chat.length;
        await bot.tap(at(x, z));
        await sleep(2000);
        const after = await state(bot, x, z), heard = await hook("heard", { name: bot.name, since: before.tick });
        check("the game asks the scripts once, and the chest stays shut", bot.windows(t) === 0 && json(heard.taps.map((e) => e.slice(1))) === "[[true,true]]", { windows: bot.windows(t), taps: heard.taps });
        const [picture] = pictures(bot, t, x, z), gone = bot.since(t, "remove_entity").find((l) => String(l.p.entity_id_self) === String(picture?.p.unique_id)), p = picture?.p.position;
        check("a picture right over the chest, gone after a second", pictures(bot, t, x, z).length === 1 && p && Math.abs(p.x - x - 0.5) + Math.abs(p.y - Y) + Math.abs(p.z - z - 0.5) < 0.05 && gone && gone.ms - picture.ms > 700 && gone.ms - picture.ms < 1700,
            { pictures: pictures(bot, t, x, z).map((l) => [l.ms - t, l.p.position]), gone: gone && gone.ms - picture.ms });
        const told = bot.since(t, "set_entity_data").filter((l) => String(l.p.runtime_entity_id) === String(picture?.p.runtime_id)).map((l) => [l.ms - picture.ms, l.p.properties?.ints.map((i) => i.value).join()]);
        check("what to draw comes along with it: biting, to the north, narrow", told.length === 1 && told[0][0] < 60 && told[0][1] === "4,2,0", told); // act, facing, wide (entities/face.json)
        const shown = bot.since(t, "entity_event").filter((l) => bot.mine(l.p) && l.p.event_id === "hurt_animation").length;
        const hearts = bot.since(t).flatMap((l) => (l.n === "set_health" ? [l.p.health] : l.n === "update_attributes" && bot.mine(l.p) ? l.p.attributes.filter((a) => a.name === "minecraft:health").map((a) => a.current) : []));
        check("a jolt is to be seen, and no heart is missing", shown === 1 && heard.hurts.length === 1 && (!hearts.length || hearts.at(-1) === before.health) && after.health === before.health, { shown, hurts: heard.hurts, hearts, health: after.health });
        const back = before.at.z - after.at.z;
        check("pushed back by one to two blocks", back > 1 && back < 2.3, { back, at: after.at }); // bots don't fall; where the push ends: habits_tests.js
        check("«Chomp!» over the hotbar, one line in the chat", actionBar(bot, t).length === 1 && hasKey(actionBar(bot, t)[0], "prankchest.bite.chomp") && bot.chatWith(said, "prankchest.hint.bite").length === 1,
            { bar: actionBar(bot, t), chat: bot.chat.slice(said).map((c) => c.message) });
        const sparks = bot.since(t, "spawn_particle_effect").map((l) => l.p.particle_name), sounds = soundsAt(bot, t, x + 0.5, z + 0.5);
        check("sparks and a clack", sparks.length === 3 && sparks.every((s) => s === "minecraft:evocation_fang_particle") && json(sounds) === '["mob.evocation_fangs.attack","random.chestclosed","random.eat","random.eat"]', { sparks, sounds });

        await stand(bot, x, z);
        const t2 = Date.now();
        await bot.tap(at(x, z));
        await sleep(700);
        const inside = bot.inWindow(t2)?.flatMap((it, i) => (it ? [[i, bot.nameOf(it), it.count]] : []));
        check("the next tap opens it, everything is there", bot.windows(t2) === 1 && json(inside) === json(NINE), { windows: bot.windows(t2), inside });
        await sleep(800); // a second after the tap it remembers where they looked
        bot.closeWindows(t2);
        await hold(bot, "minecraft:bone");
        const t3 = Date.now(), { licks } = (await state(bot, x, z)).stats;
        await bot.tap(at(x, z));
        await sleep(600);
        check("closed, and with a bone from the same spot, the head still as it was: it licks", (await state(bot, x, z)).stats.licks === licks + 1 && !bot.windows(t3), { windows: bot.windows(t3) });
        await hold(bot);
    }],
    ["bot bite: sneaking, a block in the hand, a button that stays down", async (bot, { check }) => {
        const [x, z] = [14, 40], front = () => hook("block", { x, z: z - 1 });
        await hook("forget", { name: bot.name });
        await hook("kind", { x, z, kind: "bite" });
        await stand(bot, x, z);
        bot.sneaking = true;
        await until(async () => (await state(bot, x, z)).sneaking);
        let t = Date.now(), was = await state(bot, x, z);
        await bot.tap(at(x, z));
        await sleep(600);
        check("sneaking, with empty hands: it opens, no picture", was.sneaking && bot.windows(t) === 1 && !pictures(bot, t, x, z).length && (await state(bot, x, z)).stats.bites === was.stats.bites, { sneaking: was.sneaking, windows: bot.windows(t) });
        bot.closeWindows(t);
        await sleep(600);
        t = Date.now();
        await bot.tap(at(x, z));
        bot.sneaking = false;
        await bot.tap(at(x, z)); // a quarter of a second later
        await sleep(600);
        const quick = await hook("heard", { name: bot.name, since: was.tick }), last = quick.taps.slice(-2);
        check("…and a second click before the window is there, standing already: no bite over the chest they have just opened",
            json(quick.sneaks.slice(-2)) === "[true,false]" && last[1][1] && last[1][0] - last[0][0] < 10 && !last[1][2] && bot.windows(t) > 0 && !pictures(bot, t, x, z).length && (await state(bot, x, z)).stats.bites === was.stats.bites, { taps: last, sneaks: quick.sneaks, windows: bot.windows(t) });
        bot.closeWindows(t);
        bot.sneaking = true;
        await until(async () => (await state(bot, x, z)).sneaking);
        await hold(bot, "minecraft:cobblestone", 20);
        t = Date.now();
        await bot.tap(at(x, z));
        await sleep(600);
        check("sneaking, with a block in the hand: the block stands in front of the chest, as always", (await front()).type === "minecraft:cobblestone" && !bot.windows(t) && !pictures(bot, t, x, z).length, await front());
        bot.sneaking = false;
        await hook("clear", { at: [[x, z - 1]] });
        await until(async () => !(await state(bot, x, z)).sneaking);
        await stand(bot, x, z);
        was = await state(bot, x, z);
        t = Date.now();
        await bot.tap(at(x, z));
        await sleep(1800);
        check("standing, with a block in the hand: a bite, and the block stays in the hand", (await state(bot, x, z)).stats.bites === was.stats.bites + 1 && (await front()).type === "minecraft:air" && bot.inv[0]?.count === 19 && !bot.windows(t), { front: (await front()).type, left: bot.inv[0]?.count });
        await hold(bot);

        await hook("forget", { name: bot.name });
        await stand(bot, x, z);
        was = await state(bot, x, z);
        t = Date.now();
        await bot.tap(at(x, z));
        for (let i = 0; i < 9; i++) { await sleep(220); await bot.tap(at(x, z), { down: true }); }
        await sleep(300);
        const heard = await hook("heard", { name: bot.name, since: was.tick }), now = await state(bot, x, z);
        check("the button stays down for two seconds: one bite, and it stays shut", now.stats.bites === was.stats.bites + 1 && !bot.windows(t) && heard.taps.length === 10 && heard.taps.every(([, first, shut], i) => first === (i === 0) && shut), heard.taps);
        await sleep(600);
        t = Date.now();
        await bot.tap(at(x, z));
        await sleep(500);
        check("a new press opens it", bot.windows(t) === 1);
        bot.closeWindows(t);
    }],
    ["bot bite: sneaking, with one thing after the other in the hand", async (bot, { check }) => {
        // whatever the scripts don't take for an opening (habits.js, OPENS_SNEAKING) must not open anything, and the other way round;
        // only a shovel counts as one everywhere and really opens a chest in the oldest game alone
        const opens = ["iron_axe", "golden_axe", "iron_hoe", "shears", "honeycomb"], shut = ["iron_pickaxe", "iron_sword", "bone", "bread", "honey_bottle"];
        const [x, z] = [14, 40], is = {}, should = { iron_shovel: [/^1\.21\./.test(process.env.BDS_VERSION ?? "") ? 1 : 0, true] };
        for (const id of opens) should[id] = [1, true];
        for (const id of shut) should[id] = [0, false];
        await hook("kind", { x, z, kind: "bite" });
        await hook("forget", { name: bot.name }); // the bite before this has earned them peace: without this nobody would be bitten anyway
        await stand(bot, x, z);
        const { bites } = (await state(bot, x, z)).stats;
        for (const id of Object.keys(should)) {
            await hold(bot, `minecraft:${id}`);
            bot.sneaking = true;
            await until(async () => (await state(bot, x, z)).sneaking);
            const t = Date.now();
            await bot.tap(at(x, z));
            await sleep(500);
            is[id] = [bot.windows(t), (await state(bot, x, z)).open];
            bot.closeWindows(t); // the scripts hear of it with the next tap
            bot.sneaking = false;
            await until(async () => !(await state(bot, x, z)).sneaking);
        }
        check(`${Object.keys(should).length} things: the scripts know whenever a window comes, and never a bite`, json(is) === json(should) && (await state(bot, x, z)).stats.bites === bites, is);
        await hold(bot);
    }],
    ["bot bite: a double chest, a bone, few hearts and golden ones", async (bot, { check }) => {
        const [x, z] = [20, 40];
        await hook("kind", { x, z, kind: "bite", second: "normal" });
        await hook("forget", { name: bot.name });
        await stand(bot, x, z);
        let t = Date.now();
        await bot.tap(at(x, z));
        await sleep(300);
        const { faces } = await hook("faces");
        await sleep(1500);
        const p = pictures(bot, t, x, z)[0]?.p.position;
        check("a double chest: one wide picture in the middle of both blocks", json(faces.filter((f) => f.x < 40).map((f) => [f.x, f.z, f.act, f.wide])) === json([[x + 1, z + 0.5, "bite", true]]) && p && Math.abs(p.x - x - 1) < 0.05 && !bot.windows(t), { faces, p });

        await hook("forget", { name: bot.name });
        await stand(bot, x, z);
        t = Date.now();
        await bot.tap(at(x + 1, z));
        await sleep(500);
        check("its other half is a chest like any other: it opens", bot.windows(t) === 1 && !pictures(bot, t, x, z).length);
        bot.closeWindows(t);

        await hook("kind", { x, z, kind: "bite" });
        await hold(bot, "minecraft:bone", 3);
        await stand(bot, x, z);
        const was = await state(bot, x, z);
        t = Date.now();
        await bot.tap(at(x, z));
        await sleep(2300);
        const now = await state(bot, x, z), hearts = bot.since(t, "spawn_particle_effect").filter((l) => l.p.particle_name === "minecraft:heart_particle").length;
        check("a bone: it licks, three hearts rise, all three bones are still there, no window", now.stats.licks === was.stats.licks + 1 && now.stats.bites === was.stats.bites && hearts === 3 && bot.inv[0]?.count === 3 && !bot.windows(t) && now.at.z === was.at.z, { hearts, bones: bot.inv[0]?.count, windows: bot.windows(t) });
        t = Date.now();
        await bot.tap(at(x, z));
        await sleep(500);
        check("the next tap with the bone opens it", bot.windows(t) === 1);
        bot.closeWindows(t);
        await hold(bot);

        await hook("run", { run: "difficulty easy" }); // a peaceful world heals
        await hook("run", { run: "gamerule naturalregeneration false" });
        for (const [what, how] of [["three hearts", { hearts: 3 }], ["golden hearts", { hearts: 10, golden: true }]]) {
            await hook("forget", { name: bot.name });
            await stand(bot, x, z);
            await hook("hearts", { name: bot.name, ...how });
            const b = await state(bot, x, z);
            t = Date.now();
            await bot.tap(at(x, z));
            await sleep(1500);
            const a = await state(bot, x, z), { hurts } = await hook("heard", { name: bot.name, since: b.tick });
            check(`${what}: a push, no jolt`, a.stats.bites === b.stats.bites + 1 && !hurts.length && a.health >= b.health && b.at.z - a.at.z > 1, { hurts, health: [b.health, a.health], back: b.at.z - a.at.z });
        }
        await hook("hearts", { name: bot.name, hearts: 10 });
        await hook("run", { run: "difficulty peaceful" });
        await hook("run", { run: "gamerule naturalregeneration true" });
    }],
    ["bot bite: the eye behind the back of a real client", async (bot, { check }) => {
        const [x, z] = [26, 40];
        await hook("kind", { x, z, kind: "bite" });
        await stand(bot, x, z, 180);
        bot.look(180);
        await until(async () => (await state(bot, x, z)).tick && hook("curious", { x, z }).catch(() => false));
        let t = Date.now();
        const out = await until(() => pictures(bot, t, x, z)[0], 6000);
        await sleep(250);
        const act = (await state(bot, x, z)).act;
        const creak = soundsAt(bot, t, x + 0.5, z + 0.5);
        t = Date.now();
        bot.look(0, 30);
        const gone = await until(() => bot.since(t, "remove_entity").find((l) => String(l.p.entity_id_self) === String(out?.p.unique_id)), 3000);
        check("it looks out behind their back with a creak, and is gone half a second after they turn round", !!out && act === "peek" && json(creak) === '["random.chestopen"]' && gone && gone.ms - t < 900, { out: !!out, act, creak, gone: gone && gone.ms - t });
    }],
    ["bot shuffle: a smile on a computer", async (bot, { check }) => {
        const [x, z] = [10, 56];
        await hook("calm", { name: bot.name, ticks: 1 });
        await shuffled(bot, x, z, check, SMILE);
    }],
    ["bot shuffle: sneaking, and Shift comes up before the button does", async (bot, { check }) => {
        const [x, z] = [17, 56];
        for (const [how, down] of [["the button is still down", true], ["they click a second time", false]]) {
            await hook("calm", { name: bot.name, ticks: 1 });
            await hook("kind", { x, z, kind: "shuffle", items: NINE });
            await stand(bot, x, z);
            bot.sneaking = true;
            await until(async () => (await state(bot, x, z)).sneaking);
            const t = Date.now(), was = await state(bot, x, z);
            await bot.tap(at(x, z));
            bot.sneaking = false;
            await sleep(down ? 150 : 0); // a click takes a quarter of a second
            await bot.tap(at(x, z), { down });
            await sleep(1300);
            const { taps, sneaks } = await hook("heard", { name: bot.name, since: was.tick });
            await hook("lay", { x, z, slot: 9, item: "minecraft:cake" });
            await sleep(300);
            bot.closeWindows(t);
            bot.look(180);
            await until(async () => !(await state(bot, x, z)).open);
            await sleep(2500);
            const now = await state(bot, x, z), { items } = await hook("items", { x, z });
            check(`${how}: the scripts hear of it twice within half a second, sneaking and standing`, json(sneaks) === "[true,false]" && taps[1][1] === !down && taps[1][0] - taps[0][0] < 10 && bot.windows(t) > 0, { taps, sneaks, windows: bot.windows(t) });
            check(`${how}: it was opened sneaking, so nothing moves behind their back`, now.stats.shuffles === was.stats.shuffles && where(items) === "0,1,2,3,4,5,6,7,8,9", where(items));
        }
    }],
    ["bot shuffle: whoever goes away with the window open has closed it (on a console)", async (bot, { check }) => {
        const [x, z] = [24, 56], gone = new Hands("BotGone");
        gone.login = CONSOLE;
        await gone.connect();
        await sleep(900);
        bot.look(180);
        for (const [how, go] of [["is taken far away", () => hook("tp", { name: gone.name, x: 2, z: 34, yaw: 180 })], ["leaves the game", async () => { const left = serverLog.waitFor((l) => l.includes("Player disconnected: BotGone"), 30000); gone.close(); await left; }]]) {
            await hook("kind", { x, z, kind: "shuffle", items: NINE });
            await stand(gone, x, z);
            const t = Date.now();
            await gone.tap(at(x, z));
            await sleep(1500); // a second after the tap it remembers where they looked
            await hook("lay", { x, z, slot: 20, item: "minecraft:cake" });
            await sleep(2000);
            const still = await hook("items", { x, z }), { open } = await state(bot, x, z), { device } = await state(gone, x, z);
            await go();
            const now = await until(async () => { const i = (await hook("items", { x, z })).items; return where(i) !== where(still.items) && i; }, 6000);
            check(`${how}: only then it shuffles, a smile again`, gone.windows(t) === 1 && open === true && where(still.items) === "0,1,2,3,4,5,6,7,8,20" && now && things(now) === things(still.items) && device === "Console" && where(now) === SMILE,
                { device, windows: gone.windows(t), open, still: where(still.items), now: now && where(now) });
        }
    }],
];

/** Opens the chest, puts something in, closes it, turns away: how do the ten stacks lie then? */
async function shuffled(bot, x, z, check, cells) {
    await hook("kind", { x, z, kind: "shuffle", items: NINE });
    await stand(bot, x, z);
    const t = Date.now(), said = bot.chat.length;
    await bot.tap(at(x, z));
    await sleep(1300);
    await hook("lay", { x, z, slot: 9, item: "minecraft:cake" });
    await sleep(2200);
    const open = await hook("items", { x, z }), { device } = await state(bot, x, z);
    check("the window is open, they look at it: nothing moves", bot.windows(t) === 1 && where(open.items) === "0,1,2,3,4,5,6,7,8,9", { windows: bot.windows(t), items: where(open.items) });
    bot.closeWindows(t);
    await sleep(200);
    const t2 = Date.now();
    bot.look(180);
    const now = await until(async () => { const i = (await hook("items", { x, z })).items; return where(i) !== where(open.items) && i; }, 6000);
    await sleep(1600);
    check(`closed, turned away: the same things, in the slots ${cells}`, now && things(now) === things(open.items) && where(now) === cells, { device, slots: now && where(now) });
    check("it rattles behind their back", pictures(bot, t2, x, z).length === 1 && soundsAt(bot, t2, x + 0.5, z + 0.5).length >= 6, { pictures: pictures(bot, t2, x, z).length, sounds: soundsAt(bot, t2, x + 0.5, z + 0.5) });
    await stand(bot, x, z);
    const t3 = Date.now();
    await bot.tap(at(x, z));
    await sleep(1300);
    const inside = bot.inWindow(t3)?.flatMap((it, i) => (it ? [[i, bot.nameOf(it), it.count]] : []));
    check("the window shows it like that", now && json(inside) === json(now), { inside });
    bot.closeWindows(t3);
    bot.look(180);
    await until(() => bot.chatWith(said, "prankchest.hint.shuffle").length, 3000);
    check("they have seen it: one line in the chat", bot.chatWith(said, "prankchest.hint.shuffle").length === 1, bot.chat.slice(said).map((c) => c.message));
}

/** @type {typeof COMPUTER} */
const TABLET = [
    ["bot shuffle: every second slot on a tablet", async (bot, { check }) => shuffled(bot, 60, 40, check, "0,2,4,6,8,10,12,14,16,18")],
    ["bot shuffle: somebody clicks while everything moves", async (bot, { check }) => {
        const [x, z] = [66, 40], items = ["diamond", "iron_ingot", "bread", "torch", "oak_log", "coal", "apple", "stone", "stick", "emerald", "gold_ingot", "string"].map((n, i) => [i, `minecraft:${n}`, 10 + i]);
        await hook("kind", { x, z, kind: "shuffle", items });
        await stand(bot, x, z);
        const before = (await hook("total", { name: bot.name, x, z })).n, hand = bot.clicker(), t = Date.now();
        await bot.tap(at(x, z));
        await sleep(600);
        await hook("storm", { x, z, ticks: 200 });
        const n = { took: 0, put: 0 };
        for (const end = Date.now() + 10500; Date.now() < end; await sleep(10)) { const what = await hand.anywhere(); if (what) n[what]++; }
        await sleep(400);
        bot.closeWindows(t);
        await sleep(600);
        const after = (await hook("total", { name: bot.name, x, z })).n;
        check("many clicks got through", bot.windows(t) === 1 && n.took > 8 && n.put > 8, { ...n, ...hand.counts });
        check("nothing is lost, nothing is there twice", json(before) === json(after), { before, after });
        await hook("give", { name: bot.name, clear: true });
    }],
    ["bot shuffle: books, maps, locked and worn things, bundles", async (bot, { check }) => {
        const [x, z] = [72, 40];
        /** What lies in the chest, as the client gets it. Bundles: only what is in them, the rest is passing. */
        const look = async () => {
            await stand(bot, x, z);
            const t = Date.now();
            await bot.tap(at(x, z));
            await sleep(1200); // a second after the tap it remembers where they looked
            const all = bot.inWindow(t) ?? [], bags = bot.since(t, "inventory_content").filter((l) => l.p.container?.dynamic_container_id != null).map((l) => l.p.input.filter((i) => i.network_id).map((i) => `${bot.nameOf(i)}*${i.count}`).join("+")).filter(Boolean).sort();
            bot.closeWindows(t);
            const plain = all.map((it) => {
                if (!it) return "";
                const c = structuredClone({ ...it, stack_id: undefined, has_stack_id: undefined }), v = c.extra?.nbt?.nbt?.value;
                if (/bundle/.test(bot.nameOf(it) ?? "")) for (const k of ["bundle_id", "bundle_weight", "storage_item_component_content"]) delete v?.[k];
                return json(c);
            });
            return { plain, bags };
        };
        const made = await hook("kind", { x, z, kind: "shuffle", items: "box" }), a = await look();
        bot.look(180);
        await until(async () => !(await state(bot, x, z)).open);
        const { n } = await hook("shuffle", { x, z, times: 6 }), b = await look(), sorted = (l) => json([...l].sort());
        check("twelve stacks are the same after six shuffles, only elsewhere", n === 6 && made.items.length === 12 && a.plain.filter(Boolean).length === 12 && sorted(a.plain) === sorted(b.plain) && json(a.plain) !== json(b.plain),
            { n, made: made.items.length, gone: a.plain.filter((s) => !b.plain.includes(s)), came: b.plain.filter((s) => !a.plain.includes(s)) });
        check("…and what is in the bundles", json(a.bags) === '["minecraft:diamond*5+minecraft:torch*30","minecraft:written_book*1"]' && json(a.bags) === json(b.bags), [a.bags, b.bags]);
    }],
    ["bot: a chest opens from every side under the picture", async (bot, { check }) => {
        const [x, z] = [80, 40], got = {};
        await hook("kind", { x, z, kind: "normal", items: NINE });
        for (const [face, px, pz, yaw] of [["north", x, z - 2, 0], ["east", x + 2, z, 90], ["south", x, z + 2, 180], ["west", x - 2, z, -90], ["up", x, z - 2, 0]]) {
            await hook("tp", { name: bot.name, x: px, z: pz, yaw, pitch: 30 });
            await hook("show", { x, z, act: "peek", ticks: 100 });
            await sleep(400);
            const { act } = await state(bot, x, z), t = Date.now();
            await bot.tap(at(x, z), { face });
            await sleep(450);
            got[face] = [act, bot.windows(t), (await state(bot, x, z)).act];
            bot.closeWindows(t);
            await sleep(200);
        }
        check("from every side, and the picture goes", Object.values(got).every(([before, windows, after]) => before === "peek" && windows === 1 && !after), got);
    }],
    ["bot: the new chests from the hand of a real client", async (bot, { check }) => {
        const z = 48, wrong = [];
        await hook("kind", { x: 73, z, kind: "normal" });
        for (const [kind, x, saved] of [["bite", 62, '{"v":1,"k":"bite"}'], ["shuffle", 68, '{"v":1,"k":"shuffle"}'], ["shuffle", 74, '{"v":1,"k":"shuffle","h":1}']]) {
            await hold(bot, ITEM[kind], 2);
            for (const left of [1, 0]) { // the last one is gone from the hand when the game tells the scripts
                const here = left ? x : x + 18, there = left ? z : z + 4;
                if (/"h"/.test(saved) && !left) await hook("kind", { x: here - 1, z: there, kind: "normal" });
                await stand(bot, here, there);
                const used = await useItemOn(bot, { x: here, y: Y - 1, z: there }, 1);
                await until(async () => (await hook("what", { x: here, z: there })).kind === kind, 2500);
                const w = await hook("what", { x: here, z: there });
                if (!used || w.type !== CHEST || w.kind !== kind || w.saved !== saved || (bot.inv[0]?.count ?? 0) !== left) wrong.push({ kind, x: here, z: there, should: saved, left, used, w, inHand: bot.inv[0]?.count });
            }
        }
        check("each of them, also the last one in the hand, also as the second half of a double chest", !wrong.length, wrong);
        await hold(bot);
        for (const [id, name] of [[ITEM.bite, "P-Chomper"], [ITEM.shuffle, "P-Shuffler"]]) {
            const from = serverLog.lines.length, c = bot.chat.length;
            consoleCmd(`give ${bot.name} ${id} 1`);
            const gave = await until(() => serverLog.lines.slice(from).find((l) => /Gave .* \* 1 to /.test(l)), 8000);
            await sleep(300);
            const got = bot.chat.slice(c).map((m) => textOf(m.message) + (m.parameters ?? []).join());
            check(`/give names the ${name}`, gave?.includes(`Gave ${name} * 1 to ${bot.name}`) && got.some((s) => s.includes(name)) && !got.some((s) => /prankchest\./.test(s)), { gave, got });
        }
        await hold(bot);
    }],
];

async function play(bot, scenes) {
    for (const [name, act] of scenes) {
        if (process.env.ONLY && !name.includes(process.env.ONLY)) continue;
        const t = scene(name);
        try {
            await act(bot, t);
        } catch (e) {
            t.check("no exception", false, `${e}\n${e?.stack ?? ""}`);
        }
    }
}

serverLog.start();
await sleep(300);
const bit = new Hands("BotBit"), pad = new Hands("BotPad");
pad.login = TABLET_LOGIN;
try {
    await Promise.all([bit.connect(), pad.connect()]);
    await sleep(800);
    for (const b of [bit, pad]) { await hook("mode", { name: b.name, mode: "Survival" }); await hook("tp", { name: b.name, x: b === bit ? 8 : 60, z: 36 }); }
    await hook("area", {}, 60000);
    await Promise.all([play(bit, COMPUTER), play(pad, TABLET)]);
} catch (e) {
    scene("bots: the new chests").check("no exception", false, `${e}\n${e?.stack ?? ""}`);
}
for (const b of [bit, pad]) b.close();
await sleep(500);
serverLog.stop();
const failed = results.filter((r) => !r.pass);
out({ done: true, phase: "kinds", passed: results.length - failed.length, failed: failed.length, failures: failed.map((r) => `${r.test} :: ${r.check}`) });
process.exit(0);
