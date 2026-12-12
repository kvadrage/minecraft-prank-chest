// Verification helper (bot "BotVer"): an independent re-implementation of the first research agent's sampleCode,
// with packet recording so every claim can be checked against what the bot actually receives.
// Scratch code for tests/e2e/bot/research only.
import { createClient } from "bedrock-protocol";
import { createRequire } from "node:module";
import { execFileSync, execSync } from "node:child_process";
const nbt = createRequire(import.meta.url)("prismarine-nbt");

export const AIR = { network_id: 0 };
const INV = new Set(["hotbar_and_inventory", "hotbar", "inventory"]);
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const j = (o) => JSON.stringify(o, (k, v) => (typeof v === "bigint" ? `${v}n` : v));
export async function until(fn, ms = 4000, step = 50) {
  const end = Date.now() + ms;
  for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await wait(step); }
}

// Console: write into the stdin of the BDS process itself (./bedrock_server-*), not via tests/e2e/bds-cmd.sh.
const CONSOLE_SH = 'for p in /proc/[0-9]*; do c=$(tr "\\0" " " < "$p/cmdline" 2>/dev/null || true); ' +
  'case "$c" in ./bedrock_server-*) echo "$1" > "$p/fd/0"; exit 0;; esac; done; echo "no bds" >&2; exit 2';
export const consoleCmd = (cmd) => execFileSync("docker", ["exec", "-i", "prankchest-bds", "bash", "-c", CONSOLE_SH, "_", cmd]);
const logLines = () => execSync("docker logs prankchest-bds 2>&1", { maxBuffer: 64 << 20 }).toString().split("\n");
export const logMark = () => logLines().length;
export const logSince = (mark) => logLines().slice(mark - 1).filter(Boolean).map((l) => l.replace(/^\[[^\]]*\] /, ""));
/** Console command → the log lines that appeared within `ms`. */
export async function consoleQuery(cmd, ms = 500) { const m = logMark(); consoleCmd(cmd); await wait(ms); return logSince(m); }

