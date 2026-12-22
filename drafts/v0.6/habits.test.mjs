import { test } from "node:test";
import assert from "node:assert/strict";
import { Appetite, RULES, Shy, angleTo, room } from "./behavior_pack/scripts/habits.js";

const half = () => 0.5;

test("angles: straight ahead 0, to the side 90, behind 180", () => {
    const head = { x: 0, y: 1.62, z: 0 }, view = { x: 0, y: 0, z: 1 };
    assert.ok(Math.abs(angleTo(head, view, { x: 0, y: 1.62, z: 5 })) < 1e-6);
    assert.ok(Math.abs(angleTo(head, view, { x: 5, y: 1.62, z: 0 }) - 90) < 1e-6);
    assert.ok(Math.abs(angleTo(head, view, { x: 0, y: 1.62, z: -5 }) - 180) < 1e-6);
});

test("it looks out only while nobody looks, and hides at once", () => {
    const s = new Shy(0, half);
    let out;
    for (let t = 0; t < 1000 && !out; t += 2) if (s.step(t, [90], true) === "peek") out = t;
    assert.ok(out >= RULES.unseenFor);
    assert.equal(s.step(out + 2, [90], true), undefined);
    assert.equal(s.step(out + 4, [60, RULES.seen - 1], true), "shut", "one of two people turns round");
    assert.equal(s.step(out + 6, [90], true), undefined, "and stays hidden for a while");
});

test("it never looks out while somebody looks or when nobody is near", () => {
    const s = new Shy(0, half), far = new Shy(0, half);
    for (let t = 0; t < 5000; t += 2) {
        assert.equal(s.step(t, [120, RULES.unseen - 1], true), undefined);
        assert.equal(far.step(t, [120], false), undefined);
    }
});

test("it goes back in by itself, and when everybody has left", () => {
    for (const near of [true, false]) {
        const s = new Shy(0, half);
        let t = 0;
        while (s.step(t, [100], true) !== "peek") t += 2;
        const from = t;
        do t += 2; while (s.step(t, [100], near) !== "shut" && t < from + 1000);
        assert.ok(near ? t - from <= RULES.out[1] + 2 : t - from === 2);
    }
});

test("everybody is bitten once, then left alone, then only now and again", () => {
    const always = new Appetite(() => 0), never = new Appetite(() => 0.99);
    for (const a of [always, never]) {
        assert.equal(a.wants("a", 100), true);
        a.bit("a", 100);
        assert.equal(a.wants("a", 101), false, "the next tap opens the chest");
        assert.equal(a.wants("a", 100 + RULES.calm - 1), false);
        assert.equal(a.wants("b", 101), true, "somebody else");
    }
    assert.equal(always.wants("a", 100 + RULES.calm), true);
    assert.equal(never.wants("a", 100 + RULES.calm), false);
});

test("a push needs a safe floor all the way and nothing in the way", () => {
    const flat = () => true, until = (n) => (d) => d < n;
    assert.equal(room(99, flat), 2);
    assert.equal(room(0.5, flat), 0, "a wall right behind");
    assert.equal(room(1.5, flat), 1, "a wall two blocks behind");
    assert.equal(room(2.5, flat), 2, "a wall three blocks behind");
    assert.equal(room(99, until(0.5)), 0, "a hole right behind");
    assert.equal(room(99, until(1.5)), 1, "a hole two blocks behind");
    assert.equal(room(99, (d) => d !== 0.5), 0, "a gap between here and there");
    assert.equal(room(99, (d) => d > 0), 0, "ice under the feet");
});
