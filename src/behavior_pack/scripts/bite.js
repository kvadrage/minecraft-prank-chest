// The chest that bites. While nobody looks an eye looks out of it. Whoever taps it gets a snap of the jaws, a jolt and a push; the
// next tap opens it. It costs nothing: no health, no armour, no items (docs/v0.6-DESIGN.md §2).
import { system, EntityDamageCause } from "@minecraft/server";
import { RULES, Shy, TRICKY, between, blocksEntered, room } from "./habits.js";
import { CHEST, blockKey, getBlockAt, halves } from "./blocks.js";
import { whyQuiet } from "./quiet.js";
import { tr } from "./guide_content.js";

const BONE = "minecraft:bone";

const FAR_SIDE = { East: "x", Up: "y", South: "z" };
/**
 * The first block with a shape in this direction and how far it is, undefined if there is none within `max` blocks. Water, lava
 * and plants have none: over them there is no floor. (Should a later game report liquids, TRICKY knows them.)
 * Two traps: maxDistance is no distance, see blocksEntered(); and the far side of a block, which is at 1, is reported as 0
 * (measured on 1.26.66.1).
 */
function ray(dim, from, dir, max) {
    const end = { x: from.x + dir.x * max, y: from.y + dir.y * max, z: from.z + dir.z * max };
    const hit = dim.getBlockFromRay(from, dir, { maxDistance: blocksEntered(from, end) + 1, includePassableBlocks: false, includeLiquidBlocks: true });
    if (!hit) return undefined;
    const on = { ...hit.faceLocation }, side = FAR_SIDE[hit.face], b = hit.block.location;
    if (side && on[side] === 0) on[side] = 1;
    const far = Math.hypot(b.x + on.x - from.x, b.y + on.y - from.y, b.z + on.z - from.z);
    return far <= max ? { far, type: hit.block.typeId } : undefined;
}

/** How many blocks the player can be pushed in this direction, see room(). Rays, because slabs, open trapdoors and carpets aren't cubes. */
function roomBehind(player, dir) {
    const { x, y, z } = player.location, dim = player.dimension;
    const wall = (h) => ray(dim, { x, y: y + h, z }, { x: dir.x, y: 0, z: dir.z }, 3)?.far ?? 3;
    return room(Math.min(wall(0.6), wall(1.5)), (d) => {
        const at = { x: x + dir.x * d, y: y + 0.55, z: z + dir.z * d }, floor = ray(dim, at, { x: 0, y: -1, z: 0 }, 1.1); // at most half a block lower
        return !!floor && !TRICKY.test(floor.type) && !TRICKY.test(dim.getBlock({ ...at, y: y + 0.1 })?.typeId ?? "water");
    });
}

/**
 * The hurt without the harm: the picture tilts, the hand flashes, the sound plays, and the health is what it was before the
 * hearts are drawn again. `magic`: `contact` wears out armour. No attacker: they would be pushed a second time.
 */
function jolt(player) {
    const health = player.getComponent("minecraft:health"), before = health?.currentValue ?? 0;
    if (before <= RULES.safeHealth || player.getEffect("minecraft:absorption")) return false; // half a golden heart couldn't be given back
    if (!player.applyDamage(RULES.damage, { cause: EntityDamageCause.magic })) return false;
    health.setCurrentValue(before);
    return true;
}

/** Back from the middle of the chest, unless they ride, fly, swim, fall or stand on it. */
function push(player, from) {
    const at = player.location, dx = at.x - from.x, dz = at.z - from.z, away = Math.hypot(dx, dz);
    if (away < 0.5 || !player.isOnGround || player.getComponent("minecraft:riding") || player.isFlying || player.isGliding || player.isSwimming || player.isInWater) return 0;
    const dir = { x: dx / away, z: dz / away }, free = roomBehind(player, dir);
    if (free) player.applyKnockback({ x: dir.x * RULES.push * free, z: dir.z * RULES.push * free }, 0.3);
    return free;
}

/**
 * @param {{
 *   tricks: ReturnType<typeof import("./tricks.js").createTricks>, settings: { worse: boolean, bite: boolean, shuffle: boolean },
 *   eyes: ReturnType<typeof import("./eyes.js").createEyes>, faces: ReturnType<typeof import("./face.js").createFaces>,
 *   stats: Record<string, number>, debug: (text: string) => void }} ctx
 */
