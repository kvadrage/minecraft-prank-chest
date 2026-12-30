// Unit tests for src/behavior_pack/scripts/prank_logic.js (pure logic, no Minecraft).
// Run: node --test tests/unit
import { test } from "node:test";
import assert from "node:assert/strict";
import {
    SETTLED, TRANSIT_TICKS, MAX_PENDING_PARTS, emptyState, cloneState, sameState, baseline, serialize, deserialize,
    reconcile, total, pendingCount, kindKey, compact, cursorDeltas, settle,
} from "../../src/behavior_pack/scripts/prank_logic.js";
import { schemeSignature, buildTable } from "../../src/behavior_pack/scripts/downgrades.js";

// A fake chain for the state-machine tests (the real scheme is tested in downgrades.test.mjs).
const DOWN = new Map([
    ["diamond", "iron_ingot"], ["iron_ingot", "copper_ingot"], ["copper_ingot", "gold_ingot"], ["gold_ingot", "dirt"],
    ["diamond_ore", "iron_ore"], ["iron_ore", "copper_ore"],
    ["netherite_sword", "diamond_sword"], ["diamond_sword", "iron_sword"], ["iron_sword", "copper_sword"],
]);
/** Items that vanish when their time comes (v0.4: anything that isn't a block or in a ladder). */
const VANISH = new Set(["bread", "stick"]);
const DELAY = 1000;
const POLL = 20;

class FakeContainer {
    constructor(size) { this.size = size; this.a = new Array(size).fill(undefined); }
    get(s) { return this.a[s]; }
    set(s, it) { this.a[s] = it ? { ...it } : undefined; }
    snapshot() { return this.a.map((x) => (x ? { ...x } : undefined)); }
    count(id) { return this.a.reduce((n, x) => n + (x?.typeId === id ? x.amount : 0), 0); }
    show() { return this.a.map((x, i) => (x ? `${i}:${x.typeId}x${x.amount}${x.tag ? `(${x.tag})` : ""}` : null)).filter(Boolean).join(" "); }
}

const item = (typeId, amount = 1, tag) => ({ typeId, amount, tag, maxAmount: typeId.endsWith("sword") ? 1 : 64 });

const fingerprint = (it) => (it.maxAmount === 1 ? `tag=${it.tag ?? ""}` : it.tag ? `name=${it.tag}` : undefined);

/** Same contract as main.js downgradePart: stacks with room first, then empty slots; all or nothing. */
function fakeDowngradePart(c, slot, it, k, avoid) {
    if (VANISH.has(it.typeId)) {
        const src = { ...it, amount: it.amount - k };
        c.set(slot, src);
        return { src, writes: [] };
    }
    const t = DOWN.get(it.typeId);
    const writes = [];
    let need = k;
    for (let i = 0; i < c.size && need > 0; i++) {
        const ex = c.get(i);
        if (i === slot || !ex || ex.typeId !== t || ex.tag !== it.tag || ex.maxAmount <= 1) continue;
        const n = Math.min(need, ex.maxAmount - ex.amount);
        if (n > 0) { writes.push({ slot: i, item: { ...ex, amount: ex.amount + n }, added: n }); need -= n; }
    }
    for (let i = 0; i < c.size && need > 0; i++) {
        if (i === slot || c.get(i) || avoid?.has(i)) continue;
        const n = Math.min(need, 64);
        writes.push({ slot: i, item: { ...it, typeId: t, amount: n }, added: n });
        need -= n;
    }
    if (need > 0) return undefined;
    const src = { ...it, amount: it.amount - k };
    c.set(slot, src);
    for (const w of writes) c.set(w.slot, w.item);
    return { src, writes };
}

function harness(size = 27) {
    const c = new FakeContainer(size);
    const st = emptyState();
    let now = 0;
    let downgrades = 0;
    let prevHold;
    const opts = () => ({
        delay: DELAY,
        isDowngradable: (t) => DOWN.has(t) || VANISH.has(t),
        fingerprint,
        downgrade: (slot, it) => {
            if (VANISH.has(it.typeId)) {
                h.c.set(slot, undefined);
                downgrades++;
                return null;
            }
            const out = { ...it, typeId: DOWN.get(it.typeId) };
            h.c.set(slot, out);
            downgrades++;
            return out;
        },
        downgradePart: (slot, it, k, avoid) => {
            const r = fakeDowngradePart(h.c, slot, it, k, avoid);
            if (r) downgrades++;
            return r;
        },
    });
    /** What the viewer's cursor holds now and gained/lost since the last poll (as main.js does). */
    const cursorInfo = () => {
        const kinds = new Map();
        if (h.cursor) kinds.set(kindKey(h.cursor.typeId, fingerprint(h.cursor)), h.cursor.amount);
        const hold = new Map([["p1", kinds]]);
        const { info } = cursorDeltas(hold, prevHold);
        prevHold = hold;
        return h.viewing ? info : undefined;
    };
    const h = {
        c, st, cursor: undefined, viewing: true,
        get now() { return now; },
        get downgrades() { return downgrades; },
        poll() { now += POLL; return reconcile(h.st, h.c.snapshot(), now, { cursor: cursorInfo(), ...h.opts() }); },
        run(ticks) { for (let t = 0; t < ticks; t += POLL) h.poll(); },
        swap(container) { h.c = container; },
        opts,
    };
    return h;
}

