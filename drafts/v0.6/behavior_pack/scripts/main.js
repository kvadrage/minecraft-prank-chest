// Drafts of 0.6: the biting chest and the shuffle chest, for a look in the real game. Not the add-on's code yet.
import { world, system, EntityDamageCause, GameMode, PlatformType } from "@minecraft/server";
import { Appetite, RULES, Shy, angleTo, room } from "./habits.js";
import { actOf, hide, show, tick as faceTick } from "./face.js";
import { rearrange } from "./pictures.js";

const CHEST = "minecraft:chest";
const PREFIX = "prankchest:trick|";
/** Not to be pushed onto or into: it hurts, makes a push longer, gives way, sets something off or breaks. */
const TRICKY = /lava|fire|magma|cactus|berry_bush|wither_rose|powder_snow|dripstone|dripleaf|:web$|portal|gateway|water|ice$|slime|honey_block|scaffolding|pressure_plate|trip_wire|sculk|farmland|turtle_egg/;
export const chests = new Map(); // key → { key, dim, x, y, z, kind, … }

const keyOf = (dim, l) => `${dim}|${l.x}|${l.y}|${l.z}`;
const middle = (c) => ({ x: c.x + 0.5, y: c.y + 0.5, z: c.z + 0.5 });
const people = () => world.getAllPlayers().filter((p) => p.getGameMode() !== GameMode.Spectator);

function blockOf(c) {
    try {
        const b = world.getDimension(c.dim).getBlock(c);
        return b;
    } catch { return undefined; } // the chunk isn't loaded
}

export function teach(block, kind) {
    const c = { key: keyOf(block.dimension.id, block), dim: block.dimension.id, x: block.x, y: block.y, z: block.z, kind };
    chests.set(c.key, newMood(c));
    world.setDynamicProperty(PREFIX + c.key, kind);
    return c;
}
export function forget(c) {
    hide(c.key);
    chests.delete(c.key);
    world.setDynamicProperty(PREFIX + c.key, undefined);
}
const newMood = (c) => Object.assign(c, { shy: new Shy(system.currentTick), appetite: new Appetite(), busy: 0, unseen: 0, left: undefined, rest: 0, stop: false, touch: false });

function load() {
    for (const id of world.getDynamicPropertyIds()) {
        if (!id.startsWith(PREFIX)) continue;
        const [dim, x, y, z] = id.slice(PREFIX.length).split("|");
        const c = { key: id.slice(PREFIX.length), dim, x: +x, y: +y, z: +z, kind: String(world.getDynamicProperty(id)) };
        chests.set(c.key, newMood(c));
    }
    console.warn(`[PrankChest] v0.6.0 loaded (drafts, ${chests.size} chests)`);
}

const sound = (c, id, volume, pitch) => world.getDimension(c.dim).playSound(id, middle(c), { volume, pitch });
const later = (ticks, f) => system.runTimeout(() => { try { f(); } catch (e) { console.warn(`[PrankChest] ${e} ${e?.stack}`); } }, ticks);

const FRONT = { north: { x: 0, z: -1 }, south: { x: 0, z: 1 }, west: { x: -1, z: 0 }, east: { x: 1, z: 0 } };
const front = (block) => FRONT[String(block.permutation.getState("minecraft:cardinal_direction"))] ?? FRONT.north;

// ── the biting chest ──────────────────────────────────────────────────────────
const FAR_SIDE = { East: "x", Up: "y", South: "z" };
/**
 * The first solid or liquid block in this direction and how far it is, undefined if none is within `max` blocks.
 * Two traps (measured on 1.26.66.1): maxDistance counts whole blocks, so something 1.5 away needs 2; and the far side of a
 * block, which is at 1, is reported as 0.
 */
