// Round-trip our outgoing packets through the 1.26.10 serializer/deserializer (self-consistency + hex).
import bp from "bedrock-protocol";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { createSerializer, createDeserializer } = require("bedrock-protocol/src/transforms/serializer");
const ser = createSerializer("1.26.10"), des = createDeserializer("1.26.10");
const j = (o) => JSON.stringify(o, (k, v) => (typeof v === "bigint" ? v.toString() + "n" : v));
const book = { network_id: 257, count: 1, metadata: 0, has_stack_id: 1, stack_id: 7, block_runtime_id: 0, extra: { has_nbt: 0, can_place_on: [], can_destroy: [] } };
const pk = [
  ["mob_equipment", { runtime_entity_id: 5n, item: book, slot: 1, selected_slot: 1, window_id: "inventory" }],
  ["player_auth_input", { pitch: 0, yaw: 0, position: { x: 88.5, y: -58.38, z: 30.5 }, move_vector: { x: 0, z: 0 }, head_yaw: 0, input_data: { handled_teleport: true }, input_mode: "mouse", play_mode: "normal", interaction_model: "crosshair", interact_rotation: { x: 0, z: 0 }, tick: 100n, delta: { x: 0, y: 0, z: 0 }, analogue_move_vector: { x: 0, z: 0 }, camera_orientation: { x: 0, y: 0, z: 1 }, raw_move_vector: { x: 0, z: 0 } }],
];
for (const [name, params] of pk) {
  const buf = ser.createPacketBuffer({ name, params });
  console.log(name, buf.length, buf.toString("hex"));
  const back = des.parsePacketBuffer(buf);
  console.log(" back:", j(back.data.params).slice(0, 600));
}