const settled = (e) => e && e.parts.every((p) => p.due === SETTLED);

// ── basics ─────────────────────────────────────────────────────────────────────
test("new item is downgraded once after the delay", () => {
    const h = harness();
    h.c.set(0, item("diamond", 5));
    h.run(DELAY - 2 * POLL);
    assert.equal(h.c.get(0).typeId, "diamond");
    h.run(3 * POLL);
    assert.deepEqual([h.c.get(0).typeId, h.c.get(0).amount], ["iron_ingot", 5]);
    h.run(5 * DELAY);
    assert.equal(h.c.get(0).typeId, "iron_ingot", "lying there: never downgraded twice");
    assert.equal(h.downgrades, 1);
});

test("items outside the chains are ignored and end of chain is dropped from state", () => {
    const h = harness();
    h.c.set(0, item("torch", 3));
    h.c.set(1, item("gold_ingot", 2));
    h.run(DELAY + 2 * POLL);
    assert.equal(h.c.get(0).typeId, "torch");
    assert.equal(h.c.get(1).typeId, "dirt");
    assert.equal(h.st.slots.size, 0);
});

// ── rearranging inside the chest is not a new placement ──────────────────────────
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

test("mouse drag on the cursor spanning polls keeps the state", () => {
    const h = harness();
    h.c.set(0, item("diamond", 64));
    h.run(DELAY + 2 * POLL);
    h.c.set(0, undefined);
    h.cursor = item("iron_ingot", 64); // stack is on the player's cursor for 3 polls
    h.run(3 * POLL);
    h.cursor = undefined;
    h.c.set(5, item("iron_ingot", 64));
    h.run(2 * DELAY);
    assert.equal(h.c.get(5).typeId, "iron_ingot");
    assert.equal(h.downgrades, 1);
});

test("a stack held on the cursor keeps its state as long as the cursor holds it", () => {
    const h = harness();
    h.c.set(0, item("diamond", 4));
    h.run(DELAY + 2 * POLL);
    h.c.set(0, undefined);
    h.cursor = item("iron_ingot", 4);
    h.run(2 * TRANSIT_TICKS); // held for 60 s with the chest open
    h.cursor = undefined;
    h.c.set(0, item("iron_ingot", 4));
    h.run(DELAY + 2 * POLL);
    assert.equal(h.c.get(0).typeId, "iron_ingot");
    assert.equal(h.downgrades, 1);
});

test("dragged out to the inventory and dragged back in later → a new placement", () => {
    const h = harness();
    h.c.set(0, item("diamond", 6));
    h.run(DELAY + 2 * POLL);
    h.c.set(0, undefined);
    h.cursor = item("iron_ingot", 6);
    h.poll();
    h.cursor = undefined; // dropped into the inventory
    h.run(3 * POLL);
    h.cursor = item("iron_ingot", 6); // picked up from the inventory again
    h.poll();
    h.cursor = undefined;
    h.c.set(2, item("iron_ingot", 6)); // and dropped into the chest
    h.run(DELAY + 2 * POLL);
    assert.equal(h.c.get(2).typeId, "copper_ingot");
});

test("mixed stack dragged out: the part dropped in the inventory leaves, pending items stay pending", () => {
    const h = harness();
    h.c.set(0, item("diamond", 5));
    h.run(DELAY + 2 * POLL);
    h.c.set(0, item("iron_ingot", 10)); // 5 settled + 5 pending
    h.poll();
    h.c.set(0, undefined);
    h.cursor = item("iron_ingot", 10);
    h.poll();
    h.cursor = item("iron_ingot", 5); // 5 dropped into the inventory
    h.poll();
    h.cursor = undefined;
    h.c.set(3, item("iron_ingot", 5)); // the other 5 back into the chest
    h.poll();
    assert.equal(pendingCount(h.st.slots.get(3)), 5, "settled ones are dropped first: the 5 that come back still have their timer");
});

test("right-click distribution and drag spread from the cursor are rearranging, not placements", () => {
    const h = harness();
    h.c.set(0, item("diamond", 64));
    h.c.set(1, item("diamond", 10));
    h.run(DELAY + 2 * POLL); // iron 64 + iron 10, settled
    h.c.set(0, undefined);
    h.cursor = item("iron_ingot", 64);
    h.poll();
    h.cursor = item("iron_ingot", 62); // right-click one into slot 5, one onto the iron 10
    h.c.set(5, item("iron_ingot", 1));
    h.c.set(1, item("iron_ingot", 11));
    h.poll();
    h.cursor = undefined; // spread the remaining 62 over four slots
    h.c.set(10, item("iron_ingot", 16));
    h.c.set(11, item("iron_ingot", 16));
    h.c.set(12, item("iron_ingot", 15));
    h.c.set(13, item("iron_ingot", 15));
    h.run(2 * DELAY);
    assert.equal(h.c.count("iron_ingot"), 74);
    assert.equal(h.downgrades, 2, "only the two original placements");
});

