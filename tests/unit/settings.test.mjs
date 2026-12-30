// Unit tests for src/behavior_pack/scripts/settings.js (storage format, delay parsing/formatting).
// Run: node --test tests/unit
import { test } from "node:test";
import assert from "node:assert/strict";
import {
    OPTIONS, defaults, parseStored, serializeSettings, parseSeconds, parseDelay, durationParts, durationRaw,
    durationText, gameTimeName, MIN_DELAY, MAX_DELAY, DEFAULT_DELAY, validValue, optionById, delayFromAmount, COMMAND_UNITS,
} from "../../src/behavior_pack/scripts/settings.js";
import { KINDS } from "../../src/behavior_pack/scripts/kinds.js";

test("defaults", () => {
    // sound off by default (owner, 2026-11-29); every kind of chest does what it is for unless somebody switches it off
    assert.deepEqual(defaults(), { delay: 1000, sound: false, worse: true, bite: true, shuffle: true, debug: false });
    assert.equal(DEFAULT_DELAY, 1000);
    assert.equal(MIN_DELAY, 20);
    assert.equal(MAX_DELAY, 1728000);
});

test("presets: 10 s, 30 s, 50 s, 2, 5, 10, 20 min — all inside the UI range", () => {
    const p = optionById("delay").presets;
    assert.deepEqual(p, [200, 600, 1000, 2400, 6000, 12000, 24000]);
    for (const t of p) assert.ok(t >= MIN_DELAY && t <= MAX_DELAY);
    assert.ok(p.includes(DEFAULT_DELAY));
});

test("v0.4 settings are read", () => {
    const { values, extra, ok } = parseStored('{"delay":2400,"debug":true}');
    assert.ok(ok);
    assert.deepEqual(values, { ...defaults(), delay: 2400, debug: true });
    assert.deepEqual(extra, {});
});

test("missing / empty settings → defaults", () => {
    for (const raw of [undefined, null, ""]) {
        const r = parseStored(raw);
        assert.ok(r.ok);
        assert.deepEqual(r.values, defaults());
    }
});

test("unreadable settings → defaults, ok = false", () => {
    for (const raw of ["{nope", "[1,2]", "42", 42, true]) {
        const r = parseStored(raw);
        assert.equal(r.ok, false, String(raw));
        assert.deepEqual(r.values, defaults());
    }
});

test("bad values fall back, out-of-range ones are clamped", () => {
    assert.equal(parseStored('{"delay":-5}').values.delay, 1000);
    assert.equal(parseStored('{"delay":"60"}').values.delay, 1000);
    assert.equal(parseStored('{"delay":0}').values.delay, 1000);
    assert.equal(parseStored('{"delay":99999999}').values.delay, MAX_DELAY);
    assert.equal(parseStored('{"delay":5}').values.delay, 5, "the admin scriptevent may set tiny delays (tests)");
    assert.equal(parseStored('{"delay":12.6}').values.delay, 13);
    assert.equal(parseStored('{"sound":"no"}').values.sound, false);
    assert.equal(parseStored('{"sound":true}').values.sound, true);
    assert.equal(parseStored('{"debug":1}').values.debug, false);
});

test("v2 is saved diff-only, unknown keys survive a round trip", () => {
    assert.equal(serializeSettings(defaults()), '{"v":2}');
    const s = serializeSettings({ delay: 2400, sound: true, debug: false });
    assert.deepEqual(JSON.parse(s), { v: 2, delay: 2400, sound: true });
    assert.deepEqual(JSON.parse(serializeSettings({ delay: 2400, sound: false, debug: false })), { v: 2, delay: 2400 });
    const { values, extra } = parseStored('{"v":3,"delay":600,"particles":true,"rules":{"grass":false}}');
    const again = JSON.parse(serializeSettings(values, extra));
    assert.deepEqual(again, { v: 2, delay: 600, particles: true, rules: { grass: false } });
    // and v0.4 still finds the delay in a v2 string
    assert.equal(JSON.parse(s).delay, 2400);
});

