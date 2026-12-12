// Research helper: a minimal "real client" bot on bedrock-protocol 3.61.0 (1.26.10 protocol 944)
// against the test BDS (prankchest-bds). Scratch code for tests/e2e/bot/research only.
import { createClient } from "bedrock-protocol";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const j = (o) => JSON.stringify(o, (k, v) => (typeof v === "bigint" ? v.toString() + "n" : v));
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// NOTE: tests/e2e/bds-cmd.sh can write the command into its own stdin: its pattern */bedrock_server-* also
// matches the `bash -c '<script>'` it runs (the script text contains that pattern) and the runner, and the
// /proc glob is sorted as text (/proc/1171 < /proc/12 < /proc/44) — so whenever docker-exec PIDs are in
// 1000..1199 (100..119, 10000..11999, …) every command is silently lost. Here: BDS itself only.
const CONSOLE_SH = 'for p in /proc/[0-9]*; do c=$(tr "\\0" " " < "$p/cmdline" 2>/dev/null || true); ' +
  'case "$c" in ./bedrock_server-*) echo "$1" > "$p/fd/0"; exit 0;; esac; done; echo "no bds" >&2; exit 2';
export const consoleCmd = (cmd) => execFileSync("docker", ["exec", "-i", "prankchest-bds", "bash", "-c", CONSOLE_SH, "_", cmd]);

export const EYE = 1.62001;

/** Run a console command and return the server log lines it produced (waits `ms`). */
export async function consoleQuery(cmd, ms = 400) {
  const { execSync } = await import("node:child_process");
  const count = () => Number(execSync("docker logs prankchest-bds 2>&1 | wc -l").toString().trim());
  const n0 = count();
  consoleCmd(cmd);
  await wait(ms);
  const all = execSync("docker logs prankchest-bds 2>&1").toString().split("\n");
  return all.slice(n0).filter(Boolean).map((l) => l.replace(/^\[[^\]]*\] /, "")).join(" | ");
}

