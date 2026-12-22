// Unit tests for src/behavior_pack/scripts/versions.js: two (or more) versions of the add-on in one world.
// The engine is a small model: one stored settings string, script events that reach every copy, timers. Old copies do
// what the released code does (git show v0.4.0 / v0.5.1: loadSettings, saveSettings, the prankchest:debug handler).
// Run: node --test tests/unit
import { test } from "node:test";
import assert from "node:assert/strict";
import {
    EVENT_HELLO, EVENT_PROBE, TIMES, compareVersions, parseHello, yieldsTo, withMark, markOf, probeMessage, isProbe, afterProbe, createGuard,
} from "../../src/behavior_pack/scripts/versions.js";
import { parseStored, serializeSettings, PROBE_KEY } from "../../src/behavior_pack/scripts/settings.js";

// ── A world with several copies ────────────────────────────────────────────────
function makeWorld(stored) {
    const w = { tick: 0, stored, copies: [], jobs: [], delivery: 0, writes: 0 };
    w.after = (ticks, fn) => w.jobs.push({ at: w.tick + Math.max(1, ticks), fn });
    w.send = (event, message) => {
        const go = () => { for (const c of w.copies) if (c.started) c.receive(event, message); };
        if (w.delivery) w.after(w.delivery, go);
        else go();
    };
    w.run = (ticks) => {
        for (const end = w.tick + ticks; w.tick < end;) {
            w.tick++;
            for (const c of w.copies) if (!c.started && w.tick >= c.at) c.start();
            const due = w.jobs.filter((j) => j.at <= w.tick);
            w.jobs = w.jobs.filter((j) => j.at > w.tick);
            for (const j of due) j.fn();
        }
        return w;
    };
    return w;
}

/** 0.4.0: {"delay":…,"debug":…}; 0.5.1: v2, unknown keys kept. Both write from memory on prankchest:debug. */
function oldCopy(w, version, at = 0) {
    const c = {
        version, at, started: false, answers: 0,
        start() {
            c.started = true;
            if (version === "0.4.0") {
                let o = {};
                try { o = JSON.parse(w.stored ?? "{}"); } catch { /* defaults */ }
                c.settings = { delay: Number.isFinite(o.delay) && o.delay > 0 ? o.delay : 1000, debug: !!o.debug };
            } else {
                const known = parseStored(w.stored);
                c.settings = known.values;
                c.extra = known.extra;
                const mark = markOf(w.stored); // the released 0.5.1 doesn't know the mark: an unknown key, kept
                if (mark) c.extra[PROBE_KEY] = mark;
            }
        },
        save() {
            w.stored = version === "0.4.0" ? JSON.stringify(c.settings)
                : JSON.stringify({ ...JSON.parse(serializeSettings(c.settings, c.extra)), ...c.extra });
        },
        receive(event, message) {
            if (event !== "prankchest:debug") return; // an id it doesn't know
            const arg = (message ?? "").trim();
            c.settings.debug = arg === "on" || arg === "true" || arg === "1";
            c.answers++;
            c.save();
        },
    };
    w.copies.push(c);
    return c;
}

function newCopy(w, version, at = 0, id = "same") {
    const c = { version, at, started: false, roles: [], told: undefined, overs: 0 };
    c.guard = createGuard({
        version, id,
        after: w.after, send: w.send,
        read: () => w.stored,
        write: (raw) => { w.stored = raw; w.writes++; },
        onRole: (role, why) => { c.roles.push(role); if (why) c.told = why; },
        onProbeOver: () => c.overs++,
    });
    c.start = () => { c.started = true; c.guard.start(); };
    c.receive = (event, message) => {
        if (event === EVENT_HELLO) c.guard.heard(message);
        else if (event === EVENT_PROBE && !isProbe(message)) assert.fail(`a real debug command: ${message}`);
    };
    w.copies.push(c);
    return c;
}

const DONE = TIMES.again + 50;
const roles = (w) => w.copies.filter((c) => c.guard).map((c) => c.guard.role());

// ── Pieces ─────────────────────────────────────────────────────────────────────
test("versions are compared as numbers", () => {
    for (const [a, b, r] of [["0.5.2", "0.5.10", -1], ["0.6.0", "0.5.9", 1], ["0.10.0", "0.9.9", 1], ["1.0", "1.0.0", 0], ["0.5.2", "0.5.2", 0]]) {
        assert.equal(compareVersions(a, b), r, `${a} ? ${b}`);
        assert.equal(compareVersions(b, a), -r || 0, `${b} ? ${a}`);
    }
});

