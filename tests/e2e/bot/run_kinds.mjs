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
import { selectSlot, useItem, useItemOn } from "./items.mjs";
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
const BOOK = "prankchest:book";
/** Newer games tell the scripts when somebody closes a chest (1.26.66.1 does, 1.26.13.1 doesn't yet). */
const SAYS = /^1\.26\.([3-9]\d|\d{3,})\./.test(process.env.BDS_VERSION ?? "");
const things = (items) => json(items.map(([, id, n]) => `${id}*${n}`).sort());
const where = (items) => items.map(([slot]) => slot).join();

/**
 * Waits as long as this is on the server: with a busy computer its second takes longer than ours, and so does everything a chest does.
 * @returns how many times longer (1 = as it should be)
 */
async function rest(ms) {
    const t = Date.now();
    await hook("wait", { ticks: Math.ceil(ms / 50) }, 60000);
    const slow = Math.max(1, (Date.now() - t) / ms);
    await sleep(100); // what it has sent by then is here as well
    return slow;
}
/** Waits for the window that opens after a tap, and for what is in it. */
const opened = (bot, ms) => until(() => bot.windows(ms) && bot.inWindow(ms), 10000);
/** Somebody else joins and plays Survival, though the world is Creative by itself (run.sh --bots). */
async function join(name, login) {
    const bot = Object.assign(new Hands(name), { login });
    await bot.connect();
    await sleep(900);
    await hook("mode", { name, mode: "Survival" });
    return bot;
}
/** Two blocks in front of the chest, looking at it, and no window open any more. */
async function stand(bot, x, z, yaw = 0) {
    bot.closeWindows();
    await hook("tp", { name: bot.name, x, z: z - 2, yaw, pitch: 30 });
    bot.look(yaw, 30);
    await rest(400);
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
async function until(what, ms = 15000) {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(60)) {
        const r = await what();
        if (r) return r;
    }
    return undefined;
}
/** Pictures that came to the client since then, over the chest here (or over the double chest it belongs to). */
const pictures = (bot, ms, x, z) => bot.since(ms, "add_entity").filter((l) => l.p.entity_type === FACE && Math.abs(l.p.position.x - x - 0.5) < 0.6 && Math.abs(l.p.position.z - z - 0.5) < 0.6);
const written = (bot, ms, where) => bot.since(ms, "set_title").filter((l) => where.test(l.p.type)).map((l) => { try { return JSON.parse(l.p.text); } catch { return { text: l.p.text }; } });
const actionBar = (bot, ms) => written(bot, ms, /action_bar/), title = (bot, ms) => written(bot, ms, /^set_title/);
/** How often its picture has jerked: how much, how long, 1 = rotational. */
const shaken = (bot, ms) => bot.since(ms, "camera_shake").map((l) => [+l.p.intensity.toFixed(2), +l.p.duration.toFixed(2), l.p.type, l.p.action].join(" "));
/** The sounds for this client alone: name and volume. */
const ownSounds = (bot, ms, name) => bot.since(ms, "play_sound").filter((l) => (l.p.name ?? l.p.sound_name) === name).map((l) => +l.p.volume.toFixed(2));
const soundsAt = (bot, ms, x, z) => bot.sounds.filter((s) => s.kind === "play_sound" && s.at >= ms && Math.abs(s.x - x) < 1 && Math.abs(s.z - z) < 1).map((s) => s.name);

