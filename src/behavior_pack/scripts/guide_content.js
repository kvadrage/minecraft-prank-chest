// P-Book page content — pure data and functions, no Minecraft imports (unit-testable).
//
// All text is in the resource pack's lang files (keys prankchest.book.* / prankchest.wbw.* …);
// this module decides what goes on which page and builds the "what becomes what" lines from
// the live downgrade table, so the book always shows the rules of the running game version
// (missing tiers are skipped there too). book.js turns pages into server-ui forms.
//
// Text values are RawMessage objects ({ text } / { translate, with } / { rawtext: [...] }).

import { GRASS, LOGS, DIRTS } from "./downgrades.js";

// ── RawMessage helpers ──────────────────────────────────────────────────────────
/** @param {any} x */
const asRaw = (x) => (typeof x === "string" ? { text: x } : x);
/** { translate: key } or { translate: key, with: { rawtext: [...] } } */
export function tr(key, ...args) {
    return args.length ? { translate: key, with: { rawtext: args.map(asRaw) } } : { translate: key };
}
export const txt = (text) => ({ text });
/** Concatenate RawMessages / strings. */
export function cat(...parts) {
    return { rawtext: parts.filter((p) => p !== undefined && p !== null && p !== "").map(asRaw) };
}
/**
 * Lines joined with newlines. Each break resets the formatting ("§r\n"): a colour code keeps going across a
 * newline in a form body (retail 1.26.70.3: the chest check's second line came out green after "§aЭто P-сундук.").
 */
export function lines(...parts) {
    const out = [];
    parts.filter(Boolean).forEach((p, i) => {
        if (i) out.push({ text: "§r\n" });
        out.push(asRaw(p));
    });
    return { rawtext: out };
}

// ── Glyphs the game's pixel font has ───────────────────────────────────────────
// A text element with one character the pixel font lacks is drawn entirely in a thin fallback font (retail
// 1.26.70.3, tested in chat): "•", "→", "✔", "✓", "▪", "►" switch; "∙", "»", "—", "…", "×", "≤", "«", "■" don't.
// Unit test: lang values only use characters known to stay in the pixel font.
// The space after the bullet doesn't break: the game wraps at spaces first, and a sentence without any (Japanese, Chinese)
// is one long word that moves to the next line and leaves the bullet alone on its own.
export const BULLET = "∙\u00a0";
export const ARROW = "»";

// ── Icons (paths of the game's textures, two of our own; not an API — a missing one only loses the picture) ──
export const ICON = {
    delay: "textures/items/clock_item",
    how: "textures/items/book_writable",
    wbw: "textures/items/diamond",
    safe: "textures/ui/icon_lock",
    tips: "textures/items/paper",
    craft: "textures/blocks/crafting_table_front",
    settings: "textures/ui/settings_glyph_color_2x",
    back: "textures/ui/arrow_left",
    next: "textures/ui/arrow_right",
    check: "textures/ui/check",
    custom: "textures/items/book_written",
    soundOn: "textures/prankchest/sound_on", // ours (tools/face/make_icons.py): the game has no pair that reads as on and off
    soundOff: "textures/prankchest/sound_off",
    reset: "textures/ui/refresh_light",
    version: "textures/items/name_tag",
    // the chests: what lies in the middle of their recipe
    worse: "textures/items/redstone_dust",
    bite: "textures/items/bone",
    shuffle: "textures/items/stick",
};

// ── Material colours (Bedrock formatting codes) ─────────────────────────────────
// Readable on the form panel (unit test: ≥ 3:1 with the colours retail 1.26.70.3 rendered). Emerald was §q
// (rendered #13A045, 3.8:1 and green on the grass that shows through the panel) → §a.
const COLOURS = [
    ["netherite", "§j"], ["diamond", "§s"], ["emerald", "§a"], ["lapis", "§t"], ["golden", "§p"], ["gold", "§p"],
    ["glistering", "§p"], ["iron", "§i"], ["chainmail", "§7"], ["copper", "§n"], ["quartz", "§h"], ["redstone", "§m"],
];
/** Formatting code for an item id's material, or "" */
export function colourOf(id) {
    const n = id.replace(/^minecraft:/, "");
    for (const [k, c] of COLOURS) if (n.includes(k)) return c;
    return "";
}

// ── "What becomes what" ────────────────────────────────────────────────────────
/**
 * Sections of the "what becomes what" chapter. `roots` are chain starts (short ids; a root
 * missing from the table — not in this game version — is skipped). `note` = an extra line.
 * Every explicit table entry must be shown by some chain or covered by a note (unit test).
 */