/** @param {{ name: string, log?: boolean, authInput?: boolean }} o */
export function connect(o) {
  const c = createClient({ host: "127.0.0.1", port: 19140, username: o.name, offline: true, version: "1.26.10", raknetBackend: "jsp-raknet", skipPing: true, connectTimeout: 20000 });
  const bot = {
    c,
    name: o.name,
    runtimeId: 0n,
    items: new Map(), // network id → identifier
    ids: new Map(), // identifier → network id
    inv: new Array(36).fill(null), // window "inventory": 0..8 hotbar, 9..35 main
    offhand: null,
    cursor: null,
    windows: new Map(), // window id → { type, pos, slots[] }
    selected: 0,
    pos: { x: 0, y: 0, z: 0 }, // eye position (as in player_auth_input)
    yaw: 0,
    pitch: 0,
    tick: 0n,
    teleported: false,
    log: [], // every packet we care about, in order
    forms: [],
    sounds: [],
    spawned: false,
  };
  const L = (...a) => { if (o.log !== false) console.log(...a); };
  bot.L = L;
  c.on("error", (e) => console.log("ERROR", String(e)));
  c.on("kick", (k) => console.log("KICK", j(k)));
  c.on("close", () => console.log("CLOSED"));
  const hard = setTimeout(() => { console.log("HARD TIMEOUT"); process.exit(3); }, o.timeout ?? 120000);
  hard.unref();
  c.on("start_game", (p) => {
    bot.runtimeId = p.runtime_entity_id;
    bot.pos = { ...p.player_position };
    bot.tick = BigInt(p.current_tick?.[1] ?? 0);
  });
  c.on("item_registry", (p) => {
    for (const s of p.itemstates) { bot.items.set(s.runtime_id, s.name); bot.ids.set(s.name, s.runtime_id); }
  });
  const nameOf = (it) => (!it || !it.network_id ? null : bot.items.get(it.network_id) ?? `#${it.network_id}`);
  bot.nameOf = nameOf;
  const winKey = (w) => (typeof w === "string" ? w : String(w));
  c.on("inventory_content", (p) => {
    const w = winKey(p.window_id);
    if (w === "inventory") bot.inv = p.input.map((it) => (it.network_id ? it : null));
    else if (w === "offhand") bot.offhand = p.input[0]?.network_id ? p.input[0] : null;
    else {
      const win = bot.windows.get(w) ?? { type: "?", pos: null, slots: [] };
      win.slots = p.input.map((it) => (it.network_id ? it : null));
      bot.windows.set(w, win);
    }
    const nonEmpty = p.input.map((it, i) => (it.network_id ? `${i}:${nameOf(it)}x${it.count}#${it.stack_id}` : null)).filter(Boolean);
    L("INV_CONTENT", w, `size ${p.input.length}`, nonEmpty.join(" "));
  });
  c.on("inventory_slot", (p) => {
    const w = winKey(p.window_id);
    const it = p.item?.network_id ? p.item : null;
    if (w === "inventory") bot.inv[p.slot] = it;
    else if (w === "offhand") bot.offhand = it;
    else if (w === "ui") { if (p.slot === 0) bot.cursor = it; }
    else { const win = bot.windows.get(w); if (win) win.slots[p.slot] = it; }
    L("INV_SLOT", w, p.slot, it ? `${nameOf(it)}x${it.count}#${it.stack_id}` : "empty", "container", j(p.container));
  });
  c.on("mob_equipment", (p) => L("MOB_EQUIPMENT(server)", j({ ...p, item: nameOf(p.item) })));
  c.on("player_hotbar", (p) => { L("PLAYER_HOTBAR", j(p)); if (p.select_slot) bot.selected = p.selected_slot; });
  c.on("respawn", (p) => { L("RESPAWN", j(p)); if (p.state === 1 || p.state === 0) bot.pos = { ...p.position }; });
  c.on("move_player", (p) => {
    if (BigInt(p.runtime_id) !== BigInt(bot.runtimeId)) return;
    L("MOVE_PLAYER(self)", p.mode, j(p.position));
    bot.pos = { ...p.position };
    if (p.mode === "teleport" || p.mode === "reset") bot.teleported = true;
  });
  c.on("correct_player_move_prediction", (p) => {
    L("CORRECT_MOVE", j(p).slice(0, 300));
    if (p.prediction_type === "player") bot.pos = { ...p.position }; // adopt the server's position
  });
  c.on("text", (p) => L("TEXT", j({ type: p.type, message: p.message, parameters: p.parameters }).slice(0, 400)));
  c.on("command_output", (p) => L("CMDOUT", j(p.output).slice(0, 300)));
  c.on("modal_form_request", (p) => {
    let d; try { d = JSON.parse(p.data); } catch { d = p.data; }
    bot.forms.push({ id: p.form_id, data: d, at: Date.now() });
    L("FORM_REQUEST", p.form_id, j({ type: d.type, title: d.title, buttons: d.buttons?.map((b) => j(b.text).slice(0, 80)), content: Array.isArray(d.content) ? d.content : undefined, b1: d.button1, b2: d.button2 }).slice(0, 900));
  });
  c.on("container_open", (p) => {
    L("CONTAINER_OPEN", j(p));
    bot.windows.set(winKey(p.window_id), { type: p.window_type, pos: p.coordinates, slots: [] });
  });
  c.on("container_close", (p) => L("CONTAINER_CLOSE(server)", j(p)));
  c.on("play_sound", (p) => { bot.sounds.push({ kind: "play_sound", ...p }); L("PLAY_SOUND", j(p)); });
  c.on("level_sound_event", (p) => { bot.sounds.push({ kind: "level_sound_event", ...p }); L("LEVEL_SOUND_EVENT", j(p)); });
  c.on("block_event", (p) => L("BLOCK_EVENT", j(p)));
  bot.blocks = new Map(); // "x,y,z" → block network id (signed), learned from update_block
  c.on("update_block", (p) => { if (p.layer === 0) bot.blocks.set(`${p.position.x},${p.position.y},${p.position.z}`, p.block_runtime_id); L("UPDATE_BLOCK", j(p.position), p.block_runtime_id, "layer", p.layer); });
  // item_stack_request bookkeeping: the server confirms with item_stack_response (count + new stack id per slot)
  // but does NOT resend the player's own slots — the client applies its prediction itself.
  bot.requests = new Map(); // request id → { predicted: [{ type, slot, item }] , resolve }
  bot.nextRequestId = -1; // the vanilla client counts down from -1 in steps of 2 (any unique negative id works)
  const slotRef = (type, slot, item) => {
    if (type === "hotbar_and_inventory" || type === "hotbar" || type === "inventory") bot.inv[slot] = item;
    else if (type === "cursor") bot.cursor = item;
    else if (type === "container") { const w = [...bot.windows.values()].find((x) => x.type === "container"); if (w) w.slots[slot] = item; }
  };
  const slotGet = (type, slot) => {
    if (type === "hotbar_and_inventory" || type === "hotbar" || type === "inventory") return bot.inv[slot];
    if (type === "cursor") return bot.cursor;
    if (type === "container") return [...bot.windows.values()].find((x) => x.type === "container")?.slots[slot] ?? null;
    return null;
  };
  bot.slotGet = slotGet;
  c.on("item_stack_response", (p) => {
    L("ITEM_STACK_RESPONSE", j(p).slice(0, 600));
    for (const r of p.responses) {
      const req = bot.requests.get(r.request_id);
      bot.requests.delete(r.request_id);
      if (r.status === "ok") {
        for (const cont of r.containers) {
          for (const si of cont.slots) {
            const type = cont.slot_type.container_id;
            const pred = req?.predicted.find((x) => x.type === type && x.slot === si.slot);
            const base = pred?.item ?? slotGet(type, si.slot);
            slotRef(type, si.slot, si.count && base ? { ...base, count: si.count, stack_id: si.item_stack_id } : null);
          }
        }
      }
      req?.resolve(r);
    }
  });
  c.on("inventory_transaction", (p) => {
    L("INV_TRANSACTION(server)", j(p).slice(0, 600));
    // /give etc.: the server announces the change as a "normal" transaction before the inventory_content
    for (const a of p.transaction?.actions ?? []) {
      if (a.source_type === "container" && winKey(a.inventory_id) === "inventory") bot.inv[a.slot] = a.new_item?.network_id ? a.new_item : null;
    }
  });
  c.on("level_event", (p) => L("LEVEL_EVENT", j(p).slice(0, 200)));
  c.on("update_abilities", (p) => L("ABILITIES", j({ perm: p.permission_level, cmd: p.command_permission })));
  c.on("set_player_game_type", (p) => L("GAME_TYPE", j(p)));
  c.on("animate", (p) => L("ANIMATE(server)", j(p)));
  c.on("add_item_entity", (p) => L("ADD_ITEM_ENTITY", nameOf(p.item), j(p.position)));
  c.on("spawn", () => {
    // Without these two packets BDS 1.26 ignores player_auth_input AND mob_equipment (verified).
    if (o.loadingScreen !== false) {
      c.queue("serverbound_loading_screen", { type: 1 });
      c.queue("serverbound_loading_screen", { type: 2 });
    }
    bot.spawned = true;
    L("SPAWNED", bot.name, "runtime", String(bot.runtimeId), "pos", j(bot.pos));
  });

  // ── player_auth_input stream (every 50 ms) ──
  bot.pending = []; // extra fields merged into the next auth input (e.g. item interaction)
  bot.sendAuth = (extra = {}) => {
    const flags = { ...(extra.flags ?? {}) };
    if (bot.teleported) { flags.handled_teleport = true; bot.teleported = false; }
    const pkt = {
      pitch: bot.pitch,
      yaw: bot.yaw,
      position: bot.pos,
      move_vector: { x: 0, z: 0 },
      head_yaw: bot.yaw,
      input_data: flags,
      input_mode: "mouse",
      play_mode: "normal",
      interaction_model: "crosshair",
      interact_rotation: { x: bot.pitch, z: bot.yaw },
      tick: bot.tick,
      delta: { x: 0, y: 0, z: 0 },
      analogue_move_vector: { x: 0, z: 0 },
      camera_orientation: { x: 0, y: 0, z: 1 },
      raw_move_vector: { x: 0, z: 0 },
      ...(extra.fields ?? {}),
    };
    c.queue("player_auth_input", pkt);
  };
  if (o.authInput !== false) {
    bot.authTimer = setInterval(() => {
      if (!bot.spawned) return;
      bot.tick++;
      const extra = bot.pending.shift();
      try { bot.sendAuth(extra); } catch (e) { L("AUTH SEND ERR", String(e)); }
    }, 50);
  }

  bot.cmd = (cmd) => c.queue("command_request", { command: cmd, origin: { type: "player", uuid: c.profile.uuid, request_id: "", player_entity_id: 0n }, internal: false, version: "latest" });
  bot.held = () => bot.inv[bot.selected] ?? null;
  bot.findSlot = (id) => bot.inv.findIndex((it) => it && nameOf(it) === id);
  bot.waitSlot = async (id, ms = 5000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const i = bot.findSlot(id); if (i >= 0) return i; await wait(50); } throw new Error(`no ${id} in inventory: ${bot.dumpInv()}`); };
  bot.dumpInv = () => bot.inv.map((it, i) => (it ? `${i}:${nameOf(it)}x${it.count}` : null)).filter(Boolean).join(" ");
  bot.close = () => { clearInterval(bot.authTimer); try { c.close(); } catch {} };
  bot.spawnedP = new Promise((res) => c.once("spawn", res));
  return bot;
}

