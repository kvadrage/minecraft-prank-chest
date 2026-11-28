// Unit tests for src/behavior_pack/scripts/prank_logic.js (pure logic, no Minecraft).
// Run: node --test tests/unit
import { test } from "node:test";
import assert from "node:assert/strict";
import {
    SETTLED, LIMBO_TICKS, emptyState, cloneState, baseline, serialize, deserialize, reconcile,
} from "../../src/behavior_pack/scripts/prank_logic.js";

// A fake chain for the state-machine tests (the real scheme is tested in downgrades.test.mjs).
const DOWN = new Map([
    ["diamond", "iron_ingot"], ["iron_ingot", "copper_ingot"], ["copper_ingot", "gold_ingot"], ["gold_ingot", "dirt"],
    ["diamond_ore", "iron_ore"], ["iron_ore", "copper_ore"],
    ["netherite_sword", "diamond_sword"], ["diamond_sword", "iron_sword"], ["iron_sword", "copper_sword"],
]);
const DELAY = 1000;
const POLL = 20;

class FakeContainer {
    constructor(size) { this.size = size; this.a = new Array(size).fill(undefined); }
    get(s) { return this.a[s]; }
    set(s, it) { this.a[s] = it ? { ...it } : undefined; }
    snapshot() { return this.a.map((x) => (x ? { ...x } : undefined)); }
    show() { return this.a.map((x, i) => (x ? `${i}:${x.typeId}x${x.amount}${x.tag ? `(${x.tag})` : ""}` : null)).filter(Boolean).join(" "); }
}

const item = (typeId, amount = 1, tag) => ({ typeId, amount, tag, maxAmount: typeId.endsWith("sword") ? 1 : 64 });

function harness(size = 27) {
    const c = new FakeContainer(size);
    const st = emptyState();
    let now = 0;
    let downgrades = 0;
    const opts = () => ({
        delay: DELAY,
        isDowngradable: (t) => DOWN.has(t),
        fingerprint: (it) => (it.maxAmount === 1 ? `tag=${it.tag ?? ""}` : undefined),
        downgrade: (slot, it) => {
            const t = DOWN.get(it.typeId);
            const out = { ...it, typeId: t };
            h.c.set(slot, out);
            downgrades++;
            return out;
        },
    });
    const h = {
        c, st,
        get now() { return now; },
        get downgrades() { return downgrades; },
        poll() { now += POLL; return reconcile(h.st, h.c.snapshot(), now, h.opts()); },
        run(ticks) { for (let t = 0; t < ticks; t += POLL) h.poll(); },
        swap(container) { h.c = container; },
        opts,
    };
    return h;
}

test("new item is downgraded once after the delay", () => {
    const h = harness();
    h.c.set(0, item("diamond", 5));
    h.run(DELAY - 2 * POLL);
    assert.equal(h.c.get(0).typeId, "diamond");
    h.run(3 * POLL);
    assert.deepEqual([h.c.get(0).typeId, h.c.get(0).amount], ["iron_ingot", 5]);
    h.run(5 * DELAY);
    assert.equal(h.c.get(0).typeId, "iron_ingot", "never downgraded twice");
    assert.equal(h.downgrades, 1);
});

test("items outside the chains are ignored and end of chain is dropped from state", () => {
    const h = harness();
    h.c.set(0, item("bread", 3));
    h.c.set(1, item("gold_ingot", 2));
    h.run(DELAY + 2 * POLL);
    assert.equal(h.c.get(0).typeId, "bread");
    assert.equal(h.c.get(1).typeId, "dirt");
    assert.equal(h.st.slots.size, 0);
});

test("moving a stack to another slot keeps its timer", () => {
    const h = harness();
    h.c.set(0, item("diamond", 8));
    h.run(DELAY / 2);
    h.c.set(0, undefined);
    h.c.set(7, item("diamond", 8));
    h.run(DELAY / 2 + 2 * POLL);
    assert.equal(h.c.get(7).typeId, "iron_ingot", "fired on the original schedule");
});