export const WBW_SECTIONS = [
    { id: "ingots", icon: "textures/items/diamond", roots: ["netherite_ingot", "diamond", "netherite_scrap", "emerald", "gold_nugget"] },
    { id: "ores", icon: "textures/blocks/diamond_ore", roots: ["ancient_debris", "deepslate_diamond_ore", "nether_gold_ore", "emerald_ore", "deepslate_emerald_ore"] },
    { id: "blocks", icon: "textures/blocks/gold_block", roots: ["raw_gold", "raw_gold_block", "netherite_block", "diamond_block", "emerald_block"] },
    { id: "food", icon: "textures/items/apple_golden", roots: ["enchanted_golden_apple", "golden_carrot", "glistering_melon_slice"] },
    { id: "tools", icon: "textures/items/diamond_pickaxe", roots: ["netherite_sword", "diamond_sword", "diamond_pickaxe", "golden_pickaxe", "golden_sword"], note: "prankchest.wbw.tools.note" },
    { id: "armor", icon: "textures/items/diamond_chestplate", roots: ["netherite_chestplate", "diamond_chestplate", "diamond_helmet", "chainmail_helmet", "golden_chestplate"], note: "prankchest.wbw.armor.note" },
    { id: "horse", icon: "textures/items/diamond_horse_armor", roots: ["netherite_horse_armor", "diamond_horse_armor", "netherite_nautilus_armor"] },
    { id: "stone", icon: "textures/blocks/stone", roots: ["stone", "oak_log", "dirt", "bucket"], note: "prankchest.wbw.stone.note" },
    { id: "other", icon: "textures/blocks/grass_side_carried", roots: [], note: "prankchest.wbw.other.note" },
];

const mc = (n) => (n.includes(":") ? n : `minecraft:${n}`);
const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

/** "logs" / "dirts" if `ids` is the whole random group of the scheme, else undefined. */
function groupOf(ids) {
    if (ids.length < 3) return undefined;
    const logs = LOGS.map(mc), dirts = DIRTS.map(mc);
    if (ids.every((i) => logs.includes(i))) return "logs";
    if (ids.every((i) => dirts.includes(i))) return "dirts";
    return undefined;
}

/**
 * Follow what `root` becomes, step by step, as far as the explicit table goes, then the
 * default rules.
 * @param {string} root full or short id
 * @param {Map<string, string[]>} table explicit downgrade table (buildTable)
 * @param {(id: string) => string[] | undefined} targetsOf all rules (targetsFor)
 * @returns {{ steps: string[][], end: "vanish" | "grass" | "logs" | "dirts" | null } | undefined}
 *   steps[0] = [root]; each further step = the possible items (one is picked at random);
 *   end = what happens after the last step (null: the line stops at a choice whose items go
 *   different ways — each continues on its own line); undefined if root isn't in this game
 */
export function chainOf(root, table, targetsOf) {
    const start = mc(root);
    if (!table.has(start)) {
        // a block the default rule turns into grass (dirt) still gets its line
        const t = targetsOf(start);
        return t && t.length === 1 && t[0] === GRASS ? { steps: [[start]], end: "grass" } : undefined;
    }
    /** @type {string[][]} */
    const steps = [[start]];
    const seen = new Set([start]);
    let cur = start;
    for (let i = 0; i < 16; i++) {
        const next = table.get(cur);
        if (!next) {
            const t = targetsOf(cur);
            if (t && t.length === 0) return { steps, end: "vanish" };
            if (t && t.length === 1 && t[0] === GRASS) return { steps, end: "grass" };
            const g = t ? groupOf(t) : undefined;
            return { steps, end: g ?? null };
        }
        const g = groupOf(next);
        if (g) return { steps, end: g };
        steps.push(next);
        // "diamond or gold" → their next steps differ: stop here, never imply gold → iron
        const after = (id) => table.get(id) ?? targetsOf(id) ?? [];
        if (next.length > 1 && !next.every((id) => sameSet(after(id), after(next[0])))) return { steps, end: null };
        cur = next[0];
        if (seen.has(cur)) break;
        seen.add(cur);
    }
    return { steps, end: null };
}

/**
 * One chain as a RawMessage: "§jNetherite Sword§r » §sDiamond Sword§r or §pGolden Sword§r » … » vanishes".
 * @param {{ steps: string[][], end: string | null }} c
 * @param {(id: string) => any} nameOf item id → RawMessage of its name (main.js: localizationKey)
 */
export function chainRaw(c, nameOf) {
    const parts = [];
    const name = (id) => {
        const col = colourOf(id);
        return col ? cat(col, nameOf(id), "§r") : nameOf(id);
    };
    c.steps.forEach((ids, i) => {
        if (i) parts.push(` §7${ARROW}§r `);
        ids.forEach((id, j) => {
            if (j) parts.push(" ", tr("prankchest.wbw.or"), " "); // lang values can't start/end with a space
            parts.push(name(id));
        });
    });
    if (c.end) {
        parts.push(` §7${ARROW}§r `);
        if (c.end === "vanish") parts.push(cat("§c", tr("prankchest.wbw.vanish"), "§r"));
        else if (c.end === "grass") parts.push(name(GRASS));
        else parts.push(tr(`prankchest.wbw.any_${c.end === "logs" ? "log" : "dirt"}`));
    }
    return cat(...parts);
}

/**
 * The lines of a "what becomes what" section.
 * @returns {any[]} RawMessages
 */
