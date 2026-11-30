// Condensed, self-contained version of what research/lib.mjs verified (BDS 1.26.13.1, protocol 944, bedrock-protocol 3.61.0).
import { createClient } from "bedrock-protocol";
import { createRequire } from "node:module";
const nbt = createRequire(import.meta.url)("prismarine-nbt");
const AIR = { network_id: 0 };
const INV = new Set(["hotbar_and_inventory", "hotbar", "inventory"]);

export function connectBot(name, { host = "127.0.0.1", port = 19140 } = {}) {
  const c = createClient({ host, port, username: name, offline: true, version: "1.26.10", raknetBackend: "jsp-raknet", skipPing: true, connectTimeout: 20000 });
  const bot = { c, runtimeId: 0n, items: new Map(), inv: new Array(36).fill(null), cursor: null, windows: new Map(), blocks: new Map(),
    selected: 0, pos: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, tick: 0n, teleported: false, forms: [], sounds: [], requests: new Map(), nextReq: -1, pending: [] };
  bot.nameOf = (it) => (it?.network_id ? bot.items.get(it.network_id) ?? `#${it.network_id}` : null);
  bot.findSlot = (id) => bot.inv.findIndex((it) => it && bot.nameOf(it) === id);
  bot.held = () => bot.inv[bot.selected] ?? null;
  bot.container = () => [...bot.windows.entries()].find(([, w]) => w.type === "container");
  c.on("start_game", (p) => { bot.runtimeId = p.runtime_entity_id; bot.pos = { ...p.player_position }; bot.tick = BigInt(p.current_tick?.[1] ?? 0); });
  c.on("item_registry", (p) => { for (const s of p.itemstates) bot.items.set(s.runtime_id, s.name); });   // network id → identifier
  c.on("respawn", (p) => { if (p.state === 1) bot.pos = { ...p.position }; });                         // eye position
  c.on("move_player", (p) => { if (BigInt(p.runtime_id) === BigInt(bot.runtimeId)) { bot.pos = { ...p.position }; if (p.mode === "teleport" || p.mode === "reset") bot.teleported = true; } });
  c.on("correct_player_move_prediction", (p) => { if (p.prediction_type === "player") bot.pos = { ...p.position }; });
  c.on("player_hotbar", (p) => { if (p.select_slot) bot.selected = p.selected_slot; });                 // server forces the slot
  c.on("update_block", (p) => { if (p.layer === 0) bot.blocks.set(`${p.position.x},${p.position.y},${p.position.z}`, p.block_runtime_id); });
  // inventory: full windows, single slots, and /give's "normal" transaction (it comes before the inventory_content)
  const setSlot = (win, slot, it) => {
    it = it?.network_id ? it : null;
    if (win === "inventory") bot.inv[slot] = it; else if (win === "ui") { if (slot === 0) bot.cursor = it; }
    else { const w = bot.windows.get(String(win)); if (w) w.slots[slot] = it; }
  };
  c.on("inventory_content", (p) => {
    const w = String(p.window_id), list = p.input.map((it) => (it.network_id ? it : null));
    if (w === "inventory") bot.inv = list; else if (w === "ui") bot.cursor = list[0];
    else if (!["armor", "offhand"].includes(w)) { const win = bot.windows.get(w) ?? { type: "?", pos: null, slots: [] }; win.slots = list; bot.windows.set(w, win); }
  });
  c.on("inventory_slot", (p) => setSlot(String(p.window_id), p.slot, p.item));
  c.on("inventory_transaction", (p) => { for (const a of p.transaction?.actions ?? []) if (a.source_type === "container") setSlot(String(a.inventory_id), a.slot, a.new_item); });
  // item_stack_response: the server only confirms counts + new stack ids; the client applies its own prediction
  const ref = (type, slot) => (INV.has(type) ? bot.inv[slot] : type === "cursor" ? bot.cursor : type === "container" ? bot.container()?.[1].slots[slot] ?? null : null);
  const put = (type, slot, it) => { if (INV.has(type)) bot.inv[slot] = it; else if (type === "cursor") bot.cursor = it; else if (type === "container") { const w = bot.container(); if (w) w[1].slots[slot] = it; } };
  bot.ref = ref;
  c.on("item_stack_response", (p) => {
    for (const r of p.responses) {
      const req = bot.requests.get(r.request_id); bot.requests.delete(r.request_id);
      if (r.status === "ok") for (const cont of r.containers) for (const si of cont.slots) {
        const type = cont.slot_type.container_id, base = req?.pred.find((x) => x.type === type && x.slot === si.slot)?.item ?? ref(type, si.slot);
        put(type, si.slot, si.count && base ? { ...base, count: si.count, stack_id: si.item_stack_id } : null);
      }
      req?.resolve(r);
    }
  });
  c.on("modal_form_request", (p) => bot.forms.push({ id: p.form_id, data: JSON.parse(p.data) }));
  c.on("container_open", (p) => bot.windows.set(String(p.window_id), { type: p.window_type, pos: p.coordinates, slots: [] }));
  c.on("container_close", (p) => bot.windows.delete(String(p.window_id)));
  c.on("play_sound", (p) => bot.sounds.push({ kind: "play_sound", name: p.name, x: p.coordinates.x / 8, y: p.coordinates.y / 8, z: p.coordinates.z / 8, volume: p.volume, pitch: p.pitch }));
  c.on("level_sound_event", (p) => bot.sounds.push({ kind: "level_sound_event", name: p.sound_id, ...p.position, extra: p.extra_data }));
  bot.spawned = new Promise((res) => c.once("spawn", () => {
    // REQUIRED: without loading-screen end (type 2) BDS ignores player_auth_input, mob_equipment and item use
    c.queue("serverbound_loading_screen", { type: 1 });
    c.queue("serverbound_loading_screen", { type: 2 });
    // REQUIRED: a player_auth_input stream (one per 50 ms tick)
    bot.timer = setInterval(() => {
      bot.tick++;
      const extra = bot.pending.shift() ?? {}, flags = { ...(extra.flags ?? {}) };
      if (bot.teleported) { flags.handled_teleport = true; bot.teleported = false; }
      c.queue("player_auth_input", { pitch: bot.pitch, yaw: bot.yaw, position: bot.pos, move_vector: { x: 0, z: 0 }, head_yaw: bot.yaw, input_data: flags,
        input_mode: "mouse", play_mode: "normal", interaction_model: "crosshair", interact_rotation: { x: bot.pitch, z: bot.yaw }, tick: bot.tick,
        delta: { x: 0, y: 0, z: 0 }, analogue_move_vector: { x: 0, z: 0 }, camera_orientation: { x: 0, y: 0, z: 1 }, raw_move_vector: { x: 0, z: 0 }, ...(extra.fields ?? {}) });
    }, 50);
    res();
  }));
  bot.close = () => { clearInterval(bot.timer); try { c.disconnect(); } catch { c.close(); } };
  return bot;
}