test("items that left the chest without the cursor can't be claimed by a viewer's own cursor items", () => {
    const h = harness();
    h.c.set(0, item("diamond", 10));
    h.run(DELAY + 2 * POLL); // iron x10 settled
    h.cursor = item("iron_ingot", 10); // the viewer picks up 10 iron of their own (from the inventory)
    h.poll();
    h.c.set(0, undefined); // someone else / a hopper takes the settled iron out
    h.poll();
    h.cursor = undefined;
    h.c.set(4, item("iron_ingot", 10)); // the viewer drops their own iron in
    h.run(DELAY + 2 * POLL);
    assert.equal(h.c.get(4).typeId, "copper_ingot");
});

test("cursor swap of a fresh named stack with a settled plain one", () => {
    const h = harness();
    h.c.set(0, item("diamond", 10));
    h.run(DELAY + 2 * POLL); // plain iron x10 settled in 0
    h.cursor = item("iron_ingot", 10, "Gift"); // fresh named iron from the inventory
    h.poll();
    h.c.set(0, item("iron_ingot", 10, "Gift")); // click: swap
    h.cursor = item("iron_ingot", 10);
    h.poll();
    h.cursor = undefined;
    h.c.set(3, item("iron_ingot", 10)); // the plain stack put down again
    h.run(DELAY + 2 * POLL);
    assert.equal(h.c.get(0).typeId, "copper_ingot", "the named one is a new placement");
    assert.equal(h.c.get(3).typeId, "iron_ingot", "the plain one stays settled");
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

test("fuzz: rearranging settled items inside the chest never downgrades or loses anything", () => {
    let seed = 12345;
    const rnd = (n) => ((seed = (seed * 1103515245 + 12345) % 2147483648) % n);
    for (let round = 0; round < 40; round++) {
        const h = harness();
        for (let s = 0; s < 8; s++) h.c.set(rnd(27), item(["diamond", "iron_ingot", "diamond_ore"][rnd(3)], 1 + rnd(64)));
        h.c.set(20, item("netherite_sword", 1, "a"));
        h.run(DELAY + 2 * POLL); // everything downgraded once, settled
        const counts = () => ["iron_ingot", "copper_ingot", "iron_ore", "diamond_sword"].map((id) => h.c.count(id)).join(",");
        const before = counts();
        const d0 = h.downgrades;
        for (let step = 0; step < 60; step++) {
            const a = rnd(27), b = rnd(27), A = h.c.get(a), B = h.c.get(b);
            if (!A || a === b) { h.poll(); continue; }
            if (!B) { // move or split
                const k = A.maxAmount > 1 && A.amount > 1 && rnd(2) ? 1 + rnd(A.amount - 1) : A.amount;
                h.c.set(b, { ...A, amount: k });
                h.c.set(a, k === A.amount ? undefined : { ...A, amount: A.amount - k });
            } else if (B.typeId === A.typeId && A.maxAmount > 1 && A.amount + B.amount <= 64) { // merge
                h.c.set(b, { ...B, amount: A.amount + B.amount });
                h.c.set(a, undefined);
            } else { // swap
                h.c.set(a, B);
                h.c.set(b, A);
            }
            h.poll();
        }
        h.run(2 * DELAY);
        assert.equal(h.downgrades, d0, `round ${round}: rearranging downgraded something: ${h.c.show()}`);
        assert.equal(counts(), before, `round ${round}: items lost/created`);
    }
});

// ── taken out and put back = a new placement ───────────────────────────────────
test("taken out and put back (no cursor) → downgraded again after the delay", () => {
    const h = harness();
    h.c.set(0, item("diamond", 3));
    h.run(DELAY + 2 * POLL);
    assert.equal(h.c.get(0).typeId, "iron_ingot");
    h.c.set(0, undefined); // into the player's inventory
    h.poll();
    h.c.set(4, item("iron_ingot", 3)); // back, one poll later
    h.run(DELAY - 2 * POLL);
    assert.equal(h.c.get(4).typeId, "iron_ingot", "not before the delay");
    h.run(4 * POLL);
    assert.equal(h.c.get(4).typeId, "copper_ingot", "downgraded again");
    h.run(3 * DELAY);
    assert.equal(h.c.get(4).typeId, "copper_ingot", "then only once");
});

test("taken out while its timer runs and put back → the timer starts over", () => {
    const h = harness();
    h.c.set(0, item("diamond", 3));
    h.run(DELAY - 5 * POLL);
    h.c.set(0, undefined);
    h.poll();
    h.c.set(0, item("diamond", 3));
    h.run(DELAY - 2 * POLL);
    assert.equal(h.c.get(0).typeId, "diamond", "fresh timer");
    h.run(4 * POLL);
    assert.equal(h.c.get(0).typeId, "iron_ingot");
});

test("nobody has the chest open: no cursor counts (a dragger at another chest doesn't save these items)", () => {
    const h = harness();
    h.c.set(0, item("diamond", 6));
    h.run(DELAY + 2 * POLL);
    h.viewing = false;
    h.cursor = item("iron_ingot", 6); // someone else's cursor — not a viewer of this chest
    h.c.set(0, undefined);
    h.poll();
    h.c.set(0, item("iron_ingot", 6));
    h.cursor = undefined;
    h.run(DELAY + 2 * POLL);
    assert.equal(h.c.get(0).typeId, "copper_ingot");
});

test("a hopper insert during a drag can't take the dragged stack's state", () => {
    const h = harness();
    h.c.set(0, item("diamond", 64));
    h.run(DELAY + 2 * POLL); // iron x64 settled
    h.c.set(0, undefined);
    h.cursor = item("iron_ingot", 64); // picked up
    h.poll();
    h.c.set(9, item("iron_ingot", 1)); // a hopper puts 1 iron in meanwhile
    h.poll();
    h.cursor = undefined;
    h.c.set(4, item("iron_ingot", 64)); // the drag ends
    h.poll();
    assert.ok(settled(h.st.slots.get(4)), "dragged stack keeps its state");
    assert.equal(pendingCount(h.st.slots.get(9)), 1, "the hopper's item is new");
});

test("partial cursor deposit: the part dropped in the inventory leaves, the rest keeps its state", () => {
    const h = harness();
    h.c.set(0, item("diamond", 10));
    h.run(DELAY + 2 * POLL);
    h.c.set(0, undefined);
    h.cursor = item("iron_ingot", 10);
    h.poll();
    h.cursor = item("iron_ingot", 9); // right-click: 1 dropped into the inventory
    h.poll();
    h.cursor = undefined;
    h.c.set(2, item("iron_ingot", 9)); // the other 9 back into the chest
    h.run(2 * DELAY);
    assert.deepEqual([h.c.get(2).typeId, h.c.get(2).amount], ["iron_ingot", 9]);
    h.c.set(5, item("iron_ingot", 1)); // the 1 from the inventory, put in later
    h.run(DELAY + 2 * POLL);
    assert.equal(h.c.get(5).typeId, "copper_ingot");
});

test("look-alike named stacks swapped between slots keep their own states", () => {
    const h = harness();
    h.c.set(0, item("diamond", 10, "Treasure"));
    h.run(DELAY + 2 * POLL); // named iron x10, settled
    h.c.set(1, item("iron_ingot", 10)); // plain iron, pending
    h.poll();
    const a = h.c.get(0), b = h.c.get(1);
    h.c.set(0, b);
    h.c.set(1, a);
    h.run(DELAY + 2 * POLL);
    assert.equal(h.c.get(0).typeId, "copper_ingot", "the plain one is pranked");
    assert.equal(h.c.get(1).typeId, "iron_ingot", "the named one only once");
});

test("dragged out onto the cursor and dropped into the inventory → forgotten", () => {
    const h = harness();
    h.c.set(0, item("diamond", 6));
    h.run(DELAY + 2 * POLL);
    h.c.set(0, undefined);
    h.cursor = item("iron_ingot", 6);
    h.poll(); // on the cursor
    h.cursor = undefined; // dropped into the player's inventory
    h.poll();
    h.c.set(2, item("iron_ingot", 6)); // put back later
    h.run(DELAY + 2 * POLL);
    assert.equal(h.c.get(2).typeId, "copper_ingot");
});

// ── stacks with items put in at different times ────────────────────────────────
test("topping up a downgraded stack: only the added items are downgraded", () => {
    const h = harness();
    h.c.set(0, item("diamond", 5));
    h.run(DELAY + 2 * POLL);
    h.c.set(0, item("iron_ingot", 9)); // 4 new iron from outside
    h.run(DELAY + 2 * POLL);
    assert.deepEqual([h.c.get(0).typeId, h.c.get(0).amount], ["iron_ingot", 5], "old ones stay");
    assert.equal(h.c.count("copper_ingot"), 4, "the 4 added became copper");
    assert.equal(h.c.count("iron_ingot"), 5);
    h.run(3 * DELAY);
    assert.equal(h.c.count("copper_ingot"), 4, "and only once");
    assert.equal(h.c.count("iron_ingot"), 5);
});

test("adding to a stack whose timer runs: each batch is downgraded on its own schedule", () => {
    const h = harness();
    h.c.set(0, item("diamond", 1));
    h.run(DELAY / 2);
    h.c.set(0, item("diamond", 20)); // 19 more, half a delay later
    h.run(DELAY / 2 + 2 * POLL);
    assert.equal(h.c.count("iron_ingot"), 1, "first one on time");
    assert.equal(h.c.count("diamond"), 19);
    h.run(DELAY / 2);
    assert.equal(h.c.count("iron_ingot"), 20);
    assert.equal(h.c.count("diamond"), 0);
});

test("items added a moment later join the stack's timer (which then waits the full delay)", () => {
    const h = harness();
    h.c.set(0, item("diamond", 1));
    h.poll();
    h.c.set(0, item("diamond", 10)); // one poll later
    h.poll();
    assert.equal(h.st.slots.get(0).parts.length, 1);
    h.run(DELAY - 2 * POLL);
    assert.equal(h.c.get(0).typeId, "diamond", "the 9 added later are not downgraded early");
    h.run(3 * POLL);
    assert.deepEqual([h.c.get(0).typeId, h.c.get(0).amount], ["iron_ingot", 10]);
    assert.equal(h.downgrades, 1);
});

test("hopper trickle: a stack filled item by item is downgraded once, in place", () => {
    const h = harness();
    let n = 0;
    let last = 0;
    while (n < 64) { // ~2.5 items per 20-tick poll (a hopper moves 1 item / 8 ticks)
        n = Math.min(64, n + (h.now % 40 ? 2 : 3));
        h.c.set(0, item("diamond", n));
        h.poll();
        last = h.now;
    }
    while (h.c.get(0).typeId === "diamond") h.poll();
    assert.ok(h.now >= last + DELAY, "nobody downgraded early");
    assert.deepEqual([h.c.get(0).typeId, h.c.get(0).amount, h.downgrades], ["iron_ingot", 64, 1]);
});

test("a trickle never keeps the first items waiting longer than 2 × delay", () => {
    const h = harness();
    let n = 1;
    h.c.set(0, item("diamond", n));
    h.poll();
    const start = h.now;
    while (h.c.count("iron_ingot") === 0 && h.now < start + 4 * DELAY) {
        if (n < 60) h.c.set(0, item("diamond", ++n)); // one more every poll
        h.poll();
    }
    assert.ok(h.c.count("iron_ingot") > 0 && h.now <= start + 2 * DELAY + 2 * POLL, `first downgrade at +${h.now - start}`);
});

test("pending parts per stack are capped (merged into the later due)", () => {
    const h = harness();
    const base = h.opts;
    h.opts = () => ({ ...base(), delay: 100000 });
    for (let i = 1; i <= 12; i++) { // one more item every 400 ticks (> the merge gap)
        h.c.set(0, item("diamond", i));
        h.run(400);
    }
    const pend = h.st.slots.get(0).parts.filter((p) => p.due !== SETTLED);
    assert.ok(pend.length <= MAX_PENDING_PARTS, `${pend.length} parts`);
    assert.equal(total(h.st.slots.get(0)), 12);
    for (const p of pend) assert.ok(p.due >= p.c + 100000, `merged part due ${p.due} < start ${p.c} + delay`);
});

test("put 5 on a settled stack and take 5 off again → nothing left to prank", () => {
    const h = harness();
    h.c.set(0, item("diamond", 10));
    h.run(DELAY + 2 * POLL);
    h.c.set(0, item("iron_ingot", 15));
    h.poll();
    h.c.set(0, item("iron_ingot", 10)); // the newest 5 leave
    h.run(2 * DELAY);
    assert.deepEqual([h.c.get(0).typeId, h.c.get(0).amount], ["iron_ingot", 10]);
    assert.equal(h.downgrades, 1);
});

test("partial downgrade merges into a stack of the target it fits on", () => {
    const h = harness();
    h.c.set(0, item("diamond", 5));
    h.run(DELAY + 2 * POLL); // iron x5 settled in slot 0
    h.c.set(3, item("diamond", 2));
    h.run(DELAY + 2 * POLL); // diamond x2 → iron x2 in slot 3 (whole stack)
    h.c.set(3, item("iron_ingot", 6)); // 4 more iron put on slot 3
    h.run(DELAY + 2 * POLL);
    assert.equal(h.c.count("iron_ingot"), 7);
    assert.equal(h.c.count("copper_ingot"), 4);
});

test("partial downgrade merges into an existing settled stack, which is then never downgraded again", () => {
    const h = harness();
    h.c.set(0, item("diamond", 5));
    h.c.set(1, item("iron_ingot", 10));
    h.run(DELAY + 2 * POLL); // slot 0 iron x5 settled, slot 1 copper x10 settled
    h.c.set(0, item("iron_ingot", 9)); // 4 added
    h.run(DELAY + 2 * POLL);
    assert.deepEqual([h.c.get(1).typeId, h.c.get(1).amount], ["copper_ingot", 14], "merged into the copper stack");
    h.c.set(1, item("copper_ingot", 16)); // 2 more copper put on it
    h.run(3 * DELAY);
    assert.equal(h.c.count("copper_ingot"), 14, "only the 2 added later");
    assert.equal(h.c.count("gold_ingot"), 2);
});

test("partial downgrade spreads over several slots (all or nothing)", () => {
    const h = harness(4);
    h.c.set(0, item("diamond", 5));
    h.run(DELAY + 2 * POLL); // iron x5 settled
    h.c.set(1, item("copper_ingot", 62)); // room for 2 (not tracked: copper → gold is in the fake chain, but it's new)
    h.st.slots.delete(1);
    h.c.set(0, item("iron_ingot", 9)); // 4 added
    h.c.set(3, item("torch", 1));
    h.poll();
    h.st.slots.set(1, { id: "copper_ingot", parts: [{ n: 62, due: SETTLED }] });
    h.run(DELAY + 2 * POLL);
    assert.deepEqual([h.c.get(0)?.typeId, h.c.get(0)?.amount], ["iron_ingot", 5]);
    assert.deepEqual([h.c.get(1).amount, h.c.get(2)?.typeId, h.c.get(2)?.amount], [64, "copper_ingot", 2]);
});

test("whole-stack downgrades run before partial ones", () => {
    const h = harness();
    h.c.set(0, item("diamond", 10));
    h.run(DELAY + 2 * POLL); // iron x10 settled in 0
    h.c.set(0, item("iron_ingot", 15)); // 5 added …
    h.c.set(1, item("diamond", 20)); // … and 20 fresh diamonds, due at the same time
    h.run(DELAY + 2 * POLL);
    assert.deepEqual([h.c.get(1).typeId, h.c.get(1).amount], ["iron_ingot", 20], "fresh stack replaced in place");
    assert.deepEqual([h.c.get(0).typeId, h.c.get(0).amount], ["iron_ingot", 10]);
    assert.equal(h.c.count("copper_ingot"), 5);
});

test("partial downgrades don't run while partialOk is false", () => {
    const h = harness();
    const base = h.opts;
    let ok = false;
    h.opts = () => ({ ...base(), partialOk: ok });
    h.c.set(0, item("diamond", 4));
    h.run(DELAY + 2 * POLL);
    h.c.set(0, item("iron_ingot", 6));
    h.run(DELAY + 2 * POLL);
    assert.equal(h.c.count("copper_ingot"), 0);
    ok = true;
    h.poll();
    assert.equal(h.c.count("copper_ingot"), 2);
});

test("partial downgrade waits for room when the chest is full", () => {
    const h = harness(3);
    h.c.set(0, item("diamond", 5));
    h.run(DELAY + 2 * POLL);
    h.c.set(1, item("torch", 1));
    h.c.set(2, item("torch", 1));
    h.c.set(0, item("iron_ingot", 8)); // 3 added, no free slot
    h.run(DELAY + 2 * POLL);
    assert.deepEqual([h.c.get(0).typeId, h.c.get(0).amount], ["iron_ingot", 8], "untouched while full");
    assert.equal(pendingCount(h.st.slots.get(0)), 3);
    h.c.set(2, undefined); // room
    h.run(2 * POLL);
    assert.equal(h.c.count("copper_ingot"), 3);
    assert.equal(h.c.count("iron_ingot"), 5);
});

// ── double chests ──────────────────────────────────────────────────────────────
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
    let now = h.now;
    for (let i = 0; i < 8; i++) { now += POLL; reconcile(h.st, h.c.snapshot(), now, h.opts()); }
    assert.equal(h.c.get(0).typeId, "iron_ingot");
});