export function sectionLines(section, table, targetsOf, nameOf) {
    const out = [];
    for (const r of section.roots) {
        const c = chainOf(r, table, targetsOf);
        if (c) out.push(chainRaw(c, nameOf));
    }
    if (section.note) out.push(cat("§7", tr(section.note), "§r"));
    return out;
}

/** Every table key some section shows in a chain (for the coverage test and the status page). */
export function shownIds(table, targetsOf) {
    const shown = new Set();
    for (const s of WBW_SECTIONS) {
        for (const r of s.roots) {
            const c = chainOf(r, table, targetsOf);
            if (c) for (const step of c.steps) for (const id of step) shown.add(id);
        }
    }
    return shown;
}

// ── The chests that bite and shuffle ────────────────────────────────────────────
/** How to craft them. In Creative this is on a page of its own. */
export const RECIPES = { bite: "prankchest.chomper.craft", shuffle: "prankchest.shuffler.craft" };
/**
 * One page each: what it does, that it costs nothing, how to open it safely, what keeps it quiet, the recipe. `on`: a line that
 * says nothing while these chests are switched off; `admin`: one for those who also have the switch there; `room`: one that makes
 * room in Creative for the button that hands out the chest. Either way at most 16 rows on a phone, buttons above the switch
 * included, or the switch is out of sight (languages.test.mjs).
 * @type {Record<"bite" | "shuffle", { key: string, admin?: boolean, on?: boolean, room?: boolean }[]>}
 */
export const KIND_PAGES = {
    bite: [
        { key: "prankchest.chomper.tap" }, { key: "prankchest.chomper.eye" }, { key: "prankchest.chomper.sneak", on: true },
        { key: "prankchest.chomper.bone" }, { key: RECIPES.bite, room: true },
        { key: "prankchest.chomper.again", admin: true, on: true, room: true },
    ],
    shuffle: [
        { key: "prankchest.shuffler.what" }, { key: "prankchest.shuffler.smile" }, { key: "prankchest.shuffler.free" },
        { key: "prankchest.shuffler.sneak", on: true }, { key: RECIPES.shuffle, room: true },
    ],
};

// ── Static chapters ─────────────────────────────────────────────────────────────
/**
 * Pages of "How it works", in order; each line is a lang key. `admin` lines are only for operators,
 * `other` is what everyone else reads instead (no delay value; nothing that helps to find a P-chest).
 * @type {{ key: string, admin?: boolean, other?: string }[][]}
 */
export const HOW_PAGES = [
    [{ key: "prankchest.how.1.craft" }, { key: "prankchest.how.1.look" }, { key: "prankchest.how.1.place" }],
    [{ key: "prankchest.how.2.worse", admin: true, other: "prankchest.how.2.worse_any" }, { key: "prankchest.how.2.once" },
        { key: "prankchest.how.2.again" }, { key: "prankchest.how.2.inside" }, { key: "prankchest.how.2.topped" }],
    [{ key: "prankchest.how.3.joined" }, { key: "prankchest.how.3.break", admin: true }, { key: "prankchest.how.3.piston" },
        { key: "prankchest.how.3.hopper" }, { key: "prankchest.how.3.far" }],
];
export const SAFE_LINES = [
    "prankchest.safe.shulker", "prankchest.safe.eggs", "prankchest.safe.buckets", "prankchest.safe.grass",
    "prankchest.safe.all_ours", "prankchest.safe.joined",
];
/** Tips; `admin` ones only for operators. */
export const TIP_LINES = [
    { key: "prankchest.tips.members", admin: true },
    { key: "prankchest.tips.mark" },
    { key: "prankchest.tips.check", admin: true },
    { key: "prankchest.tips.book", admin: true },
    { key: "prankchest.tips.shulker" },
];

/** Settings → Version: how to update (the game keeps the old version switched on until it is removed). */
export const UPDATE_STEPS = ["prankchest.version.step1", "prankchest.version.step2", "prankchest.version.step3", "prankchest.version.step4"];
/** The window an operator gets when a version before 0.5.2 is active in the world too. */
export const TWO_VERSIONS_STEPS = ["prankchest.two.step1", "prankchest.two.step2", "prankchest.two.step3", "prankchest.two.step4"];

/** Every lang key this module can produce (dynamic ones included) — for the lang-file test. */
export function langKeys() {
    const keys = new Set(["prankchest.wbw.or", "prankchest.wbw.vanish", "prankchest.wbw.any_log", "prankchest.wbw.any_dirt"]);
    for (const s of WBW_SECTIONS) {
        keys.add(`prankchest.wbw.${s.id}`);
        if (s.note) keys.add(s.note);
    }
    for (const p of HOW_PAGES) for (const l of p) {
        keys.add(l.key);
        if (l.other) keys.add(l.other);
    }
    for (const page of Object.values(KIND_PAGES)) for (const l of page) keys.add(l.key);
    for (const k of SAFE_LINES) keys.add(k);
    for (const t of TIP_LINES) keys.add(t.key);
    for (const k of [...UPDATE_STEPS, ...TWO_VERSIONS_STEPS]) keys.add(k);
    return keys;
}
