// Which chest beside a double chest is its other half: random rows, any part of them not loaded, against what the model knows.
import test from "node:test";
import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const skip = nodeModule.registerHooks ? false : "tests/model/hooks.mjs needs Node 22.15 or newer";
if (!skip) await import("../model/hooks.mjs");
const G = skip ? /** @type {any} */ (undefined) : await import("../model/server.mjs");
const SCRIPTS = join(process.env.E2E_SOURCE || fileURLToPath(new URL("../..", import.meta.url)), "src/behavior_pack/scripts"); // E2E_SOURCE: other scripts, e.g. a copy with a fault in it
const OW = "minecraft:overworld";
const ACROSS = { north: "south", south: "north", east: "west", west: "east" };
const SOME = () => random(2) === 1;
/** What lies in the double chests of a row: a list of [slot, thing, how many] for each. In all but the first sort some differ, in one point only. */
const SORTS = [
    () => [],
    () => (SOME() ? [[0, "stick", 1]] : []),
    () => [[0, "stick", 1 + random(2)]],
    () => [[0, SOME() ? "stick" : "bread", 1]],
    () => [[random(2), "stick", 1]],
    () => [[0, "stick", 1], ...(SOME() ? [[53, "stick", 1]] : [])],
];

let seed = 7;
/** mulberry32: a whole number below n. */
const random = (n) => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % n;
};

test("the other half of a double chest in a row: always the right one, or none as long as nobody can tell", { skip }, async () => {
    const { otherHalf } = await import(pathToFileURL(join(SCRIPTS, "blocks.js")).href), dim = G.dimOf(OW), seen = { right: 0, unknown: 0 };
    for (let round = 0; round < 1500; round++) {
        G.blocks.clear();
        G.unloaded.clear();
        const facing = Object.keys(ACROSS)[random(4)], along = (n) => (facing === "north" || facing === "south" ? [n, 64, 3] : [3, 64, n]);
        const block = (n) => new G.Block(dim, ...along(n)), chunk = (n) => { const [x, , z] = along(n); return `${OW}|${x >> 4}|${z >> 4}`; }, away = (n) => G.unloaded.has(chunk(n));
        const start = random(40) - 20, pairs = 1 + random(random(3) ? 5 : 24), last = start + 2 * pairs, things = SORTS[random(SORTS.length)];
        for (let i = 0; i < pairs; i++) {
            const [a, b] = [start + 2 * i, start + 2 * i + 1];
            for (const n of SOME() ? [a, b] : [b, a]) G.putChest(OW, ...along(n), facing);
            const box = block(a).getComponent("minecraft:inventory").container;
            for (const [slot, id, amount] of things()) box.setItem(slot, new G.ItemStack(`minecraft:${id}`, amount));
        }
        // what stands at its ends: nothing, a single chest, or one that looks the other way
        for (const n of [start - 1, last]) { const end = random(3); if (end) G.putChest(OW, ...along(n), end === 1 ? facing : ACROSS[facing]); }
        for (const c of new Set(Array.from({ length: last - start + 4 }, (_, i) => chunk(start - 2 + i)))) if (!random(3)) G.unloaded.add(c);
        if (SOME()) for (const n of [start, last - 1]) G.unloaded.add(chunk(n)); // both ends out of sight
        const holds = Array.from({ length: last - start }, (_, i) => { const { container } = block(start + i).getComponent("minecraft:inventory"); return JSON.stringify(Array.from({ length: 54 }, (_, s) => { const it = container.getItem(s); return it && [s, it.typeId, it.amount]; }).filter(Boolean)); });
        for (let n = start; n < last; n++) {
            if (away(n)) continue;
            const mate = start + ((n - start) ^ 1), is = otherHalf(block(n)), where = JSON.stringify({ round, facing, start, pairs, n, unloaded: [...G.unloaded] });
            assert.notEqual(is, undefined, `a double chest is never a single one: ${where}`);
            if (is) assert.equal(is.key, block(mate).key, where);
            // it has to know: the other half is loaded, and within 32 blocks to one side the row ends, or one holds something else
            const ends = (step) => {
                for (let k = n + step, far = 1; far <= 32; k += step, far++) {
                    if (away(k)) return false;
                    if (k < start || k >= last || holds[k - start] !== holds[n - start]) return true;
                }
                return false;
            };
            if (!away(mate) && (ends(1) || ends(-1))) assert.ok(is, `it could have known: ${where}`);
            else assert.equal(is, null, `nobody can know that: ${where}`);
            seen[is ? "right" : "unknown"]++;
        }
    }
    G.unloaded.clear();
    assert.ok(seen.right > 5000 && seen.unknown > 300, JSON.stringify(seen));
});
