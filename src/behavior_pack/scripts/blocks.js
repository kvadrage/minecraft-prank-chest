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

function sameContents(a, b) {
    if (a.size !== b.size) return false;
    for (let s = 0; s < a.size; s++) {
        const x = a.getItem(s), y = b.getItem(s);
        if (!x !== !y) return false;
        if (x && (x.typeId !== y.typeId || x.amount !== y.amount)) return false;
    }
    return true;
}

// Same-facing 54-slot blocks in a straight row must pair from each end.
// Inventory equality cannot prove ownership. In particular, two full doubles may
// be identical even when their downgrade timers are completely different.
const MAX_ROW_STEPS = 32;

/**
 * Read-only, including during before-events. A block means a proven partner,
 * undefined a single chest, null a double whose partner is not known yet.
 */
export function otherHalf(block, container = getContainer(block)) {
    if (!container || container.size <= 27) return undefined;
    const facing = block.permutation.getState("minecraft:cardinal_direction");
    const ways = lateralNeighbours(block);
    if (ways.length !== 2) return null;
    const { x, y, z } = block.location, dim = block.dimension.id;

    // Unknown terrain never counts as the end of a row.
    function at(side, distance) {
        const [dx, dz] = ways[side];
        const b = getBlockAt(dim, x + dx * distance, y, z + dz * distance);
        if (!b) return null;
        if (b.typeId !== CHEST || b.permutation.getState("minecraft:cardinal_direction") !== facing) return undefined;
        const box = getContainer(b);
        if (!box) return null;
        return box.size === container.size ? b : undefined;
    }

    const next = [at(0, 1), at(1, 1)];
    if (next[0] === undefined) return next[1] ?? null;
    if (next[1] === undefined) return next[0] ?? null;
    const visible = next.map(Boolean);
    for (let n = 2; n <= MAX_ROW_STEPS && (visible[0] || visible[1]); n++) {
        for (let side = 0; side < 2; side++) {
            if (!visible[side]) continue;
            const b = at(side, n);
            if (b === null) visible[side] = false;
            // n-1 further blocks towards this end. An odd count includes our mate.
            else if (b === undefined) return next[n % 2 ? 1 - side : side] ?? null;
        }
    }
    // A very long row or two unloaded edges. Different contents can rule out
    // one side, but never assume an unseen neighbour has different contents.
    if (!next[0] || !next[1]) return null;
    const boxes = next.map(getContainer);
    if (!boxes[0] || !boxes[1]) return null;
    const possible = boxes.map((b) => sameContents(container, b));
    return possible[0] === possible[1] ? null : next[possible[0] ? 0 : 1];
}

/** Only include a second block when it is known to be part of this chest. */
export function halves(block) {
    const other = otherHalf(block);
    return other ? [block, other] : [block];
}
