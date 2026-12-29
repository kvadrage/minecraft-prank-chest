// P-Chests go on behaving as in the released version while the other chests are built around them. The released scripts
// (from the git tag) and these live through the same random worlds in a stand-in for the game (tests/model/), and all they
// do there has to be the same, line for line: what they save, drop, put into chests, say and play.
// Seconds instead of the ten minutes of the end-to-end tests, but a model, not the game: this one compares, those prove.
// Where P-Chests are meant to change, raise RELEASED once that is out, or say here what differs and why:
//   since 0.6 there are three chests that look alike, so whoever places one reads its name on the action bar
//   since 0.6 several P-Chests in one explosion all find their drop: here each explosion hits one
//   since 0.6 it is counted how often chests bite and shuffle: never here
//   since 0.6.1 the rules know the woods and stones that came after 1.26.13: the stand-in is a game without them
//   since 0.6.2 a double chest of two P-Chests waits while one of them isn't loaded: here all chests go at once
//   since 0.6.3 a P-Chest that nobody has told so takes a second before it believes that its other half is gone (main.js
//     otherHalfGone): here no half goes alone without an event, and nobody comes back from far away
//   since 0.6.3 what lies in a chest that is suddenly the other half of a P-Chest, though nobody has placed it there, is safe: here
//     no chest appears beside one
//   since 0.6.3 the record of a P-Chest that is the first half of a double one says that this is certain ("c":1, main.js loadRegistry)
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
    const lines = stdout.trimEnd().replaceAll(version, "<version>").replaceAll(',"peeks":0,"bites":0,"licks":0,"shuffles":0', "").replaceAll(/("z":54,[^\n]*"h":0),"c":1\}/g, "$1}").split("\n");
    const happened = JSON.parse(lines.pop());
    const names = lines.filter((l) => l.startsWith("actionBar"));
    assert.ok(names.every((l) => l.endsWith('{"rawtext":[{"translate":"P-Chest"}]}')), names.find((l) => !l.includes('"P-Chest"')));
    return { happened, names: names.length, lines: lines.filter((l) => !l.startsWith("actionBar")) };
}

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
                const i = a.lines.findIndex((l, n) => l !== b.lines[n]);
                assert.ok(i < 0 && a.lines.length === b.lines.length, `world ${s}, line ${i}:\n${a.lines.slice(Math.max(0, i - 6), i).join("\n")}\n${RELEASED}: ${a.lines[i]}\nnow:    ${b.lines[i]}`);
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
