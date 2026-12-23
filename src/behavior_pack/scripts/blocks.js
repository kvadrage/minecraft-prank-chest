// What everything here asks the world: which block is that, what lies in this chest, where is its other half.
import { world, ItemStack } from "@minecraft/server";
import { makeKey } from "./keys.js";

export const CHEST = "minecraft:chest";

export function blockKey(block) {
    const l = block.location;
    return makeKey(block.dimension.id, l.x, l.y, l.z);
}

const dimCache = new Map();
export function getDim(dimId) {
    let d = dimCache.get(dimId);
    if (!d) {
        try {
            d = world.getDimension(dimId);
            dimCache.set(dimId, d);
        } catch {
            return undefined;
        }
    }
    return d;
}

/** @returns Block | undefined (unloaded / out of bounds) */
export function getBlockAt(dimId, x, y, z) {
    const dim = getDim(dimId);
    if (!dim) return undefined;
    try {
        return dim.getBlock({ x, y, z });
    } catch {
        return undefined;
    }
}

export function getContainer(block) {
    try {
        return block.getComponent("minecraft:inventory")?.container;
    } catch {
        return undefined;
    }
}

/** The four cells beside a block, as [dx, dz]. */
export const BESIDE = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** True if one of the four blocks beside the chest is in an unloaded chunk. */
export function lateralNeighbourUnloaded(st) {
    for (const [dx, dz] of BESIDE) {
        if (!getBlockAt(st.dimId, st.x + dx, st.y, st.z + dz)) return true;
    }
    return false;
}

/** The two cells where the other half of a double chest can be, as [dx, dz]. */
export function lateralNeighbours(block) {
    let facing;
    try {
        facing = block.permutation.getState("minecraft:cardinal_direction");
    } catch { /* ignore */ }
    if (facing === "north" || facing === "south") return [[1, 0], [-1, 0]];
    if (facing === "east" || facing === "west") return [[0, 1], [0, -1]];
    return BESIDE;
}

function sameContents(a, b) {
    if (a.size !== b.size) return false;
    for (let s = 0; s < a.size; s++) {
        const x = a.getItem(s), y = b.getItem(s);
        if (!x !== !y) return false;
        if (x && (x.typeId !== y.typeId || x.amount !== y.amount)) return false;
    }
    return true;
}

const PROBE_ITEM = "minecraft:barrier";

/**
 * Do `a` and `b` (both 54 slots) belong to the same double chest? Put a marker in an
 * empty slot of `a`, look for it in `b`, take it out again — all in the same tick, so
 * nobody can see it. Two different double chests may well have identical (e.g. empty)
 * contents, so comparing contents is only the fallback for a completely full chest.
 */
export function sharesContainer(a, b) {
    if (a.size !== b.size) return false;
    let free = -1;
    for (let s = 0; s < a.size; s++) {
        if (!a.getItem(s)) {
            free = s;
            break;
        }
    }
    if (free < 0) return sameContents(a, b);
    try {
        a.setItem(free, new ItemStack(PROBE_ITEM, 1));
        return b.getItem(free)?.typeId === PROBE_ITEM;
    } catch {
        return false;
    } finally {
        try {
            a.setItem(free, undefined);
        } catch { /* ignore */ }
    }
}

/** The chests beside this one that can be its other half: they face the same way, and both have 54 slots. */
function matesOf(block, container) {
    if (!container || container.size <= 27) return [];
    const l = block.location, facing = block.permutation.getState("minecraft:cardinal_direction");
    return lateralNeighbours(block).flatMap(([dx, dz]) => {
        const b = getBlockAt(block.dimension.id, l.x + dx, l.y, l.z + dz);
        return b?.typeId === CHEST && b.permutation.getState("minecraft:cardinal_direction") === facing && getContainer(b)?.size === container.size ? [b] : [];
    });
}

/**
 * The other half of a double chest, undefined for a single one. When two double chests stand side by side it has to write into
 * the chest to find out (sharesContainer), so not in before-events: there it is halves().
 */
export function otherHalf(block) {
    const container = getContainer(block);
    const mates = matesOf(block, container);
    return mates.length > 1 ? mates.find((b) => sharesContainer(container, getContainer(b))) : mates[0];
}

/**
 * The blocks of a chest, one or two, without writing anything. Of two double chests side by side that hold exactly the same
 * things the nearer half of the second one is in it too.
 */
export function halves(block) {
    const container = getContainer(block);
    const mates = matesOf(block, container);
    return [block, ...(mates.length > 1 ? mates.filter((b) => sameContents(container, getContainer(b))) : mates)];
}
