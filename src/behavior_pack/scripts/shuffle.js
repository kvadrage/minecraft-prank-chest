// The chest that shuffles. When somebody has changed what is in it and nobody looks, every stack lies somewhere else: a smile,
// "HA", stripes on a phone. Whole stacks change places in the 27 slots of its own block, nothing else ever happens to them
// (docs/v0.6-DESIGN.md §3).
import { system, PlatformType } from "@minecraft/server";
import { RULES } from "./habits.js";
import { BESIDE, CHEST, blockKey, getBlockAt, getContainer, lateralNeighbourUnloaded, otherHalf } from "./blocks.js";
import { makeKey } from "./keys.js";
import { rearrange } from "./pictures.js";
import { whyQuiet } from "./quiet.js";

/** It rattles afterwards: tick, sound, volume, pitch. @type {[number, string, number, number][]} */
const RATTLE = [[1, "random.chestclosed", 0.45, 1.7], [5, "random.chestopen", 0.4, 1.4], [9, "random.chestclosed", 0.45, 1.8],
    [13, "random.chestopen", 0.4, 1.5], [17, "random.chestclosed", 0.45, 1.9], [20, "random.wood_click", 0.5, 0.8], [22, "random.burp", 0.4, 1.3]];

/** Its own 27 slots: in a double chest the block placed first has the upper ones. */
function own(t, block) {
    const box = getContainer(block);
    if (!box) return undefined;
    const from = box.size > 27 && t.half ? 27 : 0;
    return { box, from, items: Array.from({ length: 27 }, (_, i) => box.getItem(from + i)) };
}
const looks = (items) => items.map((it) => (it ? `${it.typeId}*${it.amount}` : "")).join();

/**
 * armed: somebody has opened it. was: what lay in it before; touch: on a phone or a tablet; since: from when on nobody has
 * looked.
 * @typedef {{ armed?: { was: string, touch: boolean, since?: number } }} Mood
 */

/** @param {Pick<Parameters<typeof import("./bite.js").createBite>[0], "tricks" | "settings" | "eyes" | "faces" | "stats" | "debug">} ctx */
export function createShuffle({ tricks, settings, eyes, faces, stats, debug }) {
    /**
     * Somebody opens a chest. What belongs to it can't always be found out in a before-event (otherHalf), so that comes a tick
     * later: before anybody has had a chance to touch what is in it.
     * @param {import("./eyes.js").Viewer} viewer
     */
    function tapped(ev, viewer) {
        const { player, block } = ev, l = block.location, dimId = block.dimension.id;
        if (![[0, 0], ...BESIDE].some(([dx, dz]) => tricks.all.get(makeKey(dimId, l.x + dx, l.y, l.z + dz))?.kind === "shuffle")) return;
        const sneaking = player.isSneaking;
        // most likely the layout with as many columns as fit, see pictures.js
        const touch = player.clientSystemInfo?.platformType === PlatformType.Mobile;
        system.run(() => {
            try {
                for (const half of [block, otherHalf(block)]) if (half) opened(half, sneaking, touch, viewer);
            } catch (e) {
                debug(`Opened ${blockKey(block)}: ${e}`);
            }
        });
    }

    /** @param {import("./eyes.js").Viewer} viewer */
    function opened(block, sneaking, touch, viewer) {
        const t = tricks.all.get(blockKey(block));
        if (t?.kind !== "shuffle") return;
        if (t.mess) viewer.mess = true;
        /** @type {Mood} */
        const mood = (t.mood ??= {}), mine = block.typeId === CHEST ? own(t, block) : undefined;
        // sneaking: leave everything as it is; opened again before it got to it: what lay there at first counts
        mood.armed = sneaking || !mine ? undefined : { was: mood.armed?.was ?? looks(mine.items), touch };
    }

    /**
     * Every second tick, for a chest with somebody around, or with something to do.
     * @returns {boolean} it has shuffled
     */
    function look(t, now, mayShuffle) {
        /** @type {Mood} */
        const mood = (t.mood ??= {}), chewing = faces.at(t.key)?.act === "chew";
        if (!mood.armed && !chewing) return false;
        const around = eyes.around(t, RULES.far);
        if (chewing && around.some((p) => p.angle < RULES.seen)) faces.stop(t.key); // a chest like any other
        const a = mood.armed, block = getBlockAt(t.dimId, t.x, t.y, t.z);
        if (!a || block?.typeId !== CHEST) return false;
        if (around.some((p) => p.angle < RULES.unseen) || eyes.open(block)) {
            a.since = undefined;
            return false;
        }
        a.since ??= now;
        if (!mayShuffle || now - a.since < RULES.unseenToShuffle || faces.at(t.key) || lateralNeighbourUnloaded(t)) return false;
        mood.armed = undefined;
        const mine = own(t, block);
        if (!mine || looks(mine.items) === a.was || whyQuiet("shuffle", block, settings)) return false;
        const swaps = rearrange(mine.items.map((it) => it?.typeId), Math.random, !a.touch);
        if (!swaps.length) return false;
        for (const [from, to] of swaps) mine.box.swapItems(mine.from + from, mine.from + to, mine.box);
        tricks.messed(t);
        stats.shuffles++;
        debug(`Shuffled ${t.key}: ${swaps.length} swaps${a.touch ? ", for a phone" : ""}`);
        if (around.length) rattle(block);
        return true;
    }

    /** All is done already: this is only for the ears, and for whoever is quick. */
    function rattle(block) {
        const show = faces.start(block, "chew", RULES.chew);
        if (!show) return;
        for (const [ticks, id, volume, pitch] of RATTLE) {
            show.then(ticks, () => {
                show.sound(id, volume, pitch);
                show.spark("minecraft:dust_plume", (Math.random() - 0.5) / 2, (Math.random() - 0.5) / 2, 0.25);
            });
        }
    }

    return { tapped, look };
}
