// Two versions in one world — pure logic, no Minecraft imports (unit-testable). main.js gives it the engine.
//
// Importing a new version keeps the old one, and a world can have both behavior packs on; the game doesn't warn.
// Both scripts then run. They share the world's saved data (same pack uuid) but not their memory, so each takes the
// other's change for a newly stored item, and items get worse until they are gone (0.4.0 + 0.5.1, retail 1.26.71.1).
// So only one copy may work:
//   * copies from 0.5.2 on say hello to each other: the newest works, the others sleep;
//   * copies before 0.5.2 can't be asked to stop. The newest talking copy looks for one ("probe") and sleeps if it
//     finds one: the old copy then works alone, as before the update, and operators are told which pack to remove.
//
// A copy starts as "checking": it reacts to everything, but changes nothing in the chests and saves nothing yet. About
// three seconds later it is "working" or "asleep". Packs can't be changed inside a world, so that holds until the next
// load (only a newer copy that says hello late still puts a working one to sleep).
//
// KEEP FOREVER, released versions rely on it: both event ids, the fields v and id of a hello, sleeping as soon as a
// newer copy says hello, the no-break space at the end of a probe, and the key "probe" in the stored settings.

import { parseStored, PROBE_KEY } from "./settings.js";

/** `/scriptevent` id of the hello; its message is {"v":"0.5.2","id":"…"} (later versions may add fields). */
export const EVENT_HELLO = "prankchest:hello";
/** Every copy before 0.5.2 answers this one by writing its settings from memory. */
export const EVENT_PROBE = "prankchest:debug";
/** At the end of a probe: old copies trim it off, copies from 0.5.2 on know by it that they aren't meant. */
const PROBE_END = "\u00a0";

/** Ticks: from the start to the first and the last look for an old copy, and from a probe to reading the answer. */
export const TIMES = { first: 10, last: 60, answer: 5 };
/** An old copy has to answer this many probes in a row before this one goes to sleep. */
const ANSWERS = 2;

/** -1, 0 or 1, like a sort function: 0.5.2 < 0.6 < 0.10.0 */
export function compareVersions(a, b) {
    const parts = (v) => String(v).split(".").map((n) => Number.parseInt(n, 10) || 0);
    const x = parts(a), y = parts(b);
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
        const d = (x[i] ?? 0) - (y[i] ?? 0);
        if (d) return Math.sign(d);
    }
    return 0;
}

function parseObject(raw) {
    if (typeof raw !== "string") return undefined;
    try {
        const o = JSON.parse(raw);
        return o && typeof o === "object" && !Array.isArray(o) ? o : undefined;
    } catch {
        return undefined;
    }
}

/** @returns {{ v: string, id: string } | undefined} undefined = not a hello */
export function parseHello(message) {
    const o = parseObject(message);
    return o && typeof o.id === "string" && typeof o.v === "string" && /^\d+\.\d+/.test(o.v) ? { v: o.v, id: o.id } : undefined;
}

/** Does the copy `me` have to sleep when `other` runs too? The newer one works (the same version twice: the lower id). */
export function yieldsTo(me, other) {
    const c = compareVersions(other.v, me.v);
    return c > 0 || (c === 0 && other.id < me.id);
}

/** The stored settings plus our mark; everything else stays, so a world closed right now loses nothing. */
export function withMark(raw, mark) {
    return JSON.stringify({ ...parseObject(raw), [PROBE_KEY]: mark });
}

export function markOf(raw) {
    const m = parseObject(raw)?.[PROBE_KEY];
    return typeof m === "string" ? m : undefined;
}

/** Without the mark that stays behind when a world closes in the middle of a look. */
function withoutMark(raw) {
    if (markOf(raw) === undefined) return raw;
    const o = parseObject(raw);
    delete o?.[PROBE_KEY];
    return JSON.stringify(o);
}

/** What to send as a probe: the debug setting an old copy has anyway. */
export function probeMessage(raw) {
    return (parseObject(raw)?.debug === true ? "on" : "off") + PROBE_END;
}

export function isProbe(message) {
    return typeof message === "string" && message.endsWith(PROBE_END);
}