export const AIR = { network_id: 0 };

/** mob_equipment: select hotbar slot `slot` (0..8). */
export function selectSlot(bot, slot) {
  const item = bot.inv[slot] ?? AIR;
  bot.c.queue("mob_equipment", { runtime_entity_id: bot.runtimeId, item, slot, selected_slot: slot, window_id: "inventory" });
  bot.selected = slot;
}

/** Block network id hash (block_network_ids_are_hashes): FNV-1a 32 of little-endian NBT {name, states(sorted)}. */
import { createRequire } from "node:module";
const nbt = createRequire(import.meta.url)("prismarine-nbt");
export function blockHash(name, states = {}) {
  const value = {};
  for (const k of Object.keys(states).sort()) {
    const v = states[k];
    value[k] = typeof v === "string" ? { type: "string", value: v } : typeof v === "boolean" ? { type: "byte", value: v ? 1 : 0 } : { type: "int", value: v };
  }
  const buf = nbt.writeUncompressed({ type: "compound", name: "", value: { name: { type: "string", value: name }, states: { type: "compound", value } } }, "little");
  let h = 0x811c9dc5;
  for (const b of buf) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; }
  return h | 0;
}

/** item_use transaction data (TransactionUseItem). */
export function useItemData(bot, o) {
  return {
    action_type: o.action,
    trigger_type: o.trigger ?? "player_input",
    block_position: o.block ?? { x: 0, y: 0, z: 0 },
    face: o.face ?? 0,
    hotbar_slot: bot.selected,
    held_item: bot.held() ?? AIR,
    player_pos: { ...bot.pos },
    click_pos: o.clickPos ?? { x: 0, y: 0, z: 0 },
    // must be the server's network id of the clicked block, as an unsigned varint — else BDS rejects the click
    block_runtime_id: (o.blockRuntimeId ?? (o.block ? bot.blocks.get(`${o.block.x},${o.block.y},${o.block.z}`) ?? 0 : 0)) >>> 0,
    client_prediction: o.prediction ?? "success",
    client_cooldown_state: "off",
  };
}