test("switched off stays switched off: saved, read again, and not touched by a reset", () => {
    const off = { ...defaults(), worse: false, bite: false, shuffle: false };
    assert.deepEqual(JSON.parse(serializeSettings(off)), { v: 2, worse: false, bite: false, shuffle: false });
    assert.deepEqual(parseStored(serializeSettings(off)).values, off);
    assert.deepEqual(OPTIONS.filter((o) => o.stays).map((o) => o.id), Object.keys(KINDS), "one switch for each kind of chest");
    // 0.5.x doesn't know them, but keeps what it doesn't know: a world that goes back and forth
    assert.deepEqual(parseStored('{"v":2,"delay":600,"bite":false}').values, { ...defaults(), delay: 600, bite: false });
    assert.equal(parseStored('{"bite":0}').values.bite, true, "not a switch: as if nothing were there");
});

test("serialize never writes invalid values", () => {
    assert.deepEqual(JSON.parse(serializeSettings({ delay: -1, sound: "x", debug: true })), { v: 2, debug: true });
});

test("validValue", () => {
    const d = optionById("delay"), b = optionById("sound");
    assert.equal(validValue(d, 1), 1);
    assert.equal(validValue(d, NaN), undefined);
    assert.equal(validValue(d, Infinity), undefined);
    assert.equal(validValue(b, true), true);
    assert.equal(validValue(b, 1), undefined);
});

test("parseSeconds: the formats the book promises", () => {
    const cases = {
        "90": 90, "1,5": 1.5, "1.5": 1.5, " 30 ": 30, "1:30": 90, "0:05": 5, "1:02:03": 3723,
        "2m": 120, "1m30s": 90, "1m 30s": 90, "1 min 30 s": 90, "1h": 3600, "1.5h": 5400, "1h30m": 5400,
        "45s": 45, "2м": 120, "1м30с": 90, "1 мин 30 с": 90, "2 мин": 120, "1ч": 3600, "10 сек": 10, "2 min.": 120,
        "1,5м": 90, "2M": 120,
    };
    for (const [t, want] of Object.entries(cases)) assert.equal(parseSeconds(t), want, t);
});

test("parseSeconds: units of the other languages, wide digits, Turkish capitals", () => {
    const cases = {
        "2 хв": 120, "1 год 30 хв": 5400, "30 sn": 30, "2 dk": 120, "2 DAKİKA": 120, "1 saat": 3600, "30秒": 30, "1分30秒": 90, "1時間": 3600,
        "2分钟": 120, "1小时": 3600, "2 分鐘": 120, "30초": 30, "1시간 30분": 5400, "1 Std. 5 Min.": 3900, "2 minuty": 120, "1 godz.": 3600,
        "2 menit": 120, "10 detik": 10, "1 ora": 3600, "５０": 50, "１：３０": 90, "１，５": 1.5, "２ｍ": 120,
        "1h30": 5400, "1 h 30": 5400, "1m30": 90, "1 min 30": 90, "1h 5 min 30": 3930, "1 ora 30": 5400,
    };
    for (const [text, seconds] of Object.entries(cases)) assert.equal(parseSeconds(text), seconds, text);
});

test("parseSeconds: every word for a unit, language by language", () => {
    // [hours, minutes, seconds], written out on purpose: a word under the wrong unit turns 5 minutes into 5 seconds
    const words = {
        en: ["h hr hrs hour hours", "m min mins minute minutes", "s sec secs second seconds"],
        ru: ["ч час часа часов", "м мин минута минуту минуты минут", "с сек секунда секунду секунды секунд"],
        uk: ["год година годину години годин", "хв хвилина хвилину хвилини хвилин", "с сек секунда секунду секунди секунд"],
        es: ["h hs hora horas", "m min minuto minutos", "s seg segs segundo segundos"],
        pt: ["h hs hora horas", "m min minuto minutos", "s seg segs segundo segundos"],
        fr: ["h heure heures", "m min minute minutes", "s sec seconde secondes"],
        de: ["h std stunde stunden", "m min minute minuten", "s sek sekunde sekunden"],
        it: ["h ora ore", "m min minuto minuti", "s sec secondo secondi"],
        pl: ["h godz godzina godzinę godziny godzin", "m min minuta minutę minuty minut", "s sek sekunda sekundę sekundy sekund"],
        tr: ["sa saat", "dk dakika", "sn saniye"],
        id: ["jam", "mnt menit", "dtk detik"],
        ja: ["時間", "分", "秒"],
        ko: ["시간", "분", "초"],
        zh: ["小时 小時", "分钟 分鐘", "秒 秒钟 秒鐘"],
    };
    for (const [lang, units] of Object.entries(words)) {
        units.forEach((list, i) => {
            for (const w of list.split(" ")) assert.equal(parseSeconds(`2 ${w}`), 2 * [3600, 60, 1][i], `${lang}: ${w}`);
        });
    }
});

