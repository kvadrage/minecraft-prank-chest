// The saved records of the chests that bite and shuffle: what is written, what is left alone, and what a later version may
// have put there. Run: node --test tests/unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { createTricks, readRecord, recordOf, PROP_TRICK_PREFIX, POLL_TICKS } from "../../src/behavior_pack/scripts/tricks.js";
import { makeKey, parseKey, phaseOf } from "../../src/behavior_pack/scripts/keys.js";

const D = "minecraft:overworld";
const at = (x, y = 64, z = 0, d = D) => makeKey(d, x, y, z);
/** The world's saved data, and every write to it in order. */
function saved(first = {}) {
    const props = new Map(Object.entries(first).map(([k, v]) => [PROP_TRICK_PREFIX + k, v]));
    const w = { props, log: [], may: true, warnings: [], fail: false };
    w.world = {
        ids: () => [...props.keys(), "prankchest:settings", "prankchest:chest|" + at(99)], read: (id) => props.get(id), mayWrite: () => w.may, warn: (t) => w.warnings.push(t),
        write: (id, v) => {
            if (w.fail) throw new Error("full");
            assert.ok(id.startsWith(PROP_TRICK_PREFIX), `${id}: older versions take everything else for their own`);
            assert.ok(w.may, `written while another copy may be at work: ${id}`);
            w.log.push([id.slice(PROP_TRICK_PREFIX.length), v]);
            if (v === undefined) props.delete(id);
            else props.set(id, v);
        },
    };
    w.now = () => Object.fromEntries([...props].map(([k, v]) => [k.slice(PROP_TRICK_PREFIX.length), v]).sort());
    return w;
}
const BITE = '{"v":1,"k":"bite"}', SHUFFLE = '{"v":1,"k":"shuffle"}', SECOND = '{"v":1,"k":"shuffle","h":1}', MESSED = '{"v":1,"k":"shuffle","m":1}', SECOND_MESSED = '{"v":1,"k":"shuffle","h":1,"m":1}';
/** Nothing here may be touched: a later version's, a kind we don't know, and what nobody can read. */
const STRANGE = ['{"v":2,"k":"bite"}', '{"v":1,"k":"run","s":[1,2]}', "", "{", "null", "[]", "7", '"bite"', '{"k":"bite"}', '{"v":"1","k":"bite"}', '{"v":1,"k":"worse"}', '{"v":1,"k":"constructor"}'];

test("keys: there and back, and nothing that isn't one", () => {
    assert.equal(at(-3.2, 64.9, 7), "minecraft:overworld|-4|64|7");
    assert.deepEqual(parseKey(at(-4, 64, 7)), { dimId: D, x: -4, y: 64, z: 7 });
    for (const bad of ["", "a|1|2", "a|1|2|3|4", "|1|2|3", "a|1.5|2|3", "a|x|2|3"]) assert.equal(parseKey(bad), undefined, bad);
    for (const x of [-41, -1, 0, 5, 1000003]) assert.ok(phaseOf({ x, y: -60, z: 13 }, 20) >= 0 && phaseOf({ x, y: -60, z: 13 }, 20) < 20);
});

test("a record says the kind, which half of a double chest it is, and whether it has shuffled", () => {
    for (const raw of [BITE, SHUFFLE, SECOND, MESSED, SECOND_MESSED]) assert.equal(recordOf(readRecord(raw)), raw);
    assert.deepEqual(readRecord(SECOND), { kind: "shuffle", half: 1, mess: false, more: {} });
    assert.deepEqual(readRecord(MESSED), { kind: "shuffle", half: 0, mess: true, more: {} });
    const odd = readRecord('{"v":1,"k":"shuffle","h":7,"m":7}');
    assert.deepEqual([odd.half, odd.mess], [0, false]);
    // what a later version adds to a record that is still version 1 isn't lost when this one writes it
    assert.deepEqual(JSON.parse(recordOf({ ...readRecord('{"v":1,"k":"shuffle","h":1,"wax":true}'), half: 0 })), { wax: true, v: 1, k: "shuffle" });
    for (const raw of STRANGE) assert.deepEqual([readRecord(raw).kind, recordOf(readRecord(raw))], [undefined, raw]);
});

test("placed, written at once; the half only where it matters", () => {
    const w = saved(), t = createTricks(w.world);
    t.load();
    t.put(at(1), "bite", 1);
    t.put(at(2), "shuffle", 1);
    t.put(at(3), "shuffle", 0);
    assert.deepEqual(w.now(), { [at(1)]: BITE, [at(2)]: SECOND, [at(3)]: SHUFFLE });
    t.first(t.all.get(at(2)));
    t.first(t.all.get(at(3)));
    assert.deepEqual(w.log.slice(3), [[at(2), SHUFFLE]], "written once, and only what has changed");
    assert.ok([...t.all.values()].every((x) => x.phase >= 0 && x.phase < POLL_TICKS && !x.dirty));
    assert.equal(t.put("nonsense", "bite", 0), undefined);
});

test("it has shuffled: written once, there after a restart, taken along by a piston, forgotten with the chest", () => {
    const w = saved({ [at(1)]: SHUFFLE, [at(2)]: SECOND }), t = createTricks(w.world);
    t.load();
    for (const k of [at(1), at(2), at(1), at(2)]) t.messed(t.all.get(k));
    assert.deepEqual(w.log, [[at(1), MESSED], [at(2), SECOND_MESSED]]);
    const next = createTricks(w.world);
    next.load();
    assert.deepEqual([...next.all.values()].map((x) => [x.half, x.mess]), [[0, true], [1, true]]);
    next.move([at(1), at(2)], [0, 0, 1]);
    assert.deepEqual(w.now(), { [at(1, 64, 1)]: MESSED, [at(2, 64, 1)]: MESSED });
    next.put(at(1, 64, 1), "shuffle", 0); // another chest at the same place
    assert.deepEqual(w.now(), { [at(1, 64, 1)]: SHUFFLE, [at(2, 64, 1)]: MESSED });
});