export function connectBot(name, { loadingScreen = [1, 2], authInput = true } = {}) {
  const c = createClient({ host: "127.0.0.1", port: 19140, username: name, offline: true, version: "1.26.10", raknetBackend: "jsp-raknet", skipPing: true, connectTimeout: 20000 });
  const bot = { c, name, runtimeId: 0n, items: new Map(), ids: new Map(), inv: new Array(36).fill(null), cursor: null, windows: new Map(), blocks: new Map(),
    selected: 0, pos: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, tick: 0n, teleported: false, forms: [], sounds: [], requests: new Map(), nextReq: -1,
    pending: [], pk: [], perm: null, kicked: null, hashes: null };
  const rec = (name, p) => bot.pk.push({ t: Date.now(), name, p });
  for (const n of ["container_open", "container_close", "block_event", "update_block", "player_hotbar", "inventory_content", "inventory_slot", "modal_form_request",
    "play_sound", "level_sound_event", "correct_player_move_prediction", "move_player", "inventory_transaction", "item_stack_response", "text", "update_abilities"]) c.on(n, (p) => rec(n, p));
  bot.since = (t, name) => bot.pk.filter((x) => x.t >= t && (!name || x.name === name));
  bot.nameOf = (it) => (it?.network_id ? bot.items.get(it.network_id) ?? `#${it.network_id}` : null);
  bot.findSlot = (id, hotbarOnly = true) => bot.inv.findIndex((it, i) => it && bot.nameOf(it) === id && (!hotbarOnly || i < 9));
  bot.held = () => bot.inv[bot.selected] ?? null;
  bot.container = () => [...bot.windows.entries()].find(([, w]) => w.type === "container");
  c.on("kick", (k) => { bot.kicked = k; });
  c.on("start_game", (p) => { bot.runtimeId = p.runtime_entity_id; bot.pos = { ...p.player_position }; bot.tick = BigInt(p.current_tick?.[1] ?? 0);
    bot.hashes = p.block_network_ids_are_hashes; bot.startGame = { itemstates: p.itemstates?.length, server_controlled_sound: p.server_controlled_sound }; });
  c.on("item_registry", (p) => { for (const s of p.itemstates) { bot.items.set(s.runtime_id, s.name); bot.ids.set(s.name, s.runtime_id); } });
  c.on("update_abilities", (p) => { bot.perm = p.permission_level; });
  c.on("respawn", (p) => { if (p.state === 1) bot.pos = { ...p.position }; });
  c.on("move_player", (p) => { if (BigInt(p.runtime_id) === BigInt(bot.runtimeId)) { bot.pos = { ...p.position }; if (p.mode === "teleport" || p.mode === "reset") bot.teleported = true; } });
  c.on("correct_player_move_prediction", (p) => { if (p.prediction_type === "player") bot.pos = { ...p.position }; });
  c.on("player_hotbar", (p) => { if (p.select_slot) bot.selected = p.selected_slot; });
  c.on("update_block", (p) => { if (p.layer === 0) bot.blocks.set(`${p.position.x},${p.position.y},${p.position.z}`, p.block_runtime_id); });
  const setSlot = (w, slot, it) => { it = it?.network_id ? it : null;
    if (w === "inventory") bot.inv[slot] = it; else if (w === "ui") { if (slot === 0) bot.cursor = it; } else { const x = bot.windows.get(w); if (x) x.slots[slot] = it; } };
  c.on("inventory_content", (p) => { const w = String(p.window_id), l = p.input.map((it) => (it.network_id ? it : null));
    if (w === "inventory") bot.inv = l; else if (w === "ui") bot.cursor = l[0];
    else if (w !== "armor" && w !== "offhand") { const x = bot.windows.get(w) ?? { type: "?", pos: null, slots: [] }; x.slots = l; bot.windows.set(w, x); } });
  c.on("inventory_slot", (p) => setSlot(String(p.window_id), p.slot, p.item));
  c.on("inventory_transaction", (p) => { for (const a of p.transaction?.actions ?? []) if (a.source_type === "container") setSlot(String(a.inventory_id), a.slot, a.new_item); });
  const ref = (t, s) => (INV.has(t) ? bot.inv[s] : t === "cursor" ? bot.cursor : t === "container" ? bot.container()?.[1].slots[s] ?? null : null);
  const put = (t, s, it) => { if (INV.has(t)) bot.inv[s] = it; else if (t === "cursor") bot.cursor = it; else if (t === "container") { const w = bot.container(); if (w) w[1].slots[s] = it; } };
  bot.ref = ref;
  c.on("item_stack_response", (p) => { for (const r of p.responses) { const q = bot.requests.get(r.request_id); bot.requests.delete(r.request_id);
    if (r.status === "ok") for (const ct of r.containers) for (const si of ct.slots) { const t = ct.slot_type.container_id, b = q?.pred.find((x) => x.type === t && x.slot === si.slot)?.item ?? ref(t, si.slot);
      put(t, si.slot, si.count && b ? { ...b, count: si.count, stack_id: si.item_stack_id } : null); }
    q?.resolve(r); } });
  c.on("modal_form_request", (p) => bot.forms.push({ id: p.form_id, data: JSON.parse(p.data), t: Date.now() }));
  c.on("container_open", (p) => bot.windows.set(String(p.window_id), { type: p.window_type, pos: p.coordinates, slots: [] }));
  c.on("container_close", (p) => bot.windows.delete(String(p.window_id)));
  c.on("play_sound", (p) => bot.sounds.push({ t: Date.now(), kind: "play_sound", name: p.name, x: p.coordinates.x / 8, y: p.coordinates.y / 8, z: p.coordinates.z / 8, volume: p.volume, pitch: p.pitch }));
  c.on("level_sound_event", (p) => bot.sounds.push({ t: Date.now(), kind: "level_sound_event", name: p.sound_id, ...p.position, extra: p.extra_data }));
  bot.startAuth = () => {
    if (bot.timer) return;
    bot.timer = setInterval(() => { bot.tick++; const e = bot.pending.shift() ?? {}, flags = { ...(e.flags ?? {}) };
      if (bot.teleported) { flags.handled_teleport = true; bot.teleported = false; }
      c.queue("player_auth_input", { pitch: bot.pitch, yaw: bot.yaw, position: bot.pos, move_vector: { x: 0, z: 0 }, head_yaw: bot.yaw, input_data: flags, input_mode: "mouse",
        play_mode: "normal", interaction_model: "crosshair", interact_rotation: { x: bot.pitch, z: bot.yaw }, tick: bot.tick, delta: { x: 0, y: 0, z: 0 },
        analogue_move_vector: { x: 0, z: 0 }, camera_orientation: { x: 0, y: 0, z: 1 }, raw_move_vector: { x: 0, z: 0 }, ...(e.fields ?? {}) }); }, 50);
  };
  bot.stopAuth = () => { clearInterval(bot.timer); bot.timer = null; };
  bot.loadingScreen = (t) => c.queue("serverbound_loading_screen", { type: t });
  bot.spawned = new Promise((res) => c.once("spawn", () => {
    for (const t of loadingScreen) bot.loadingScreen(t);
    if (authInput) bot.startAuth();
    res();
  }));
  bot.close = () => { bot.stopAuth(); try { c.disconnect(); } catch { try { c.close(); } catch { /* gone */ } } };
  return bot;
}

