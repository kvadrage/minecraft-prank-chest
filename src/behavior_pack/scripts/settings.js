// Settings — pure data and functions, no Minecraft imports (unit-testable).
//
// main.js keeps one mutable `settings` object ({ delay, sound, worse, bite, shuffle, debug }) and stores it in the
// world dynamic property `prankchest:settings` as JSON:
//   v1 (≤ v0.4): {"delay":1000,"debug":false}
//   v2 (v0.5+):  {"v":2, …only the values that differ from the defaults…, …unknown keys kept…}
//                (bite and shuffle are from v0.6 on, worse from v0.6.4 on; an older version keeps the ones it doesn't know, and
//                works as if they were on)
// v0.4 reads a v2 string fine (it only looks at `delay` and `debug`).
//
// Adding an option = one OPTIONS entry + its lang keys + its button in book.js openSettings (+ tests).

import { KINDS } from "./kinds.js";

export const TICKS_PER_SECOND = 20;
/** Shortest / longest delay the book and the slash commands accept (1 s … 24 h). */
export const MIN_DELAY = 1 * TICKS_PER_SECOND;
export const MAX_DELAY = 24 * 3600 * TICKS_PER_SECOND;
export const DEFAULT_DELAY = 1000; // 50 s = 1 in-game hour
/** Not a setting: the mark of a running check for older versions (versions.js); left behind if the world closed then. */
export const PROBE_KEY = "probe";

/**
 * @typedef {{
 *   id: string,
 *   type: "duration" | "bool",
 *   def: number | boolean,
 *   min?: number, max?: number,
 *   presets?: number[],
 *   label?: string,
 *   icon?: string,
 *   hidden?: boolean,
 *   stays?: boolean,
 * }} Option
 * min/max: what a stored value is clamped to when loading (the admin
 * `/scriptevent prankchest:delay <ticks>` may set less than MIN_DELAY, e.g. in tests).
 * stays: "Reset to defaults" leaves it as it is.
 */

/** @type {Option[]} */
export const OPTIONS = [
    {
        id: "delay",
        type: "duration",
        def: DEFAULT_DELAY,
        min: 1,
        max: MAX_DELAY,
        // 10 s · 30 s · 50 s (1 in-game hour) · 2 · 5 · 10 · 20 min (1 in-game day)
        presets: [200, 600, 1000, 2400, 6000, 12000, 24000],
        label: "prankchest.opt.delay",
        icon: "textures/items/clock_item",
    },
    {
        // the "item broke" sound at the chest when something is downgraded; off by default
        // (everyone nearby hears it, so it would give the chest away)
        id: "sound",
        type: "bool",
        def: false,
        label: "prankchest.opt.sound",
        icon: "textures/items/redstone_dust",
    },
    // One switch for each kind of chest (kinds.js). Off = every one of them is a normal chest until it is on again.
    // They stay: whoever has switched biting off must not get it back with a reset of the delay.
    { id: "worse", type: "bool", def: true, label: KINDS.worse.name, icon: "textures/items/redstone_dust", stays: true },
    { id: "bite", type: "bool", def: true, label: KINDS.bite.name, icon: "textures/items/bone", stays: true },
    { id: "shuffle", type: "bool", def: true, label: KINDS.shuffle.name, icon: "textures/items/stick", stays: true },
    { id: "debug", type: "bool", def: false, hidden: true },
];

const BY_ID = new Map(OPTIONS.map((o) => [o.id, o]));

export function optionById(id) {
    return BY_ID.get(id);
}

/** @returns {{ delay: number, sound: boolean, worse: boolean, bite: boolean, shuffle: boolean, debug: boolean } & Record<string, any>} */
export function defaults() {
    const out = {};
    for (const o of OPTIONS) out[o.id] = o.def;
    return /** @type {any} */ (out);
}

/** A stored value made valid for `opt`, or undefined if it can't be used. */
export function validValue(opt, value) {
    if (opt.type === "bool") return typeof value === "boolean" ? value : undefined;
    if (opt.type === "duration") {
        if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return undefined;
        const n = Math.round(value);
        return Math.min(opt.max ?? Infinity, Math.max(opt.min ?? 1, n));
    }
    return undefined;
}