test("hello: later fields are ignored, anything else isn't a hello", () => {
    assert.deepEqual(parseHello('{"v":"0.6.0","id":"x","asleep":true,"kinds":["bite"]}'), { v: "0.6.0", id: "x" });
    for (const bad of [undefined, "", "hi", "[]", "null", '{"v":"0.6.0"}', '{"id":"x"}', '{"v":6,"id":"x"}', '{"v":"new","id":"x"}']) {
        assert.equal(parseHello(bad), undefined, String(bad));
    }
});

test("the newer copy works; the same version twice: exactly one", () => {
    const a = { v: "0.5.2", id: "a" }, b = { v: "0.6.0", id: "a" }, c = { v: "0.5.2", id: "c" };
    assert.equal(yieldsTo(a, b), true);
    assert.equal(yieldsTo(b, a), false);
    assert.notEqual(yieldsTo(a, c), yieldsTo(c, a));
});

test("the mark keeps every stored setting, and reading settings drops it", () => {
    for (const raw of [undefined, '{"delay":600,"debug":true}', '{"v":2}', '{"v":2,"delay":2400,"sound":true,"rules":{"gentle":true}}']) {
        const marked = withMark(raw, "m1");
        assert.equal(markOf(marked), "m1");
        const a = parseStored(marked), b = parseStored(raw);
        assert.deepEqual([a.ok, a.values, a.extra], [true, b.values, b.extra], String(raw));
        assert.equal(serializeSettings(a.values, a.extra), serializeSettings(b.values, b.extra));
    }
    assert.equal(markOf(withMark("{broken", "m1")), "m1");
    assert.equal(markOf('{"v":2}'), undefined);
    assert.equal(markOf(undefined), undefined);
});

test("a probe keeps the old copy's debug setting; only old copies are meant", () => {
    assert.equal(probeMessage('{"v":2}').trim(), "off");
    assert.equal(probeMessage('{"v":2,"debug":true}').trim(), "on");
    assert.equal(probeMessage(undefined).trim(), "off");
    for (const raw of ['{"v":2}', '{"debug":true}']) assert.equal(isProbe(probeMessage(raw)), true);
    for (const typed of ["on", "off", "on ", "", undefined]) assert.equal(isProbe(typed), false, String(typed));
});

test("after a probe the settings are as before, unless somebody changed one meanwhile", () => {
    const before = '{"v":2,"delay":600,"sound":true,"rules":1}';
    assert.equal(afterProbe(before, withMark(before, "m")), before, "nobody answered");
    assert.equal(afterProbe(before, '{"delay":600,"debug":false}'), before, "0.4.0 answered: it doesn't know the other keys");
    assert.equal(afterProbe(before, '{"v":2,"delay":600,"sound":true,"rules":1}'), before, "0.5.1 answered");
    assert.equal(afterProbe(before, '{"v":2,"sound":true,"probe":"left"}'), '{"v":2,"sound":true}', "the delay was set back to 50 s in 0.5.1");
    assert.equal(afterProbe(before, '{"delay":40,"debug":false}'), '{"delay":40,"debug":false}', "the delay was changed in 0.4.0");
    assert.equal(afterProbe(undefined, withMark(undefined, "m")), undefined, "a new world stays without settings");
    assert.equal(afterProbe(before, undefined), before);
});

// ── Whole worlds ───────────────────────────────────────────────────────────────
test("0.5.x has just changed the sound: that isn't put back", () => {
    const before = '{"v":2,"delay":40}', after = '{"v":2,"delay":40,"sound":true,"probe":"x"}';
    assert.deepEqual(JSON.parse(afterProbe(before, after)), { v: 2, delay: 40, sound: true });
});

test("a copy that is alone says hello once, even if it is started twice", () => {
    const sent = [];
    const w = makeWorld(undefined);
    const guard = createGuard({
        version: "0.5.2", id: "a", after: w.after, read: () => w.stored, write: (raw) => { w.stored = raw; }, onRole: () => {},
        send: (event, message) => {
            if (event !== EVENT_HELLO) return;
            sent.push(message);
            guard.heard(message); // the game delivers it to the sender too
        },
    });
    guard.start();
    guard.start();
    w.run(400);
    assert.equal(sent.length, 1);
    assert.equal(guard.role(), "working");
});

