// What the world remembers about the chests that bite and shuffle: one saved record per chest.
//
//   prankchest:trick|<dimension id>|x|y|z = {"v":1,"k":"shuffle","h":1,"m":1}
//     h only for the second half of a double chest, m once it has shuffled: whoever opens it reads why things lie elsewhere
//
// Never under "prankchest:chest|": versions up to 0.5.2 take everything there for a P-Chest. A record of a later version, or
// of a kind this one doesn't know, has no habit here and stays as it is: only breaking, blowing up or replacing the chest
// clears it, and a piston takes it along.
//
// No Minecraft imports: main.js says how to read and write.

import { makeKey, parseKey, phaseOf } from "./keys.js";

export const PROP_TRICK_PREFIX = "prankchest:trick|"; // + key
const RECORD_VERSION = 1;
/** Each chest is looked at once in this many ticks: is it still there? */
export const POLL_TICKS = 20;

/** @typedef {"bite" | "shuffle"} TrickKind */
/** @type {TrickKind[]} */
const KNOWN = ["bite", "shuffle"];

/**
 * kind: undefined = a record this version can't read, `raw` is its text. half: which slots of a double chest are its own,
 * 0 = the first 27, 1 = the others. mess: it has shuffled. more: what a later version has added to a record this one can
 * read. mood: what its habit remembers until the world is closed.
 * @typedef {{
 *   key: string, dimId: string, x: number, y: number, z: number, phase: number,
 *   kind: TrickKind | undefined, half: 0 | 1, mess?: boolean, raw?: string, more?: Record<string, any>,
 *   dirty: boolean, goneSince?: number, singleSince?: number, mood?: any }} Trick
 */

/** @returns {Pick<Trick, "kind" | "half" | "mess" | "raw" | "more">} */
export function readRecord(raw) {
    let o;
    try {
        o = JSON.parse(raw);
    } catch { /* not ours to repair */ }
    if (o?.v !== RECORD_VERSION || !KNOWN.includes(o.k)) return { kind: undefined, half: 0, raw };
    const { v, k, h, m, ...more } = o;
    return { kind: k, half: h === 1 ? 1 : 0, mess: m === 1, more };
}

/** @param {Pick<Trick, "kind" | "half" | "mess" | "raw" | "more">} t */
export function recordOf(t) {
    if (!t.kind) return t.raw;
    return JSON.stringify({ ...t.more, v: RECORD_VERSION, k: t.kind, ...(t.half ? { h: 1 } : {}), ...(t.mess ? { m: 1 } : {}) });
}

/**
 * @param {{
 *   ids: () => string[],
 *   read: (id: string) => unknown,
 *   write: (id: string, value: string | undefined) => void,
 *   mayWrite: () => boolean,
 *   warn: (text: string) => void }} world mayWrite: only the copy of the add-on that works here writes (versions.js)
 */
export function createTricks({ ids, read, write, mayWrite, warn }) {
    /** @type {Map<string, Trick>} */
    const all = new Map();
    /** Where a chest went away while nothing may be written. */
    const gone = new Set();

    /** @param {Pick<Trick, "kind" | "half" | "mess" | "raw" | "more">} what */
    function set(key, what) {
        const p = parseKey(key);
        if (!p) return undefined;
        /** @type {Trick} */
        const t = { key, ...p, phase: phaseOf(p, POLL_TICKS), kind: what.kind, half: what.half, mess: what.mess, raw: what.raw, more: what.more, dirty: true };
        all.set(key, t);
        return t;
    }

    function store(key, value) {
        try {
            write(PROP_TRICK_PREFIX + key, value);
        } catch (e) {
            warn(`Could not save the chest at ${key}: ${e}`);
        }
    }

    function save(t) {
        if (!mayWrite()) return;
        t.dirty = false; // not tried again every tick
        store(t.key, recordOf(t));
    }

    return {
        /** Every record of this world by its chest's key, also those without a habit here. */
        all,

        load() {
            all.clear();
            gone.clear();
            for (const id of ids()) {
                if (!id.startsWith(PROP_TRICK_PREFIX)) continue;
                const raw = read(id);
                const t = typeof raw === "string" ? set(id.slice(PROP_TRICK_PREFIX.length), readRecord(raw)) : undefined;
                if (t) t.dirty = false;
            }
        },

        /** One of these chests has just been placed. @param {TrickKind} kind @param {0 | 1} half */
        put(key, kind, half) {
            // the other half of a biting chest isn't its business, so it doesn't have to know which one it is
            const t = set(key, { kind, half: kind === "shuffle" ? half : 0 });
            if (t) save(t);
            return t;
        },

        /** The chest is gone, or another one stands there now. */
        remove(key) {
            if (!all.delete(key)) return false;
            if (mayWrite()) store(key, undefined);
            else gone.add(key);
            return true;
        },

        /** The second half of a double chest stands alone now, or was there before the new other half: its slots are the first 27. */
        first(t) {
            if (!t.half) return;
            t.half = 0;
            t.dirty = true;
            save(t);
        },

        /** It has shuffled. */
        messed(t) {
            if (t.mess) return;
            t.mess = true;
            t.dirty = true;
            save(t);
        },

        /** A piston has pushed the chests at `keys` by `v`. Returns those that were ours, at their new places. */
        move(keys, v) {
            // all of them up before the first one goes down: a chest may land where the next one has just stood
            const moved = keys.flatMap((k) => all.get(k) ?? []);
            for (const t of moved) this.remove(t.key);
            return moved.flatMap((t) => {
                // half 0: what a piston has pushed is always a chest of its own, even both halves of one pushed together
                const n = set(makeKey(t.dimId, t.x + v[0], t.y + v[1], t.z + v[2]), { ...t, half: 0 });
                if (n) save(n);
                return n ?? [];
            });
        },

        /** This copy may write now: what has happened since the world was loaded. */
        flush() {
            for (const key of gone) if (!all.has(key)) store(key, undefined);
            gone.clear();
            for (const t of all.values()) if (t.dirty) save(t);
        },

        /** Another copy works in this world: the records are its own from here on. */
        clear() {
            all.clear();
            gone.clear();
        },
    };
}
