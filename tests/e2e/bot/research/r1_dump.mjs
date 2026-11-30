// Research 1: connect and dump what the server tells a fresh client (start_game, item registry, inventory).
import { createClient } from "bedrock-protocol";
const name = process.argv[2] ?? "BotRes";
const c = createClient({ host: "127.0.0.1", port: 19140, username: name, offline: true, version: "1.26.10", raknetBackend: "jsp-raknet", skipPing: true, connectTimeout: 20000 });
const j = (o) => JSON.stringify(o, (k, v) => (typeof v === "bigint" ? v.toString() + "n" : v));
const seen = new Map();
let items = new Map();
c.on("packet", (p) => { const n = p.data?.name; if (n) seen.set(n, (seen.get(n) ?? 0) + 1); });
c.on("error", (e) => console.log("ERROR", String(e)));
c.on("kick", (k) => console.log("KICK", j(k)));
c.on("start_game", (p) => {
  const keep = {};
  for (const k of ["entity_id", "runtime_entity_id", "player_gamemode", "player_position", "rotation", "spawn_position", "dimension", "world_gamemode",
    "movement_authority", "rewind_history_size", "server_authoritative_block_breaking", "server_authoritative_inventory", "block_network_ids_are_hashes",
    "current_tick", "permission_level", "enchantment_seed", "engine", "game_version", "server_controlled_sound", "player_movement_settings"]) keep[k] = p[k];
  console.log("START_GAME", j(keep));
  console.log("START_GAME keys", Object.keys(p).join(","));
  console.log("block_properties", p.block_properties?.length, "itemstates", p.itemstates?.length);
});
c.on("item_registry", (p) => {
  for (const s of p.itemstates) items.set(s.runtime_id, s.name);
  console.log("ITEM_REGISTRY", p.itemstates.length, j(p.itemstates.filter((s) => s.name.startsWith("prankchest:") || ["minecraft:chest", "minecraft:shield", "minecraft:stick", "minecraft:dirt"].includes(s.name)).map((s) => ({ ...s, nbt: s.nbt ? "…" : undefined }))));
});
c.on("inventory_content", (p) => console.log("INV_CONTENT", j({ window_id: p.window_id, container: p.container, n: p.input.length, nonEmpty: p.input.map((it, i) => it.network_id ? { i, id: items.get(it.network_id) ?? it.network_id, ...it } : null).filter(Boolean) })));
c.on("inventory_slot", (p) => console.log("INV_SLOT", j({ ...p, id: items.get(p.item?.network_id) })));
c.on("mob_equipment", (p) => console.log("MOB_EQUIP", j(p)));
c.on("player_hotbar", (p) => console.log("HOTBAR", j(p)));
c.on("update_abilities", (p) => console.log("ABILITIES", j({ perm: p.permission_level, cmd: p.command_permission })));
c.on("set_movement_authority", (p) => console.log("MOVE_AUTH", j(p)));
c.on("move_player", (p) => console.log("MOVE_PLAYER", j(p)));
c.on("correct_player_move_prediction", (p) => console.log("CORRECT", j(p)));
c.on("spawn", () => {
  console.log("SPAWNED");
  setTimeout(() => { console.log("PACKETS", j([...seen])); c.close(); process.exit(0); }, 5000);
});
setTimeout(() => { console.log("TIMEOUT", j([...seen])); process.exit(1); }, 40000);