// ── persistence ────────────────────────────────────────────────────────────────
test("a state written by a later version: nothing is read, so what lies in the chest is protected", () => {
    const st = deserialize(JSON.stringify({ v: 4, s: [[0, "diamond", [[5, 900]]]], z: 27, d: "current", t: 50 }));
    assert.deepEqual(st, emptyState());
    assert.equal(st.d, undefined, "without the scheme the first reconcile protects the contents (see the scheme tests)");
});

test("serialize / deserialize round trip (parts, transit) and older formats", () => {
    const h = harness();
    h.c.set(0, item("diamond", 5));
    h.c.set(1, item("netherite_sword", 1, "x"));
    h.run(DELAY + 2 * POLL);
    h.c.set(0, item("iron_ingot", 8)); // a settled part + a pending part
    h.c.set(2, item("gold_ingot", 3));
    h.c.set(1, undefined);
    h.cursor = item("diamond_sword", 1, "x"); // the sword was picked up onto a viewer's cursor
    h.poll();
    const raw = serialize(h.st);
    const back = deserialize(raw);
    assert.equal(serialize(back), raw);
    assert.deepEqual(back.slots.get(0).parts.map((p) => p.n), [5, 3]);
    assert.equal(back.slots.get(0).parts[0].due, SETTLED);
    assert.equal(back.transit.length, 1, "transit persisted");
    const pend = back.slots.get(0).parts.find((p) => p.due !== SETTLED);
    assert.ok(Number.isFinite(pend.c) && pend.c === h.st.slots.get(0).parts.find((p) => p.due !== SETTLED).c, "start tick persisted");
    const v1 = deserialize(JSON.stringify({ v: 1, s: [[0, "diamond", 5, 123]] }));
    assert.deepEqual(v1.slots.get(0).parts, [{ n: 5, due: 123 }], "v1 format readable");
    const v2 = deserialize(JSON.stringify({ v: 2, s: [[3, "diamond_sword", 1, SETTLED, "f"]], l: [["x", 1, 2, 3]], z: 27, d: "S", t: 9 }));
    assert.deepEqual([v2.slots.get(3).parts, v2.slots.get(3).f, v2.transit.length, v2.d, v2.sz], [[{ n: 1, due: SETTLED }], "f", 0, "S", 27], "v2 format readable, limbo dropped");
    const c = cloneState(back);
    c.slots.get(0).parts.push({ n: 1, due: 5000, c: 4000 }, { n: 1, due: 6000, c: 5000 });
    compact(c);
    assert.equal(c.slots.get(0).parts.filter((p) => p.due !== SETTLED).length, 1, "compact merges pending parts");
    assert.equal(c.transit.length, 0);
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
    assert.ok(settled(st.slots.get(1)), "existing diamond block protected");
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

test("switched off: what waits there and what comes in stays as it is, also once it is on again", () => {
    const h = harness(), o = h.opts;
    let off = false;
    h.opts = () => ({ ...o(), off });
    h.c.set(0, item("diamond", 5));
    h.c.set(1, item("netherite_sword", 1, "x"));
    h.c.set(2, item("bread", 3));
    h.run(DELAY / 2);
    h.cursor = h.c.get(1); // on its way to another slot in just that moment
    h.c.set(1, undefined);
    h.poll();
    off = true;
    h.run(DELAY);
    h.c.set(9, h.cursor);
    h.cursor = undefined;
    h.c.set(0, item("diamond", 8)); // three more
    h.c.set(3, item("gold_ingot", 7)); // and something new
    h.poll();
    assert.ok([...h.st.slots.values()].every(settled), "nothing has begun to wait, not even for a moment");
    h.run(2 * DELAY);
    const lies = "0:diamondx8 2:breadx3 3:gold_ingotx7 9:netherite_swordx1(x)";
    assert.equal(h.c.show(), lies);
    assert.ok([...h.st.slots.values()].every(settled) && !h.st.transit.length);
    off = false;
    h.run(2 * DELAY);
    assert.equal(h.c.show(), lies, "it had its chance");
    // rearranged: still the same things; one more of them, or taken out and put back: a new one
    h.c.set(5, h.c.get(3));
    h.c.set(3, undefined);
    h.c.set(0, item("diamond", 9));
    h.run(2 * DELAY);
    assert.equal(h.c.show(), "0:diamondx8 1:iron_ingotx1 2:breadx3 5:gold_ingotx7 9:netherite_swordx1(x)");
    h.c.set(5, undefined);
    h.poll();
    h.c.set(5, item("gold_ingot", 7));
    h.run(2 * DELAY);
    assert.equal(h.c.get(5).typeId, "dirt");
    assert.equal(h.downgrades, 2);
});

test("settle: nothing that is known to lie there, or hangs on a cursor, waits any longer, and no thing is lost", () => {
    const st = emptyState();
    st.slots.set(4, { id: "diamond", parts: [{ n: 2, due: SETTLED }, { n: 3, due: 900, c: 100 }, { n: 1, due: 950, c: 150 }] });
    st.slots.set(7, { id: "diamond_sword", f: "tag=x", parts: [{ n: 1, due: 800, c: 0 }] });
    st.transit.push({ id: "iron_ingot", parts: [{ n: 6, due: 700 }], exp: 1200, s: 2 });
    settle(st);
    assert.deepEqual([...st.slots, ...st.transit], [
        [4, { id: "diamond", parts: [{ n: 6, due: SETTLED }] }], [7, { id: "diamond_sword", f: "tag=x", parts: [{ n: 1, due: SETTLED }] }],
        { id: "iron_ingot", parts: [{ n: 6, due: SETTLED }], exp: 1200, s: 2 },
    ]);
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
    assert.ok(settled(h.st.slots.get(9)), "moved part stays settled");
    assert.equal(pendingCount(h.st.slots.get(1)), 20, "new stack gets a timer");
    assert.equal(total(h.st.slots.get(0)), 59);
});

test("sameState ignores seen; cloneState is deep", () => {
    const h = harness();
    h.c.set(0, item("diamond", 5));
    h.poll();
    const c = cloneState(h.st);
    c.seen = 999999;
    assert.equal(sameState(c, h.st), true);
    c.slots.get(0).parts[0].due = 1;
    assert.equal(sameState(c, h.st), false);
    assert.notEqual(h.st.slots.get(0).parts[0].due, 1);
});

test("cursorDeltas: one player's deltas; two players with the same kind → no transit for it", () => {
    const one = cursorDeltas(new Map([["a", new Map([["iron", 6]])]]), new Map([["a", new Map([["iron", 10]])]]));
    assert.deepEqual(one.info.get("iron"), { holding: 6, gained: 0, lost: 4 });
    assert.equal(one.busy, true);
    const two = cursorDeltas(
        new Map([["a", new Map([["iron", 10]])], ["b", new Map([["iron", 10]])]]),
        new Map([["a", new Map([["iron", 10]])]]));
    assert.deepEqual(two.info.get("iron"), { holding: 0, gained: 0, lost: 0 });
    assert.equal(cursorDeltas(new Map([["a", new Map()]]), undefined).busy, false);
});

test("two viewers: one player's fresh items can't take over another player's dragged stack", () => {
    const st = emptyState();
    const c = new FakeContainer(27);
    let now = 0, prev, downgrades = 0;
    const holds = { a: undefined, b: undefined };
    const poll = () => {
        now += POLL;
        const hold = new Map(Object.entries(holds).map(([p, it]) => [p, new Map(it ? [[it.typeId, it.amount]] : [])]));
        const { info } = cursorDeltas(hold, prev);
        prev = hold;
        reconcile(st, c.snapshot(), now, {
            delay: DELAY, cursor: info, isDowngradable: (t) => DOWN.has(t), fingerprint,
            downgrade: (slot, it) => { const out = { ...it, typeId: DOWN.get(it.typeId) }; c.set(slot, out); downgrades++; return out; },
        });
    };
    c.set(0, item("diamond", 10));
    for (let t = 0; t < DELAY + 2 * POLL; t += POLL) poll(); // iron x10 settled
    c.set(0, undefined); holds.a = item("iron_ingot", 10); poll(); // A picks it up
    holds.b = item("iron_ingot", 10); poll(); // B has 10 fresh iron on the cursor too
    holds.a = undefined; poll(); // A drops theirs into A's inventory: it left
    holds.b = undefined; c.set(3, item("iron_ingot", 10)); poll(); // B puts theirs in
    for (let t = 0; t < DELAY + 2 * POLL; t += POLL) poll();
    assert.equal(c.get(3).typeId, "copper_ingot");
});

test("upgrade from v0.3.2: a renamed stack's running timer survives the new fingerprints", () => {
    const st = deserialize(JSON.stringify({ v: 2, s: [[0, "diamond", 10, 900]], l: [], z: 27, d: "old", t: 0 }));
    const items = Array(27).fill(undefined);
    items[0] = item("diamond", 10, "Mine");
    const o = {
        delay: DELAY, scheme: "new", isDowngradable: (id) => DOWN.has(id), fingerprint,
        legacyFingerprint: () => undefined, // v0.3.2 recorded no fingerprint for stackables
        downgrade: (s, it) => (items[s] = { ...it, typeId: DOWN.get(it.typeId) }),
    };
    reconcile(st, items, 100, o);
    assert.equal(st.slots.get(0).f, "name=Mine", "re-keyed to the new fingerprint");
    assert.deepEqual(st.slots.get(0).parts, [{ n: 10, due: 900 }], "timer kept");
    reconcile(st, items, 920, o);
    assert.equal(items[0].typeId, "iron_ingot");
});

test("TRACKING_VERSION is part of the scheme signature (v0.3.2 states get the one-time protection)", () => {
    const { table } = buildTable(() => true);
    let h = 0x811c9dc5; // the v0.3.2 signature: FNV-1a over the sorted keys only
    for (const id of [...table.keys()].sort()) {
        for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193) >>> 0;
        h = Math.imul(h ^ 0x7c, 0x01000193) >>> 0;
    }
    assert.notEqual(schemeSignature(table), h.toString(36));
});

test("vanishing: a stack put in disappears after the delay; added items vanish, the rest stays", () => {
    const h = harness();
    h.c.set(0, item("bread", 5));
    h.run(DELAY - 2 * POLL);
    assert.equal(h.c.get(0)?.typeId, "bread", "not before the delay");
    h.run(3 * POLL);
    assert.equal(h.c.get(0), undefined, "vanished");
    assert.equal(h.st.slots.size, 0);
    // a stick that lay there since … (protected stack), then 3 more put on top
    h.c.set(1, item("stick", 4));
    baseline(h.st, h.c.snapshot(), h.now, h.opts());
    h.c.set(1, item("stick", 7));
    h.run(DELAY + 2 * POLL);
    assert.deepEqual([h.c.get(1)?.typeId, h.c.get(1)?.amount], ["stick", 4], "only the 3 added ones vanished");
    h.run(2 * DELAY);
    assert.equal(h.c.get(1)?.amount, 4);
});
