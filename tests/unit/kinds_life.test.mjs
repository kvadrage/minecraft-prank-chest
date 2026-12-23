// All kinds of chests in random worlds (tests/model/kinds_life.mjs): whatever happens to them, the scripts know which kind
// stands where, drop the right item, save the right record and leave a later version's records alone. The ones that bite do so
// when they should and cost nothing, the ones that shuffle move whole stacks in their own slots, and nothing else ever moves.
// A model, not the game: the end-to-end tests prove the same steps on real servers, one by one.
import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import * as nodeModule from "node:module";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const WORLDS = Number(process.env.WORLDS) || 24, ACTIONS = 900; // WORLDS=400 node --test tests/unit/kinds_life.test.mjs
const ROOT = fileURLToPath(new URL("../..", import.meta.url)), MODEL = join(ROOT, "tests/model"), NOW = join(ROOT, "src/behavior_pack/scripts");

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
        "bitten", "licked", "opened", "opened sneaking", "sneaking, with something in the hand", "two at chests side by side", "shuffled", "one that has shuffled", "told why", "an eye"]) {
        assert.ok(happened[k] >= WORLDS, `${k}: ${happened[k]} times`);
    }
    t.diagnostic(JSON.stringify(happened));
});