/**
 * Parse the stored JSON (v1 or v2). Bad or missing values fall back to the defaults.
 * @param {unknown} raw the dynamic property value
 * @returns {{ values: ReturnType<typeof defaults>, extra: Record<string, any>, ok: boolean }}
 *   extra = keys this version doesn't know (kept when saving); ok = false if raw was unreadable
 */
export function parseStored(raw) {
    const values = defaults();
    /** @type {Record<string, any>} */
    const extra = {};
    if (raw === undefined || raw === null || raw === "") return { values, extra, ok: true };
    let obj;
    try {
        obj = typeof raw === "string" ? JSON.parse(raw) : undefined;
    } catch {
        obj = undefined;
    }
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return { values, extra, ok: false };
    for (const [k, v] of Object.entries(obj)) {
        if (k === "v" || k === PROBE_KEY) continue;
        const opt = BY_ID.get(k);
        if (!opt) {
            extra[k] = v;
            continue;
        }
        const ok = validValue(opt, v);
        if (ok !== undefined) values[k] = ok;
    }
    return { values, extra, ok: true };
}

/**
 * The JSON to store: v2, only what differs from the defaults, unknown keys kept.
 * @param {Record<string, any>} values
 * @param {Record<string, any>} [extra]
 */
export function serializeSettings(values, extra = {}) {
    /** @type {Record<string, any>} */
    const out = { v: 2 };
    for (const [k, v] of Object.entries(extra)) if (!BY_ID.has(k) && k !== "v") out[k] = v;
    for (const o of OPTIONS) {
        const v = validValue(o, values[o.id]);
        if (v !== undefined && v !== o.def) out[o.id] = v;
    }
    return JSON.stringify(out);
}

// ── Durations ──────────────────────────────────────────────────────────────────
/** What players type, in every language the add-on speaks — at least the units the book itself shows (unit-tested). */
const UNIT_WORDS = {
    3600: "h hr hrs hs hour hours ч час часа часов год година годину години годин hora horas heure heures std stunde stunden " +
        "ora ore godz godzina godzinę godziny godzin sa saat jam 時間 小时 小時 시간",
    60: "m min mins minute minutes м мин минута минуту минуты минут хв хвилина хвилину хвилини хвилин minuto minutos minuten " +
        "minuti minuta minutę minuty minut dk dakika menit mnt 分 分钟 分鐘 분",
    1: "s sec secs second seconds с сек секунда секунду секунды секунд секунди seg segs segundo segundos seconde secondes " +
        "sek sekunde sekunden secondo secondi sekunda sekundę sekundy sekund sn saniye detik dtk 秒 秒钟 秒鐘 초",
};
/** @type {Map<string, number>} */
const UNIT_SECONDS = new Map(Object.entries(UNIT_WORDS).flatMap(([n, words]) => words.split(" ").map((w) => /** @type {[string, number]} */ ([w, Number(n)]))));

/**
 * Seconds in what a player typed: `90`, `1,5`, `1.5`, `1:30`, `1:02:03`, `2m`, `1m30s`, `1 мин 30 с`, `1分30秒`,
 * `1h`, `1.5h`, `1h30`. undefined = not a duration.
 * @param {string} text
 */
export function parseSeconds(text) {
    // NFKC: the wide digits and colons of East Asian keyboards; \u0307: what is left of a Turkish İ in lower case
    const t = String(text ?? "").normalize("NFKC").trim().toLowerCase().replace(/\u0307/g, "").replace(/,/g, ".").replace(/\s+/g, " ");
    if (!t) return undefined;
    if (/^\d+(\.\d+)?$/.test(t) || /^\.\d+$/.test(t)) return Number(t);
    let m = /^(\d+):([0-5]?\d)$/.exec(t);
    if (m) return Number(m[1]) * 60 + Number(m[2]);
    m = /^(\d+):([0-5]?\d):([0-5]?\d)$/.exec(t);
    if (m) return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
    // "1h 30m", "1m30s", "2 мин", "1.5h" — every number needs a unit, each unit once, big → small. Only the last one can
    // do without: "1h30" is how French and Italian write it
    const re = /(\d+(?:\.\d+)?|\.\d+)\s*(\p{L}*)\.?\s*/gyu;
    let total = 0, last = Infinity, pos = 0, any = false;
    re.lastIndex = 0;
    while (pos < t.length) {
        re.lastIndex = pos;
        const g = re.exec(t);
        if (!g) return undefined;
        const unit = g[2] ? UNIT_SECONDS.get(g[2]) : re.lastIndex === t.length ? last / 60 : undefined;
        if (!unit || unit < 1 || unit >= last) return undefined;
        last = unit;
        total += Number(g[1]) * unit;
        pos = re.lastIndex;
        any = true;
    }
    return any ? total : undefined;
}