/** Block network id when block_network_ids_are_hashes = true: FNV-1a 32 over little-endian NBT {name, states (sorted keys)}. */
export function blockHash(name, states = {}) {
  const value = {};
  for (const k of Object.keys(states).sort()) { const v = states[k]; value[k] = typeof v === "string" ? { type: "string", value: v } : typeof v === "boolean" ? { type: "byte", value: v ? 1 : 0 } : { type: "int", value: v }; }
  const buf = nbt.writeUncompressed({ type: "compound", name: "", value: { name: { type: "string", value: name }, states: { type: "compound", value } } }, "little");
  let h = 0x811c9dc5;
  for (const b of buf) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; }
  return h | 0;
}

export function lookAt(bot, t) {
  const dx = t.x - bot.pos.x, dy = t.y - bot.pos.y, dz = t.z - bot.pos.z;
  bot.yaw = (-Math.atan2(dx, dz) * 180) / Math.PI;                 // 0 = +z, -90 = +x
  bot.pitch = (-Math.atan2(dy, Math.hypot(dx, dz)) * 180) / Math.PI; // + = down
}

/** Hotbar slot 0..8. The item must be the slot's item exactly as the server sent it. */
export function selectSlot(bot, slot) {
  bot.c.queue("mob_equipment", { runtime_entity_id: bot.runtimeId, item: bot.inv[slot] ?? AIR, slot, selected_slot: slot, window_id: "inventory" });
  bot.selected = slot;
}

