// P-Chests go on behaving as in the released version while the other chests are built around them. The released scripts
// (from the git tag) and these live through the same random worlds in a stand-in for the game (tests/model/), and all they
// do there has to be the same, line for line: what they save, drop, put into chests, say and play.
// Seconds instead of the ten minutes of the end-to-end tests, but a model, not the game: this one compares, those prove.
// Where P-Chests are meant to change, raise RELEASED once that is out, or say here what differs and why:
//   since 0.6 there are three chests that look alike, so whoever places one reads its name on the action bar
//   since 0.6 several P-Chests in one explosion all find their drop: here each explosion hits one
//   since 0.6 it is counted how often chests bite and shuffle: never here
//   since 0.6.1 the rules know the woods and stones that came after 1.26.13: the stand-in is a game without them
import { makeKey, parseKey } from "../../src/behavior_pack/scripts/keys.js";
import test from "node:test";
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import * as nodeModule from "node:module";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const RELEASED = "v0.5.2";
const WORLDS = Number(process.env.WORLDS) || 40, ACTIONS = 1500; // tests/e2e/all.mjs release plays 400
const ROOT = fileURLToPath(new URL("../..", import.meta.url)), MODEL = join(ROOT, "tests/model"), NOW = join(process.env.E2E_SOURCE || ROOT, "src/behavior_pack/scripts"); // all.mjs tests a copy

/** What the scripts did in world `seed`, and what happened there. The version's own number may differ. */
async function life(folder, seed) {
    const version = readFileSync(join(folder, "main.js"), "utf8").match(/VERSION = "([^"]+)"/)[1];
    const { stdout } = await promisify(execFile)(process.execPath, ["--import", join(MODEL, "hooks.mjs"), join(MODEL, "life.mjs"), folder, String(seed), String(ACTIONS)], { cwd: MODEL, maxBuffer: 1 << 28 });
    const lines = stdout.trimEnd().replaceAll(version, "<version>").replaceAll(',"peeks":0,"bites":0,"licks":0,"shuffles":0', "").split("\n");
    const happened = JSON.parse(lines.pop());
    const names = lines.filter((l) => l.startsWith("actionBar"));
    assert.ok(names.every((l) => l.endsWith('{"rawtext":[{"translate":"P-Chest"}]}')), names.find((l) => !l.includes('"P-Chest"')));
    return { happened, names: names.length, lines: lines.filter((l) => !l.startsWith("actionBar")) };
}

// 0.5.2 sometimes let the second half run once before the partner cache caught up.
// It saved the same settled state again with a newer "seen" tick (t). Since 0.6.2
// the pair is resolved even on watched ticks. Only the OLD trace may contain an
// extra refresh, and both matching snapshots must already have been persisted.
function oldMirrorRefresh(lines, i) {
    const prefix = "prop prankchest:chest|";
    if (!lines[i].startsWith(prefix)) return false;
    const split = lines[i].indexOf(" ", prefix.length), raw = lines[i].slice(split + 1);
    const key = lines[i].slice(prefix.length, split), cell = parseKey(key);
    if (!cell || !raw.startsWith("{")) return false;
    const data = JSON.parse(raw);
    if (data.v !== 3 || data.z !== 54 || data.h !== 1 || data.x.length ||
        data.s.some(([, , parts]) => parts.some(([, due]) => due !== -1))) return false;
    function last(k) {
        const p = prefix + k + " ";
        for (let n = i - 1; n >= 0; n--) if (lines[n].startsWith(p)) return lines[n].slice(p.length);
    }
    const saved = last(key);
    if (!saved?.startsWith("{")) return false;
    const before = JSON.parse(saved);
    if (!(before.t < data.t) || JSON.stringify({ ...before, t: data.t }) !== raw) return false;
    const other = JSON.stringify({ ...before, h: 0 });
    return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) =>
        last(makeKey(cell.dimId, cell.x + dx, cell.y, cell.z + dz)) === other);
}

