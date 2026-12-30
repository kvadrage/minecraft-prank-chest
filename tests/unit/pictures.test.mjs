// What the shuffle chest draws: every number of stacks, nothing lost, only places change.
import { test } from "node:test";
import assert from "node:assert/strict";
import { picture, rearrange, SLOTS } from "../../src/behavior_pack/scripts/pictures.js";

function rng(seed) { // mulberry32
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

test("every picture has exactly as many cells as there are stacks", () => {
    const without = [];
    for (let n = 0; n <= SLOTS; n++) {
        const p = picture(n);
        if (!p) { without.push(n); continue; }
        const cells = [...p.eyes, ...p.rest];
        assert.equal(cells.length, n);
        assert.equal(new Set(cells).size, n);
        assert.ok(cells.every((c) => Number.isInteger(c) && c >= 0 && c < SLOTS));
    }
    assert.deepEqual(without, [0, 1, 26, 27], "almost empty and full chests have no picture");
});

test("what is to be seen: two eyes and a smile, HA, a chessboard", () => {
    const drawn = {
        3: ["..#...#..", ".........", "....#...."],
        5: ["...#.#...", ".........", "...###..."],
        8: ["..#...#..", ".#.....#.", "..##.##.."],
        9: ["..#...#..", ".#.....#.", "..#####.."],
        10: ["..#...#..", ".#..#..#.", "..#####.."],
        12: [".##...##.", ".#..#..#.", "..#####.."],
        13: [".#.#..#..", ".###.###.", ".#.#.#.#."],
        14: ["#.#.#.#.#", ".#.#.#.#.", "#.#.#.#.#"],
    };
    for (const [n, rows] of Object.entries(drawn)) {
        const { eyes, rest } = picture(Number(n)), cells = [...eyes, ...rest];
        assert.deepEqual([0, 9, 18].map((from) => Array.from({ length: 9 }, (_, i) => (cells.includes(from + i) ? "#" : ".")).join("")), rows, n);
    }
});

test("pictures are the same from the left and from the right (except letters)", () => {
    for (let n = 2; n < SLOTS / 2; n++) {
        if (n === 13) continue; // HA
        const p = picture(n), cells = new Set([...p.eyes, ...p.rest]);
        for (const c of cells) assert.ok(cells.has(c - (c % 9) + (8 - (c % 9))), `${n}: ${c}`);
    }
});

test("only places change, whatever lies there", () => {
    for (let round = 0; round < 800; round++) {
        const random = rng(round * 7 + 27), n = Math.floor(random() * (SLOTS + 1));
        const kinds = new Array(SLOTS).fill(undefined);
        for (const s of Array.from({ length: SLOTS }, (_, i) => i).sort(() => random() - 0.5).slice(0, n)) kinds[s] = `k${Math.floor(random() * 6)}`;
        const now = kinds.map((k, i) => (k === undefined ? undefined : `${k}#${i}`)), before = [...now];
        const swaps = rearrange(kinds, random);
        for (const [a, b] of swaps) {
            assert.notEqual(a, b);
            [now[a], now[b]] = [now[b], now[a]];
        }
        assert.ok(swaps.length <= n);
        assert.deepEqual(now.filter(Boolean).sort(), before.filter(Boolean).sort());
        const p = picture(n);
        if (p) assert.deepEqual(now.flatMap((x, i) => (x ? [i] : [])), [...p.eyes, ...p.rest].sort((a, b) => a - b));
    }
});

test("the eyes are a pair of the same kind when there is one", () => {
    for (let seed = 0; seed < 50; seed++) {
        const kinds = new Array(27).fill(undefined);
        ["dirt", "stone", "diamond", "log", "diamond", "sand", "bread", "iron", "gold"].forEach((k, i) => { kinds[i] = k; });
        const now = [...kinds];
        for (const [a, b] of rearrange(kinds, rng(seed))) [now[a], now[b]] = [now[b], now[a]];
        assert.deepEqual([now[2], now[6]], ["diamond", "diamond"]);
    }
});

test("whoever opens it again finds something changed, even if the things lie in the picture already", () => {
    for (const drawn of [true, false]) {
        for (let n = 1; n <= SLOTS; n++) {
            for (let seed = 0; seed < 40; seed++) {
                const random = rng(1000 * n + seed), some = ["diamond", "bread", "stone", "log"].slice(0, 2 + (seed % 3));
                const now = new Array(SLOTS).fill(undefined);
                for (let i = 0; i < n; i++) now[i] = i < 2 ? some[i] : some[Math.floor(random() * some.length)];
                for (let visit = 1; visit < 6; visit++) {
                    const was = [...now], swaps = rearrange(was, random, drawn);
                    for (const [a, b] of swaps) [now[a], now[b]] = [now[b], now[a]];
                    assert.notDeepEqual(now, was, `${n} stacks, visit ${visit}, ${drawn ? "a picture" : "stripes"}`);
                }
            }
        }
    }
    // the same thing in every slot: they change places all the same
    for (const n of [2, 9, SLOTS]) assert.ok(rearrange(Array.from({ length: SLOTS }, (_, i) => (i < n ? "stone" : undefined)), rng(n)).length > 0, `${n}`);
});

test("on a phone one stack alone stays where everybody sees it", () => {
    for (let from = 0; from < SLOTS; from++) {
        const to = new Set();
        for (let seed = 0; seed < 60; seed++) {
            const swaps = rearrange(Array.from({ length: SLOTS }, (_, i) => (i === from ? "bread" : undefined)), rng(from * 100 + seed), false);
            assert.equal(swaps.length, 1);
            assert.equal(swaps[0][0], from);
            to.add(swaps[0][1]);
        }
        assert.deepEqual([...to].sort((a, b) => a - b), [0, 2, 4, 6, 8].filter((s) => s !== from));
    }
});

test("for a window that isn't nine wide: every second slot from the top, or all but every second", () => {
    for (let n = 2; n <= SLOTS; n++) {
        const kinds = new Array(SLOTS).fill(undefined);
        for (let i = 0; i < n; i++) kinds[SLOTS - 1 - i] = `k${i}`;
        const now = [...kinds];
        for (const [a, b] of rearrange(kinds, rng(n), false)) [now[a], now[b]] = [now[b], now[a]];
        assert.deepEqual(now.filter(Boolean).sort(), kinds.filter(Boolean).sort());
        const taken = now.map((x) => (x ? "#" : ".")).join("");
        assert.match(taken, n <= SLOTS / 2 ? /^(#\.)*#?\.*$/ : /^(#\.)*#+$/, `${n}: ${taken}`);
    }
});

test("an empty chest has nothing to move", () => assert.deepEqual(rearrange(new Array(27).fill(undefined)), []));
