// The film set: a small storeroom in a flat world (floor at y -61), open towards the camera, and the shots taken there.
import { world, system, BlockPermutation, ItemStack } from "@minecraft/server";

const Y = -60; // the first block above the grass
export const SET = { x: 100, y: Y, z: 100 }; // the middle of the back wall's foot; the room lies towards -Z

const o = () => world.getDimension("overworld");
const put = (x, y, z, id, states) => o().getBlock({ x: SET.x + x, y: Y + y, z: SET.z + z }).setPermutation(BlockPermutation.resolve(id, states));
function box(x0, y0, z0, x1, y1, z1, id, states) {
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) put(x, y, z, id, states);
}
/** Set a block with whatever states the running game knows (names changed over the years): the first that works. */
function either(x, y, z, ...variants) {
    for (const [id, states] of variants) {
        try { put(x, y, z, id, states); return; } catch { /* the next one */ }
    }
}

export const MAIN = { x: SET.x, y: Y, z: SET.z - 1 }; // the chest the film is about

export function build() {
    const W = 5, D = 7, H = 4; // half the width, the depth, the height
    box(-W - 2, 0, -D - 8, W + 2, H + 3, 1, "minecraft:air");
    box(-W - 2, -1, -D - 8, W + 2, -1, 1, "minecraft:grass_block");
    box(-W, -1, -D, W, -1, 0, "minecraft:spruce_planks");
    box(-W, 0, 0, W, H, 0, "minecraft:oak_planks"); // the back wall
    box(-W, 0, -D, -W, H, 0, "minecraft:oak_planks");
    box(W, 0, -D, W, H, 0, "minecraft:oak_planks");
    box(-W, H, -D, W, H, 0, "minecraft:spruce_planks");
    for (const [x, z] of [[-W, 0], [W, 0], [-W, -D], [W, -D]]) box(x, 0, z, x, H, z, "minecraft:spruce_log");
    box(-W + 1, H, -D, W - 1, H, -D, "minecraft:spruce_log", { pillar_axis: "x" });
    // windows in the side walls, daylight from the left
    for (const z of [-3, -4]) for (const y of [1, 2]) { put(-W, y, z, "minecraft:glass"); put(W, y, z, "minecraft:glass"); }
    // shelves and barrels along the back wall, a gap in the middle for the chest
    for (const x of [-4, -3]) { put(x, 0, -1, "minecraft:barrel", { facing_direction: 2 }); put(x, 1, -1, "minecraft:barrel", { facing_direction: 2 }); }
    put(-4, 2, -1, "minecraft:barrel", { facing_direction: 1 });
    for (const x of [3, 4]) for (const y of [0, 1]) put(x, y, -1, "minecraft:bookshelf");
    put(4, 2, -1, "minecraft:bookshelf");
    either(3, 2, -1, ["minecraft:flower_pot"], ["minecraft:lantern"]);
    put(-2, 0, -1, "minecraft:crafting_table");
    put(2, 0, -1, "minecraft:furnace", { "minecraft:cardinal_direction": "north" });
    // light: lanterns under the ceiling
    for (const [x, z] of [[-2, -3], [2, -3], [0, -6]]) put(x, H - 1, z, "minecraft:lantern", { hanging: true });
    // a rug in front of the chest
    for (const x of [-1, 0, 1]) for (const z of [-3, -4]) either(x, 0, z, ["minecraft:red_carpet"]);
    either(4, 0, -5, ["minecraft:composter"]);
    either(-4, 0, -6, ["minecraft:hay_block"]);
    either(-4, 1, -6, ["minecraft:pumpkin"], ["minecraft:carved_pumpkin"]);
    o().runCommand("time set 6000");
    for (const r of ["dodaylightcycle false", "domobspawning false", "doweathercycle false", "randomtickspeed 0", "sendcommandfeedback false", "commandblockoutput false", "showcoordinates false"]) o().runCommand(`gamerule ${r}`);
    o().runCommand("weather clear");
}

/** The main chest, freshly tidy: nine kinds of things in a row. */
export const TIDY = [["diamond", 12], ["diamond", 5], ["iron_ingot", 31], ["gold_ingot", 9], ["emerald", 7], ["bread", 16], ["oak_log", 48], ["torch", 64], ["coal", 23]];
export function chest(items = TIDY) {
    put(0, 0, -1, "minecraft:chest", { "minecraft:cardinal_direction": "north" });
    const c = o().getBlock(MAIN).getComponent("minecraft:inventory").container;
    c.clearAll();
    items.forEach(([id, n], i) => c.setItem(i, new ItemStack(`minecraft:${id}`, n)));
    return o().getBlock(MAIN);
}

/** Camera positions: from, to (blocks from the main chest's middle). */
export const CAMERAS = {
    room: [[2.6, 1.9, -5.6], [0, 0.4, 0]],
    close: [[1.15, 0.75, -2.3], [0.05, 0.25, 0]],
    low: [[-1.5, 0.35, -2.6], [0, 0.3, 0]],
    side: [[-3.2, 1.2, -2.6], [0.2, 0.5, -0.6]],
};
export function camera(name) {
    const [f, t] = CAMERAS[name], m = { x: MAIN.x + 0.5, y: MAIN.y + 0.5, z: MAIN.z + 0.5 };
    return { from: { x: m.x + f[0], y: m.y + f[1], z: m.z + f[2] }, to: { x: m.x + t[0], y: m.y + t[1], z: m.z + t[2] } };
}
export const after = (seconds, f) => system.runTimeout(f, Math.round(seconds * 20));