/**
 * Parse a delay typed in the book or after `/prankchest:delay`.
 * @param {string} text
 * @returns {{ ticks: number } | { error: "format" | "range" }}
 */
export function parseDelay(text) {
    const s = parseSeconds(text);
    if (s === undefined || !Number.isFinite(s)) return { error: "format" };
    const ticks = Math.round(s * TICKS_PER_SECOND);
    if (ticks < MIN_DELAY || ticks > MAX_DELAY) return { error: "range" };
    return { ticks };
}

/**
 * Units of `/prankchest:delay <number> [unit]` (the command parser can't pass "1:30" or "2m" as one
 * string, so the command takes a number and an optional unit; the book's custom field takes text).
 */
export const COMMAND_UNITS = { s: 1, sec: 1, m: 60, min: 60, h: 3600 };

/**
 * @param {number} amount
 * @param {string} [unit] a COMMAND_UNITS key, default seconds
 * @returns {{ ticks: number } | { error: "format" | "range" }}
 */
export function delayFromAmount(amount, unit = "s") {
    const mult = COMMAND_UNITS[unit];
    if (!mult || typeof amount !== "number" || !Number.isFinite(amount)) return { error: "format" };
    const ticks = Math.round(amount * mult * TICKS_PER_SECOND);
    if (ticks < MIN_DELAY || ticks > MAX_DELAY) return { error: "range" };
    return { ticks };
}

/** "1.5" for 1.5, "2" for 2 — at most one decimal, no trailing zero. */
function num(n) {
    const r = Math.round(n * 10) / 10;
    return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

/**
 * A duration split for display: 1000 → [[50, "s"]], 1800 → [[1, "min"], [30, "s"]],
 * 72000 → [[1, "h"]], 30 → [[1.5, "s"]]. Units: "h" | "min" | "s" (lang keys prankchest.time.*).
 * @param {number} ticks
 * @returns {[string, "h" | "min" | "s"][]}
 */
export function durationParts(ticks) {
    const total = Math.max(0, ticks) / TICKS_PER_SECOND;
    if (total < 60) return [[num(total), "s"]];
    const secs = Math.round(total);
    const h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60), s = secs % 60;
    /** @type {[string, "h" | "min" | "s"][]} */
    const out = [];
    if (h) out.push([String(h), "h"]);
    if (m) out.push([String(m), "min"]);
    if (s && !h) out.push([String(s), "s"]); // "1 h 0 min 5 s" is noise: hours show h + min
    if (!out.length) out.push(["0", "s"]);
    return out;
}

/**
 * The same as a RawMessage: { rawtext: [{translate:"prankchest.time.min",with:["1"]},{text:" "},…] }. The language file
 * puts number and unit together: "50 s" with a no-break space, or the game would split "delay: 50 / s" (retail
 * 1.26.70.3; vanilla does the same: "%s\u00a0%%"), and without any space in Korean.
 * @param {number} ticks
 */
export function durationRaw(ticks) {
    return { rawtext: durationParts(ticks).flatMap(([n, unit], i) => [...(i ? [{ text: " " }] : []), { translate: `prankchest.time.${unit}`, with: [n] }]) };
}

/** Plain English text (server console, logs): "1 min 30 s". */
export function durationText(ticks) {
    return durationParts(ticks).map(([n, u]) => `${n} ${u}`).join(" ");
}

/** In-game time a preset equals, if any: 1000 → "hour", 24000 → "day" (lang prankchest.delay.game_*). */
export function gameTimeName(ticks) {
    if (ticks === 1000) return "hour";
    if (ticks === 24000) return "day";
    return undefined;
}
