// Hands for the checks: a bot that taps with or without an item, sneaks, clicks in windows, and the director's console.
import { Bot, sleep, serverLog, consoleCmd } from "../../../tests/e2e/bot/lib.mjs";
import { blockHash } from "../../../tests/e2e/bot/items.mjs";

let seq = Math.floor(Math.random() * 1e6) * 10;
/** One command to film/director.js, returns its answer. */
export async function direct(op, args = {}) {
    const id = ++seq, got = serverLog.waitFor((l) => l.includes(`DRAFT {"id":${id}`), 10000);
    consoleCmd(`scriptevent prankdraft:do ${JSON.stringify({ id, op, ...args })}`);
    const line = await got, r = JSON.parse(line.slice(line.indexOf("DRAFT ") + 6));
    if (r.error) throw new Error(`${op}: ${r.error}`);
    return r;
}
export const show = (x) => JSON.stringify(x, (k, v) => (typeof v === "bigint" ? String(v) : v));
const results = [];
export const check = (name, ok, detail) => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail === undefined ? "" : "  " + show(detail).slice(0, 600)}`); };
export async function finish() {
    console.log(`${results.filter(Boolean).length}/${results.length}`);
    // the next bot with this name can't come in until the server has noticed that this one has left
    await serverLog.waitFor((l) => l.includes("Player disconnected"), 15000).catch(() => {});
    serverLog.stop();
    process.exit(results.every(Boolean) ? 0 : 1);
}
/** What the director's listeners have seen since line `from` of the server's log. */
export const saw = (from, what) => serverLog.lines.slice(from).filter((l) => l.includes("SAW ")).map((l) => JSON.parse(l.slice(l.indexOf("SAW ") + 4))).filter((o) => !what || o.what === what);

const [, MINOR, PATCH] = (process.env.BOT_PROTOCOL ?? "1.26.10").split(".").map(Number);
const LIST = MINOR > 26 || (MINOR === 26 && PATCH >= 60); // newer protocols send the input flags as a list of names
const FACES = [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]];
const KEEP = /^(add_entity|remove_entity|set_entity_motion|set_entity_data|sync_entity_property|block_event|container_open|container_close|inventory_content|inventory_slot|item_stack_response|play_sound|level_sound_event|entity_event|animate|set_title|update_attributes|set_health|hurt_armor|spawn_particle_effect|motion_prediction_hints)$/;

export class Hands extends Bot {
    sneaking = false;
    log = [];
    constructor(name) {
        super(name);
        this.packetHooks.push((n, p) => { if (KEEP.test(n)) this.log.push({ ms: Date.now(), n, p }); });
    }
    since(ms) { return this.log.filter((l) => l.ms >= ms); }
    /** Tap a block with whatever is held, also with nothing. */
    async tap(block, face = 2, facing = "north", still = false, rid) {
        const o = FACES[face], click = { x: 0.5 + o[0] / 2, y: 0.5 + o[1] / 2, z: 0.5 + o[2] / 2 };
        const dx = block.x + click.x - this.pos.x, dy = block.y + click.y - this.pos.y, dz = block.z + click.z - this.pos.z;
        this.yaw = (-Math.atan2(dx, dz) * 180) / Math.PI;
        this.pitch = (-Math.atan2(dy, Math.hypot(dx, dz)) * 180) / Math.PI;
        if (!still) await sleep(250);
        rid ??= blockHash("minecraft:chest", { "minecraft:cardinal_direction": facing });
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
    /** Close every window opened since `ms`. */
    closeWindows(ms) {
        const open = this.log.filter((l) => l.ms >= ms && l.n === "container_open");
        for (const { p } of open) this.client.queue("container_close", { window_id: p.window_id, window_type: p.window_type, server: false });
        return open.length;
    }
}
