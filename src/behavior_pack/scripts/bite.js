// The chest that bites. While nobody looks an eye looks out of it. Whoever taps it gets a snap of the jaws, a jolt and a push, every
// time; the next tap opens it. It costs nothing: no health, no armour, no items (docs/v0.6-DESIGN.md §2).
import { system, EntityDamageCause } from "@minecraft/server";
import { RULES, Shy, TRICKY, blocksEntered, room } from "./habits.js";
import { BESIDE, CHEST, blockKey, getBlockAt, halves, otherHalf } from "./blocks.js";
import { makeKey } from "./keys.js";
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

/** One after the other: should the game refuse one of them, the others still come, and the log says which was missing. */
const all = (refused, ...effects) => { for (const effect of effects) try { effect(); } catch (e) { refused(e); } };

/** On whose screen our word stands, and since when. */
const reading = new Map();
/**
 * "Chomp!" in the middle of the screen, there at once and gone after a second. The game keeps these times for every title that comes after
 * it, whoever sends it: somebody else's plain /title would be gone after a second as well. So it gets its own times back.
 */
function word(player, refused) {
    const now = system.currentTick, times = { fadeInDuration: 0, stayDuration: 12, fadeOutDuration: 6 };
    player.onScreenDisplay.setTitle(tr("prankchest.bite.chomp"), times);
    reading.set(player.id, now);
    system.runTimeout(() => {
        if (reading.get(player.id) !== now) return; // bitten once more: that one tidies up
        reading.delete(player.id);
        all(refused, () => { if (player.isValid) player.runCommand("title @s reset"); });
    }, 24);
}

/**
 * The picture jerks and they read it in the middle of the screen: also in Creative and with few hearts, where there is no jolt; then
 * the sound of being hurt comes from here, for them alone. (Whoever has switched the shaking of the camera off sees none.)
 */