function ray(dim, from, dir, max) {
    const hit = dim.getBlockFromRay(from, dir, { maxDistance: Math.ceil(max) + 1, includePassableBlocks: false, includeLiquidBlocks: true });
    if (!hit) return undefined;
    const on = { ...hit.faceLocation }, side = FAR_SIDE[hit.face], b = hit.block;
    if (side && on[side] === 0) on[side] = 1;
    const far = Math.hypot(b.x + on.x - from.x, b.y + on.y - from.y, b.z + on.z - from.z);
    return far <= max ? { far, type: b.typeId } : undefined;
}
/** How far the bitten player can go in this direction, see room(). Rays, because slabs, open trapdoors and carpets aren't cubes. */
function roomBehind(player, dir) {
    const { x, y, z } = player.location, dim = player.dimension;
    const wall = (h) => ray(dim, { x, y: y + h, z }, { x: dir.x, y: 0, z: dir.z }, 3)?.far ?? 3;
    return room(Math.min(wall(0.6), wall(1.5)), (d) => {
        const at = { x: x + dir.x * d, y: y + 0.55, z: z + dir.z * d }, floor = ray(dim, at, { x: 0, y: -1, z: 0 }, 1.1); // at most half a block lower
        return !!floor && !TRICKY.test(floor.type) && !TRICKY.test(dim.getBlock({ ...at, y: y + 0.1 })?.typeId ?? "water");
    });
}
/** The hurt without the harm: the jolt and the sound go out, the half heart is given back. */
function sting(player) {
    const health = () => /** @type {any} */ (player.getComponent("minecraft:health"));
    if (!player.applyDamage(RULES.damage, { cause: EntityDamageCause.magic })) return; // no attacker: no second push; `contact` would wear out armour
    const back = () => { if (player.isValid && health()?.currentValue > 0) health().setCurrentValue(Math.min(health().effectiveMax, health().currentValue + RULES.damage)); };
    RULES.back ? later(RULES.back, back) : back();
}
export function bite(c, player) {
    const block = blockOf(c);
    if (block?.typeId !== CHEST) return forget(c);
    c.busy = system.currentTick + RULES.show;
    c.appetite.bit(player.id, system.currentTick);
    c.shy.out = false;
    const { x, z } = show(c.key, block, "bite", RULES.show).location, m = { x, y: c.y + 0.5, z }; // of a double chest: its middle
    // The clack comes 0.46 s into the fangs' sound and 0.2 s into the lid's: both start early and meet at the snap.
    sound(c, "mob.evocation_fangs.attack", 0.8, 1);
    later(RULES.snap - 4, () => sound(c, "random.chestclosed", 0.8, 1.4));
    later(RULES.snap, () => {
        const f = front(block);
        for (const [side, up] of [[-0.3, 0.2], [0, 0.35], [0.3, 0.15]]) {
            block.dimension.spawnParticle("minecraft:evocation_fang_particle", { x: m.x + f.x * 0.65 + f.z * side, y: m.y + up, z: m.z + f.z * 0.65 + f.x * side });
        }
        if (!player.isValid) return;
        const at = player.location, dx = at.x - m.x, dz = at.z - m.z, away = Math.hypot(dx, dz);
        if (away > RULES.reach || Math.abs(at.y - c.y) > 1.6) return;
        player.onScreenDisplay.setActionBar({ translate: "prankchest.bite.chomp" });
        const health = player.getComponent("minecraft:health")?.currentValue ?? 0;
        if (health > RULES.safeHealth && !player.getEffect("minecraft:absorption")) sting(player);
        const loose = player.getComponent("minecraft:riding") || player.isFlying || player.isGliding || player.isSwimming || player.isInWater || !player.isOnGround;
        if (loose || away < 0.5) return; // nearer than that they stand on it
        const dir = { x: dx / away, z: dz / away }, free = roomBehind(player, dir);
        if (free) player.applyKnockback({ x: dir.x * 0.45 * free, z: dir.z * 0.45 * free }, 0.3); // about 0.85 blocks for each free one
    });
    later(RULES.snap + 5, () => sound(c, "random.eat", 0.6, 0.7));
    later(RULES.snap + 9, () => sound(c, "random.eat", 0.5, 0.8));
}

const held = new Map(); // player id → the tick of their last tap we swallowed

world.beforeEvents.playerInteractWithBlock.subscribe((ev) => {
    if (ev.block.typeId !== CHEST) return;
    const c = chests.get(keyOf(ev.block.dimension.id, ev.block)), player = ev.player;
    if (!c) return;
    const now = system.currentTick;
    if (c.kind === "bite" && !player.isSneaking) {
        const sameTouch = !ev.isFirstEvent && now - (held.get(player.id) ?? -99) < 10; // the button is still down
        const bites = !sameTouch && now >= c.busy && c.appetite.wants(player.id, now) && blockOf({ ...c, y: c.y + 1 })?.isAir;
        if (sameTouch || now < c.busy || bites) {
            ev.cancel = true;
            held.set(player.id, now);
            if (!bites) return;
            c.busy = now + RULES.show;
            system.run(() => bite(c, player));
            return;
        }
    }
    c.stop = true; // it opens like any chest: nothing moves in it now
    c.touch = player.clientSystemInfo?.platformType === PlatformType.Mobile; // most likely the "Pocket" layout, see pictures.js
    system.run(() => hide(c.key));
});

