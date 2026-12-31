// Why one of our chests keeps still where it stands. The habits themselves, the line for whoever places one and the chest check all
// ask here, so what is said is what is done. (A P-Chest only does when it is switched off: main.js, logicOptions.)
import { getBlockAt, halves } from "./blocks.js";

const HOPPER = "minecraft:hopper";
const CHESTS = /chest$/; // in the game a chest opens under another one, too: else only the top row of a wall of them could bite
const ABOVE = [0, 1, 0];
const AROUND = [ABOVE, [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];

/** The block next to this one; undefined: above the world, or not loaded. */
function next(block, way) {
    const l = block.location;
    return getBlockAt(block.dimension.id, l.x + way[0], l.y + way[1], l.z + way[2]);
}

/**
 * off = switched off in this world; lid = a block right above it (a carpet will do; a thrown item doesn't count, nor does
 * another chest), so the mouth can't open; hopper = one touches it, and whoever built that wants the things to stay where they
 * are. Both halves of a double chest count.
 * @param {import("./kinds.js").Kind} kind
 * @param {any} block the chest
 * @param {{ worse: boolean, bite: boolean, shuffle: boolean }} settings
 * @returns {"off" | "lid" | "hopper" | undefined} undefined = nothing holds it back
 */
export function whyQuiet(kind, block, settings) {
    if (!settings[kind]) return "off";
    if (kind === "worse") return undefined;
    if (kind === "bite") return halves(block).some((b) => { const on = next(b, ABOVE); return on?.isAir === false && !CHESTS.test(on.typeId); }) ? "lid" : undefined;
    return halves(block).some((b) => AROUND.some((way) => next(b, way)?.typeId === HOPPER)) ? "hopper" : undefined;
}