test("alone: works after one probe, and nothing is left in the settings", () => {
    for (const stored of [undefined, '{"v":2,"delay":600}', '{"delay":600,"debug":true}']) {
        const w = makeWorld(stored);
        const c = newCopy(w, "0.5.2");
        w.run(1 + TIMES.probe + TIMES.answer - 1);
        assert.equal(c.guard.role(), "checking");
        assert.equal(c.guard.probing(), true);
        w.run(1);
        assert.deepEqual([c.guard.role(), c.guard.probing(), w.stored], ["working", false, stored]);
        w.run(DONE);
        assert.deepEqual([c.roles, w.stored, c.overs], [["working"], stored, 2]);
    }
});

test("with an old copy, in either order: the new one sleeps, the old one keeps its settings", () => {
    for (const version of ["0.4.0", "0.5.1"]) {
        for (const first of [true, false]) {
            for (const stored of [undefined, '{"delay":600,"debug":true}', '{"v":2,"delay":600,"sound":true,"debug":true}']) {
                const w = makeWorld(stored);
                if (first) oldCopy(w, version);
                const c = newCopy(w, "0.5.2");
                if (!first) oldCopy(w, version);
                const old = w.copies.find((x) => !x.guard);
                w.run(DONE);
                assert.deepEqual(c.roles, ["asleep"], `${version} ${first} ${stored}`);
                assert.deepEqual(c.told, { kind: "old" });
                assert.equal(w.stored, stored);
                const s = parseStored(stored).values;
                assert.deepEqual([old.settings.delay, old.settings.debug, old.answers], [s.delay, s.debug, 2]);
            }
        }
    }
});

test("an old copy that starts late is found by the second look", () => {
    const w = makeWorld('{"v":2,"delay":600}');
    const c = newCopy(w, "0.5.2");
    oldCopy(w, "0.5.1", 60);
    w.run(100);
    assert.deepEqual(c.roles, ["working"]);
    w.run(DONE);
    assert.deepEqual(c.roles, ["working", "asleep"]);
    assert.equal(w.stored, '{"v":2,"delay":600}');
});

test("two copies that talk: only the newer works, nobody speaks to the operators", () => {
    for (const order of [["0.5.2", "0.6.0"], ["0.6.0", "0.5.2"]]) {
        const w = makeWorld('{"v":2}');
        for (const v of order) newCopy(w, v);
        w.run(DONE);
        assert.deepEqual(w.copies.map((c) => [c.version, c.guard.role()]), order.map((v) => [v, v === "0.6.0" ? "working" : "asleep"]));
        assert.deepEqual(w.copies.find((c) => c.version === "0.5.2").told, { kind: "newer", version: "0.6.0" });
    }
});

test("a newer copy that starts later takes over at once", () => {
    const w = makeWorld();
    const c = newCopy(w, "0.5.2");
    const n = newCopy(w, "0.6.0", 90);
    w.run(80);
    assert.deepEqual(c.roles, ["working"]);
    w.run(15);
    assert.deepEqual(c.roles, ["working", "asleep"]);
    w.run(DONE);
    assert.deepEqual(n.roles, ["working"]);
});

test("0.5.1, 0.5.2 and 0.6.0 together: the old one works, only the newest speaks", () => {
    const w = makeWorld('{"v":2,"sound":true}');
    const mid = newCopy(w, "0.5.2");
    oldCopy(w, "0.5.1");
    const top = newCopy(w, "0.6.0");
    w.run(DONE);
    assert.deepEqual(roles(w), ["asleep", "asleep"]);
    assert.deepEqual([mid.guard.why(), top.guard.why()], [{ kind: "newer", version: "0.6.0" }, { kind: "old" }]);
    assert.equal(w.stored, '{"v":2,"sound":true}');
});

test("found the old one first, then met a newer copy: that one speaks to the operators", () => {
    const w = makeWorld();
    const c = newCopy(w, "0.5.2");
    oldCopy(w, "0.4.0");
    newCopy(w, "0.6.0", 60);
    w.run(50);
    assert.deepEqual(c.guard.why(), { kind: "old" });
    w.run(DONE);
    assert.deepEqual([c.guard.why(), c.roles], [{ kind: "newer", version: "0.6.0" }, ["asleep"]]);
});