/** inventory_transaction / item_use */
export function sendItemUse(bot, o) {
  bot.c.queue("inventory_transaction", {
    transaction: { legacy: { legacy_request_id: 0 }, transaction_type: "item_use", actions: [], transaction_data: useItemData(bot, o) },
  });
}

/**
 * item_stack_request with one take/place action: move `count` items from {type, slot} to {type, slot}.
 * type: "hotbar_and_inventory" (player slots 0..35), "cursor" (slot 0), "container" (the open chest).
 * Resolves with the server's response ({status: "ok"|"error", …}).
 */
export function moveItem(bot, action, from, to, count) {
  const src = bot.slotGet(from.type, from.slot);
  const dst = bot.slotGet(to.type, to.slot);
  const n = count ?? src?.count ?? 0;
  const id = bot.nextRequestId;
  bot.nextRequestId -= 2;
  const predicted = [
    { type: from.type, slot: from.slot, item: src && src.count > n ? { ...src, count: src.count - n } : null },
    { type: to.type, slot: to.slot, item: src ? { ...src, count: (dst?.count ?? 0) + n } : null },
  ];
  return new Promise((resolve) => {
    bot.requests.set(id, { predicted, resolve });
    bot.c.queue("item_stack_request", { requests: [{ request_id: id, actions: [{ type_id: action, count: n,
      source: { slot_type: { container_id: from.type }, slot: from.slot, stack_id: src?.stack_id ?? 0 },
      destination: { slot_type: { container_id: to.type }, slot: to.slot, stack_id: dst?.stack_id ?? 0 } }], custom_names: [], cause: -1 }] });
  });
}

/** modal_form_response */
export function formResponse(bot, formId, data, cancelReason) {
  const p = { form_id: formId, has_response_data: data !== undefined, has_cancel_reason: cancelReason !== undefined };
  if (data !== undefined) p.data = typeof data === "string" ? data : JSON.stringify(data);
  if (cancelReason !== undefined) p.cancel_reason = cancelReason;
  bot.c.queue("modal_form_response", p);
}

/** Look at a point (yaw/pitch for the eye position). */
export function lookAt(bot, t) {
  const dx = t.x - bot.pos.x, dy = t.y - bot.pos.y, dz = t.z - bot.pos.z;
  const h = Math.sqrt(dx * dx + dz * dz);
  bot.yaw = (-Math.atan2(dx, dz) * 180) / Math.PI;
  bot.pitch = (-Math.atan2(dy, h) * 180) / Math.PI;
}

/** Wait until pred() is true (polling). */
export async function until(pred, ms = 5000, step = 50) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const v = pred();
    if (v) return v;
    await wait(step);
  }
  return null;
}
