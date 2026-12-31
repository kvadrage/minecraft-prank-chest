// A bot with hands: taps blocks with or without something in the hand, keeps the button down, sneaks, turns its head, clicks in
// chest windows. And it writes down what the server tells it, to look at afterwards.
import { Bot, sleep } from "./lib.mjs";
import { blockHash } from "./items.mjs";

const [, MINOR, PATCH] = (process.env.BOT_PROTOCOL ?? "1.26.10").split(".").map(Number);
/** Newer protocols send the input flags as a list of names, and name the action of a click in a window twice. */
const SINCE_60 = MINOR > 26 || (MINOR === 26 && PATCH >= 60);
const FACES = [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]]; // 0 down 1 up 2 -z 3 +z 4 -x 5 +x
export const FACE = { down: 0, up: 1, north: 2, south: 3, west: 4, east: 5 };
const KEEP = /^(add_entity|remove_entity|set_entity_motion|set_entity_data|sync_entity_property|container_open|container_close|inventory_content|item_stack_response|play_sound|entity_event|set_title|camera_shake|update_attributes|set_health|spawn_particle_effect)$/;

export class Hands extends Bot {
    sneaking = false;
    /** @type {{ ms: number, n: string, p: any }[]} */
    log = [];
    /** The number of the last request to move an item. */
    request = -1;
    /** The windows that are open now, by their number: with one open the server opens no other. */
    open = new Map();
    constructor(name) {
        super(name);
        this.packetHooks.push((n, p) => {
            if (KEEP.test(n)) this.log.push({ ms: Date.now(), n, p });
            if (n === "container_open") this.open.set(String(p.window_id), p);
            if (n === "container_close") this.open.delete(String(p.window_id));
        });
    }
    since(ms, n) { return this.log.filter((l) => l.ms >= ms && (!n || l.n === n)); }
    /** Is this packet about the bot itself? */
    mine(p) { return String(p.runtime_entity_id) === String(this.runtimeId); }
    /** Windows opened since then. */
    windows(ms) { return this.since(ms, "container_open").length; }
    look(yaw, pitch = 0) { this.yaw = yaw; this.pitch = pitch; }

    /**
     * Tap a block with whatever is held, also with nothing. `down`: the button is still down from the last tap. `atOnce`: they
     * look there already, so the tap goes out together with whatever was sent just before.
     * `states`: of the clicked block, a chest if `id` isn't given; the server refuses a click on another block than there is.
     */
    async tap(block, { face = "north", facing = "north", down = false, atOnce = down, id = "minecraft:chest", states } = {}) {
        const o = FACES[FACE[face]], click = { x: 0.5 + o[0] / 2, y: 0.5 + o[1] / 2, z: 0.5 + o[2] / 2 };
        const dx = block.x + click.x - this.pos.x, dy = block.y + click.y - this.pos.y, dz = block.z + click.z - this.pos.z;
        this.look((-Math.atan2(dx, dz) * 180) / Math.PI, (-Math.atan2(dy, Math.hypot(dx, dz)) * 180) / Math.PI);
        if (!atOnce) await sleep(250);
        const rid = blockHash(id, states ?? (id === "minecraft:chest" ? { "minecraft:cardinal_direction": facing } : {}));
        this.client.queue("inventory_transaction", { transaction: { legacy: { legacy_request_id: 0 }, transaction_type: "item_use", actions: [], transaction_data: {
            action_type: "click_block", trigger_type: down ? "simulation_tick" : "player_input", block_position: { x: block.x, y: block.y, z: block.z }, face: FACE[face], hotbar_slot: this.selected,
            held_item: this.inv[this.selected] ?? { network_id: 0 }, player_pos: { ...this.pos }, click_pos: click, block_runtime_id: rid >>> 0, client_prediction: "success", client_cooldown_state: "off" } } });
    }

    /** The sneak button goes with every tick (the raw flags are what the server listens to). */
    sendAuthInput() {
        const queue = this.client.queue, down = this.sneaking, was = this.down ?? false;
        const flags = down ? { sneaking: true, sneak_down: true, sneak_current_raw: true, ...(was ? {} : { start_sneaking: true, sneak_pressed_raw: true }) }
            : was ? { stop_sneaking: true, sneak_released_raw: true } : {};
        this.client.queue = (n, p) => queue.call(this.client, n, n === "player_auth_input" ? { ...p, input_data: SINCE_60 ? Object.keys({ ...p.input_data, ...flags }) : { ...p.input_data, ...flags } } : p);
        super.sendAuthInput();
        this.client.queue = queue;
        this.down = down;
    }

