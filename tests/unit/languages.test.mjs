// The add-on's texts in every language: complete, showable by the game, and in the game's own words.
// (Whether they read well is for people: docs/v0.5.2-DESIGN.md §5.)
// Run: node --test tests/unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDelay, parseSeconds, OPTIONS, durationParts } from "../../src/behavior_pack/scripts/settings.js";
import { HOW_PAGES, KIND_PAGES, SAFE_LINES, TIP_LINES, WBW_SECTIONS } from "../../src/behavior_pack/scripts/guide_content.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const TEXTS = join(HERE, "../../src/resource_pack/texts");
const LANGS = JSON.parse(readFileSync(join(TEXTS, "languages.json"), "utf8"));
const WORDS = JSON.parse(readFileSync(join(HERE, "game_words.json"), "utf8"));
/** Lines worded differently than in a release under the same key, because the old wording does no harm: the wording that was judged. */
const REWORDED = JSON.parse(readFileSync(join(HERE, "reworded.json"), "utf8"));
/** What the game's language list has (1.26.71.1). */
const GAME = ["en_US", "en_GB", "de_DE", "es_ES", "es_MX", "fr_FR", "fr_CA", "it_IT", "ja_JP", "ko_KR", "pt_BR", "pt_PT", "ru_RU", "zh_CN", "zh_TW",
    "nl_NL", "bg_BG", "cs_CZ", "da_DK", "el_GR", "fi_FI", "hu_HU", "id_ID", "nb_NO", "pl_PL", "sk_SK", "sv_SE", "tr_TR", "uk_UA"];
/** Shown in the game's thin fallback font, as all of the game's own texts are in these languages. */
const EAST_ASIAN = ["ja_JP", "ko_KR", "zh_CN", "zh_TW"];
/** What the delay field offers as examples for 2 min, 1 min 30 s and 1 h, where "2m, 1m30s, 1h" isn't what people type. */
const EXAMPLES = {
    ru_RU: ["2м", "1м30с", "1ч"], uk_UA: ["2 хв", "1 хв 30 с", "1 год"], tr_TR: ["2 dk", "1 dk 30 sn", "1 sa"], id_ID: ["2 menit", "1 menit 30 detik", "1 jam"],
    ja_JP: ["2分", "1分30秒", "1時間"], ko_KR: ["2분", "1분 30초", "1시간"], zh_CN: ["2分", "1分30秒", "1小时"], zh_TW: ["2分", "1分30秒", "1小時"],
};

function readLang(code) {
    const out = new Map();
    for (const line of readFileSync(join(TEXTS, `${code}.lang`), "utf8").split("\n")) {
        if (!line.trim() || line.startsWith("##")) continue;
        const i = line.indexOf("=");
        assert.ok(i > 0, `${code}: bad line ${line}`);
        assert.ok(!out.has(line.slice(0, i)), `${code}: ${line.slice(0, i)} twice`);
        out.set(line.slice(0, i), line.slice(i + 1));
    }
    return out;
}
const EN = readLang("en_US");
const each = (fn) => { for (const code of LANGS) fn(code, readLang(code), WORDS[code]); };
const all = (text, re) => text.match(re) ?? [];
const git = (...a) => execFileSync("git", ["-C", HERE, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 26 });
const OWN = JSON.parse(readFileSync(join(HERE, "../../src/behavior_pack/manifest.json"), "utf8")).header.version;
/**
 * The versions that went to players before this one, or as this one: by their number, for one of them may have come from another
 * branch. (v0.1.0 never worked in the game; a build tagged -internal went to nobody but the owner.)
 */
