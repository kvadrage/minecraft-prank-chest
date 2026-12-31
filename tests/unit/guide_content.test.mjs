// Unit tests for src/behavior_pack/scripts/guide_content.js (P-Book pages) and the lang files.
// Run: node --test tests/unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { buildTable, targetsFor, STONE_BLOCKS, WOOD_BLOCKS, EMPTY_BUCKETS } from "../../src/behavior_pack/scripts/downgrades.js";
import {
    chainOf, chainRaw, sectionLines, shownIds, WBW_SECTIONS, langKeys, colourOf, tr, cat, lines, BULLET, ARROW,
} from "../../src/behavior_pack/scripts/guide_content.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const mc = (n) => `minecraft:${n}`;
const { table } = buildTable(() => true);
const BLOCKS = new Set([...STONE_BLOCKS, ...WOOD_BLOCKS, "dirt", "grass_block", "brick_block", "deepslate", "stone",
    "netherrack", "coal_ore", "lapis_block", "lapis_ore", "deepslate_lapis_ore", "copper_block", "raw_copper_block"].map(mc));
const isBlock = (id) => BLOCKS.has(id) || /_(ore|block)$/.test(id);
const targets = (id) => targetsFor(id, table, isBlock);
const nameOf = (id) => ({ text: id.replace("minecraft:", "") });

/** RawMessage → plain text (lang keys shown as <key>). */
function flat(m) {
    if (typeof m === "string") return m;
    if (m.text !== undefined) return m.text;
    if (m.translate) return `<${m.translate}>`;
    if (m.rawtext) return m.rawtext.map(flat).join("");
    return "";
}

test("netherite sword: diamond or gold — the line stops there (they go different ways)", () => {
    const c = chainOf("netherite_sword", table, targets);
    assert.deepEqual(c.steps, [[mc("netherite_sword")], [mc("diamond_sword"), mc("golden_sword")]]);
    assert.equal(c.end, null);
    assert.equal(flat(chainRaw(c, nameOf)).replace(/§./g, ""), "netherite_sword » diamond_sword <prankchest.wbw.or> golden_sword");
    const d = chainOf("diamond_sword", table, targets);
    assert.deepEqual(d.steps.map((s) => s[0].replace("minecraft:", "")),
        ["diamond_sword", "iron_sword", "copper_sword", "stone_sword", "wooden_sword", "stick"]);
    assert.equal(d.end, "vanish");
    assert.equal(flat(chainRaw(d, nameOf)).replace(/§./g, ""), "diamond_sword » iron_sword » copper_sword » stone_sword » wooden_sword » stick » <prankchest.wbw.vanish>");
});

test("a choice whose items go the same way continues (nautilus armor: both vanish)", () => {
    const c = chainOf("netherite_nautilus_armor", table, targets);
    assert.deepEqual(c.steps[1], [mc("diamond_nautilus_armor"), mc("golden_nautilus_armor")]);
    assert.equal(c.end, "vanish");
});

test("no line claims a step the rules don't make", () => {
    for (const s of WBW_SECTIONS) {
        for (const r of s.roots) {
            const c = chainOf(r, table, targets);
            if (!c) continue;
            for (let i = 0; i + 1 < c.steps.length; i++) {
                for (const id of c.steps[i]) {
                    assert.deepEqual([...(table.get(id) ?? targets(id))].sort(), [...c.steps[i + 1]].sort(), `${r}: ${id}`);
                }
            }
        }
    }
});

test("every configured root yields a line on the newest game (dirt → grass too)", () => {
    for (const s of WBW_SECTIONS) for (const r of s.roots) assert.ok(chainOf(r, table, targets), `${s.id}: ${r}`);
    assert.deepEqual(chainOf("dirt", table, targets), { steps: [[mc("dirt")]], end: "grass" });
});

test("chains stop at a random group (stone → any log) and at grass", () => {
    const ore = chainOf("ancient_debris", table, targets);
    assert.equal(ore.steps.at(-1)[0], mc("stone"));
    assert.equal(ore.end, "logs");
    const stone = chainOf("stone", table, targets);
    assert.deepEqual(stone.steps, [[mc("stone")]]);
    assert.equal(stone.end, "logs");
    const log = chainOf("oak_log", table, targets);
    assert.equal(log.end, "dirts");
    assert.equal(chainOf("bucket", table, targets).end, "vanish"); // bucket → stick → vanishes
    const block = chainOf("diamond_block", table, targets);
    assert.equal(block.steps.at(-1)[0], mc("brick_block"));
    assert.equal(block.end, "grass");
});

