// What everything here asks the world: which block is that, what lies in this chest, where is its other half.
import { world } from "@minecraft/server";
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

/** Does a single chest stand beside this one that looks the same way? */
export function besideSingle(block) {
    const { x, y, z } = block.location, facing = block.permutation.getState("minecraft:cardinal_direction");
    return lateralNeighbours(block).some(([dx, dz]) => {
        const b = getBlockAt(block.dimension.id, x + dx, y, z + dz);
        return b?.typeId === CHEST && b.permutation.getState("minecraft:cardinal_direction") === facing && getContainer(b)?.size === 27;
    });
}

/** What there is to read quickly about the slots behind a block. Both halves of a double chest have them, so they have this in common. */
function brief(container) {
    const slot = container.firstItem(), item = slot === undefined ? undefined : container.getItem(slot);
    return `${container.size} ${container.emptySlotsCount} ${slot} ${item?.typeId} ${item?.amount}`;
}

const MAX_ROW_STEPS = 32;

/**
 * The other half of a double chest. The game doesn't say which block it is, so this looks at the row it stands in, and changes
 * nothing (0.6.1 and before put a marker into a free slot; a full chest has none, and in a before-event nothing may change).
 * The other half stands beside it, looks the same way, has 54 slots too, and the same things in them. Mostly only one neighbour is
 * like that. Where more chests in a row are, they stand in pairs, counted from the end of that row. An odd number of them can't be
 * pairs: a command has turned or cloned one.
 * @returns a block; undefined = a single chest; null = a double one, and there is no telling now which block is the other half
 *   (none fits, an odd row, or one that goes on where nothing is loaded, or for more than 32 blocks, both ways)
 */
export function otherHalf(block, container = getContainer(block)) {
    if (!container || container.size <= 27) return undefined;
    const facing = block.permutation.getState("minecraft:cardinal_direction"), ways = lateralNeighbours(block);
    if (ways.length !== 2) return null;
    const { x, y, z } = block.location, dimId = block.dimension.id, mine = brief(container);

    /** One like this, so many steps away; undefined = the row ends here, null = not loaded: it may go on. @param {number[]} way */
    function at([dx, dz], steps) {
        const b = getBlockAt(dimId, x + dx * steps, y, z + dz * steps);
        if (!b) return null;
        if (b.typeId !== CHEST || b.permutation.getState("minecraft:cardinal_direction") !== facing) return undefined;
        const box = getContainer(b);
        return !box ? null : brief(box) === mine ? b : undefined;
    }
    /** How many like this follow on that side; undefined = the end of the row isn't in sight. */
    function follow(way) {
        for (let n = 1; n <= MAX_ROW_STEPS; n++) {
            const b = at(way, n);
            if (!b) return b === null ? undefined : n - 1;
        }
        return undefined;
    }

    const [left, right] = ways.map(follow);
    if (left === undefined && right === undefined) return null;
    if (left !== undefined && right !== undefined && (left + right) % 2 === 0) return null;
    const isLeft = left !== undefined ? left % 2 === 1 : right % 2 === 0; // an odd number on one side: one of them is ours
    return at(ways[isLeft ? 0 : 1], 1) ?? null;
}

/** Every block of this chest, as far as they are known. */
export function halves(block) {
    const other = otherHalf(block);
    return other ? [block, other] : [block];
}