const releases = () => {
    const later = (tag) => { const v = tag.match(/\d+/g).map(Number), i = OWN.findIndex((n, j) => n !== v[j]); return i >= 0 && v[i] > OWN[i]; };
    try {
        return git("tag", "--list", "v*").split("\n").filter((x) => /^v\d+\.\d+\.\d+/.test(x) && x !== "v0.1.0" && !x.endsWith("-internal") && !later(x));
    } catch { return []; /* not a git repository */ }
};
const releasedLanguages = (tag) => git("ls-tree", "--name-only", "--full-tree", `${tag}:src/resource_pack/texts`).split("\n").filter((f) => f.endsWith(".lang")).map((f) => f.slice(0, -5));
const released = (tag, code = "en_US") => git("show", `${tag}:src/resource_pack/texts/${code}.lang`).split("\n").filter((l) => /^[^#=]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]);
/** The same as in English on purpose: numbers, units, and words a language shares with English. */
const SHARED = /^prankchest\.(delay\.custom\.placeholder|time\.\w+|unit\.\w+|two\.ok|version\.title|book\.btn\.tips|tips\.title)$/;

test("languages.json names every file there is, and only languages the game has", () => {
    assert.deepEqual(readdirSync(TEXTS).filter((f) => f.endsWith(".lang")).map((f) => f.slice(0, -5)).sort(), [...LANGS].sort());
    assert.deepEqual(LANGS.filter((c) => !GAME.includes(c)), []);
    assert.deepEqual(LANGS.filter((c) => !WORDS[c]), [], "add the language to game_words.json");
});

test("every text exists in every language, with the same placeholders and colour codes", () => {
    each((code, lang) => {
        assert.deepEqual([...lang.keys()], [...EN.keys()], `${code}: the same keys in the same order as en_US`);
        for (const [k, en] of EN) {
            const v = lang.get(k);
            assert.ok(v, `${code} ${k}: empty`);
            // the values come in the order of the English text; a language that needs another order has to be reworded
            assert.deepEqual(all(v, /%[^ ]?/g).map((p) => p.slice(0, 2)), all(en, /%[^ ]?/g).map((p) => p.slice(0, 2)), `${code} ${k}: placeholders`);
            assert.deepEqual(all(v, /§./g), all(en, /§./g), `${code} ${k}: colour codes`);
            assert.deepEqual(all(v, /\/prankchest:\w+/g), all(en, /\/prankchest:\w+/g), `${code} ${k}: commands`);
        }
    });
});

test("nothing is left in English", (t) => {
    // New texts are English in every language but Russian until they have settled. Such a build can be tried out, so this only
    // counts as "todo"; before a release `npm test` has to say "todo 0".
    // Also an English text that has been reworded since: any wording it has ever had is English.
    const left = new Map(), bare = (text) => text.replace(/^§7\[[^\]]*\]§r /, ""); // the prefix is translated already
    const english = new Map([...EN].map(([k, v]) => [k, new Set([bare(v)])]));
    try {
        for (const line of git("log", "--format=", "-p", "--", ":(top)src/resource_pack/texts/en_US.lang").split("\n")) {
            const [, k, v] = /^[-+]([^#=]+)=(.*)$/.exec(line) ?? [];
            english.get(k)?.add(bare(v));
        }
    } catch { /* not a git repository */ }
    each((code, lang) => {
        if (!code.startsWith("en_")) for (const [k, v] of lang) if (english.get(k).has(bare(v)) && !SHARED.test(k)) left.set(k, [...(left.get(k) ?? []), code]);
    });
    if (left.size) t.todo(`${left.size} texts wait for their translation, e.g. ${[...left.keys()].slice(0, 3).join(", ")}`);
    assert.deepEqual([...left.keys()], []);
});

test("no text of a released version is gone, and each still takes the same values", (t) => {
    // A server can run a released behavior pack with this resource pack. Without its texts its P-Book would show their keys.
    const tags = releases();
    if (!tags.length) return t.skip("no release tags in this copy");
    for (const tag of tags) for (const [k, v] of released(tag)) {
        assert.equal(EN.has(k) ? all(EN.get(k), /%s/g).length : "gone", all(v, /%s/g).length, `${tag}: ${k}`);
    }
});

/** Lines that say something else since a release, or say it right at last: the old key (kept for that release) → the new one. */
const CORRECTED = {
    "prankchest.how.2.delay": "prankchest.how.2.worse", "prankchest.how.2.delay_any": "prankchest.how.2.worse_any", // "one step worse": some things vanish
    "prankchest.how.3.double": "prankchest.how.3.joined", "prankchest.safe.before": "prankchest.safe.joined", // "is safe": until it is taken out
    "prankchest.how.3.unloaded": "prankchest.how.3.far", // "far from you", in seven languages: it is the chunk that counts
    "prankchest.how.2.added": "prankchest.how.2.topped", // "added to a stack": while the stack itself still waits, all of it gets worse
    "prankchest.settings.intro": "prankchest.settings.about", // it named two kinds: since 0.6.4 the P-Chest has a switch too
};

test("a text that means something else has a key of its own", (t) => {
    // The usual update leaves the old resource pack in the world, above the new one, and it wins for every key it has: under
    // the old key a correction never gets there, in no language. So the new line gets a new key, and goes into CORRECTED.
    // Whoever only words a line better, and the old wording does no harm, writes the new one into reworded.json as well.
    const tags = releases();
    if (!tags.length) return t.skip("no release tags in this copy");
    const plain = (text) => text.replaceAll("\u00a0", " "), needed = new Set();
    for (const tag of tags) for (const code of releasedLanguages(tag)) {
        const lang = readLang(code);
        const then = new Map(released(tag, code));
        for (const [k, v] of then) {
            const now = plain(lang.get(k) ?? "gone");
            if (k in CORRECTED) { // did the correction reach this language? Asked of the releases before it, those without the new key
                // ("far from you" was right already in twelve languages)
                if (!then.has(CORRECTED[k]) && k !== "prankchest.how.3.unloaded") assert.notEqual(now, plain(v), `${code} ${k} still says what ${tag} said`);
                continue;
            }
            if (now === plain(v)) continue;
            assert.equal(now, plain(REWORDED[k]?.[code] ?? v), `${code} ${k} has another text than in ${tag}`);
            needed.add(`${k} ${code}`);
        }
    }
    if (!["v0.5.1", "v0.5.2", "v0.6.1-beta", "v0.6.2-beta"].every((tag) => tags.includes(tag))) return; // a shallow copy: not every release is there to compare with
    const listed = Object.entries(REWORDED).flatMap(([k, langs]) => Object.keys(langs).map((code) => `${k} ${code}`));
    assert.deepEqual(listed.filter((x) => !needed.has(x)), [], "reworded.json: these read as in every release");
});

test("the texts kept for older versions say what their successors say", () => {
    each((code, lang) => { for (const [old, now] of Object.entries(CORRECTED)) assert.equal(lang.get(old), lang.get(now), `${code} ${old}`); });
    each((code, lang) => {
        const time = (u, n) => lang.get(`prankchest.time.${u}`).replace("%s", n);
        assert.equal(lang.get("prankchest.item.prank_chest"), lang.get("P-Chest"), code);
        for (const u of ["s", "min", "h"]) assert.equal(lang.get(`prankchest.unit.${u}`), time(u, "").trim(), `${code} ${u}`);
        assert.equal(lang.get("prankchest.settings.reset.body"), lang.get("prankchest.settings.reset.values").replace("%s", time("s", "50")), code);
    });
});

test("nothing the game would cut off or show wrong", () => {
    // the pixel font (seen on retail 1.26.70.3 and 1.26.71.1); one character it lacks puts the whole text into the thin
    // fallback font. Missing: Ù Ò Ì, "•", "→", "✔", ș ț. Not tried: anything not in this list.
    const pixel = /^[\x20-\x7e\u00a0¡§«»¿×ÀÁÂÃÄÇÈÉÊËÍÎÏÑÓÔÕÖÚÛÜßàáâãäæçèéêëìíîïñòóôõöùúûüÿœŒĄĆĘŁŃŚŹŻąćęłńśźżĞİŞğışА-Яа-яЁёҐЄІЇґєії—–…≤∙’“”„]*$/u;
    each((code, lang) => {
        for (const [k, v] of lang) {
            const at = `${code} ${k}: ${v}`;
            assert.equal(v, v.trim(), at);
            assert.ok(!/ {2}|\t|#|\u200b|\ufeff/.test(v), at);
            assert.equal(v, v.normalize("NFC"), `${at} (letters and accents must be one character)`);
            if (!EAST_ASIAN.includes(code)) assert.ok(pixel.test(v), `${at}: ${[...v].filter((c) => !pixel.test(c))}`);
        }
    });
});

test("the items are called P- and the game's word, everywhere, and never like the vanilla trapped chest", () => {
    each((code, lang, w) => {
        assert.equal(lang.get("P-Chest").toLowerCase(), `p-${w.chest}`.toLowerCase(), code);
        assert.equal(lang.get("P-Book").toLowerCase(), `p-${w.book}`.toLowerCase(), code);
        assert.equal(lang.get("prankchest.book.title"), lang.get("P-Book"), code);
        // "P-", with the Latin letter, finds all of them in the creative inventory (README)
        for (const k of ["P-Chest", "P-Chomper", "P-Shuffler", "P-Book"]) assert.match(lang.get(k), /^P-\p{L}/u, `${code} ${k}`);
        for (const [k, v] of lang) {
            const at = `${code} ${k}: ${v}`;
            if (EN.get(k).startsWith("§7[P-Chest]§r ")) assert.ok(v.startsWith(`§7[${lang.get("P-Chest")}]§r `), at);
            assert.ok(!v.toLowerCase().includes(w.trappedChest.toLowerCase()), at);
        }
    });
});

test("the update steps name tabs and buttons exactly as the game does", () => {
    const uses = {
        "prankchest.version.step2": ["behaviorPacks", "available", "addAnyway"], "prankchest.version.step3": ["active", "justContinue"],
        "prankchest.two.step2": ["behaviorPacks", "active"], "prankchest.two.step3": ["justContinue"],
        "prankchest.two.chat": ["behaviorPacks", "active"], "prankchest.two.newer": ["behaviorPacks", "active"],
    };
    // The button is a verb, our step an order: a word begins with the same four letters ("Excluir", "exclua"), and
    // "deactivate" is no "activate". The older pack screen has other words ("Remover", "Desativar"), so whoever checks a
    // translation has to look here first.
    const orders = { "prankchest.version.step2": "activate", "prankchest.version.step3": "remove", "prankchest.two.step2": "remove", "prankchest.two.chat": "remove", "prankchest.two.newer": "remove" };
    const bare = (s) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").normalize("NFC");
    each((code, lang, w) => {
        const start = /^(ja|zh)_/.test(code) ? "" : "(?<!\\p{L})"; // no spaces between words there
        for (const [k, n] of Object.entries(orders)) assert.match(bare(lang.get(k)), new RegExp(start + bare(w[n]).slice(0, 4), "u"), `${code} ${k}: the button is called "${w[n]}", not as in: ${lang.get(k)}`);
        for (const [k, words] of Object.entries(uses)) {
            for (const n of words) assert.ok(lang.get(k).includes(w[n]), `${code} ${k}: "${w[n]}" is missing in: ${lang.get(k)}`);
        }
        for (const k of ["prankchest.version.step2", "prankchest.two.step2", "prankchest.two.chat"]) assert.ok(lang.get(k).includes("Prank Chest"), `${code} ${k}`);
        for (const k of [...lang.keys()].filter((x) => /\.step\d$/.test(x))) assert.ok(lang.get(k).startsWith(`${k.at(-1)}.`), `${code} ${k}: starts with its number`);
        for (const n of ["CurseForge", "MCPEDL"]) assert.ok(lang.get("prankchest.version.where").includes(n), `${code}: ${n}`);
    });
});

test("what the book shows as a delay can be typed into its own field, in every language", () => {
    each((code, lang) => {
        const unit = (u) => lang.get(`prankchest.time.${u}`);
        // the game's own way: "50 s" that is never split at the end of a line, and nothing between the two in Korean
        for (const u of ["s", "min", "h"]) assert.match(unit(u), code === "ko_KR" ? /^%s\p{L}+$/u : /^%s\u00a0\p{L}+$/u, `${code} ${u}`);
        for (const ticks of [...OPTIONS.find((o) => o.id === "delay").presets, 1800, 72000, 78000]) {
            const shown = durationParts(ticks).map(([n, u]) => unit(u).replace("%s", n)).join(" ");
            for (const typed of [shown, shown.replaceAll("\u00a0", " "), shown.replace(/\s/g, "")]) assert.deepEqual(parseDelay(typed), { ticks }, `${code}: "${typed}"`);
        }
        const own = EXAMPLES[code] ?? ["2m", "1m30s", "1h"];
        assert.deepEqual(own.map(parseSeconds), [120, 90, 3600], `${code}: the field understands its own examples`);
        const plain = (k) => lang.get(k).replaceAll("\u00a0", " ");
        for (const example of ["1:30", ...own]) assert.ok(plain("prankchest.delay.custom.label").includes(example), `${code}: ${example}`);
        for (const example of ["90", "1:30", own[0]]) assert.ok(plain("prankchest.delay.error.format").includes(example), `${code}: ${example}`);
        for (const example of ["2 m", "1.5 h"]) assert.ok(lang.get("prankchest.delay.usage").includes(example), `${code}: ${example}`); // the command's own units
        assert.ok(all(lang.get("prankchest.delay.custom.label"), /\d+/g).includes("24"), `${code}: up to 24 h`);
    });
});

test("the game's line breaks tear nothing apart", () => {
    // It wraps at spaces first: a number loses its unit there. In Japanese and Chinese, a sentence without a space is one
    // long word that moves to the next line and leaves "3." alone (seen on retail 1.26.71.1).
    each((code, lang) => {
        for (const [k, v] of lang) {
            if (/^prankchest\.delay\.(usage|game_hour|game_day)$/.test(k)) continue; // typed commands, and two names in brackets
            assert.ok(!/\d \p{L}/u.test(v), `${code} ${k}: a no-break space between number and unit: ${v}`);
        }
        if (!["ja_JP", "zh_CN", "zh_TW"].includes(code)) return;
        for (const [k, v] of lang) {
            if (/\.step\d$/.test(k)) assert.match(v, /^\d\.\u00a0/, `${code} ${k}: a no-break space after the step's number`);
            assert.ok(!/\d [\u3040-\u30ff\u3400-\u9fff]/.test(v), `${code} ${k}: a no-break space between number and unit: ${v}`);
            // and nowhere else: without places to break a line the game cuts words, and version numbers too
            const wrong = k.startsWith("prankchest.time.") ? /(?<!%s)\u00a0/ : /(?<!\d|^\d\.)\u00a0/;
            assert.ok(!wrong.test(v), `${code} ${k}: an ordinary space here: ${v}`);
        }
    });
});

/**
 * How wide the game's letters are, with the gap behind them: these, and 6 pixels for all others. A no-break space is drawn 4 wide,
 * but where the game looks for the end of a row it counts 9: a row with one ends up to a word earlier than it has to. In 88
 * photographed pages, in all 15 languages with the pixel font, every row ends where `rows` ends it (retail 1.26.71.1, 2400x1080).
 */
const WIDTHS = { 2: "!',.:;i|¡ıі", 3: "`lìí’", 4: ' "()*I[]t{}ÍİïІЇї', 5: "<>fkîłªºгк„”", 7: "@~«»ДЦЪдщъы", 8: "ÆæЖФШЫЮю", 9: "\u00a0—–™ŒœЩ" };
const WIDTH = new Map(Object.entries(WIDTHS).flatMap(([w, letters]) => [...letters].map((c) => [c, Number(w)])));
/** Chinese, Japanese or Korean letters bring in the thin font: 8 is the most one of them takes, so this counts a row or two too many. */
const THIN = /[\u2e80-\uffef]/;
/** The rows a phone breaks this into: a page of the P-Book is 200 of these pixels wide there. */
function rows(text) {
    const thin = THIN.test(text), out = [];
    const wide = (part) => [...part].reduce((sum, c) => sum + (c > "\u2e80" ? 8 : thin && c === "\u00a0" ? 4 : WIDTH.get(c) ?? 6), -1);
    let row = "";
    for (const word of text.split(" ")) {
        const longer = row ? `${row} ${word}` : word;
        if (row && wide(longer) > 200) { out.push(row); row = word; } else row = longer;
        while (wide(row) > 200) { // no space for so long: cut
            let end = row.length;
            while (wide(row.slice(0, end)) > 200) end--;
            out.push(row.slice(0, end));
            row = row.slice(end);
        }
    }
    return [...out, row];
}

test("the first page says how to get the chests, and leaves all three in sight on a phone", () => {
    each((code, lang) => {
        const text = (key) => lang.get(`prankchest.book.${key}`), high = (key) => rows(text(key).replace(/§./g, "").replace(/%s/g, "12")).length;
        for (const key of ["find", "pick"]) assert.ok(text(key).includes("P-"), `${code} ${key}: what to search for`);
        for (const key of ["find", "pick", "craft"]) {
            const sum = high("three") + high(key) + 1 + high("count"); // an empty row before what an operator reads below it
            assert.ok(high(key) <= 2 && sum <= 8, `${code} ${key}: ${sum} rows`);
        }
        const buttons = ["worse", "bite", "shuffle"].map((kind) => text(`take.${kind}`));
        assert.equal(new Set(buttons).size, 3, code);
        for (const button of buttons) assert.ok(button.includes("P-") && rows(button).length === 1, `${code} ${button}`);
    });
});

test("the pages of the new chests leave their switch in sight on a phone", () => {
    // 16 rows and a half are in sight; the switch comes after the text, and nobody looks for what they can't see
    for (const photo of [
        ["∙\u00a0Свої скарби тримайте в ящику", "шалкера: P-скрині його ніколи не", "чіпають."],
        ["∙\u00a0Touchez-le avec un os\u00a0:", "20\u00a0minutes sans morsure, et vous", "gardez l'os."], // there is room for "20 minutes" in the first row
        ["∙\u00a0Ketuk dengan tulang: 20\u00a0menit", "bebas gigitan, dan tulangnya tetap", "milikmu."], // and for "bebas"
        ["∙\u00a0Il ne mord pas si vous le touchez en", "vous faufilant la main vide, ou s'il y a", "quelque chose dessus."], // none left for a pixel more
        // each of these ends elsewhere when one of its wider or narrower letters counts 6 like the rest: ш щ ы, ю, œ, „ ”
        ["∙\u00a0Пока рядом никто не смотрит, из", "щели выглядывает глаз. Обернёшься,", "а его уже нет."],
        ["∙\u00a0Не вкусить, якщо крастися й", "торкнутися його порожньою рукою", "або якщо зверху щось лежить."],
        ["∙\u00a0Personne autour ne regarde? Un", "œil en dépasse. Retournez-vous\u00a0: rien."],
        ["2. Pakiety zachowań > Aktywne: usuń", "każdy pakiet „Prank Chest” bez numeru."],
        // – and ł, from photographs of 0.5.2, when an ordinary space still followed the bullet
        ["∙ Приєднали до звичайної скрині –", "те, що вже лежало у звичайній, у", "безпеці."],
        ["∙ Wygląda i działa dokładnie jak zwykła", "skrzynia – nie do odróżnienia."],
    ]) assert.deepEqual(rows(photo.join(" ")), photo, "as photographed");
    const thin = ["∙\u00a0拿着骨头点它，20\u00a0分钟内都不会挨咬，骨头还是你", "的。"]; // no space there to join them with
    assert.deepEqual(rows(thin.join("")), thin, "as photographed");
    each((code, lang) => {
        // in Creative the button that hands out the chest stands above the switch, and is as high as three rows and a bit
        for (const [kind, lines] of Object.entries(KIND_PAGES)) for (const on of [true, false]) for (const button of [0, 3.2]) {
            const texts = lines.filter((l) => (on || !l.on) && !(button && l.room)).map((l) => [l.key, `∙\u00a0${lang.get(l.key)}`]);
            if (!on) texts.unshift(["prankchest.quiet.off", lang.get("prankchest.quiet.off")]);
            const long = texts.map(([key, text]) => [key.split(".").pop(), rows(text).length]), sum = long.reduce((n, [, r]) => n + r, button);
            assert.ok(sum <= 16, `${code} ${kind}, switched ${on ? "on" : "off"}${button ? ", in Creative" : ""}: ${sum} rows (${long.map((l) => l.join(" ")).join(", ")})`);
        }
    });
});

test("so does the P-Chest's own page, and the settings begin in sight", () => {
    // book.js openWorse and openSettings, as an operator reads them; four digits and a long delay, for a world that has seen a lot
    each((code, lang) => {
        const text = (key, ...values) => lang.get(`prankchest.${key}`).replace(/§./g, "").replace(/%s/g, () => values.shift());
        const delay = ["min", "s"].map((u) => lang.get(`prankchest.time.${u}`).replace("%s", "59")).join(" ");
        for (const on of [true, false]) for (const creative of [true, false]) {
            const texts = [...(on ? [] : ["quiet.off", "settings.again"]), "book.intro", ...(on ? ["book.stats"] : []), ...(creative ? [] : ["how.1.craft"])];
            const long = texts.map((key) => [key, rows(text(key, "1234", "123", delay)).length]), sum = long.reduce((n, [, r]) => n + r, (on ? 1 : 0) + (creative ? 3.2 : 0)); // an empty row above the numbers
            assert.ok(sum <= 16, `${code}, switched ${on ? "on" : "off"}${creative ? ", in Creative" : ""}: ${sum} rows (${long.map((l) => l.join(" ")).join(", ")})`);
        }
        const settings = ["settings.about", "settings.again"].map((key) => rows(text(key)).length);
        assert.ok(settings[0] + settings[1] <= 10, `${code}: ${settings} rows above the settings`);
    });
});

test("no row of the P-Book begins with a dash", () => {
    // It would look like the next entry of the list. A no-break space before the dash takes its word along to the next row.
    const listed = new Set([...HOW_PAGES.flat(), ...TIP_LINES, ...Object.values(KIND_PAGES).flat()].flatMap((l) => [l.key, l.other]).concat(SAFE_LINES, WBW_SECTIONS.map((s) => s.note)));
    // Which value is a time; the others are numbers. The list is held against the pages' code.
    const time = { "book.btn.delay": 0, "book.stats": 2, "how.2.worse": 0, "settings.reset.values": 0, "delay.body": 0, "inspect.waiting": 1, "check.calm": 0 };
    const chat = (text) => text.startsWith("§7["); // "[P-Chest] …"
    const code = readFileSync(join(HERE, "../../src/behavior_pack/scripts/book.js"), "utf8").split("\n").filter((l) => l.includes("durationRaw("));
    const used = code.flatMap((l) => all(l, /(?<="prankchest\.)[\w.]+(?=")/g)).filter((k) => EN.get(`prankchest.${k}`).includes("%s") && !chat(EN.get(`prankchest.${k}`)));
    assert.deepEqual([...new Set(used)].sort(), Object.keys(time).sort());
    each((code, lang) => {
        for (const [k, v] of lang) if (!THIN.test(v) && !chat(v)) for (const number of ["1", "9", "12", "54"]) for (const ticks of [20, 1000, 2000, 24000]) {
            const lasts = durationParts(ticks).map(([n, u]) => lang.get(`prankchest.time.${u}`).replace("%s", n)).join(" ");
            let n = 0;
            const text = v.replace(/§./g, "").replace(/%s/g, () => (n++ === time[k.replace("prankchest.", "")] ? lasts : number));
            for (const row of rows(listed.has(k) ? `∙\u00a0${text}` : text)) assert.doesNotMatch(row, /^[–—-](?!\S)/, `${code} ${k}: ${text}`);
        }
    });
});