test("roots missing from this game version are skipped", () => {
    const old = buildTable((id) => !/spear|copper_(sword|pickaxe|axe|shovel|hoe|helmet|chestplate|leggings|boots|horse)|nautilus/.test(id)).table;
    const t2 = (id) => targetsFor(id, old, isBlock);
    assert.equal(chainOf("netherite_nautilus_armor", old, t2), undefined);
    const c = chainOf("diamond_sword", old, t2);
    assert.ok(!c.steps.flat().includes(mc("copper_sword")), "copper tier skipped");
    const horse = WBW_SECTIONS.find((s) => s.id === "horse");
    assert.equal(sectionLines(horse, old, t2, nameOf).length, 2);
});

test("every explicit downgrade is shown in a chain or covered by a section note", () => {
    // Shown is what a row goes on from. The last items of a row that stops at a choice ("diamond or golden sword") are only
    // named there: what becomes of them needs a row of its own.
    const chains = WBW_SECTIONS.flatMap((s) => s.roots).map((r) => chainOf(r, table, targets)).filter(Boolean);
    const shown = new Set(chains.flatMap((c) => (c.end ? c.steps : c.steps.slice(0, -1)).flat()));
    // A note covers only what it names. It sends the reader to other rows (axes, shovels and hoes go like the pickaxe, spears
    // like the sword, leggings and boots like the chestplate): those have to be there.
    const byNote = (id) => {
        const n = id.replace("minecraft:", "");
        return ["axe", "shovel", "hoe", "spear", "leggings", "boots"].some((t) => n.endsWith(`_${t}`)) ||
            ["netherite_pickaxe", "netherite_helmet", "golden_helmet"].includes(n) /* like the sword and the chestplates above them */ ||
            STONE_BLOCKS.includes(n) || WOOD_BLOCKS.includes(n) || (EMPTY_BUCKETS.includes(n) && n !== "bucket");
    };
    const missing = [...table.keys()].filter((id) => !shown.has(id) && !byNote(id));
    assert.deepEqual(missing, []);
});

test("every section has lines; 'other' is a note only", () => {
    for (const s of WBW_SECTIONS) {
        const ls = sectionLines(s, table, targets, nameOf);
        assert.ok(ls.length >= 1, s.id);
        assert.ok(ls.length <= 6, `${s.id}: ${ls.length} lines — keep a page readable on a tablet`);
    }
});

// Text colours as retail Minecraft 1.26.70.3 (Android) rendered them in the P-Book forms, measured on the
// 2026-12-12 screenshots (client-emulation task): the translucent form panel is #2A323A over the sky
// (#171C11 over grass; a bright backdrop like snow makes it lighter), a button #C6C6C6 with #4C4C4C text.
// Material codes render differently from their documented hex — some brighter (§t #21497B → #577BFE,
// §j #443A3B → #8F727D), some darker (§i #CECACA → #A9B3B7) — so only measured colours count here.
const RENDERED = { "§p": "#FEBE1E", "§s": "#5FEBFE", "§n": "#C77363", "§j": "#8F727D", "§c": "#FE5454", "§i": "#A9B3B7",
    "§t": "#577BFE", "§h": "#D8CBB8", "§7": "#AAAAAA", "§a": "#54FF54", "§q": "#13A045", "§2": "#00AA00" };
const PANEL = "#2A323A", BUTTON = "#C6C6C6";
function contrast(a, b) {
    const lum = (hex) => {
        const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
            .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
    };
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}

test("calibration: the formula reproduces what the retail run found (grey caption 1.36:1, button text 5:1)", () => {
    assert.ok(contrast(RENDERED["§7"], BUTTON) < 1.5, "grey caption on a button (the old delay presets)");
    assert.ok(contrast(RENDERED["§2"], BUTTON) < 2, "green tick on a button");
    assert.ok(contrast("#4C4C4C", BUTTON) > 4.5, "default button text");
});

test("every colour in the 'what becomes what' pages reaches 3:1 on the sky-backed panel (a minimum, not a guarantee)", () => {
    const codes = new Set(["§7", "§c"]); // arrows and "vanishes"
    for (const id of shownIds(table, targets)) if (colourOf(id)) codes.add(colourOf(id));
    for (const s of WBW_SECTIONS) if (s.note) codes.add("§7");
    for (const c of codes) {
        assert.ok(RENDERED[c], `${c}: not measured on a real client — check it there before using it`);
        assert.ok(contrast(RENDERED[c], PANEL) >= 3, `${c} ${RENDERED[c]}: ${contrast(RENDERED[c], PANEL).toFixed(2)}:1`);
    }
    assert.equal(colourOf(mc("emerald")), "§a", "emerald: bright green, not §q");
});