export function blockHash(name, states = {}) {
  const v = {};
  for (const k of Object.keys(states).sort()) { const x = states[k]; v[k] = typeof x === "string" ? { type: "string", value: x } : typeof x === "boolean" ? { type: "byte", value: +x } : { type: "int", value: x }; }
  const buf = nbt.writeUncompressed({ type: "compound", name: "", value: { name: { type: "string", value: name }, states: { type: "compound", value: v } } }, "little");
  let h = 0x811c9dc5; for (const b of buf) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; } return h | 0;
}
export function lookAt(bot, t) { const dx = t.x - bot.pos.x, dy = t.y - bot.pos.y, dz = t.z - bot.pos.z; bot.yaw = -Math.atan2(dx, dz) * 180 / Math.PI; bot.pitch = -Math.atan2(dy, Math.hypot(dx, dz)) * 180 / Math.PI; }
export function selectSlot(bot, slot) { bot.c.queue("mob_equipment", { runtime_entity_id: bot.runtimeId, item: bot.inv[slot] ?? AIR, slot, selected_slot: slot, window_id: "inventory" }); bot.selected = slot; }
export const useData = (bot, action, block = { x: 0, y: 0, z: 0 }, face = 255, clickPos = { x: 0, y: 0, z: 0 }, rid = 0, o = {}) => ({ action_type: action, trigger_type: "player_input",
  block_position: block, face, hotbar_slot: o.hotbarSlot ?? bot.selected, held_item: o.heldItem ?? bot.held() ?? AIR, player_pos: { ...bot.pos }, click_pos: clickPos,
  block_runtime_id: rid >>> 0, client_prediction: "success", client_cooldown_state: "off" });
export const sendUse = (bot, d) => bot.c.queue("inventory_transaction", { transaction: { legacy: { legacy_request_id: 0 }, transaction_type: "item_use", actions: [], transaction_data: d } });
export const useAir = (bot, face = 255, o = {}) => sendUse(bot, useData(bot, "click_air", undefined, face, undefined, 0, o));
/** use in the air through player_auth_input (item_interact + transaction field) */
export const useAirAuth = (bot) => bot.pending.push({ flags: { item_interact: true }, fields: { transaction: { legacy: { legacy_request_id: 0 }, actions: [], data: useData(bot, "click_air") } } });
export function useOnBlock(bot, block, face, { rid, clickPos, look = true, ...o } = {}) {
  const off = [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]][face];
  clickPos ??= { x: 0.5 + off[0] / 2, y: 0.5 + off[1] / 2, z: 0.5 + off[2] / 2 };
  if (look) lookAt(bot, { x: block.x + clickPos.x, y: block.y + clickPos.y, z: block.z + clickPos.z });
  sendUse(bot, useData(bot, "click_block", block, face, clickPos, rid ?? bot.blocks.get(`${block.x},${block.y},${block.z}`) ?? 0, o));
}
export function moveItem(bot, action, from, to, count) {
  const src = bot.ref(from.type, from.slot), dst = bot.ref(to.type, to.slot), n = count ?? src?.count ?? 0;
  if (!src || n < 1) throw new Error("nothing to move");
  const id = bot.nextReq; bot.nextReq -= 2;
  const pred = [{ type: from.type, slot: from.slot, item: src.count > n ? { ...src, count: src.count - n } : null }, { type: to.type, slot: to.slot, item: { ...src, count: (dst?.count ?? 0) + n } }];
  return new Promise((resolve) => { bot.requests.set(id, { pred, resolve });
    bot.c.queue("item_stack_request", { requests: [{ request_id: id, actions: [{ type_id: action, count: n, source: { slot_type: { container_id: from.type }, slot: from.slot, stack_id: src.stack_id },
      destination: { slot_type: { container_id: to.type }, slot: to.slot, stack_id: dst?.stack_id ?? 0 } }], custom_names: [], cause: -1 }] }); });
}
export function closeContainer(bot) { const w = bot.container(); if (w) bot.c.queue("container_close", { window_id: Number(w[0]), window_type: "container", server: false }); }
export const answerForm = (bot, id, value) => bot.c.queue("modal_form_response", { form_id: id, has_response_data: true, data: JSON.stringify(value), has_cancel_reason: false });
export const cancelForm = (bot, id, reason = "closed") => bot.c.queue("modal_form_response", { form_id: id, has_response_data: false, has_cancel_reason: true, cancel_reason: reason });
export const buttons = (f) => (f.data.elements ?? f.data.buttons ?? []).filter((e) => !e.type || e.type === "button");
export const buttonIndex = (f, key) => buttons(f).findIndex((b) => JSON.stringify(b.text).includes(key));
export const nextForm = (bot, n, ms = 4000) => until(() => bot.forms.length > n && bot.forms.at(-1), ms);
