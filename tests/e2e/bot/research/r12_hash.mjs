// Research 12: block network id hash = FNV-1a 32 of the little-endian NBT {name, states} (block_network_ids_are_hashes).
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const nbt = require("prismarine-nbt");
export function blockHash(name, states = {}) {
  const value = {};
  for (const k of Object.keys(states).sort()) {
    const v = states[k];
    value[k] = typeof v === "string" ? { type: "string", value: v } : typeof v === "boolean" ? { type: "byte", value: v ? 1 : 0 } : { type: "int", value: v };
  }
  const buf = nbt.writeUncompressed({ type: "compound", name: "", value: { name: { type: "string", value: name }, states: { type: "compound", value } } }, "little");
  let h = 0x811c9dc5;
  for (const b of buf) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; }
  return h | 0; // signed, as update_block shows it
}
if (process.argv[1].endsWith("r12_hash.mjs")) {
  for (const [n, s, want] of [["minecraft:air", {}, -604749536], ["minecraft:stone", {}, -2144268767], ["minecraft:dirt", {}, -2108756090],
    ["minecraft:dirt", { dirt_type: "normal" }, -2108756090], ["minecraft:chest", { "minecraft:cardinal_direction": "north" }, null], ["minecraft:chest", { "minecraft:cardinal_direction": "west" }, null]]) {
    const h = blockHash(n, s);
    console.log(n, JSON.stringify(s), h, want === null ? "" : h === want ? "OK" : `MISMATCH want ${want}`);
  }
}