export function createBite({ tricks, settings, eyes, faces, stats, debug }) {
    /** Tapped, and about to snap or lick: nothing can begin in a before-event. The key of every block of the chest → all of them. @type {Map<string, string[]>} */
    const about = new Map();
    /** One press, one answer: a button that stays down is heard again every few ticks. By player. @type {Map<string, { tick: number, shut: boolean }>} */
    const presses = new Map();

    /** @returns {{ shy: Shy, licked: Map<string, number> }} */
    const moodOf = (t) => (t.mood ??= { shy: new Shy(system.currentTick), licked: new Map() });
    /** Its mouth is full. */
    const isBusy = (key) => about.has(key) || ["bite", "lick"].includes(faces.at(key)?.act ?? "");
    const stillThere = (t) => tricks.all.get(t.key) === t;

    /**
     * Somebody taps a chest. Before-event: nothing in the world may change here.
     * @returns {boolean} true: it stays shut
     */
    function tapped(ev) {
        const now = system.currentTick, player = ev.player, key = blockKey(ev.block), t = tricks.all.get(key);
        const last = presses.get(player.id), bites = t?.kind === "bite" || isBusy(key);
        const shut = !ev.isFirstEvent && last && now - last.tick < RULES.held ? last.shut : bites && staysShut(ev, t, key, now);
        presses.set(player.id, { tick: now, shut }); // for any chest: a press can slide over from the block beside it
        if (shut) {
            ev.cancel = true;
            return true;
        }
        if (!bites) return false;
        for (const k of about.get(key) ?? []) about.delete(k); // somebody who sneaks was as quick as the one it was about to bite
        if (t?.kind === "bite") moodOf(t).shy.tapped(now);
        return false;
    }

    function staysShut(ev, t, key, now) {
        const { player, block } = ev;
        if (player.isSneaking) return false;
        if (isBusy(key)) return true;
        if (whyQuiet("bite", block, settings) || eyes.open(block)) return false;
        const bone = ev.itemStack?.typeId === BONE && now - (moodOf(t).licked.get(player.id) ?? -Infinity) > RULES.enough;
        if (!bone && eyes.calm(player)) return false;
        const keys = halves(block).map(blockKey);
        for (const k of keys) about.set(k, keys);
        system.run(() => {
            if (about.get(key) !== keys) return;
            for (const k of keys) about.delete(k);
            if (stillThere(t) && player.isValid) (bone ? lick : bite)(t, block, player);
        });
        return true;
    }

    function bite(t, block, player) {
        eyes.leaveAlone(player, between(RULES.calm));
        moodOf(t).shy.tapped(system.currentTick);
        stats.bites++;
        const show = faces.start(block, "bite", RULES.show, true);
        if (!show) return;
        // The clack comes 0.46 s into the fangs' sound and 0.2 s into the lid's: both start early and meet at the snap.
        show.sound("mob.evocation_fangs.attack", 0.8, 1);
        show.then(RULES.snap - 4, () => show.sound("random.chestclosed", 0.8, 1.4));
        show.then(RULES.snap, () => {
            if (!stillThere(t) || !settings.bite) return faces.stop(t.key); // switched off, or another chest since
            for (const [side, up] of [[-0.3, 0.2], [0, 0.35], [0.3, 0.15]]) show.spark("minecraft:evocation_fang_particle", 0.65, side, up);
            system.runTimeout(() => eyes.tell(player, "bite", tr("prankchest.hint.bite")), RULES.show - RULES.snap + 3); // when the show is over
            const near = eyes.around(t, RULES.heard).map((p) => p.player).filter((p) => p.id !== player.id); // friends, also if the bitten one has just left
            for (const p of [player, ...near]) {
                try {
                    p.onScreenDisplay.setActionBar(tr("prankchest.bite.chomp"));
                } catch { /* gone */ }
            }
            if (!player.isValid) return;
            const at = player.location, m = show.middle;
            if (player.dimension.id !== t.dimId || Math.hypot(at.x - m.x, at.z - m.z) > RULES.reach || Math.abs(at.y - t.y) > 1.6) return;
            const hurt = jolt(player), free = push(player, m);
            debug(`${t.key} has bitten ${player.name}: ${hurt ? "jolt" : "no jolt"}, pushed ${free}`);
        });
        show.then(RULES.snap + 5, () => show.sound("random.eat", 0.6, 0.7));
        show.then(RULES.snap + 9, () => show.sound("random.eat", 0.5, 0.8));
    }

    /** A bone: it is their friend for a day. The bone stays theirs. */
    function lick(t, block, player) {
        eyes.leaveAlone(player, RULES.friend);
        moodOf(t).licked.set(player.id, system.currentTick);
        moodOf(t).shy.tapped(system.currentTick);
        stats.licks++;
        const show = faces.start(block, "lick", RULES.lick, true);
        if (!show) return;
        for (const [ticks, id, volume] of /** @type {[number, string, number][]} */ ([[4, "mob.slime.small", 0.7], [9, "hit.honey_block", 0.6], [15, "mob.slime.small", 0.6]])) {
            show.then(ticks, () => show.sound(id, volume, 0.9));
        }
        for (const [ticks, side, up] of [[12, 0.1, 0.6], [18, -0.25, 0.8], [24, 0.3, 0.7]]) show.then(ticks, () => show.spark("minecraft:heart_particle", 0.6, side, up));
    }

    /** Every second tick, for a chest with somebody around: does the eye look out? */
    function look(t, now) {
        if (isBusy(t.key)) return;
        const { shy } = moodOf(t), near = eyes.around(t, RULES.near).filter((p) => !p.invisible); // those further away see the eye behind their back
        const what = shy.step(now, near.map((p) => p.angle), () => {
            const block = getBlockAt(t.dimId, t.x, t.y, t.z);
            if (block?.typeId !== CHEST || whyQuiet("bite", block, settings) || eyes.open(block) || eyes.watched(near, block, shy.out ? RULES.seen : RULES.unseen)) return false;
            return shy.out || (!faces.at(t.key) && near.some((p) => eyes.sees(p, t)));
        });
        if (!what) return;
        const block = getBlockAt(t.dimId, t.x, t.y, t.z);
        if (!block) return faces.stop(t.key); // its chunk has gone while the eye was out
        if (what === "peek") {
            stats.peeks++;
            faces.start(block, "peek", RULES.out[1] + 10)?.sound("random.chestopen", 0.3, 0.6); // the same lid, slowly
        } else if (faces.at(t.key)?.act === "peek") faces.start(block, "shut", 6)?.sound("random.chestclosed", 0.4, 1.3);
    }

    return {
        tapped,
        look,
        /** Once a second: what is over needn't be remembered. */
        tidy(now) {
            for (const [id, p] of presses) if (now - p.tick > RULES.held) presses.delete(id);
        },
    };
}