/**
 * What to store when a probe is over: the settings from before it. An old copy writes only the keys it knows, which
 * would drop the others — unless it wrote another value than before: then somebody has just changed it there.
 * @param {any} before the property before the probe
 * @param {any} after the property now
 */
export function afterProbe(before, after) {
    const now = parseObject(after);
    if (!now) return before;
    const a = parseStored(after).values, b = parseStored(before).values;
    const known = now.v === undefined ? ["delay", "debug"] : ["delay", "debug", "sound"]; // 0.4.0 / 0.5.x
    if (known.every((k) => a[k] === b[k])) return before;
    delete now[PROBE_KEY];
    return JSON.stringify(now);
}

/**
 * @typedef {"checking" | "working" | "asleep"} Role
 * @typedef {{ kind: "old" } | { kind: "newer", version: string }} Why
 *
 * What the engine has to provide: `after` = run fn in that many ticks, `send` = a script event to every script (this
 * one included), `read` / `write` = the stored settings, `onRole` = this copy's part has changed, `onProbeOver` =
 * settings may be saved again. `id` is a random text to tell two copies apart.
 * @param {{
 *   version: string,
 *   id: string,
 *   after: (ticks: number, fn: () => void) => void,
 *   send: (event: string, message: string) => void,
 *   read: () => any,
 *   write: (raw: any) => void,
 *   onRole: (role: Role, why?: Why) => void,
 *   onProbeOver?: () => void,
 * }} env
 */
export function createGuard(env) {
    // the version is part of the id: two scripts may well draw the same random number
    const me = { v: env.version, id: `${env.version}/${env.id}` };
    /** @type {Role} */
    let role = "checking";
    /** @type {Why | undefined} */
    let why;
    let started = false;
    let probing = false;
    let probes = 0;
    const met = new Set();

    const hello = () => env.send(EVENT_HELLO, JSON.stringify(me));

    function work() {
        if (role !== "checking") return;
        role = "working";
        env.onRole(role);
    }

    /** @param {Why} reason */
    function sleep(reason) {
        if (role === "asleep") {
            if (reason.kind === "newer") why = reason; // the newer copy talks to the operators, not this one
            return;
        }
        role = "asleep";
        why = reason;
        env.onRole(role, why);
    }

    /**
     * Is a copy before 0.5.2 running? Nobody answered: work, but only after the last look, for an old copy that is slow.
     * @param {boolean} last
     * @param {number} [answered] probes in a row it has answered already
     */
    function look(last, answered = 0) {
        if (role !== "checking") return;
        const mark = `${me.id}/${++probes}`;
        let before, marked = false;
        try {
            before = withoutMark(env.read());
            env.write(withMark(before, mark));
            marked = true;
            probing = markOf(env.read()) === mark; // a world that doesn't keep the mark can't tell us anything
            if (probing) env.send(EVENT_PROBE, probeMessage(before));
        } catch {
            probing = false;
        }
        if (!probing) {
            if (marked) attempt(() => env.write(before));
            work(); // can't check: do what every version did so far
            return;
        }
        env.after(TIMES.answer, () => {
            let alone = true;
            attempt(() => {
                const after = env.read();
                alone = markOf(after) === mark;
                env.write(afterProbe(before, after));
            });
            probing = false;
            env.onProbeOver?.();
            if (alone) {
                if (last) work();
            } else if (answered + 1 < ANSWERS) look(last, answered + 1);
            else sleep({ kind: "old" });
        });
    }

    return {
        /** Once, when the world is loaded. */
        start() {
            if (started) return;
            started = true;
            attempt(hello);
            env.after(TIMES.first, () => look(false));
            env.after(TIMES.last, () => look(true));
        },
        /** A hello arrived (our own as well). Answered once per copy, asleep or not, so that every copy knows the others. */
        heard(message) {
            const other = parseHello(message);
            if (!other || other.id === me.id) return;
            if (!met.has(other.id)) {
                met.add(other.id);
                attempt(hello);
            }
            if (yieldsTo(me, other)) sleep({ kind: "newer", version: other.v });
        },
        role: () => role,
        why: () => why,
        /** The stored settings carry a mark right now: don't write them. */
        probing: () => probing,
    };
}

function attempt(fn) {
    try {
        fn();
    } catch { /* the check must never break the add-on */ }
}