function useData(bot, action, block = { x: 0, y: 0, z: 0 }, face = 255, clickPos = { x: 0, y: 0, z: 0 }, rid = 0) {
  return { action_type: action, trigger_type: "player_input", block_position: block, face, hotbar_slot: bot.selected, held_item: bot.held() ?? AIR,
    player_pos: { ...bot.pos }, click_pos: clickPos, block_runtime_id: rid >>> 0, client_prediction: "success", client_cooldown_state: "off" };
}
const sendUse = (bot, data) => bot.c.queue("inventory_transaction", { transaction: { legacy: { legacy_request_id: 0 }, transaction_type: "item_use", actions: [], transaction_data: data } });

/** Use the held item in the air (→ world.afterEvents.itemUse). */
export const useAir = (bot) => sendUse(bot, useData(bot, "click_air"));

/**
 * Use the held item on a block face (→ beforeEvents.playerInteractWithBlock; places the held block / opens a chest).
 * face: 0 down, 1 up, 2 north(-z), 3 south(+z), 4 west(-x), 5 east(+x). rid = the clicked block's network id
 * (from update_block, or blockHash(...)); a wrong rid makes BDS reject the click and resend the blocks around it.
 */
export function useOnBlock(bot, block, face, { rid, clickPos } = {}) {
  const off = [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]][face];
  clickPos ??= { x: 0.5 + off[0] / 2, y: 0.5 + off[1] / 2, z: 0.5 + off[2] / 2 };
  lookAt(bot, { x: block.x + clickPos.x, y: block.y + clickPos.y, z: block.z + clickPos.z });
  rid ??= bot.blocks.get(`${block.x},${block.y},${block.z}`) ?? 0;
  sendUse(bot, useData(bot, "click_block", block, face, clickPos, rid));
}

/** item_stack_request take/place: from/to = { type: "hotbar_and_inventory"|"cursor"|"container", slot }. */
export function moveItem(bot, action, from, to, count) {
  const src = bot.ref(from.type, from.slot), dst = bot.ref(to.type, to.slot), n = count ?? src?.count ?? 0;
  if (!src || n < 1) throw new Error("nothing to move"); // a count-0 / empty-source request gets the bot kicked (bad_packet)
  const id = bot.nextReq; bot.nextReq -= 2;
  const pred = [{ type: from.type, slot: from.slot, item: src.count > n ? { ...src, count: src.count - n } : null }, { type: to.type, slot: to.slot, item: { ...src, count: (dst?.count ?? 0) + n } }];
  return new Promise((resolve) => {
    bot.requests.set(id, { pred, resolve });
    bot.c.queue("item_stack_request", { requests: [{ request_id: id, actions: [{ type_id: action, count: n,
      source: { slot_type: { container_id: from.type }, slot: from.slot, stack_id: src.stack_id },
      destination: { slot_type: { container_id: to.type }, slot: to.slot, stack_id: dst?.stack_id ?? 0 } }], custom_names: [], cause: -1 }] });
  });
}

/** Close the open chest window (server answers container_close window_type "none" + block_event data 0). */
export function closeContainer(bot) {
  const w = bot.container();
  if (w) bot.c.queue("container_close", { window_id: Number(w[0]), window_type: "container", server: false });
}

/** Forms. action: answerForm(bot, id, 2); custom: answerForm(bot, id, ["30"]); message: true = button1, false = button2. */
export function answerForm(bot, formId, value) {
  bot.c.queue("modal_form_response", { form_id: formId, has_response_data: true, data: JSON.stringify(value), has_cancel_reason: false });
}
/** reason "closed" (the X) or "busy" (server-ui's UserBusy: the add-on re-shows the page after 5 ticks). */
export function cancelForm(bot, formId, reason = "closed") {
  bot.c.queue("modal_form_response", { form_id: formId, has_response_data: false, has_cancel_reason: true, cancel_reason: reason });
}
/** Index of the action-form button whose text contains `key` (1.26 sends "elements" with type "button"). */
export const buttonIndex = (form, key) => (form.data.elements ?? form.data.buttons ?? []).filter((e) => !e.type || e.type === "button").findIndex((b) => JSON.stringify(b.text).includes(key));