function startle(player, hurt, refused) {
    const [much, long] = RULES.jerk;
    all(refused,
        () => word(player, refused),
        () => player.runCommand(`camerashake add @s ${much} ${long} rotational`),
        () => { if (!hurt) player.playSound("game.player.hurt", { volume: 0.6 }); },
    );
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
    /**
     * One press, one answer: a button that stays down is heard again every few ticks. By player; `shut` is the answer, undefined as long
     * as it hasn't been over a chest; `since`: when it got it. @type {Map<string, { since: number, tick: number, shut?: boolean }>}
     */
    const presses = new Map();

    /**
     * lets: whoever has just been bitten, and until when their next tap opens it; licked: when it last saw them with a bone.
     * @returns {{ shy: Shy, lets: Map<string, number>, licked: Map<string, number> }}
     */
    const moodOf = (t) => (t.mood ??= { shy: new Shy(system.currentTick), lets: new Map(), licked: new Map() });
    /** Every biting block of the chest in these places: two if both halves bite. */
    const bitersAt = (keys) => keys.flatMap((k) => { const t = tricks.all.get(k); return t?.kind === "bite" ? [t] : []; });
    /** The one that bites when somebody taps this block: itself, or its other half. One lid, one mouth. */
    function biterAt(block) {
        const [own] = bitersAt([blockKey(block)]);
        if (own) return own;
        const { x, y, z } = block.location;
        if (!bitersAt(BESIDE.map(([dx, dz]) => makeKey(block.dimension.id, x + dx, y, z + dz))).length) return undefined; // asked first: the way along a row takes a while
        const other = otherHalf(block);
        return other && bitersAt([blockKey(other)])[0];
    }
    /** Its mouth is full: it has yet to snap, or to lick. */
    const isBusy = (key) => about.has(key) || system.currentTick <= (faces.at(key)?.full ?? 0);
    const stillThere = (t) => tricks.all.get(t.key) === t;

    /**
     * Somebody taps a chest. Before-event: nothing in the world may change here.
     * @returns {boolean} true: it stays shut
     */
    function tapped(ev) {
        const now = system.currentTick, player = ev.player, key = blockKey(ev.block), t = biterAt(ev.block), bites = !!t || isBusy(key);
        const same = samePress(ev, now);
        const shut = same?.shut === false ? isBusy(key) && !player.isSneaking : same?.shut || (bites && staysShut(ev, t, key, now)); // not even that press cuts a bite short
        presses.set(player.id, { since: answered(same, now), tick: now, shut }); // for any chest: a press can slide over from the block beside it
        if (shut) {
            ev.cancel = true;
            return true;
        }
        if (!bites) return false;
        for (const k of about.get(key) ?? []) about.delete(k); // somebody who sneaks was as quick as the one it was about to bite
        if (t) opens(ev, now);
        return false;
    }

    /** Is the button still down from before? */
    function samePress(ev, now) {
        const last = presses.get(ev.player.id);
        return !ev.isFirstEvent && last && now - last.tick < RULES.held && now - last.since < RULES.longest ? last : undefined;
    }

    /** An answer holds for RULES.longest from when it was given, however long the button had been down before, over the floor. */
    const answered = (same, now) => (same?.shut === undefined ? now : same.since);

    /**
     * Somebody taps another block, or sneaks to put something at a chest. That answers nothing yet: should the button stay down until it is
     * over a chest that bites, it bites. Only whoever sneaks is safe until they let go of it.
     */
    function elsewhere(ev) {
        const now = system.currentTick, same = samePress(ev, now);
        presses.set(ev.player.id, { since: answered(same, now), tick: now, shut: same?.shut ?? (ev.player.isSneaking ? false : undefined) });
    }

    /** They have placed a chest. The button is still down, and over it by now: for that it doesn't bite them, also if they no longer sneak. */
    function placed(player) {
        const press = presses.get(player.id);
        if (press && !press.shut) Object.assign(press, { shut: false, since: system.currentTick });
    }

    /** It opens for them: that was the one time. With a bone it goes on, as long as they keep coming. */
    function opens({ block, itemStack, player }, now) {
        for (const x of bitersAt(halves(block).map(blockKey))) {
            const { shy, lets, licked } = moodOf(x);
            shy.tapped(now);
            lets.delete(player.id);
            if (licked.has(player.id) && itemStack?.typeId === BONE) licked.set(player.id, now);
        }
    }

    function staysShut(ev, t, key, now) {
        const { player, block } = ev;
        if (player.isSneaking) return false;
        if (isBusy(key)) return true;
        if (whyQuiet("bite", block, settings) || eyes.open(block)) return false;
        const { lets, licked } = moodOf(t), bone = ev.itemStack?.typeId === BONE;
        if ((lets.get(player.id) ?? 0) > now || (bone && now - (licked.get(player.id) ?? -Infinity) < RULES.friend)) return false;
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
        moodOf(t).shy.tapped(system.currentTick);
        stats.bites++;
        const show = faces.start(block, "bite", RULES.show, true);
        if (!show) return;
        show.full = system.currentTick + RULES.snap;
        // The clack comes 0.46 s into the fangs' sound and 0.2 s into the lid's: both start early and meet at the snap.
        show.then(RULES.snap - 9, () => show.sound("mob.evocation_fangs.attack", 0.9, 1));
        show.then(RULES.snap - 4, () => show.sound("random.chestclosed", 0.9, 1.4));
        show.then(RULES.snap, () => {
            if (!stillThere(t) || !settings.bite) return faces.stop(t.key); // switched off, or another chest since
            for (const x of bitersAt(show.keys)) moodOf(x).lets.set(player.id, system.currentTick + RULES.lets); // only now: a bite that was cut short was none
            const refused = (e) => show.warn(`bite at ${t.key}: ${e}`);
            all(refused, () => { for (const [side, up] of [[-0.3, 0.2], [0, 0.35], [0.3, 0.15]]) show.spark("minecraft:evocation_fang_particle", 0.65, side, up); });
            system.runTimeout(() => eyes.tell(player, "bite", tr("prankchest.hint.bite")), RULES.show - RULES.snap + 3); // when the show is over, or later, if they have it open by then
            for (const p of eyes.around(t, RULES.heard)) { // friends, also if the bitten one has just left
                try {
                    if (p.player.id !== player.id) p.player.onScreenDisplay.setActionBar(tr("prankchest.bite.chomp"));
                } catch { /* gone */ }
            }
            if (!player.isValid || player.dimension.id !== t.dimId) return;
            const at = player.location, m = show.middle, near = Math.hypot(at.x - m.x, at.z - m.z) <= RULES.reach && Math.abs(at.y - t.y) <= 1.6;
            let hurt = false, free = 0;
            all(refused, () => { hurt = jolt(player); }, () => { if (near) free = push(player, m); }); // from further back they couldn't tap it again
            startle(player, hurt, refused);
            debug(`${t.key} has bitten ${player.name}: ${hurt ? "jolt" : "no jolt"}, pushed ${free}`);
        });
        show.then(RULES.snap + 5, () => show.sound("random.eat", 0.6, 0.7));
        show.then(RULES.snap + 9, () => show.sound("random.eat", 0.5, 0.8));
    }

    /** A bone: with that in the hand they are its friend. The bone stays theirs. */
    function lick(t, block, player) {
        moodOf(t).shy.tapped(system.currentTick);
        stats.licks++;
        const show = faces.start(block, "lick", RULES.lick, true);
        if (!show) return;
        show.full = system.currentTick + RULES.licks;
        for (const x of bitersAt(show.keys)) moodOf(x).licked.set(player.id, system.currentTick);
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
        elsewhere,
        placed,
        look,
        /** Once a second: what is over needn't be remembered. */
        tidy(now) {
            for (const [id, p] of presses) if (now - p.tick > RULES.held) presses.delete(id);
        },
    };
}