// ── the shuffle chest ─────────────────────────────────────────────────────────
const containerOf = (block) => block.getComponent("minecraft:inventory")?.container;
function kindsIn(box) {
    return Array.from({ length: box.size }, (_, i) => box.getItem(i)?.typeId);
}
const looksOf = (box) => Array.from({ length: box.size }, (_, i) => { const it = box.getItem(i); return it ? `${it.typeId}*${it.amount}` : ""; }).join();

export function shuffle(c) {
    const block = blockOf(c);
    if (block?.typeId !== CHEST) return forget(c);
    c.busy = system.currentTick + 28;
    c.rest = system.currentTick + 600; // something that fills it all the time (a hopper) must not keep it going
    c.stop = false;
    show(c.key, block, "chew", 26);
    for (const [t, id, v, p] of [[1, "random.chestclosed", 0.45, 1.7], [5, "random.chestopen", 0.4, 1.4], [9, "random.chestclosed", 0.45, 1.8],
        [13, "random.chestopen", 0.4, 1.5], [17, "random.chestclosed", 0.45, 1.9], [20, "random.wood_click", 0.5, 0.8]]) {
        later(t, () => {
            if (c.stop) return;
            sound(c, id, v, p);
            block.dimension.spawnParticle("minecraft:dust_plume", { x: c.x + 0.25 + Math.random() * 0.5, y: c.y + 0.75, z: c.z + 0.25 + Math.random() * 0.5 });
        });
    }
    later(22, () => {
        const box = containerOf(block);
        if (!box || c.stop) return; // somebody opened it meanwhile
        for (const [a, b] of rearrange(kindsIn(box), Math.random, !c.touch)) box.swapItems(a, b, box);
        c.left = looksOf(box);
        sound(c, "random.burp", 0.4, 1.3);
    });
}

/** Somebody turned round while it was at it: a chest like any other, nothing has moved, it tries again soon. */
function freeze(c) {
    c.stop = true;
    c.unseen = 0;
    c.rest = system.currentTick + 100;
    hide(c.key);
}

// ── every second tick: who looks where ────────────────────────────────────────
function look() {
    const all = people(), now = system.currentTick;
    for (const c of chests.values()) {
        const m = middle(c), around = all.filter((p) => p.dimension.id === c.dim && Math.hypot(p.location.x - m.x, p.location.y - m.y, p.location.z - m.z) < 16);
        if (!around.length) { if (actOf(c.key) === "peek") hide(c.key); continue; }
        const angles = around.map((p) => angleTo(p.getHeadLocation(), p.getViewDirection(), m));
        if (now < c.busy) {
            if (c.kind === "shuffle" && !c.stop && actOf(c.key) === "chew" && angles.some((a) => a < RULES.seen)) freeze(c);
            continue;
        }
        const block = blockOf(c);
        if (!block) continue;
        if (block.typeId !== CHEST) { forget(c); continue; }
        if (c.kind === "bite") { // it hides only from those close by: a friend further away sees the eye behind your back
            const close = around.flatMap((p, i) => (Math.hypot(p.location.x - m.x, p.location.y - c.y, p.location.z - m.z) < RULES.near ? [angles[i]] : []));
            const what = blockOf({ ...c, y: c.y + 1 })?.isAir ? c.shy.step(now, close, close.length > 0) : c.shy.out ? "shut" : undefined;
            if (what === "peek") {
                show(c.key, block, "peek");
                sound(c, "random.chestopen", 0.3, 0.6); // the same lid, slowly
            } else if (what === "shut") {
                show(c.key, block, "shut", 6);
                sound(c, "random.chestclosed", 0.4, 1.3);
            }
        } else if (c.kind === "shuffle") {
            c.unseen = angles.some((a) => a < RULES.unseen) ? 0 : c.unseen + 2;
            if (c.unseen < 30 || now < c.rest) continue;
            const box = containerOf(block);
            if (box && box.emptySlotsCount < box.size && looksOf(box) !== c.left) shuffle(c);
        }
    }
}

world.afterEvents.worldLoad.subscribe(() => {
    load();
    system.runInterval(faceTick, 1);
    system.runInterval(() => { try { look(); } catch (e) { console.warn(`[PrankChest] ${e} ${e?.stack}`); } }, 2);
});
world.afterEvents.playerBreakBlock.subscribe((ev) => {
    const c = chests.get(keyOf(ev.dimension.id, ev.block));
    if (c) forget(c);
});