    closeWindows() {
        for (const p of this.open.values()) this.client.queue("container_close", { window_id: p.window_id, window_type: p.window_type, server: false });
        this.open.clear();
    }

    /** What lies in the window opened since `ms`, slot by slot, as the server sent it; null = an empty slot. */
    inWindow(ms) {
        const w = this.since(ms, "container_open").at(-1)?.p.window_id;
        return this.since(ms, "inventory_content").filter((l) => String(l.p.window_id) === String(w)).at(-1)?.p.input.map((it) => (it.network_id ? it : null));
    }

    /**
     * The hands for clicking in the next window: open the window afterwards. Whatever is left at the cursor when the window is
     * closed stays there, and the server refuses to take anything else (the game itself puts it into the inventory first).
     */
    clicker() {
        const pending = new Map(), slots = []; // what the client believes is in the window
        let cursor = null, window, counts = { ok: 0, refused: 0 };
        this.packetHooks.push((n, p) => {
            if (n === "container_open") window = String(p.window_id);
            else if (n === "inventory_content" && String(p.window_id) === window) p.input.forEach((it, i) => { slots[i] = it.network_id ? it : null; });
            else if (n === "inventory_slot" && String(p.window_id) === window) slots[p.slot] = p.item?.network_id ? p.item : null;
            else if (n === "inventory_slot" && String(p.window_id) === "ui" && p.slot === 0) cursor = p.item?.network_id ? p.item : null;
            else if (n === "item_stack_response") for (const r of p.responses) {
                counts[r.status === "ok" ? "ok" : "refused"]++;
                pending.get(r.request_id)?.(r.status === "ok" ? r : undefined);
                pending.delete(r.request_id);
            }
        });
        const spot = (type, slot, id) => ({ slot_type: { container_id: type }, slot, stack_id: id ?? 0 });
        const click = (type_id, count, source, destination) => {
            const id = (this.request -= 2), legacy = SINCE_60 ? { legacy_type_id: { take: 0, place: 1 }[type_id] } : {}; // without it the server throws the bot out
            this.client.queue("item_stack_request", { requests: [{ request_id: id, actions: [{ type_id, ...legacy, count, source, destination }], custom_names: [], cause: -1 }] });
            return Promise.race([new Promise((r) => pending.set(id, r)), sleep(5000)]); // the server answers every one, a busy one late
        };
        return {
            slots, counts,
            /** Moves one stack straight into the inventory, as Shift and a click do, or two taps on a phone. @returns {Promise<boolean>} */
            out: async () => {
                const i = slots.findIndex(Boolean), to = Array.from({ length: 36 }, (_, s) => s).findIndex((s) => !this.inv[s]), s = slots[i];
                if (!s || to < 0 || !(await click("place", s.count, spot("container", i, s.stack_id), spot("hotbar_and_inventory", to)))) return false;
                [this.inv[to], slots[i]] = [s, null];
                return true;
            },
            /** One click: takes a stack or half of it, or puts down what is in the hand, somewhere. @returns {Promise<"took" | "put" | undefined>} */
            async anywhere() {
                const some = slots.flatMap((s, i) => (!!s === !cursor ? [i] : [])), i = some[Math.floor(Math.random() * some.length)];
                if (i === undefined) return undefined;
                if (cursor) {
                    if (!(await click("place", cursor.count, spot("cursor", 0, cursor.stack_id), spot("container", i)))) return undefined;
                    cursor = null;
                    return "put";
                }
                const s = slots[i], n = Math.random() < 0.5 ? s.count : Math.ceil(s.count / 2);
                const r = await click("take", n, spot("container", i, s.stack_id), spot("cursor", 0));
                if (!r) return undefined;
                cursor = { ...s, count: n, stack_id: r.containers?.find((c) => c.slot_type.container_id === "cursor")?.slots[0]?.item_stack_id };
                return "took";
            },
        };
    }
}