/** @type {[string, (bot: Hands, t: ReturnType<typeof scene>) => Promise<void>][]} */
const COMPUTER = [
    ["bot bite: the first tap, with bare hands", async (bot, { check }) => {
        const [x, z] = [8, 40];
        await hook("kind", { x, z, kind: "bite", items: NINE });
        await stand(bot, x, z);
        const before = await state(bot, x, z), t = Date.now(), said = bot.chat.length;
        await bot.tap(at(x, z));
        const slow = await rest(2000);
        const after = await state(bot, x, z), heard = await hook("heard", { name: bot.name, since: before.tick });
        check("the game asks the scripts once, and the chest stays shut", bot.windows(t) === 0 && json(heard.taps.map((e) => e.slice(1))) === "[[true,true]]", { windows: bot.windows(t), taps: heard.taps });
        const [picture] = pictures(bot, t, x, z), gone = bot.since(t, "remove_entity").find((l) => String(l.p.entity_id_self) === String(picture?.p.unique_id)), p = picture?.p.position;
        check("a picture right over the chest, gone after a second", pictures(bot, t, x, z).length === 1 && p && Math.abs(p.x - x - 0.5) + Math.abs(p.y - Y) + Math.abs(p.z - z - 0.5) < 0.05 && gone && gone.ms - picture.ms > 700 && gone.ms - picture.ms < 1700 * slow,
            { pictures: pictures(bot, t, x, z).map((l) => [l.ms - t, l.p.position]), gone: gone && gone.ms - picture.ms, slow });
        const told = bot.since(t, "set_entity_data").filter((l) => String(l.p.runtime_entity_id) === String(picture?.p.runtime_id)).map((l) => [l.ms - picture.ms, l.p.properties?.ints.map((i) => i.value).join()]);
        check("what to draw comes along with it: biting, to the north, narrow", told.length === 1 && told[0][0] < 60 && told[0][1] === "4,2,0", told); // act, facing, wide (entities/face.json)
        const shown = bot.since(t, "entity_event").filter((l) => bot.mine(l.p) && l.p.event_id === "hurt_animation").length;
        const hearts = bot.since(t).flatMap((l) => (l.n === "set_health" ? [l.p.health] : l.n === "update_attributes" && bot.mine(l.p) ? l.p.attributes.filter((a) => a.name === "minecraft:health").map((a) => a.current) : []));
        check("a jolt is to be seen, and no heart is missing", shown === 1 && heard.hurts.length === 1 && (!hearts.length || hearts.at(-1) === before.health) && after.health === before.health, { shown, hurts: heard.hurts, hearts, health: after.health });
        const back = before.at.z - after.at.z;
        check("pushed back by one to two blocks", back > 1 && back < 2.3, { back, at: after.at }); // bots don't fall; where the push ends: habits_tests.js
        check("«Chomp!» in the middle of the screen", title(bot, t).length === 1 && hasKey(title(bot, t)[0], "prankchest.bite.chomp") && !actionBar(bot, t).length, { title: title(bot, t), bar: actionBar(bot, t) });
        const stays = bot.since(t, "set_title").filter((l) => /^set_title|^set_durations/.test(l.p.type)).map((l) => [l.p.fade_in_time, l.p.stay_time, l.p.fade_out_time].join(" "));
        check("…there at once, for a second", stays.includes("0 12 6"), stays);
        const word = bot.since(t, "set_title").find((l) => /^set_title/.test(l.p.type)), back2 = bot.since(t, "set_title").filter((l) => l.p.type === "reset").map((l) => l.ms - word?.ms);
        check("…and once it is gone, the game has its own times for titles back", back2.length === 1 && back2[0] > 900, back2);
        check("the picture jerks once, a quarter of a second long", shaken(bot, t).join() === "0.7 0.25 1 add", shaken(bot, t));
        check("one line in the chat, and none about the command behind it", bot.chatWith(said, "prankchest.hint.bite").length === 1 && bot.chat.length === said + 1, bot.chat.slice(said).map((c) => c.message));
        const sparks = bot.since(t, "spawn_particle_effect").map((l) => l.p.particle_name), sounds = soundsAt(bot, t, x + 0.5, z + 0.5);
        check("sparks and a clack", sparks.length === 3 && sparks.every((s) => s === "minecraft:evocation_fang_particle") && json(sounds) === '["mob.evocation_fangs.attack","random.chestclosed","random.eat","random.eat"]', { sparks, sounds });

        await stand(bot, x, z);
        const t2 = Date.now();
        await bot.tap(at(x, z));
        await opened(bot, t2);
        const inside = bot.inWindow(t2)?.flatMap((it, i) => (it ? [[i, bot.nameOf(it), it.count]] : []));
        check("the next tap opens it, everything is there", bot.windows(t2) === 1 && json(inside) === json(NINE), { windows: bot.windows(t2), inside });
        await rest(1100); // a second after the tap it remembers where they looked
        bot.closeWindows();
        await hold(bot, "minecraft:bone");
        const t3 = Date.now(), { licks } = (await state(bot, x, z)).stats;
        await bot.tap(at(x, z));
        await rest(600);
        check("closed, and with a bone from the same spot, the head still as it was: it licks", (await state(bot, x, z)).stats.licks === licks + 1 && !bot.windows(t3), { windows: bot.windows(t3) });
        await hold(bot);
    }],
    ["bot bite: a friend stands by", async (bot, { check }) => {
        const [x, z] = [8, 44], friend = await join("BotFriend", TABLET_LOGIN);
        await hook("forget", { name: bot.name });
        await hook("kind", { x, z, kind: "bite" });
        await stand(bot, x, z);
        await hook("tp", { name: friend.name, x: x + 6, z: z + 5, yaw: 0 }); // they look the other way
        await rest(400);
        const t = Date.now(), said = friend.chat.length;
        await bot.tap(at(x, z));
        await rest(1600);
        const reads = [bot, friend].map((b) => [title(b, t), actionBar(b, t)].map((l) => l.filter((m) => hasKey(m, "prankchest.bite.chomp")).length));
        const hurt = friend.since(t, "entity_event").filter((l) => friend.mine(l.p) && l.p.event_id === "hurt_animation").length;
        check("both read «Chomp!», once each: the bitten one in the middle of the screen, the friend over the hotbar", json(reads) === "[[1,0],[0,1]]", reads);
        check("…and nothing else happens to the friend: no jolt, no jerk, no line in the chat", !hurt && !shaken(friend, t).length && friend.chat.length === said, { hurt, shaken: shaken(friend, t), chat: friend.chat.slice(said).map((c) => c.message) });
        check("the friend heard it snap", soundsAt(friend, t, x + 0.5, z + 0.5).includes("mob.evocation_fangs.attack"), soundsAt(friend, t, x + 0.5, z + 0.5));
        friend.close();
        await rest(400);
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
        await opened(bot, t);
        await rest(300);
        check("sneaking, with empty hands: it opens, no picture", was.sneaking && bot.windows(t) === 1 && !pictures(bot, t, x, z).length && (await state(bot, x, z)).stats.bites === was.stats.bites, { sneaking: was.sneaking, windows: bot.windows(t) });
        bot.closeWindows();
        await rest(600);
        t = Date.now();
        await bot.tap(at(x, z));
        bot.sneaking = false;
        await bot.tap(at(x, z)); // a quarter of a second later
        await opened(bot, t);
        await rest(600);
        const quick = await hook("heard", { name: bot.name, since: was.tick }), last = quick.taps.slice(-2);
        check("…and a second click before the window is there, standing already: no bite over the chest they have just opened",
            json(quick.sneaks.slice(-2)) === "[true,false]" && last[1][1] && last[1][0] - last[0][0] < 10 && !last[1][2] && bot.windows(t) > 0 && !pictures(bot, t, x, z).length && (await state(bot, x, z)).stats.bites === was.stats.bites, { taps: last, sneaks: quick.sneaks, windows: bot.windows(t) });
        bot.closeWindows();
        bot.sneaking = true;
        await until(async () => (await state(bot, x, z)).sneaking);
        await hold(bot, "minecraft:cobblestone", 20);
        t = Date.now();
        await bot.tap(at(x, z));
        await rest(600);
        check("sneaking, with a block in the hand: the block stands in front of the chest, as always", (await front()).type === "minecraft:cobblestone" && !bot.windows(t) && !pictures(bot, t, x, z).length, await front());
        bot.sneaking = false;
        await hook("clear", { at: [[x, z - 1]] });
        await until(async () => !(await state(bot, x, z)).sneaking);
        await stand(bot, x, z);
        was = await state(bot, x, z);
        t = Date.now();
        await bot.tap(at(x, z));
        await rest(1800);
        check("standing, with a block in the hand: a bite, and the block stays in the hand", (await state(bot, x, z)).stats.bites === was.stats.bites + 1 && (await front()).type === "minecraft:air" && bot.inv[0]?.count === 19 && !bot.windows(t), { front: (await front()).type, left: bot.inv[0]?.count });
        await hold(bot);

        await hook("forget", { name: bot.name });
        await stand(bot, x, z);
        was = await state(bot, x, z);
        t = Date.now();
        await bot.tap(at(x, z));
        const aside = [5, 6]; // for two of the ten the crosshair is on the floor before the chest
        for (let i = 1; i < 10; i++) {
            await sleep(220);
            await (aside.includes(i) ? bot.tap({ x, y: Y - 1, z: z - 1 }, { face: "up", id: "minecraft:stone", down: true }) : bot.tap(at(x, z), { down: true }));
        }
        await rest(300);
        const heard = await hook("heard", { name: bot.name, since: was.tick }), now = await state(bot, x, z);
        check("the button stays down for two seconds, over the chest, the floor and the chest again: one bite, and it stays shut",
            now.stats.bites === was.stats.bites + 1 && !bot.windows(t) && heard.taps.length === 10 && heard.taps.every(([, first, shut], i) => first === (i === 0) && shut === !aside.includes(i)), heard.taps);
        await rest(600);
        t = Date.now();
        await bot.tap(at(x, z));
        await opened(bot, t);
        check("a new press opens it", bot.windows(t) === 1);
        bot.closeWindows();

        // a device that never says when a press is a new one
        await hook("forget", { name: bot.name });
        await stand(bot, x, z);
        await rest(700);
        was = await state(bot, x, z);
        t = Date.now();
        for (let i = 0; i < 60 && !bot.windows(t); i++) { await bot.tap(at(x, z), { down: true }); await sleep(200); }
        const then = await state(bot, x, z), took = then.tick - was.tick; // the server's ticks: with a busy computer they are longer than ours
        check("quick taps, none of them called a new one: one bite, and after three seconds it opens", then.stats.bites === was.stats.bites + 1 && bot.windows(t) === 1 && took >= 55 && took < 95, { bites: then.stats.bites - was.stats.bites, took });
        bot.closeWindows();
    }],
    ["bot bite: sneaking, with one thing after the other in the hand", async (bot, { check }) => {
        // whatever the scripts don't take for an opening (habits.js, OPENS_SNEAKING) must not open anything, and the other way round;
        // only a shovel counts as one everywhere and really opens a chest in the oldest game alone
        const opens = ["iron_axe", "golden_axe", "iron_hoe", "shears", "honeycomb"], shut = ["iron_pickaxe", "iron_sword", "bone", "bread", "honey_bottle"];
        const [x, z] = [14, 40], is = {}, should = { iron_shovel: [/^1\.21\./.test(process.env.BDS_VERSION ?? "") ? 1 : 0, true] };
        for (const id of opens) should[id] = [1, true];
        for (const id of shut) should[id] = [0, false];
        await hook("kind", { x, z, kind: "bite" });
        await hook("forget", { name: bot.name }); // the chest before this one owes them nothing
        await stand(bot, x, z);
        const { bites } = (await state(bot, x, z)).stats;
        for (const id of Object.keys(should)) {
            await hold(bot, `minecraft:${id}`);
            bot.sneaking = true;
            await until(async () => (await state(bot, x, z)).sneaking);
            const t = Date.now();
            await bot.tap(at(x, z));
            if (should[id][0]) await opened(bot, t);
            else await rest(500);
            is[id] = [bot.windows(t), (await state(bot, x, z)).open];
            bot.closeWindows(); // the scripts hear of it with the next tap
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
        await rest(300);
        const { faces } = await hook("faces");
        await rest(1500);
        const p = pictures(bot, t, x, z)[0]?.p.position;
        check("a double chest: one wide picture in the middle of both blocks", json(faces.filter((f) => Math.abs(f.x - x - 1) < 2).map((f) => [f.x, f.z, f.act, f.wide])) === json([[x + 1, z + 0.5, "bite", true]]) && p && Math.abs(p.x - x - 1) < 0.05 && !bot.windows(t), { faces, p });

        await stand(bot, x, z);
        t = Date.now();
        await bot.tap(at(x + 1, z));
        await opened(bot, t);
        check("then it opens, through the other half as well", bot.windows(t) === 1 && !pictures(bot, t, x, z).length);
        bot.closeWindows();
        await rest(600);
        t = Date.now();
        await bot.tap(at(x + 1, z));
        await rest(1500);
        check("the other half bites, too: one lid, one mouth", !bot.windows(t) && pictures(bot, t, x, z).length === 1 && title(bot, t).length === 1, { windows: bot.windows(t), pictures: pictures(bot, t, x, z).length });

        await hook("kind", { x, z, kind: "bite" });
        await hold(bot, "minecraft:bone", 3);
        await stand(bot, x, z);
        const was = await state(bot, x, z);
        t = Date.now();
        await bot.tap(at(x, z));
        await rest(2300);
        const now = await state(bot, x, z), hearts = bot.since(t, "spawn_particle_effect").filter((l) => l.p.particle_name === "minecraft:heart_particle").length;
        check("a bone: it licks, three hearts rise, all three bones are still there, no window", now.stats.licks === was.stats.licks + 1 && now.stats.bites === was.stats.bites && hearts === 3 && bot.inv[0]?.count === 3 && !bot.windows(t) && now.at.z === was.at.z, { hearts, bones: bot.inv[0]?.count, windows: bot.windows(t) });
        t = Date.now();
        await bot.tap(at(x, z));
        await opened(bot, t);
        check("the next tap with the bone opens it", bot.windows(t) === 1);
        bot.closeWindows();
        await hold(bot);

        await hook("run", { run: "difficulty easy" }); // a peaceful world heals
        await hook("run", { run: "gamerule naturalregeneration false" });
        for (const [what, how] of [["three hearts", { hearts: 3 }], ["golden hearts", { hearts: 10, golden: true }], ["in Creative", { hearts: 10 }]]) {
            await hook("forget", { name: bot.name });
            await stand(bot, x, z);
            await hook("hearts", { name: bot.name, ...how });
            if (what === "in Creative") { await hook("mode", { name: bot.name, mode: "Creative" }); await rest(300); }
            const b = await state(bot, x, z);
            t = Date.now();
            await bot.tap(at(x, z));
            await rest(1500);
            const a = await state(bot, x, z), { hurts } = await hook("heard", { name: bot.name, since: b.tick });
            check(`${what}: «Chomp!», a push and a jerk, no jolt, and the sound of it for them alone`, a.stats.bites === b.stats.bites + 1 && !hurts.length && a.health >= b.health && b.at.z - a.at.z > 1 && title(bot, t).length === 1 && shaken(bot, t).length === 1
                && ownSounds(bot, t, "game.player.hurt").join() === "0.6", { hurts, health: [b.health, a.health], back: b.at.z - a.at.z, title: title(bot, t), shaken: shaken(bot, t), sounds: bot.since(t, "play_sound").map((l) => [l.p.name ?? l.p.sound_name, l.p.volume]) });
        }
        await hook("mode", { name: bot.name, mode: "Survival" });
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
        const out = await until(() => pictures(bot, t, x, z)[0]);
        const slow = await rest(250), act = (await state(bot, x, z)).act;
        const creak = soundsAt(bot, t, x + 0.5, z + 0.5);
        t = Date.now();
        bot.look(0, 30);
        const gone = await until(() => bot.since(t, "remove_entity").find((l) => String(l.p.entity_id_self) === String(out?.p.unique_id)), 8000);
        check("it looks out behind their back with a creak, and is gone half a second after they turn round", !!out && act === "peek" && json(creak) === '["random.chestopen"]' && gone && gone.ms - t < 900 * slow, { out: !!out, act, creak, gone: gone && gone.ms - t, slow });
    }],
    ["bot shuffle: a smile on a computer", async (bot, { check }) => {
        const [x, z] = [10, 56];
        await hook("forget", { name: bot.name });
        await shuffled(bot, x, z, check, SMILE);
    }],
    ["bot shuffle: sneaking, and Shift comes up before the button does", async (bot, { check }) => {
        const [x, z] = [17, 56];
        for (const [how, down] of [["the button is still down", true], ["they click a second time", false]]) {
            await hook("forget", { name: bot.name });
            await hook("kind", { x, z, kind: "shuffle", items: NINE });
            await stand(bot, x, z);
            bot.sneaking = true;
            await until(async () => (await state(bot, x, z)).sneaking);
            const t = Date.now(), was = await state(bot, x, z);
            await bot.tap(at(x, z));
            bot.sneaking = false;
            await sleep(down ? 150 : 0); // a click takes a quarter of a second
            await bot.tap(at(x, z), { down });
            await opened(bot, t);
            await rest(1100);
            const { taps, sneaks } = await hook("heard", { name: bot.name, since: was.tick });
            await hook("lay", { x, z, slot: 9, item: "minecraft:cake" });
            await rest(300);
            bot.closeWindows();
            bot.look(180);
            await until(async () => !(await state(bot, x, z)).open);
            await rest(2500);
            const { items } = await hook("items", { x, z });
            check(`${how}: the scripts hear of it twice within half a second, sneaking and standing`, json(sneaks) === "[true,false]" && taps[1][1] === !down && taps[1][0] - taps[0][0] < 10 && bot.windows(t) > 0, { taps, sneaks, windows: bot.windows(t) });
            // where the things lie, not the counter: other bots have their chests shuffle meanwhile
            check(`${how}: it was opened sneaking, so nothing moves behind their back`, where(items) === "0,1,2,3,4,5,6,7,8,9", where(items));
        }
    }],
    ["bot shuffle: whoever goes away with the window open has closed it (on a console)", async (bot, { check }) => {
        const [x, z] = [24, 56], gone = await join("BotGone", CONSOLE);
        bot.look(180);
        for (const [how, go] of [["is taken far away", () => hook("tp", { name: gone.name, x: 2, z: 34, yaw: 180 })], ["leaves the game", async () => { const left = serverLog.waitFor((l) => l.includes("Player disconnected: BotGone"), 30000); gone.close(); await left; }]]) {
            await hook("kind", { x, z, kind: "shuffle", items: NINE });
            await stand(gone, x, z);
            const t = Date.now();
            await gone.tap(at(x, z));
            await opened(gone, t);
            await rest(1100); // a second after the tap it remembers where they looked
            await hook("lay", { x, z, slot: 20, item: "minecraft:cake" });
            await rest(2000);
            const still = await hook("items", { x, z }), { open } = await state(bot, x, z), { device } = await state(gone, x, z);
            await go();
            const now = await until(async () => { const i = (await hook("items", { x, z })).items; return where(i) !== where(still.items) && i; });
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
    await opened(bot, t);
    await rest(1100);
    await hook("lay", { x, z, slot: 9, item: "minecraft:cake" });
    await rest(2200);
    const open = await hook("items", { x, z }), { device } = await state(bot, x, z);
    check("the window is open, they look at it: nothing moves", bot.windows(t) === 1 && where(open.items) === "0,1,2,3,4,5,6,7,8,9", { windows: bot.windows(t), items: where(open.items) });
    bot.closeWindows();
    await rest(200);
    const t2 = Date.now();
    bot.look(180);
    const now = await until(async () => { const i = (await hook("items", { x, z })).items; return where(i) !== where(open.items) && i; });
    await rest(1600);
    check(`closed, turned away: the same things, in the slots ${cells}`, now && things(now) === things(open.items) && where(now) === cells, { device, slots: now && where(now) });
    check("it rattles behind their back", pictures(bot, t2, x, z).length === 1 && soundsAt(bot, t2, x + 0.5, z + 0.5).length >= 6, { pictures: pictures(bot, t2, x, z).length, sounds: soundsAt(bot, t2, x + 0.5, z + 0.5) });
    await stand(bot, x, z);
    const t3 = Date.now();
    await bot.tap(at(x, z));
    await opened(bot, t3);
    await rest(1100);
    const inside = bot.inWindow(t3)?.flatMap((it, i) => (it ? [[i, bot.nameOf(it), it.count]] : []));
    check("the window shows it like that", now && json(inside) === json(now), { inside });
    bot.closeWindows();
    bot.look(180);
    await until(() => bot.chatWith(said, "prankchest.hint.shuffle").length, 8000);
    check("they have seen it: one line in the chat", bot.chatWith(said, "prankchest.hint.shuffle").length === 1, bot.chat.slice(said).map((c) => c.message));
}

/** @type {typeof COMPUTER} */
const TABLET = [
    ["bot shuffle: every second slot on a tablet", async (bot, { check }) => shuffled(bot, 60, 40, check, "0,2,4,6,8,10,12,14,16,18")],
    ["bot shuffle: quick hands: something out, closed and turned away, all within a second", async (bot, { check, info }) => {
        const z = 40;
        for (const [how, x, own] of [["alone", 86, 0], ["the second half of a double chest", 90, 27]]) {
            await hook("kind", { x, z, ...(own ? { kind: "normal", second: "shuffle" } : { kind: "shuffle" }), items: NINE.slice(0, 6).map(([slot, id]) => [slot + own, id, 1]) });
            await stand(bot, x, z);
            const hand = bot.clicker(), was = await state(bot, x, z), t = Date.now();
            await bot.tap(at(x, z)); // whichever half they tap
            await until(() => hand.slots.some(Boolean), 3000);
            const took = await hand.out();
            bot.closeWindows();
            bot.look(180);
            const { tick } = await hook("wait", { ticks: 2 }), { taps } = await hook("heard", { name: bot.name, since: was.tick });
            const left = await hook("items", { x, z }), quick = tick - was.tick - (taps[0]?.[0] ?? 0);
            info(`${how}: turned away ${quick} ticks after the tap`);
            const shuffled = [0, 2, 4, 6, 8].map((slot) => slot + own).join(), burps = () => soundsAt(bot, t, x + (own ? 1.5 : 0.5), z + 0.5).filter((s) => s === "random.burp").length;
            const now = await until(async () => { const i = (await hook("items", { x, z })).items; return where(i) === shuffled && i; }, SAYS ? 15000 : 3000);
            if (SAYS) check(`${how}: it shuffles without another move, and only its own slots`, now && things(now) === things(left.items), { left: where(left.items), now: now && where(now), quick });
            bot.look(140); // an older game doesn't tell when a chest is closed: whoever is that quick has to move once more
            const later = await until(async () => { const i = (await hook("items", { x, z })).items; return where(i) === shuffled && i; });
            await rest(3000); // and then never again
            check(`${how}: one stack was taken out, the other five are all there, and it has shuffled once`, took && left.items.length === 5 && later && things(later) === things(left.items) && burps() === 1 && bot.windows(t) === 1,
                { took, left: left.items, later: later && where(later), burps: burps(), windows: bot.windows(t) });
            await hook("give", { name: bot.name, clear: true });
        }
    }],
    ["bot shuffle: closed and tapped again in the same moment", async (bot, { check }) => {
        const [x, z] = [86, 44];
        await hook("kind", { x, z, kind: "shuffle", items: NINE });
        await stand(bot, x, z);
        const t = Date.now();
        await bot.tap(at(x, z));
        await opened(bot, t);
        await rest(1100);
        bot.closeWindows();
        await bot.tap(at(x, z), { atOnce: true });
        await until(() => bot.windows(t) === 2, 8000);
        await rest(1500);
        const { open } = await state(bot, x, z);
        await hook("lay", { x, z, slot: 9, item: "minecraft:cake" });
        await rest(400);
        check("the scripts know that the second window is open", bot.windows(t) === 2 && open === true, { windows: bot.windows(t), open });
        bot.closeWindows();
        bot.look(180);
        const now = await until(async () => { const i = (await hook("items", { x, z })).items; return where(i) !== "0,1,2,3,4,5,6,7,8,9" && i; });
        check("closed for good, and turned away: it shuffles", now && where(now) === "0,2,4,6,8,10,12,14,16,18", now && where(now));
    }],
    ["bot shuffle: two at one double chest, each at another half", async (bot, { check }) => {
        const [x, z] = [90, 44], two = await join("BotEast", TABLET_LOGIN);
        await hook("kind", { x, z, kind: "normal", second: "shuffle", items: NINE.slice(0, 6).map(([slot, id]) => [slot + 27, id, 1]) });
        const open = async (b, dx) => {
            await stand(b, x + dx, z);
            const t = Date.now();
            await b.tap(at(x + dx, z));
            await opened(b, t);
            await rest(1100); // a second after the tap it remembers where they looked
        };
        const close = (b) => { b.closeWindows(); b.look(180); };
        const seen = async () => ({ open: (await state(bot, x + 1, z)).open, slots: where((await hook("items", { x, z })).items) });
        const hand = bot.clicker();
        await open(bot, 0);
        await open(two, 1);
        const took = await hand.out();
        const { slots } = await seen(), log = [];
        close(bot);
        await rest(2600);
        log.push(["only the second one", await seen()]);
        await open(bot, 0);
        close(two);
        await rest(2600);
        log.push(["only the first one, again", await seen()]);
        check("as long as one of them has it open, nothing moves", took && slots.split(",").length === 5 && log.every(([, s]) => s.open && s.slots === slots), { took, slots, log });
        close(bot);
        const now = await until(async () => { const s = await seen(); return !s.open && s.slots !== slots && s; });
        check("both have closed it: it shuffles", now && now.slots === "27,29,31,33,35", now);
        await hook("give", { name: bot.name, clear: true });
        two.close();
        await rest(400);
    }],
    ["bot book: whoever builds takes each of the three out of the book and puts it down", async (bot, { check }) => {
        const z = 58, got = {};
        await hook("mode", { name: bot.name, mode: "Creative" });
        await hold(bot, BOOK);
        for (const [i, [kind, title]] of [["bite", "P-Chomper"], ["shuffle", "P-Shuffler"], ["worse", "P-Chest"]].entries()) {
            const x = 62 + 6 * i;
            await stand(bot, x, z);
            await selectSlot(bot, bot.findSlot(BOOK));
            await useItem(bot);
            const main = await bot.nextForm();
            bot.press(main, title);
            const page = await bot.nextForm(), first = hasKey(page?.buttons?.[0]?.text, `prankchest.book.take.${kind}`);
            const t = Date.now();
            if (first) bot.answer(page, 0);
            const slot = await until(() => bot.nameOf(bot.inv[bot.selected]) === ITEM[kind] && bot.selected, 3000); // what a player sees in the hand
            const said = actionBar(bot, t);
            await useItemOn(bot, { x, y: Y - 1, z }, 1);
            const w = await until(async () => { const r = await hook("what", { x, z }); return r.kind === kind && r; }, 3000);
            got[kind] = { find: hasKey(main?.body, "prankchest.book.pick"), first, slot, said: said.some((m) => hasKey(m, title)), placed: w?.type === CHEST, quiet: await bot.noForm(600) };
        }
        check("three taps from the book to the chest on the floor, and the book doesn't open again", Object.values(got).every((g) => g.find && g.first && g.slot > 0 && g.said && g.placed && g.quiet), got);
        check("each of them got a place of its own beside the book", new Set(Object.values(got).map((g) => g.slot)).size === 3 && bot.findSlot(BOOK) === 0, bot.inv.slice(0, 9).map((it) => bot.nameOf(it)));
        // whoever builds has all nine places full
        const x = 86, names = () => bot.inv.map((it) => bot.nameOf(it));
        await stand(bot, x, z);
        await hold(bot, BOOK);
        for (let slot = 1; slot < 9; slot++) await hook("give", { name: bot.name, item: "minecraft:stone", n: slot, slot });
        await until(() => names().slice(1, 9).every((n) => n === "minecraft:stone"), 3000);
        await useItem(bot);
        bot.press(await bot.nextForm(), "P-Chomper");
        bot.answer(await bot.nextForm(), 0);
        const full = await until(() => bot.selected === 0 && names()[0] === ITEM.bite && names().indexOf(BOOK) > 8, 3000), seen = names();
        await useItemOn(bot, { x, y: Y - 1, z }, 1);
        const stands = await until(async () => (await hook("what", { x, z })).kind === "bite", 3000);
        check("a full hotbar: the chest is in the hand and goes down on the floor, the book lies further down", !!full && stands && seen.filter((n) => n === "minecraft:stone").length === 8 && (await bot.noForm(600)), { selected: bot.selected, seen, stands });
        await hook("mode", { name: bot.name, mode: "Survival" });
        await hold(bot);
    }],
    ["bot book: somebody new in a world that is Creative by itself", async (_, { check, info }) => {
        // whoever comes for the first time has no mode of their own, like the owner of a new Creative world
        const guest = new Hands(`BotNew${Date.now() % 1e5}`), got = {}; // another one each time: a mode once given stays with a player
        let world;
        guest.login = TABLET_LOGIN;
        guest.packetHooks.push((n, p) => { if (n === "start_game") world = [p.player_gamemode, p.world_gamemode]; });
        await guest.connect();
        await rest(900);
        await hook("tp", { name: guest.name, x: 80, z: 58 });
        await hold(guest, BOOK);
        info("the mode of the player, of the world, as the server tells it", world);
        for (const mode of ["creative", "survival"]) {
            if (mode === "survival") await hook("mode", { name: guest.name, mode: "Survival" });
            await rest(500);
            await useItem(guest);
            const main = await guest.nextForm();
            guest.press(main, "P-Chomper");
            const page = await guest.nextForm();
            guest.answer(page, "close");
            got[mode] = ["pick", "craft"].filter((k) => hasKey(main?.body, `prankchest.book.${k}`)).join() + (hasKey(page?.buttons?.[0]?.text, "prankchest.book.take.bite") ? ", take" : "");
            await rest(400);
        }
        check("they can take the chests out of the book, and not in Survival", json(got) === '{"creative":"pick, take","survival":"craft"}', got);
        guest.close();
        await rest(400);
    }],
    ["bot shuffle: somebody clicks while everything moves", async (bot, { check }) => {
        const [x, z] = [66, 40], items = ["diamond", "iron_ingot", "bread", "torch", "oak_log", "coal", "apple", "stone", "stick", "emerald", "gold_ingot", "string"].map((n, i) => [i, `minecraft:${n}`, 10 + i]);
        await hook("kind", { x, z, kind: "shuffle", items });
        await stand(bot, x, z);
        const before = (await hook("total", { name: bot.name, x, z })).n, hand = bot.clicker(), t = Date.now();
        await bot.tap(at(x, z));
        await opened(bot, t);
        await hook("storm", { x, z, ticks: 200 });
        const n = { took: 0, put: 0 };
        let moves = true;
        hook("wait", { ticks: 210 }, 60000).catch(() => {}).finally(() => { moves = false; });
        for (; moves; await sleep(10)) { const what = await hand.anywhere(); if (what) n[what]++; }
        await rest(400);
        bot.closeWindows();
        await rest(600);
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
            await opened(bot, t);
            await rest(1100); // a second after the tap it remembers where they looked
            const all = bot.inWindow(t) ?? [], bags = bot.since(t, "inventory_content").filter((l) => l.p.container?.dynamic_container_id != null).map((l) => l.p.input.filter((i) => i.network_id).map((i) => `${bot.nameOf(i)}*${i.count}`).join("+")).filter(Boolean).sort();
            bot.closeWindows();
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
            await rest(400);
            const { act } = await state(bot, x, z), t = Date.now();
            await bot.tap(at(x, z), { face });
            await opened(bot, t);
            got[face] = [act, bot.windows(t), (await state(bot, x, z)).act];
            bot.closeWindows();
            await rest(200);
        }
        check("from every side, and the picture goes", Object.values(got).every(([before, windows, after]) => before === "peek" && windows === 1 && !after), got);
    }],
    ["bot: the new chests from the hand of a real client", async (bot, { check }) => {
        const z = 48, wrong = [], held = [];
        await hook("kind", { x: 73, z, kind: "normal" });
        for (const [kind, x, saved] of [["bite", 62, '{"v":1,"k":"bite"}'], ["shuffle", 68, '{"v":1,"k":"shuffle"}'], ["shuffle", 74, '{"v":1,"k":"shuffle","h":1}']]) {
            await hold(bot, ITEM[kind], 2);
            for (const left of [1, 0]) { // the last one is gone from the hand when the game tells the scripts
                const here = left ? x : x + 18, there = left ? z : z + 4;
                if (/"h"/.test(saved) && !left) await hook("kind", { x: here - 1, z: there, kind: "normal" });
                await stand(bot, here, there);
                const { bites } = (await state(bot, here, there)).stats, t = Date.now(), used = await useItemOn(bot, { x: here, y: Y - 1, z: there }, 1);
                if (kind === "bite") { // the button is still down, and over the new chest by now
                    for (let n = 0; n < 3; n++) { await sleep(150); await bot.tap(at(here, there), { down: true }); }
                    await rest(300);
                    held.push([(await state(bot, here, there)).stats.bites - bites, bot.windows(t) > 0]);
                    bot.closeWindows();
                }
                await until(async () => (await hook("what", { x: here, z: there })).kind === kind, 2500);
                const w = await hook("what", { x: here, z: there });
                if (!used || w.type !== CHEST || w.kind !== kind || w.saved !== saved || (bot.inv[0]?.count ?? 0) !== left) wrong.push({ kind, x: here, z: there, should: saved, left, used, w, inHand: bot.inv[0]?.count });
            }
        }
        check("each of them, also the last one in the hand, also as the second half of a double chest", !wrong.length, wrong);
        check("whoever places a P-Chomper and keeps the button down isn't bitten for that: it opens", json(held) === "[[0,true],[0,true]]", held);
        await hold(bot);
        for (const [id, name] of [[ITEM.bite, "P-Chomper"], [ITEM.shuffle, "P-Shuffler"]]) {
            const from = serverLog.lines.length, c = bot.chat.length;
            consoleCmd(`give ${bot.name} ${id} 1`);
            const gave = await until(() => serverLog.lines.slice(from).find((l) => /Gave .* \* 1 to /.test(l)), 8000);
            await rest(300);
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
            bot.sneaking = false; // the next scene begins as if nothing had been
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