test("parseSeconds: rejects what isn't a duration", () => {
    for (const t of ["", "  ", "abc", "1:", ":30", "1:60", "30s 1m", "1m1m", "1 30", "30s 5", "1h30 5s", "-5", "5x", "1..5", "1:2:3:4", "m"]) {
        assert.equal(parseSeconds(t), undefined, JSON.stringify(t));
    }
});

test("parseDelay: ticks and range 1 s – 24 h", () => {
    assert.deepEqual(parseDelay("50"), { ticks: 1000 });
    assert.deepEqual(parseDelay("1,5"), { ticks: 30 });
    assert.deepEqual(parseDelay("1"), { ticks: 20 });
    assert.deepEqual(parseDelay("24h"), { ticks: MAX_DELAY });
    assert.deepEqual(parseDelay("0.5"), { error: "range" });
    assert.deepEqual(parseDelay("0"), { error: "range" });
    assert.deepEqual(parseDelay("25h"), { error: "range" });
    assert.deepEqual(parseDelay("soon"), { error: "format" });
});

test("delayFromAmount: /prankchest:delay <number> [s|m|h]", () => {
    assert.deepEqual(delayFromAmount(30), { ticks: 600 });
    assert.deepEqual(delayFromAmount(1.5), { ticks: 30 });
    assert.deepEqual(delayFromAmount(1.5, "m"), { ticks: 1800 });
    assert.deepEqual(delayFromAmount(2, "min"), { ticks: 2400 });
    assert.deepEqual(delayFromAmount(1, "h"), { ticks: 72000 });
    assert.deepEqual(delayFromAmount(24, "h"), { ticks: MAX_DELAY });
    assert.deepEqual(delayFromAmount(25, "h"), { error: "range" });
    assert.deepEqual(delayFromAmount(0.5), { error: "range" });
    assert.deepEqual(delayFromAmount(-3), { error: "range" });
    assert.deepEqual(delayFromAmount(NaN), { error: "format" });
    assert.deepEqual(delayFromAmount(5, "days"), { error: "format" });
    assert.deepEqual(Object.keys(COMMAND_UNITS), ["s", "sec", "m", "min", "h"]);
});

test("durationParts / durationText", () => {
    assert.deepEqual(durationParts(1000), [["50", "s"]]);
    assert.deepEqual(durationParts(30), [["1.5", "s"]]);
    assert.deepEqual(durationParts(1800), [["1", "min"], ["30", "s"]]);
    assert.deepEqual(durationParts(2400), [["2", "min"]]);
    assert.deepEqual(durationParts(24000), [["20", "min"]]);
    assert.deepEqual(durationParts(72000), [["1", "h"]]);
    assert.deepEqual(durationParts(72000 + 1200 * 5 + 100), [["1", "h"], ["5", "min"]]);
    assert.deepEqual(durationParts(0), [["0", "s"]]);
    assert.equal(durationText(1800), "1 min 30 s");
    assert.equal(durationText(MAX_DELAY), "24 h");
});

test("durationRaw leaves the way a duration is written to the language", () => {
    assert.deepEqual(durationRaw(1000), { rawtext: [{ translate: "prankchest.time.s", with: ["50"] }] });
    assert.deepEqual(durationRaw(1800), { rawtext: [
        { translate: "prankchest.time.min", with: ["1"] }, { text: " " }, { translate: "prankchest.time.s", with: ["30"] },
    ] });
});

test("in-game time names", () => {
    assert.equal(gameTimeName(1000), "hour");
    assert.equal(gameTimeName(24000), "day");
    assert.equal(gameTimeName(600), undefined);
});

test("every visible option has a label and an icon", () => {
    for (const o of OPTIONS.filter((x) => !x.hidden)) {
        assert.ok(o.label && o.icon, o.id);
    }
});
