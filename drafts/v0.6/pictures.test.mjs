import { test } from "node:test";
import assert from "node:assert/strict";
import { picture, rearrange, WIDTH } from "./behavior_pack/scripts/pictures.js";

function rng(seed) { // mulberry32
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

for (const size of [27, 54]) {
    test(`${size} slots: every picture has exactly as many cells as there are stacks`, () => {
        const without = [];
        for (let n = 0; n <= size; n++) {
            const p = picture(n, size);
            if (!p) { without.push(n); continue; }
            const cells = [...p.eyes, ...p.rest];
            assert.equal(cells.length, n);
            assert.equal(new Set(cells).size, n);
            assert.ok(cells.every((c) => Number.isInteger(c) && c >= 0 && c < size));
        }
        assert.deepEqual(without, size === 27 ? [0, 1, 26, 27] : [0, 1, 2, 52, 53, 54], "almost empty and full chests have no picture");
    });
    test(`${size} slots: pictures are the same from the left and from the right (except letters)`, () => {
        for (let n = 2; n < size / 2; n++) {
            const p = picture(n, size);
            if (!p || [13, 26].includes(n)) continue;
            const cells = new Set([...p.eyes, ...p.rest]);
            for (const c of cells) assert.ok(cells.has(c - (c % WIDTH) + (WIDTH - 1 - (c % WIDTH))), `${n}: ${c}`);
        }
    });
    test(`${size} slots: only places change, whatever lies there`, () => {
        for (let round = 0; round < 400; round++) {
            const random = rng(round * 7 + size), n = Math.floor(random() * (size + 1));
            const kinds = new Array(size).fill(undefined);
            for (const s of Array.from({ length: size }, (_, i) => i).sort(() => random() - 0.5).slice(0, n)) kinds[s] = `k${Math.floor(random() * 6)}`;
            const now = kinds.map((k, i) => (k === undefined ? undefined : `${k}#${i}`)), before = [...now];
            const swaps = rearrange(kinds, random);
            for (const [a, b] of swaps) {
                assert.notEqual(a, b);
                [now[a], now[b]] = [now[b], now[a]];
            }
            assert.ok(swaps.length <= n);
            assert.deepEqual(now.filter(Boolean).sort(), before.filter(Boolean).sort());
            const p = picture(n, size);
            if (p) assert.deepEqual(now.flatMap((x, i) => (x ? [i] : [])), [...p.eyes, ...p.rest].sort((a, b) => a - b));
        }
    });
}

test("the eyes are a pair of the same kind when there is one", () => {
    for (let seed = 0; seed < 50; seed++) {
        const kinds = new Array(27).fill(undefined);
        ["dirt", "stone", "diamond", "log", "diamond", "sand", "bread", "iron", "gold"].forEach((k, i) => { kinds[i] = k; });
        const now = [...kinds];
        for (const [a, b] of rearrange(kinds, rng(seed))) [now[a], now[b]] = [now[b], now[a]];
        assert.deepEqual([now[2], now[6]], ["diamond", "diamond"]);
    }
});

test("for a window that isn't nine wide: every second slot from the top, or all but every second", () => {
    for (const size of [27, 54]) for (let n = 1; n <= size; n++) {
        const kinds = new Array(size).fill(undefined);
        for (let i = 0; i < n; i++) kinds[size - 1 - i] = `k${i}`;
        const now = [...kinds];
        for (const [a, b] of rearrange(kinds, rng(n), false)) [now[a], now[b]] = [now[b], now[a]];
        assert.deepEqual(now.filter(Boolean).sort(), kinds.filter(Boolean).sort());
        const taken = now.map((x) => (x ? "#" : ".")).join("");
        assert.match(taken, n <= size / 2 ? /^(#\.)*#?\.*$/ : /^(#\.)*#+$/, `${n} of ${size}: ${taken}`);
        if (n <= 12) assert.ok(now.slice(24).every((x) => !x), "a phone shows them all without scrolling");
    }
});

test("an empty chest has nothing to move", () => assert.deepEqual(rearrange(new Array(27).fill(undefined)), []));