test("the signs the code itself puts into the book are in the game's pixel font", () => {
    // one character the font lacks puts the whole page into a thin fallback font; "•", "→", "✔" are such characters.
    // The lang files are checked in languages.test.mjs.
    assert.equal(BULLET, "∙\u00a0"); // the space must not break: see BULLET
    assert.equal(ARROW, "»");
});

test("material colours", () => {
    assert.equal(colourOf(mc("netherite_ingot")), "§j");
    assert.equal(colourOf(mc("diamond_sword")), "§s");
    assert.equal(colourOf(mc("golden_apple")), "§p");
    assert.equal(colourOf(mc("raw_iron")), "§i");
    assert.equal(colourOf(mc("stick")), "");
});

test("RawMessage helpers", () => {
    assert.deepEqual(tr("a"), { translate: "a" });
    assert.deepEqual(tr("a", "x", { translate: "b" }), { translate: "a", with: { rawtext: [{ text: "x" }, { translate: "b" }] } });
    assert.deepEqual(cat("a", undefined, "", { text: "b" }), { rawtext: [{ text: "a" }, { text: "b" }] });
    // every line break resets the formatting (a colour code keeps going across "\n" in a form body)
    assert.deepEqual(lines("a", "b"), { rawtext: [{ text: "a" }, { text: "§r\n" }, { text: "b" }] });
});

// ── Lang files ─────────────────────────────────────────────────────────────────
const TEXTS = join(ROOT, "src/resource_pack/texts");
const LANGS = JSON.parse(readFileSync(join(TEXTS, "languages.json"), "utf8"));

function readLang(code) {
    const out = new Map();
    for (const line of readFileSync(join(TEXTS, `${code}.lang`), "utf8").split("\n")) {
        if (!line.trim() || line.startsWith("##")) continue;
        const i = line.indexOf("=");
        assert.ok(i > 0, `${code}: bad line ${line}`);
        out.set(line.slice(0, i), line.slice(i + 1));
    }
    return out;
}

