// The picture over a chest: one entity `prankchest:face` that stands in the chest's cell while something is to be seen.
import { system, ItemStack } from "@minecraft/server";

export const FACE = "prankchest:face";
const FACING = { south: 0, west: 1, north: 2, east: 3 };
const shown = new Map(); // chest key → { entity, act, since, off }

const alive = (f) => f && f.entity.isValid;
const facingOf = (block) => String(block.permutation.getState("minecraft:cardinal_direction"));
const boxOf = (block) => block?.getComponent("minecraft:inventory")?.container;

/** The other half of a double chest, undefined for a single chest (or when there is no telling). */
export function otherHalf(block) {
    const box = boxOf(block), facing = facingOf(block);
    if (box?.size !== 54) return undefined;
    const beside = (/north|south/.test(facing) ? [block.east(), block.west()] : [block.north(), block.south()])
        .filter((b) => b?.typeId === block.typeId && facingOf(b) === facing && boxOf(b)?.size === 54);
    const free = beside.length > 1 ? box.firstEmptySlot() : undefined;
    if (free === undefined) return beside.length === 1 ? beside[0] : undefined;
    box.setItem(free, new ItemStack("minecraft:barrier")); // between two halves: which one shows what lies in this one?
    const other = beside.find((b) => boxOf(b).getItem(free)?.typeId === "minecraft:barrier");
    box.setItem(free, undefined);
    return other;
}

/** Show `act` over the chest for `ticks` (default: until hide()). Returns the entity. */
export function show(key, block, act, ticks) {
    let f = shown.get(key);
    if (!alive(f)) {
        const at = block.bottomCenter(), other = otherHalf(block)?.bottomCenter();
        const entity = block.dimension.spawnEntity(FACE, other ? { x: (at.x + other.x) / 2, y: at.y, z: (at.z + other.z) / 2 } : at);
        entity.setProperty("prankchest:facing", FACING[facingOf(block)] ?? 0);
        entity.setProperty("prankchest:wide", !!other);
        shown.set(key, (f = { entity }));
    }
    f.entity.setProperty("prankchest:act", act);
    Object.assign(f, { act, since: system.currentTick, off: ticks === undefined ? Infinity : system.currentTick + ticks });
    return f.entity;
}

export const actOf = (key) => (alive(shown.get(key)) ? shown.get(key).act : undefined);

export function hide(key) {
    const f = shown.get(key);
    shown.delete(key);
    if (alive(f)) f.entity.remove();
}

export function tick() {
    for (const [key, f] of shown) if (!alive(f) || system.currentTick >= f.off) hide(key);
}
