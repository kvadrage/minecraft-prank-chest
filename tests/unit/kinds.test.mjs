// The chests of this add-on: every kind has its item, its recipe and its name, and nothing in the pack places a chest
// that the script wouldn't recognise.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { KINDS, kindOfItem } from "../../src/behavior_pack/scripts/kinds.js";

const BP = new URL("../../src/behavior_pack/", import.meta.url);
const json = (path) => JSON.parse(readFileSync(new URL(path, BP), "utf8"));
const all = (dir, what) => readdirSync(new URL(dir, BP)).filter((f) => f.endsWith(".json")).map((f) => json(dir + f)[what]).filter(Boolean);
const items = all("items/", "minecraft:item");
const placers = items.filter((i) => i.components["minecraft:block_placer"]);
/** What lies where in the crafting grid, whatever letters the file uses. Left and right are the same to the game. */
const laidOut = ({ pattern, key }) => {
    const rows = pattern.map((row) => [...row].map((letter) => key[letter] ?? null));
    return [rows, rows.map((row) => row.toReversed())].map((x) => JSON.stringify(x)).sort()[0];
};

test("kindOfItem: every kind by its item, nothing else", () => {
    for (const [kind, k] of Object.entries(KINDS)) assert.equal(kindOfItem(k.item), kind);
    for (const id of [undefined, "", "minecraft:chest", "prankchest:book", "prankchest:PRANK_CHEST", "constructor", "worse"]) assert.equal(kindOfItem(id), undefined, String(id));
    assert.equal(new Set(Object.values(KINDS).map((k) => k.item)).size, Object.keys(KINDS).length, "one item per kind");
});

test("the items that place a chest are exactly those of the kinds", () => {
    assert.deepEqual(placers.map((i) => i.description.identifier).sort(), Object.values(KINDS).map((k) => k.item).sort());
    for (const i of placers) {
        const id = i.description.identifier, c = i.components;
        assert.equal(c["minecraft:block_placer"].block, "minecraft:chest", `${id} places a real chest`);
        // no icon of its own: it takes the vanilla chest's 3D icon, so nobody sees in the hand what it is
        assert.equal(c["minecraft:icon"], undefined, `${id} has no icon`);
        assert.equal(c["minecraft:display_name"]?.value, KINDS[kindOfItem(id)].name, `${id}: the script calls it by the item's name`);
    }
});

test("every kind can be crafted and stands next to the chests in the creative inventory", () => {
    const recipes = all("recipes/", "minecraft:recipe_shaped");
    const seen = new Set();
    for (const { item } of Object.values(KINDS)) {
        const r = recipes.find((x) => [x.result].flat()[0].item === item);
        assert.ok(r, `a recipe for ${item}`);
        // two recipes with the same things in the same places would give only one of the chests
        const shape = laidOut(r);
        assert.ok(!seen.has(shape), `the recipe for ${item} is its own`);
        seen.add(shape);
        assert.ok(r.unlock?.length, `${item} appears in the recipe book`);
        assert.deepEqual(placers.find((i) => i.description.identifier === item).description.menu_category, { category: "items", group: "itemGroup.name.chest" });
    }
});