test("split of an already-downgraded stack is not re-pranked (review F3a)", () => {
    const h = harness();
    h.c.set(0, item("diamond", 64));
    h.run(DELAY + 2 * POLL);
    h.c.set(0, item("iron_ingot", 32));
    h.c.set(1, item("iron_ingot", 32));
    h.run(2 * DELAY);
    assert.equal(h.c.get(0).typeId, "iron_ingot");
    assert.equal(h.c.get(1).typeId, "iron_ingot");
});

test("merging two downgraded half-stacks is not re-pranked (review F3b)", () => {
    const h = harness();
    h.c.set(0, item("diamond", 32));
    h.c.set(1, item("diamond", 32));
    h.run(DELAY + 2 * POLL);
    h.c.set(0, item("iron_ingot", 64));
    h.c.set(1, undefined);
    h.run(2 * DELAY);
    assert.equal(h.c.get(0).typeId, "iron_ingot");
});

test("cursor move spanning a poll keeps the state (review F3c)", () => {
    const h = harness();
    h.c.set(0, item("diamond", 64));
    h.run(DELAY + 2 * POLL);
    h.c.set(0, undefined);
    h.run(3 * POLL); // stack is on the cursor for 3 polls
    h.c.set(5, item("iron_ingot", 64));
    h.run(2 * DELAY);
    assert.equal(h.c.get(5).typeId, "iron_ingot");
});

test("taking an item out for longer than LIMBO_TICKS resets its timer", () => {
    const h = harness();
    h.c.set(0, item("diamond", 3));
    h.run(DELAY - 5 * POLL);
    h.c.set(0, undefined);
    h.run(LIMBO_TICKS + 2 * POLL);
    h.c.set(0, item("diamond", 3));
    h.run(DELAY - 2 * POLL);
    assert.equal(h.c.get(0).typeId, "diamond", "fresh timer");
    h.run(4 * POLL);
    assert.equal(h.c.get(0).typeId, "iron_ingot");
});

test("topping up a downgraded stack with new items pranks it again", () => {
    const h = harness();
    h.c.set(0, item("diamond", 5));
    h.run(DELAY + 2 * POLL);
    h.c.set(0, item("iron_ingot", 9)); // 4 new iron from outside
    h.run(DELAY + 2 * POLL);
    assert.deepEqual([h.c.get(0).typeId, h.c.get(0).amount], ["copper_ingot", 9]);
});

test("adding to a stack whose timer runs keeps that timer", () => {
    const h = harness();
    h.c.set(0, item("diamond", 1));
    h.run(DELAY / 2);
    h.c.set(0, item("diamond", 20));
    h.run(DELAY / 2 + 2 * POLL);
    assert.equal(h.c.get(0).typeId, "iron_ingot");
});

test("swapping two same-type tools keeps each one's own state (review F4)", () => {
    const h = harness();
    h.c.set(3, item("netherite_sword", 1, "exNeth"));
    h.run(DELAY + 2 * POLL); // → diamond_sword(exNeth), settled
    h.c.set(5, item("diamond_sword", 1, "own"));
    h.run(DELAY / 2);
    const a = h.c.get(3), b = h.c.get(5);
    h.c.set(3, b);
    h.c.set(5, a);
    h.run(DELAY / 2 + 3 * POLL);
    assert.equal(h.c.get(3).typeId, "iron_sword", "own sword pranked on schedule");
    assert.equal(h.c.get(5).typeId, "diamond_sword", "ex-netherite sword not pranked twice");
});

test("double chest 54 → 27: survivor's items shifted by -27 keep their states (review F2)", () => {
    const h = harness(54);
    const base = h.opts;
    h.opts = () => ({ ...base(), sizeShift: h.c.size === 27 ? -27 : 0 }); // survivor was placed second
    h.c.set(27, item("diamond", 64));
    h.run(DELAY + 2 * POLL); // slot 27: iron (settled)
    h.c.set(0, item("iron_ingot", 64)); // other half: fresh iron, timer
    h.run(10 * POLL);
    const single = new FakeContainer(27);
    single.set(0, h.c.get(27)); // break the half holding 0..26; survivor's items move to 0..26
    h.swap(single);
    h.run(2 * DELAY);
    assert.equal(h.c.get(0).typeId, "iron_ingot", "settled item not downgraded twice");
});