test("what a later version adds to a record that is still version 1 stays in it, whatever happens to the chest", () => {
    const w = saved({ [at(1)]: '{"wax":true,"v":1,"k":"shuffle","h":1}', [at(2)]: '{"v":1,"k":"bite","wax":[1]}' }), t = createTricks(w.world);
    t.load();
    const [shuffler] = t.all.values();
    t.first(shuffler);
    t.messed(shuffler);
    assert.deepEqual(JSON.parse(w.now()[at(1)]), { wax: true, v: 1, k: "shuffle", m: 1 });
    t.move([at(1), at(2)], [0, 0, 1]);
    assert.deepEqual(Object.values(w.now()).map((raw) => JSON.parse(raw).wax), [true, [1]]);
    assert.deepEqual(Object.keys(w.now()), [at(1, 64, 1), at(2, 64, 1)]);
});

test("loading writes nothing, and gives strange records back as they were", () => {
    const first = { [at(1)]: BITE, [at(2)]: SECOND, ...Object.fromEntries(STRANGE.map((s, i) => [at(10 + i), s])), nonsense: BITE };
    const w = saved(first), t = createTricks(w.world);
    t.load();
    t.flush();
    assert.deepEqual(w.log, []);
    assert.deepEqual([...t.all.values()].filter((x) => x.kind).map((x) => [x.key, x.kind, x.half]), [[at(1), "bite", 0], [at(2), "shuffle", 1]]);
    assert.equal(t.all.size, 2 + STRANGE.length);
    // pushed by a piston they go along, word for word; broken, they go
    const strange = STRANGE.map((_, i) => at(10 + i));
    t.move(strange, [0, 1, 0]);
    for (const [i, s] of STRANGE.entries()) assert.deepEqual([w.now()[at(10 + i)], w.now()[at(10 + i, 65)]], [undefined, s]);
    for (const [i] of STRANGE.entries()) assert.equal(t.remove(at(10 + i, 65)), true);
    assert.deepEqual(w.now(), { [at(1)]: BITE, [at(2)]: SECOND, nonsense: BITE });
    assert.equal(t.remove(at(500)), false);
});

test("a row of chests pushed by one: each lands where the next one has just stood", () => {
    const w = saved(), t = createTricks(w.world);
    t.load();
    t.put(at(1), "bite", 0);
    t.put(at(2), "shuffle", 0);
    t.put(at(3), "bite", 0);
    t.put(at(4), "shuffle", 0); // stale: nothing stands there any more
    assert.deepEqual(t.move([at(1), at(2), at(3), at(77)], [1, 0, 0]).map((x) => [x.key, x.kind]), [[at(2), "bite"], [at(3), "shuffle"], [at(4), "bite"]]);
    assert.deepEqual(w.now(), { [at(2)]: BITE, [at(3)]: SHUFFLE, [at(4)]: BITE });
    t.move([at(4), at(3), at(2)], [-1, 0, 0]);
    assert.deepEqual(w.now(), { [at(1)]: BITE, [at(2)]: SHUFFLE, [at(3)]: BITE });
});

test("a piston takes a double chest apart: what it has pushed is a chest of its own", () => {
    // measured on 1.26.13.1, 1.26.66.1 and 1.26.71.1, also for a whole double chest pushed at once
    const w = saved({ [at(1)]: SHUFFLE, [at(2)]: SECOND }), t = createTricks(w.world);
    t.load();
    t.move([at(1), at(2)], [1, 0, 0]);
    assert.deepEqual(w.now(), { [at(2)]: SHUFFLE, [at(3)]: SHUFFLE });
});

test("while another copy may be at work nothing is written, and afterwards everything that has happened", () => {
    const w = saved({ [at(1)]: BITE, [at(2)]: SHUFFLE, [at(3)]: SECOND, [at(4)]: BITE }), t = createTricks(w.world);
    w.may = false;
    t.load();
    t.remove(at(1)); // broken
    t.remove(at(2)); // broken, and another one placed there
    t.put(at(2), "bite", 0);
    t.put(at(5), "shuffle", 1); // new
    t.put(at(6), "bite", 0); // new, and broken again
    t.remove(at(6));
    t.move([at(4)], [0, 0, 5]);
    assert.deepEqual(w.log, []);
    w.may = true;
    t.flush();
    assert.deepEqual(w.now(), { [at(2)]: BITE, [at(3)]: SECOND, [at(5)]: SECOND, [at(4, 64, 5)]: BITE });
    const n = w.log.length;
    t.flush();
    assert.equal(w.log.length, n, "once");
});

test("the other copy works here: this one forgets, and writes nothing any more", () => {
    const w = saved({ [at(1)]: BITE }), t = createTricks(w.world);
    w.may = false;
    t.load();
    t.remove(at(1));
    t.put(at(2), "bite", 0);
    t.clear();
    w.may = true; // it never may again, but if it did
    t.flush();
    assert.deepEqual([w.log, t.all.size, w.now()], [[], 0, { [at(1)]: BITE }]);
});

test("a world that can't be written to: said once per try, not every second", () => {
    const w = saved(), t = createTricks(w.world);
    t.load();
    w.fail = true;
    t.put(at(1), "bite", 0);
    t.flush();
    assert.equal(w.warnings.length, 1);
    assert.equal(t.all.get(at(1)).kind, "bite", "it bites until the world is closed");
});
