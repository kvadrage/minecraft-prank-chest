// What the engine and a real client's packets say about the drafts (server: drafts/v0.6/scene.sh start bots).
//   E2E_BOT_PORT=19141 BDS_CONTAINER=prankchest-draft-bots BOT_PROTOCOL=1.26.60 node drafts/v0.6/film/bot_check.mjs
import { execFileSync } from "node:child_process";
import { Bot, sleep, serverLog, consoleCmd } from "../../../tests/e2e/bot/lib.mjs";
import { blockHash } from "../../../tests/e2e/bot/items.mjs";

let seq = 100;
export async function direct(op, args = {}) {
    const id = ++seq, got = serverLog.waitFor((l) => l.includes(`DRAFT {"id":${id}`), 10000);
    consoleCmd(`scriptevent prankdraft:do ${JSON.stringify({ id, op, ...args })}`);
    const line = await got, r = JSON.parse(line.slice(line.indexOf("DRAFT ") + 6));
    if (r.error) throw new Error(`${op}: ${r.error}`);
    return r;
}
const show = (x) => JSON.stringify(x, (k, v) => (typeof v === "bigint" ? String(v) : v));
const results = [];
const check = (name, ok, detail) => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail === undefined ? "" : "  " + show(detail).slice(0, 600)}`); };
const LIST = Number((process.env.BOT_PROTOCOL ?? "1.26.10").split(".")[2]) >= 60; // newer protocols send the input flags as a list of names
const FACES = [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]];

class Hands extends Bot {
    sneaking = false;
    log = [];
    /** Tap a block with whatever is held, also with nothing. */
    async tap(block, face = 2, facing = "north", still = false) {
        const o = FACES[face], click = { x: 0.5 + o[0] / 2, y: 0.5, z: 0.5 + o[2] / 2 };
        const dx = block.x + click.x - this.pos.x, dy = block.y + click.y - this.pos.y, dz = block.z + click.z - this.pos.z;
        this.yaw = (-Math.atan2(dx, dz) * 180) / Math.PI;
        this.pitch = (-Math.atan2(dy, Math.hypot(dx, dz)) * 180) / Math.PI;
        if (!still) await sleep(250);
        const rid = blockHash("minecraft:chest", { "minecraft:cardinal_direction": facing });
        this.client.queue("inventory_transaction", { transaction: { legacy: { legacy_request_id: 0 }, transaction_type: "item_use", actions: [], transaction_data: {
            action_type: "click_block", trigger_type: still ? "simulation_tick" : "player_input", block_position: block, face, hotbar_slot: this.selected, held_item: this.inv[this.selected] ?? { network_id: 0 },
            player_pos: { ...this.pos }, click_pos: click, block_runtime_id: rid >>> 0, client_prediction: "success", client_cooldown_state: "off" } } });
    }
    /** Hold the sneak button (the raw flags are what BDS listens to). */
    sendAuthInput() {
        const queue = this.client.queue, down = this.sneaking, was = this.down ?? false;
        const flags = down ? { sneaking: true, sneak_down: true, sneak_current_raw: true, ...(was ? {} : { start_sneaking: true, sneak_pressed_raw: true }) }
            : was ? { stop_sneaking: true, sneak_released_raw: true } : {};
        this.client.queue = (n, p) => queue.call(this.client, n, n === "player_auth_input" ? { ...p, input_data: LIST ? Object.keys({ ...p.input_data, ...flags }) : { ...p.input_data, ...flags } } : p);
        super.sendAuthInput();
        this.client.queue = queue;
        this.down = down;
    }
}

serverLog.start();
await sleep(400);
const bot = new Hands("DraftBot");
const KEEP = /^(add_entity|remove_entity|set_entity_motion|set_entity_data|sync_entity_property|block_event|container_open|container_close|play_sound|level_sound_event|entity_event|animate|set_title|update_attributes|set_health|hurt_armor|spawn_particle_effect|motion_prediction_hints)$/;
bot.packetHooks.push((n, p) => { if (KEEP.test(n)) bot.log.push({ ms: Date.now(), n, p }); });
await bot.connect();
await sleep(1500);
await direct("mode", { mode: "Survival" });
const C = { x: 20, y: -60, z: 20 };
await direct("chest", { ...C, facing: "north", kind: "bite", items: [[0, "minecraft:diamond", 3], [1, "minecraft:bread", 5]] });
await direct("tp", { name: bot.name, x: 20.5, z: 18.2, yaw: 0, pitch: 30 });
await sleep(800);
const since = (t) => bot.log.filter((l) => l.ms >= t);
const saw = (from, what) => serverLog.lines.slice(from).filter((l) => l.includes("SAW ")).map((l) => JSON.parse(l.slice(l.indexOf("SAW ") + 4))).filter((o) => !what || o.what === what);

{ // 1. the first tap with bare hands: a bite, the chest stays shut
    const t = Date.now(), l = serverLog.lines.length, before = await direct("player", { name: bot.name });
    await bot.tap(C);
    await sleep(250);
    const mid = await direct("faces");
    await sleep(1500);
    const after = await direct("player", { name: bot.name }), pk = since(t);
    check("bare hands: the tap reaches the before-event", saw(l, "tap").length === 1, saw(l, "tap"));
    check("bare hands: the chest stays shut", !pk.some((p) => p.n === "container_open") && !saw(l, "blockContainerOpened").length, pk.filter((p) => /container|block_event/.test(p.n)).map((p) => [p.n, p.p]));
    check("the face stood there and is gone again", mid.faces.length === 1 && (await direct("faces")).faces.length === 0, mid);
    const add = pk.find((p) => p.n === "add_entity");
    console.log("INFO properties in add_entity", show(add?.p.properties), "then", show(pk.filter((p) => p.n === "set_entity_data" && String(p.p.runtime_entity_id) === String(add?.p.runtime_id)).map((p) => [p.ms - add.ms, p.p.properties])));
    check("half a heart", before.health - after.health === 1 || before.health === after.health + 1, [before.health, after.health]);
    check("pushed back by one to two blocks", before.at.z - after.at.z > 0.8 && before.at.z - after.at.z < 2.2, [before.at, after.at]);
    console.log("INFO hurt", show(saw(l, "hurt")), "moved", show([before.at, after.at]), show(pk.filter((p) => p.n === "set_entity_motion").map((p) => [p.ms - t, p.p])));
    console.log("INFO order", show(pk.map((p) => [p.ms - t, p.n, p.p.name ?? p.p.sound_id ?? p.p.event_id ?? ""])).slice(0, 2500));
}
await direct("tp", { name: bot.name, x: 20.5, z: 18.2, yaw: 0, pitch: 30 });
await sleep(700);
{ // 2. the next tap opens it, everything is there
    const t = Date.now(), l = serverLog.lines.length;
    await bot.tap(C);
    await sleep(1200);
    const pk = since(t);
    check("the next tap opens the chest", pk.some((p) => p.n === "container_open"), pk.map((p) => [p.ms - t, p.n]).slice(0, 20));
    check("nothing is missing", show((await direct("box", C)).items) === '[[0,"minecraft:diamond",3],[1,"minecraft:bread",5]]');
    console.log("INFO opened events", show(saw(l)));
    const open = pk.find((p) => p.n === "container_open");
    if (open) bot.client.queue("container_close", { window_id: open.p.window_id, window_type: open.p.window_type, server: false });
    await sleep(800);
    console.log("INFO closed events", show(saw(l).filter((o) => /Container/.test(o.what))));
}
{ // 3. sneaking
    await direct("calm", C);
    bot.sneaking = true;
    await sleep(500);
    check("the bot sneaks", (await direct("player", { name: bot.name })).sneaking);
    const t = Date.now(), l = serverLog.lines.length;
    await bot.tap(C);
    await sleep(1200);
    const pk = since(t);
    check("sneaking: no bite, the chest opens", !pk.some((p) => p.n === "add_entity") && pk.some((p) => p.n === "container_open"), [saw(l, "tap"), pk.map((p) => p.n)]);
    const open = pk.find((p) => p.n === "container_open");
    if (open) bot.client.queue("container_close", { window_id: open.p.window_id, window_type: open.p.window_type, server: false });
    bot.sneaking = false;
}
{ // 4. a button held for two seconds: one press, one bite, the chest stays shut even after the show
    await direct("calm", C);
    await direct("tp", { name: bot.name, x: 20.5, z: 18.2, yaw: 0, pitch: 30 });
    await sleep(700);
    const t = Date.now(), l = serverLog.lines.length;
    await bot.tap(C);
    for (let i = 0; i < 9; i++) { await sleep(220); await bot.tap(C, 2, "north", true); }
    await sleep(300);
    const pk = since(t), taps = saw(l, "tap");
    check("a held button: one bite, no window", saw(l, "hurt").length === 1 && !pk.some((p) => p.n === "container_open"), { taps: taps.map((x) => [x.t - taps[0].t, x.first, x.cancel]), hurts: saw(l, "hurt").length });
    await sleep(900);
    const t2 = Date.now();
    await bot.tap(C);
    await sleep(900);
    check("a new press opens it", since(t2).some((p) => p.n === "container_open"));
}
{ // 5. the shuffle chest: a picture for a window nine slots wide, everything at the bottom on a tablet
    const close = (hands, from) => { for (const p of hands.log.filter((l) => l.ms >= from && l.n === "container_open")) hands.client.queue("container_close", { window_id: p.p.window_id, window_type: p.p.window_type, server: false }); };
    close(bot, Date.now() - 3000); // the last test left it open
    const items = ["diamond", "iron_ingot", "bread", "torch", "oak_log", "coal", "apple", "stone", "stick"].map((n, i) => [i, `minecraft:${n}`, i + 1]);
    const cellsAfter = async (hands, x) => {
        const S = { x, y: -60, z: 40 };
        await direct("tp", { name: hands.name, x: x + 0.5, z: 38.2, yaw: 0, pitch: 30 });
        await sleep(900);
        await direct("chest", { ...S, facing: "north", kind: "shuffle", items });
        await sleep(300);
        const t = Date.now();
        await hands.tap(S);
        await sleep(700);
        const open = hands.log.some((l) => l.ms >= t && l.n === "container_open");
        close(hands, t);
        await sleep(300);
        hands.yaw = 180;
        hands.pitch = 0;
        for (let i = 0; i < 40; i++) { await sleep(150); if ((await direct("faces")).faces.some((f) => f.act === "chew" && Math.floor(f.at.x) === x)) break; }
        await sleep(1700);
        return { open, cells: (await direct("box", S)).items.map((x) => x[0]).join() };
    };
    const desk = await cellsAfter(bot, 40);
    check("a computer: the things are a smile", desk.open && desk.cells === "2,6,10,16,20,21,22,23,24", desk);
    bot.close();
    await sleep(800);
    const pad = new Hands("DraftPad");
    pad.login = { deviceOS: 2, skinData: { PlatformType: 1 } }; // 0 a computer, 1 a phone or tablet, 2 a console
    pad.packetHooks.push((n, p) => { if (KEEP.test(n)) pad.log.push({ ms: Date.now(), n, p }); });
    await pad.connect();
    await sleep(1500);
    const got = await cellsAfter(pad, 60);
    check("an iPad: they have fallen to the bottom", got.open && got.cells === "18,19,20,21,22,23,24,25,26", got);
    pad.close();
}
console.log(`${results.filter(Boolean).length}/${results.length}`);
bot.close();
serverLog.stop();
process.exit(results.every(Boolean) ? 0 : 1);
