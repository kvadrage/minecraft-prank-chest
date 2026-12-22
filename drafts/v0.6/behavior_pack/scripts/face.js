// The picture over a chest: one entity `prankchest:face` that stands in the chest's cell while something is to be seen.
import { system } from "@minecraft/server";

export const FACE = "prankchest:face";
const FACING = { south: 0, west: 1, north: 2, east: 3 };
const shown = new Map(); // chest key → { entity, act, since, off }

const alive = (f) => f && f.entity.isValid;

/** Show `act` over the chest for `ticks` (default: until hide()). Returns the entity. */
export function show(key, block, act, ticks) {
    let f = shown.get(key);
    if (!alive(f)) {
        const at = block.bottomCenter();
        const entity = block.dimension.spawnEntity(FACE, at);
        entity.setProperty("prankchest:facing", FACING[String(block.permutation.getState("minecraft:cardinal_direction"))] ?? 0);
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
