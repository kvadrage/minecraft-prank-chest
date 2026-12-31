// The picture over a chest: one entity that stands in the chest's cell while there is something to see, a little larger than
// the chest, so it covers it. It is only a picture: a tap or a blow goes through it, the things stay in the chest under it, it
// is never saved, and it goes away by itself if nobody takes it away (entities/face.json).
import { system } from "@minecraft/server";
import { CHEST, blockKey, getBlockAt, otherHalf } from "./blocks.js";

export const FACE = "prankchest:face";
/** So many at a time in a world. */
const MOST = 8;
const FACING = { south: 0, west: 1, north: 2, east: 3 };
const FRONT = { south: { x: 0, z: 1 }, west: { x: -1, z: 0 }, north: { x: 0, z: -1 }, east: { x: 1, z: 0 } };

/** What is to be seen and heard at one chest, from beginning to end. */
class Show {
    /** @param {string} act what the picture does @param {number} until the tick when it is over @param {any[]} blocks one, or both of a double chest */
    constructor(act, until, blocks, warn) {
        const at = blocks.map((b) => b.location), facing = String(blocks[0].permutation.getState("minecraft:cardinal_direction"));
        this.act = act;
        this.until = until;
        this.keys = blocks.map(blockKey);
        this.cells = at;
        this.dim = blocks[0].dimension;
        this.warn = warn;
        this.on = true;
        /** Until this tick its mouth is full (bite.js). */
        this.full = 0;
        this.facing = facing;
        /** The way the latch looks. */
        this.front = FRONT[facing] ?? FRONT.north;
        /** The middle of the chest; of a double chest between its two blocks. */
        this.middle = { x: (at[0].x + at[at.length - 1].x) / 2 + 0.5, y: at[0].y + 0.5, z: (at[0].z + at[at.length - 1].z) / 2 + 0.5 };
        /** @type {any} undefined: there is no picture (another add-on, a game that can't), the rest goes on */
        this.entity = undefined;
    }

    /** Something that belongs to it, so many ticks later: not if it has been cut short by then. */
    then(ticks, what) {
        system.runTimeout(() => {
            if (!this.on) return;
            try {
                what();
            } catch (e) {
                this.warn(`${this.act} at ${this.keys[0]}: ${e}`);
            }
        }, ticks);
    }

    sound(id, volume, pitch) {
        this.dim.playSound(id, this.middle, { volume, pitch });
    }

    /** A particle: so far to the front, to the side and up from the middle. */
    spark(id, front, side, up) {
        const { x, y, z } = this.middle, f = this.front;
        this.dim.spawnParticle(id, { x: x + f.x * front + f.z * side, y: y + up, z: z + f.z * front + f.x * side });
    }
}

/** @param {{ warn: (text: string) => void }} ctx */
export function createFaces({ warn }) {
    /** By the key of every block it covers. @type {Map<string, Show>} */
    const shows = new Map();

    function take(entity) {
        try {
            if (entity?.isValid) entity.remove();
        } catch { /* gone already */ }
    }

    /** It is over, or cut short: what was still to come doesn't come. Also in before-events, so the picture goes a moment later. */
    function stop(key) {
        const s = shows.get(key);
        if (!s) return;
        s.on = false;
        for (const k of s.keys) if (shows.get(k) === s) shows.delete(k);
        if (s.entity) system.run(() => take(s.entity));
    }

    function draw(s, entity) {
        try {
            if (!entity?.isValid) {
                entity = s.dim.spawnEntity(FACE, { ...s.middle, y: s.middle.y - 0.5 });
                entity.setProperty("prankchest:facing", FACING[s.facing] ?? 0);
                entity.setProperty("prankchest:wide", s.keys.length > 1);
            }
            entity.setProperty("prankchest:act", s.act);
            s.entity = entity;
        } catch (e) {
            take(entity);
            warn(`No picture at ${s.keys[0]}: ${e}`);
        }
    }

    return {
        /** What is going on at this chest? @returns {Show | undefined} */
        at: (key) => shows.get(key),

        /**
         * @param {any} block the chest @param {string} act @param {number} ticks how long @param {boolean} must
         * @returns {Show | undefined} undefined: there are enough of them, and it isn't a must
         */
        start(block, act, ticks, must = false) {
            const other = otherHalf(block), blocks = other ? [block, other] : [block];
            const before = shows.get(blockKey(block)); // the same act once more needs a new picture: on the old one nothing would begin again
            const entity = before?.keys.length === blocks.length && before.act !== act ? before.entity : undefined;
            if (!before && new Set(shows.values()).size >= MOST) {
                if (!must) return undefined;
                const eye = [...shows.values()].find((s) => s.act === "peek" || s.act === "shut") ?? [...shows.values()].find((s) => s.act === "chew");
                if (eye) stop(eye.keys[0]);
            }
            const s = new Show(act, system.currentTick + ticks, blocks, warn);
            for (const old of new Set(s.keys.map((k) => shows.get(k)))) {
                if (!old) continue;
                if (entity && old === before) old.entity = undefined; // it goes on with the same picture
                stop(old.keys[0]);
            }
            for (const k of s.keys) shows.set(k, s);
            draw(s, entity);
            return s;
        },

        stop,
        stopAll() {
            for (const key of [...shows.keys()]) stop(key);
        },

        /** Every tick: over, or the chest isn't there any more (broken, pushed away, not loaded …), or it has two halves by now: where a chunk has only just come back, each reads as a single one for a tick. */
        tick(now) {
            for (const [key, s] of shows) {
                const here = s.cells.map((c) => getBlockAt(s.dim.id, c.x, c.y, c.z));
                if (now >= s.until || here.some((b) => b?.typeId !== CHEST) || (here.length === 1 && otherHalf(here[0]))) stop(key);
            }
        },
    };
}
