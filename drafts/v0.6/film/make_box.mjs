// Writes structures/draft/box.mcstructure: a chest with things whose insides a script can't read (API 2.1.0).
//   node drafts/v0.6/film/make_box.mjs
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const nbt = createRequire(new URL("../../../tests/e2e/bot/lib.mjs", import.meta.url))("prismarine-nbt");
const c = (value) => ({ type: "compound", value }), int = (value) => ({ type: "int", value }), byte = (value) => ({ type: "byte", value }),
    short = (value) => ({ type: "short", value }), str = (value) => ({ type: "string", value }), long = (value) => ({ type: "long", value: [0, value] }),
    list = (type, value) => ({ type: "list", value: { type, value } });
const item = (name, count, tag, slot) => ({ ...(slot === undefined ? {} : { Slot: byte(slot) }), Name: str(name), Count: byte(count), Damage: short(0), WasPickedUp: byte(0), ...(tag ? { tag: c(tag) } : {}) });
const pages = (...p) => list("compound", p.map((text) => ({ photoname: str(""), text: str(text) })));
/** Without a bundle_id: the game gives one when the bundle is first shown, and an id it doesn't know means an empty bundle. */
const bundle = (weight, ...inside) => ({ bundle_weight: int(weight), storage_item_component_content: list("compound", inside) });

const items = [
    item("minecraft:bundle", 1, bundle(35, item("minecraft:diamond", 5, undefined, 0), item("minecraft:torch", 30, undefined, 1)), 0),
    item("minecraft:red_bundle", 1, bundle(64, item("minecraft:written_book", 1, { author: str("Ann"), title: str("In the bag"), pages: pages("deep"), generation: int(0) }, 0)), 1),
    item("minecraft:written_book", 1, { author: str("Ann"), title: str("One"), pages: pages("first page", "second page"), generation: int(0), xuid: str("") }, 2),
    item("minecraft:written_book", 1, { author: str("Bob"), title: str("Two"), pages: pages("another"), generation: int(1), xuid: str("") }, 3),
    item("minecraft:writable_book", 1, { pages: pages("a draft") }, 4),
    item("minecraft:filled_map", 1, { map_uuid: long(4242), map_name_index: int(3), map_is_init: byte(1) }, 5),
    item("minecraft:filled_map", 1, { map_uuid: long(4243), map_name_index: int(4), map_is_init: byte(1) }, 6),
    item("minecraft:stick", 3, { "minecraft:item_lock": byte(1), display: c({ Name: str("Locked") }) }, 7),
    item("minecraft:diamond_pickaxe", 1, { Damage: int(77), RepairCost: int(3), ench: list("compound", [{ id: short(15), lvl: short(4) }]), Unbreakable: byte(1) }, 8),
    item("minecraft:cobblestone", 40, undefined, 9),
    item("minecraft:cobblestone", 30, undefined, 10),
    item("minecraft:cobblestone", 64, { display: c({ Lore: list("string", ["not like the others"]) }) }, 11),
];
const block = { name: str("minecraft:chest"), states: c({ "minecraft:cardinal_direction": str("north") }), version: int(18153475) };
const chest = { id: str("Chest"), Findable: byte(0), isMovable: byte(1), x: int(0), y: int(0), z: int(0), Items: list("compound", items) };
const structure = { type: "compound", name: "", value: {
    format_version: int(1), size: list("int", [1, 1, 1]), structure_world_origin: list("int", [0, 0, 0]),
    structure: c({
        block_indices: list("list", [{ type: "int", value: [0] }, { type: "int", value: [-1] }]),
        entities: list("end", []),
        palette: c({ default: c({ block_palette: list("compound", [block]), block_position_data: c({ 0: c({ block_entity_data: c(chest) }) }) }) }),
    }),
} };
const file = fileURLToPath(new URL("structures/draft/box.mcstructure", import.meta.url));
writeFileSync(file, nbt.writeUncompressed(structure, "little"));
console.log(file, items.length, "stacks");