test("a world that can't keep the mark, or an engine that throws: the copy works as every version did", () => {
    const c1 = { roles: [] };
    const g1 = createGuard({ version: "0.5.2", id: "a", after: (t, fn) => fn(), send: () => {}, read: () => "{}", write: () => {}, onRole: (r) => c1.roles.push(r) });
    g1.start();
    assert.deepEqual([c1.roles, g1.probing()], [["working"], false]);
    for (const broken of ["send", "read", "write"]) {
        let stored = '{"v":2,"delay":600}';
        const seen = [];
        const env = {
            version: "0.5.2", id: "a", after: (t, fn) => fn(),
            send: () => {}, read: () => stored, write: (raw) => { stored = raw; }, onRole: (r) => seen.push(r),
        };
        env[broken] = () => { throw new Error("no"); };
        const g = createGuard(env);
        g.start();
        assert.deepEqual([seen, g.probing(), stored], [["working"], false, '{"v":2,"delay":600}'], broken);
    }
});

test("a mark left by a world that closed in the middle does no harm", () => {
    const left = '{"v":2,"delay":600,"probe":"0.5.2/x/1"}';
    const w = makeWorld(left);
    const c = newCopy(w, "0.5.2");
    w.run(DONE);
    assert.deepEqual(c.roles, ["working"]);
    assert.deepEqual(parseStored(w.stored).values.delay, 600);
    const w2 = makeWorld(left);
    oldCopy(w2, "0.5.1"); // loads the stray key and writes it back with every save
    const c2 = newCopy(w2, "0.5.2");
    w2.run(DONE);
    assert.deepEqual(c2.roles, ["asleep"]);
});

// ── Any mix, any order, any start, closed at any moment ────────────────────────
function rng(seed) {
    let s = seed >>> 0;
    return (n) => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return Math.floor((s / 4294967296) * n);
    };
}

test("random worlds: never two that work, never nobody, settings unharmed", () => {
    const OLD = ["0.4.0", "0.5.1"], NEW = ["0.5.2", "0.5.3", "0.6.0", "0.10.0"];
    const STORED = [undefined, '{"delay":600,"debug":false}', '{"delay":40,"debug":true}', '{"v":2}', '{"v":2,"delay":2400,"sound":true}', '{"v":2,"debug":true,"rules":{"gentle":true}}'];
    for (let seed = 1; seed <= 4000; seed++) {
        const r = rng(seed);
        const stored = STORED[r(STORED.length)];
        const w = makeWorld(stored);
        w.delivery = r(3); // script events arrive at once, or 1–2 ticks later
        const late = r(4) === 0 ? 120 : 1; // most worlds start every script in the same tick
        const list = [...OLD.filter(() => r(3) === 0), ...NEW.filter(() => r(2) === 0)];
        if (!list.some((v) => NEW.includes(v))) list.push("0.5.2");
        list.sort(() => r(3) - 1);
        for (const v of list) (OLD.includes(v) ? oldCopy : newCopy)(w, v, r(late));
        const want = parseStored(stored);
        const what = `seed ${seed}: ${list.join(" ")} ${stored}`;
        // the world may close after any tick: what is stored then must still be the same settings
        for (let t = 0; t < DONE + 120; t++) {
            w.run(1);
            const now = parseStored(w.stored);
            assert.deepEqual([now.ok, now.values.delay, now.values.debug], [true, want.values.delay, want.values.debug], `${what} tick ${w.tick}`);
        }
        const news = w.copies.filter((c) => c.guard), old = w.copies.filter((c) => !c.guard);
        const working = news.filter((c) => c.guard.role() === "working");
        const newest = news.reduce((a, b) => (compareVersions(a.version, b.version) > 0 ? a : b));
        assert.equal(w.stored, stored, what);
        assert.ok(news.every((c) => c.guard.role() !== "checking" && !c.guard.probing()), what);
        if (old.length) assert.equal(working.length, 0, what);
        else assert.deepEqual(working.map((c) => c.version), [newest.version], what);
        for (const c of news) {
            const speaks = c.guard.role() === "asleep" && c.guard.why().kind === "old";
            assert.equal(speaks, old.length > 0 && c === newest, `${what}: ${c.version}`);
        }
        for (const o of old) assert.deepEqual([o.settings.delay, o.settings.debug], [want.values.delay, want.values.debug], what);
    }
});