function compareTraces(released, current, seed) {
    let j = 0;
    for (let i = 0; i < released.length; i++) {
        if (released[i] === current[j]) { j++; continue; }
        if (oldMirrorRefresh(released, i)) continue;
        assert.fail(`world ${seed}, line ${i}:\n${released.slice(Math.max(0, i - 6), i).join("\n")}\n${RELEASED}: ${released[i]}\nnow:    ${current[j]}`);
    }
    assert.equal(j, current.length, `world ${seed}, extra line: ${current[j]}`);
    return released.length - current.length;
}

test("only the release may repeat a settled mirror that both halves already saved", () => {
    const row = (x, h, t, due = -1) => `prop prankchest:chest|minecraft:overworld|${x}|64|0 ` +
        JSON.stringify({ v: 3, s: [[3, "minecraft:iron_ingot", [[1, due]]]], x: [], z: 54, d: "same", t, h });
    const pair = [row(1, 0, 10), row(2, 1, 10)], again = row(2, 1, 13);
    assert.equal(compareTraces([...pair, again, "end"], [...pair, "end"], 0), 1);
    assert.throws(() => compareTraces(pair, [...pair, again], 0), assert.AssertionError);
    assert.throws(() => compareTraces(pair, pair.slice(0, 1), 0), assert.AssertionError);
    assert.throws(() => compareTraces([pair[1], again], [pair[1]], 0), assert.AssertionError);
    for (const changed of [row(2, 1, 13, 30), row(2, 1, 9), row(2, 0, 13), again.replace("iron", "gold"), "setItem"]) {
        assert.throws(() => compareTraces([...pair, changed], pair, 0), assert.AssertionError);
    }
    const pending = [row(1, 0, 10, 30), row(2, 1, 10, 30)];
    assert.throws(() => compareTraces([...pending, row(2, 1, 13, 30)], pending, 0), assert.AssertionError);
});

test(`P-Chests do the same as in ${RELEASED}, in ${WORLDS} random worlds`, async (t) => {
    if (!nodeModule.registerHooks) return t.skip("tests/model/hooks.mjs needs Node 22.15 or newer");
    const old = mkdtempSync(join(tmpdir(), "prankchest-released-"));
    try {
        // by way of a file: tar stops reading at the end mark, and a pipe to it breaks once in a hundred times on a busy computer
        const tar = join(old, "released.tar");
        try {
            execFileSync("git", ["-C", ROOT, "archive", "-o", tar, RELEASED, "src/behavior_pack/scripts"], { stdio: "ignore" });
        } catch { // no git here, or a copy without the tags
            return t.skip(`no ${RELEASED} in this copy`);
        }
        mkdirSync(join(old, "scripts"));
        execFileSync("tar", ["-xf", tar, "-C", join(old, "scripts"), "--strip-components=3"]);

        const happened = {};
        let seed = 0;
        await Promise.all(Array.from({ length: Math.max(1, Math.floor(availableParallelism() / 2)) }, async () => {
            while (seed < WORLDS) {
                const s = ++seed;
                const [a, b] = await Promise.all([life(join(old, "scripts"), s), life(NOW, s)]);
                const skipped = compareTraces(a.lines, b.lines, s);
                if (skipped) t.diagnostic(`world ${s}: ${skipped} repeated settled mirror write(s) in ${RELEASED}`);
                assert.ok(a.names === 0 && b.names > 0, `world ${s}: the name of a P-Chest just placed, ${a.names} and ${b.names} times`);
                for (const [k, n] of Object.entries(a.happened)) happened[k] = (happened[k] ?? 0) + n;
            }
        }));
        // the same nothing would prove nothing
        for (const k of ["placed P", "placed normal", "by held", "by last", "broke P", "blew up P", "moved P", "replaced by a normal one", "restart"]) assert.ok(happened[k] >= WORLDS, `${k}: ${happened[k]} times`);
        t.diagnostic(JSON.stringify(happened));
    } finally {
        rmSync(old, { recursive: true, force: true });
    }
});