/** prankchest.* keys used as string literals in the scripts and item files, plus the dynamic ones. */
function usedKeys() {
    const keys = new Set(langKeys());
    const scan = (dir) => {
        for (const f of readdirSync(dir, { withFileTypes: true })) {
            const p = join(dir, f.name);
            if (f.isDirectory()) scan(p);
            else if (/\.(js|json)$/.test(f.name)) {
                for (const m of readFileSync(p, "utf8").matchAll(/"(prankchest\.[a-z0-9_.]+)"/g)) keys.add(m[1]);
                for (const m of readFileSync(p, "utf8").matchAll(/`(prankchest\.[a-z0-9_.]+)\$\{/g)) keys.add(`${m[1]}*`);
            }
        }
    };
    scan(join(ROOT, "src/behavior_pack"));
    return keys;
}

test("every lang key the pack uses exists in every language", () => {
    const keys = [...usedKeys()];
    const dynamic = keys.filter((k) => k.endsWith("*"));
    const fixed = keys.filter((k) => !k.endsWith("*"));
    for (const code of LANGS) {
        const lang = readLang(code);
        const missing = fixed.filter((k) => !lang.has(k));
        assert.deepEqual(missing, [], `${code} misses keys`);
        for (const d of dynamic) {
            const prefix = d.slice(0, -1);
            assert.ok([...lang.keys()].some((k) => k.startsWith(prefix)), `${code}: nothing for ${d}`);
        }
    }
});

test("every rule there is a text for is on a page of the book", () => {
    const pages = langKeys(), older = ["tips.inspect", "safe.ours", "safe.before", "how.2.delay", "how.2.delay_any", "how.2.added", "how.3.double", "how.3.unloaded", // on the pages of 0.5.2
        "chomper.tap", "chomper.sneak", "chomper.bone", "chomper.again"].map((k) => `prankchest.${k}`); // … and of 0.6.3
    const texts = [...readLang("en_US").keys()].filter((k) => /^prankchest\.(how|safe|tips|wbw|chomper|shuffler)\./.test(k) && !/\.(title|intro)$/.test(k));
    assert.ok(texts.length > 30);
    assert.deepEqual(texts.filter((k) => !pages.has(k)).sort(), older.sort());
});

test("dynamic keys resolve: units, delay errors, in-game times, what the chest check says", () => {
    for (const code of LANGS) {
        const lang = readLang(code);
        for (const k of ["prankchest.time.s", "prankchest.time.min", "prankchest.time.h", "prankchest.delay.error.format",
            "prankchest.delay.error.range", "prankchest.delay.game_hour", "prankchest.delay.game_day",
            ...["bite", "shuffle", "plain", "other_worse", "other_bite", "other_bites", "other_shuffle", "other_plain"].map((x) => `prankchest.check.${x}`),
            ...["off", "lid", "hopper"].map((x) => `prankchest.quiet.${x}`)]) {
            assert.ok(lang.has(k), `${code}: ${k}`);
        }
    }
});

test("all languages have the same keys, and the same number of %s in each", () => {
    const [first, ...rest] = LANGS;
    const a = readLang(first);
    for (const code of rest) {
        const b = readLang(code);
        assert.deepEqual([...b.keys()].sort(), [...a.keys()].sort(), `${code} vs ${first}`);
        for (const [k, v] of a) {
            const n = (s) => (s.match(/%s/g) ?? []).length;
            assert.equal(n(b.get(k)), n(v), `${code} ${k}: placeholders`);
        }
    }
});

test("lang values have no leading/trailing spaces (Bedrock may trim them)", () => {
    for (const code of LANGS) {
        for (const [k, v] of readLang(code)) assert.equal(v, v.trim(), `${code} ${k}`);
    }
});

test("Russian texts call it «P-сундук», never «сундук-ловушка» (that is the vanilla Trapped Chest)", () => {
    for (const [k, v] of readLang("ru_RU")) assert.ok(!/ловушк/i.test(v), `${k}: ${v}`);
});

test("item names are lang keys that read as the English name: a dedicated server shows the key itself", () => {
    // BDS fills item names into vanilla command feedback (/give, …) from its own English table, which has no
    // add-on keys, so it prints the display_name value as is. Retail 1.26.70.3 on BDS 1.26.70.3 showed
    // «Вы получили prankchest.item.prank_chest * 1» (and «Вы получили Chest * 1» for a vanilla chest).
    // With the English name as the key, the server prints "P-Chest"; clients still translate it from the RP.
    const dir = join(ROOT, "src/behavior_pack/items");
    const en = readLang("en_US");
    const named = [];
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".json"))) {
        const key = JSON.parse(readFileSync(join(dir, f), "utf8"))["minecraft:item"].components["minecraft:display_name"]?.value;
        if (key === undefined) continue;
        named.push(key);
        assert.equal(en.get(key), key, `${f}: the key "${key}" must read as its English name`);
        assert.ok(!/\s|=/.test(key), `${f}: a lang key can't hold spaces or '='`);
        for (const code of LANGS) assert.ok(readLang(code).get(key), `${code}: ${key}`);
    }
    assert.deepEqual(named.sort(), ["P-Book", "P-Chest", "P-Chomper", "P-Shuffler"]);
    const ru = readLang("ru_RU");
    assert.deepEqual(named.map((k) => ru.get(k)), ["P-книга", "P-сундук", "P-кусака", "P-путаник"]); // the owner's names
});

test("the P-Book item: vanilla written-book icon, hidden from the creative inventory, one per stack", () => {
    const b = JSON.parse(readFileSync(join(ROOT, "src/behavior_pack/items/prank_book.json"), "utf8"))["minecraft:item"];
    assert.equal(b.description.identifier, "prankchest:book");
    assert.equal(b.description.menu_category.category, "none");
    assert.equal(b.components["minecraft:icon"].textures.default, "book_written");
    assert.equal(b.components["minecraft:max_stack_size"], 1);
    assert.equal(b.components["minecraft:display_name"].value, "P-Book");
    assert.equal(b.components["minecraft:glint"], true, "the shimmer of a written book");
    assert.equal(b.components["minecraft:interact_button"], "action.interact.read", "touch button «Читать» / Read");
    // the vanilla lang shipped with the E2E server (if downloaded) must know that key
    const vanilla = ["1.26.13.1", "1.26.66.1"].map((v) => join(ROOT, `tests/e2e/.data-${v}/resource_packs/vanilla/texts`)).find(existsSync);
    if (vanilla) {
        for (const code of ["ru_RU", "en_US"]) {
            const text = readFileSync(join(vanilla, `${code}.lang`), "utf8");
            assert.ok(/^action\.interact\.read=\S/m.test(text), `${code}: action.interact.read`);
        }
    }
});