test("double chest 54 → 27 reverse case: survivor's fresh item still gets pranked", () => {
    const h = harness(54);
    const base = h.opts;
    h.opts = () => ({ ...base(), sizeShift: h.c.size === 27 ? -27 : 0 });
    h.c.set(0, item("diamond", 64));
    h.run(DELAY + 2 * POLL);
    h.c.set(27, item("iron_ingot", 64));
    h.run(10 * POLL);
    const single = new FakeContainer(27);
    single.set(0, h.c.get(27));
    h.swap(single);
    h.run(2 * DELAY);
    assert.equal(h.c.get(0).typeId, "copper_ingot");
});

test("pairing 27 → 54 where the old half moves to 27..53 keeps its states", () => {
    const h = harness(27);
    h.c.set(2, item("diamond", 10));
    h.run(DELAY + 2 * POLL); // settled iron at 2
    h.c.set(4, item("diamond", 3)); // running timer at 4
    h.run(DELAY / 2);
    const dbl = new FakeContainer(54);
    dbl.set(29, h.c.get(2));
    dbl.set(31, h.c.get(4));
    h.swap(dbl);
    h.run(DELAY / 2 + 3 * POLL);
    assert.equal(h.c.get(29).typeId, "iron_ingot", "settled stays settled");
    assert.equal(h.c.get(31).typeId, "iron_ingot", "running timer continued");
});

test("unknown half: shift is inferred when the contents are unambiguous", () => {
    const h = harness(54);
    h.c.set(27, item("diamond", 7));
    h.run(DELAY + 2 * POLL); // settled iron x7 at 27
    h.c.set(3, item("gold_ingot", 2));
    h.run(5 * POLL);
    const single = new FakeContainer(27);
    single.set(0, h.c.get(27)); // the half with 0..26 was broken
    h.swap(single);
    h.run(2 * DELAY);
    assert.equal(h.c.get(0).typeId, "iron_ingot");
});

test("baseline protects items that were already in the chest", () => {
    const h = harness(54);
    h.c.set(0, item("diamond", 10)); // the victim's existing chest half (placed first: 0-26)
    h.c.set(28, item("diamond", 1)); // already in the prank half → not protected
    baseline(h.st, h.c.snapshot(), h.now, h.opts(), 27);
    h.c.set(40, item("diamond", 2)); // stored after the prank chest joined
    h.run(DELAY + 3 * POLL);
    assert.equal(h.c.get(0).typeId, "diamond");
    assert.equal(h.c.get(28).typeId, "iron_ingot");
    assert.equal(h.c.get(40).typeId, "iron_ingot");
});

test("lowering the delay shortens running timers", () => {
    const h = harness();
    h.c.set(0, item("diamond", 1));
    h.poll();
    const o = h.opts;
    h.opts = () => ({ ...o(), delay: 100 });
    // use a custom poll with the short delay
    let now = h.now;
    for (let i = 0; i < 8; i++) { now += POLL; reconcile(h.st, h.c.snapshot(), now, h.opts()); }
    assert.equal(h.c.get(0).typeId, "iron_ingot");
});

test("serialize / deserialize round trip", () => {
    const h = harness();
    h.c.set(0, item("diamond", 5));
    h.c.set(1, item("netherite_sword", 1, "x"));
    h.run(DELAY + 2 * POLL);
    h.c.set(2, item("gold_ingot", 3));
    h.c.set(1, undefined);
    h.poll();
    const raw = serialize(h.st);
    const back = deserialize(raw);
    assert.equal(serialize(back), raw);
    assert.equal(back.slots.get(0).due, SETTLED);
    assert.ok(back.limbo.length >= 1, "limbo persisted");
    assert.equal(deserialize(JSON.stringify({ v: 1, s: [[0, "diamond", 5, 123]] })).slots.get(0).due, 123, "v1 format readable");
});

