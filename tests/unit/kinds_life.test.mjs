// All kinds of chests in random worlds (tests/model/kinds_life.mjs): whatever happens to them, the scripts know which kind
// stands where, drop the right item, save the right record and leave a later version's records alone. The ones that bite do so
// when they should and cost nothing, the ones that shuffle move whole stacks in their own slots, and nothing else ever moves, nor
// changes in a P-Chest as long as these are switched off.
// A model, not the game: the end-to-end tests prove the same steps on real servers, one by one.
import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import * as nodeModule from "node:module";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const WORLDS = Number(process.env.WORLDS) || 24, ACTIONS = 900; // tests/e2e/all.mjs release plays 400
const ROOT = fileURLToPath(new URL("../..", import.meta.url)), MODEL = join(ROOT, "tests/model"), NOW = join(process.env.E2E_SOURCE || ROOT, "src/behavior_pack/scripts"); // all.mjs tests a copy

test(`every kind stays what it is, in ${WORLDS} random worlds`, async (t) => {
    if (!nodeModule.registerHooks) return t.skip("tests/model/hooks.mjs needs Node 22.15 or newer");
    const happened = {};
    let seed = 0;
    await Promise.all(Array.from({ length: Math.max(1, Math.floor(availableParallelism() / 2)) }, async () => {
        while (seed < WORLDS) {
            const s = ++seed;
            const { stdout } = await promisify(execFile)(process.execPath, ["--import", join(MODEL, "hooks.mjs"), join(MODEL, "kinds_life.mjs"), NOW, String(s), String(ACTIONS)], { cwd: MODEL, maxBuffer: 1 << 28 })
                .catch((e) => assert.fail(`world ${s}: ${e.stdout || e.stderr}`));
            for (const [k, n] of Object.entries(JSON.parse(stdout))) happened[k] = (happened[k] ?? 0) + n;
        }
    }));
    // the same nothing would prove nothing
    const all = ["worse", "bite", "shuffle"].flatMap((k) => [`placed ${k}`, `broke ${k}`, `blew up ${k}`, `pushed ${k}`]);
    for (const k of [...all, "broke normal", "by held", "by last", "pushed in a row", "blew up three or more", "gone without an event", "replaced by a normal one", "a later version was here", "a second half that shuffles", "restart",
        "a P-Chest where another kind stood", "bitten", "licked", "opened", "opened sneaking", "sneaking, with something in the hand", "tapped twice", "tapped in the first moments", "a visitor", "two at chests side by side",
        "bitten by the other half", "a press that came from the floor", "slid off it and back", "back from far away", "shuffled", "one that has shuffled", "told why", "an eye", "worse switched off", "worse switched on", "bite switched off", "bite switched on", "shuffle switched off", "shuffle switched on"]) {
        assert.ok(happened[k] >= WORLDS, `${k}: ${happened[k]} times`);
    }
    for (const k of ["closed and opened again in one tick", "laid for a phone", "a picture on Desktop", "a picture on Console", "the mouth was busy", "licked by the other half", "bitten under another chest"]) assert.ok(happened[k] > 0, k); // about once in a world
    t.diagnostic(JSON.stringify(happened));
});
