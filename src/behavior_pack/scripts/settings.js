// Settings — pure data and functions, no Minecraft imports (unit-testable).
//
// main.js keeps one mutable `settings` object ({ delay, sound, debug }) and stores it in the
// world dynamic property `prankchest:settings` as JSON:
//   v1 (≤ v0.4): {"delay":1000,"debug":false}
//   v2 (v0.5+):  {"v":2, …only the values that differ from the defaults…, …unknown keys kept…}
// v0.4 reads a v2 string fine (it only looks at `delay` and `debug`).
//
// Adding an option = one OPTIONS entry + its lang keys (+ a test). The settings form in
// book.js lists every OPTIONS entry that isn't `hidden`.

export const TICKS_PER_SECOND = 20;
/** Shortest / longest delay the book and the slash commands accept (1 s … 24 h). */
export const MIN_DELAY = 1 * TICKS_PER_SECOND;
export const MAX_DELAY = 24 * 3600 * TICKS_PER_SECOND;
export const DEFAULT_DELAY = 1000; // 50 s = 1 in-game hour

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
 * }} Option
 * min/max: what a stored value is clamped to when loading (the admin
 * `/scriptevent prankchest:delay <ticks>` may set less than MIN_DELAY, e.g. in tests).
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
    { id: "debug", type: "bool", def: false, hidden: true },
];

const BY_ID = new Map(OPTIONS.map((o) => [o.id, o]));

export function optionById(id) {
    return BY_ID.get(id);
}

/** @returns {{ delay: number, sound: boolean, debug: boolean } & Record<string, any>} */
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
        if (k === "v") continue;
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
const UNIT_SECONDS = {
    h: 3600, hr: 3600, hrs: 3600, hour: 3600, hours: 3600, ч: 3600, час: 3600, часа: 3600, часов: 3600,
    m: 60, min: 60, mins: 60, minute: 60, minutes: 60, м: 60, мин: 60, минута: 60, минуты: 60, минут: 60,
    s: 1, sec: 1, secs: 1, second: 1, seconds: 1, с: 1, сек: 1, секунда: 1, секунды: 1, секунд: 1,
};

/**
 * Seconds in what a player typed: `90`, `1,5`, `1.5`, `1:30`, `1:02:03`, `2m`, `1m30s`, `1 мин 30 с`,
 * `1h`, `1.5h`. undefined = not a duration.
 * @param {string} text
 */
export function parseSeconds(text) {
    const t = String(text ?? "").trim().toLowerCase().replace(/,/g, ".").replace(/\s+/g, " ");
    if (!t) return undefined;
    if (/^\d+(\.\d+)?$/.test(t) || /^\.\d+$/.test(t)) return Number(t);
    let m = /^(\d+):([0-5]?\d)$/.exec(t);
    if (m) return Number(m[1]) * 60 + Number(m[2]);
    m = /^(\d+):([0-5]?\d):([0-5]?\d)$/.exec(t);
    if (m) return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
    // "1h 30m", "1m30s", "2 мин", "1.5h" — every number needs a unit, each unit once, big → small
    const re = /(\d+(?:\.\d+)?|\.\d+)\s*([a-zа-яё]+)\.?\s*/gy;
    let total = 0, last = Infinity, pos = 0, any = false;
    re.lastIndex = 0;
    while (pos < t.length) {
        re.lastIndex = pos;
        const g = re.exec(t);
        if (!g) return undefined;
        const unit = UNIT_SECONDS[g[2]];
        if (!unit || unit >= last) return undefined;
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
 * 72000 → [[1, "h"]], 30 → [[1.5, "s"]]. Units: "h" | "min" | "s" (lang keys prankchest.unit.*).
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
 * The same as a RawMessage: { rawtext: [{text:"1 "},{translate:"prankchest.unit.min"},{text:" 30 "},…] }.
 * @param {number} ticks
 */
export function durationRaw(ticks) {
    const rawtext = [];
    // a no-break space keeps the number with its unit when the game wraps a line (retail 1.26.70.3 split
    // "delay: 50 / s"); vanilla lang does the same ("%s\u00a0%%")
    durationParts(ticks).forEach(([n, unit], i) => {
        rawtext.push({ text: `${i ? " " : ""}${n}\u00a0` }, { translate: `prankchest.unit.${unit}` });
    });
    return { rawtext };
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