test("scheme change: items already in the chest are protected once, new ones are pranked", () => {
    // A state saved by an older version (no `d`): it tracked the diamond (SETTLED) but not
    // the diamond block, which only became downgradable with the new scheme.
    const st = deserialize(JSON.stringify({ v: 2, s: [[0, "diamond", 10, SETTLED]], l: [], z: 27, t: 0 }));
    const DOWN2 = new Map([...DOWN, ["diamond_block", "gold_block"]]);
    const items = Array(27).fill(undefined);
    items[0] = item("diamond", 10);
    items[1] = item("diamond_block", 64);
    const o = {
        delay: DELAY, scheme: "B",
        isDowngradable: (id) => DOWN2.has(id),
        fingerprint: () => undefined,
        downgrade: (s, it) => (items[s] = item(DOWN2.get(it.typeId), it.amount)),
    };
    let now = 100;
    reconcile(st, items, now, o);
    assert.equal(st.d, "B");
    assert.equal(st.slots.get(1).due, SETTLED, "existing diamond block protected");
    items[2] = item("diamond_block", 5); // stored after the update
    for (let i = 0; i < 3 * DELAY / POLL; i++) reconcile(st, items, (now += POLL), o);
    assert.equal(items[0].typeId, "diamond");
    assert.equal(items[1].typeId, "diamond_block");
    assert.equal(items[2].typeId, "gold_block", "new items are pranked as usual");
    assert.ok(serialize(st).includes('"d":"B"') && deserialize(serialize(st)).d === "B", "signature persisted");
});

test("a chest that starts with the current scheme pranks its first items", () => {
    const st = { ...emptyState(), d: "B" };
    const items = Array(27).fill(undefined);
    items[0] = item("diamond", 3);
    const o = {
        delay: DELAY, scheme: "B",
        isDowngradable: (id) => DOWN.has(id),
        fingerprint: () => undefined,
        downgrade: (s, it) => (items[s] = item(DOWN.get(it.typeId), it.amount)),
    };
    for (let now = 0; now <= DELAY + 2 * POLL; now += POLL) reconcile(st, items, now, o);
    assert.equal(items[0].typeId, "iron_ingot");
});

test("reconcile reports no change while timers just run", () => {
    const h = harness();
    h.c.set(0, item("diamond", 5));
    assert.equal(h.poll().changed, true);
    assert.equal(h.poll().changed, false);
    assert.equal(h.poll().changed, false);
});

test("exact-size moves are matched before partial claims (review R2-4)", () => {
    const h = harness();
    h.c.set(0, item("diamond", 64));
    h.run(DELAY + 2 * POLL); // iron x64 settled
    h.c.set(0, item("iron_ingot", 59)); // 5 dragged to slot 9 …
    h.c.set(9, item("iron_ingot", 5));
    h.c.set(1, item("iron_ingot", 20)); // … and 20 new ones shift-clicked in, same poll
    h.poll();
    assert.equal(h.st.slots.get(9).due, SETTLED, "moved part stays settled");
    assert.notEqual(h.st.slots.get(1).due, SETTLED, "new stack gets a timer");
});

test("sameState ignores seen", async () => {
    const { sameState } = await import("../../src/behavior_pack/scripts/prank_logic.js");
    const h = harness();
    h.c.set(0, item("diamond", 5));
    h.poll();
    const c = cloneState(h.st);
    c.seen = 999999;
    assert.equal(sameState(c, h.st), true);
    c.slots.get(0).due = 1;
    assert.equal(sameState(c, h.st), false);
});

test("cloneState is deep", () => {
    const h = harness();
    h.c.set(0, item("diamond", 5));
    h.poll();
    const c = cloneState(h.st);
    c.slots.get(0).due = 1;
    assert.notEqual(h.st.slots.get(0).due, 1);
});
