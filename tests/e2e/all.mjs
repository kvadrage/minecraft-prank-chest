#!/usr/bin/env node
// The end-to-end tests side by side: each run has a server of its own (run.sh with E2E_RUN), so they can't disturb each
// other. Needs the server files of every build (.data-<build>, made by one ordinary run.sh each).
//
//   node tests/e2e/all.mjs                    # what every change needs (about 15 minutes)
//   node tests/e2e/all.mjs release            # what a release needs: the rest on the other builds too (an hour and more)
//   node tests/e2e/all.mjs full bots-1.26.66  # only the runs whose name contains one of these words
//   SERVERS=2 node tests/e2e/all.mjs          # servers at a time (4 if not said; each takes up to a gigabyte)
//
// All of them test src/ and scripts/ as they are now, whatever is edited meanwhile (a copy, .build/all). The programs around
// them aren't copied: don't edit run.sh, *.mjs, docker-compose.yml or bot/ in place while it runs. One all.mjs at a time on
// this computer, a second one says so and stops. Each run leaves its output in .build/run-<name>.txt, its log and the pages
// in .build/run-<name>/. Exit code 0 = everything asked for was played and passed.
import { execFileSync, spawn } from "node:child_process";
import { cpSync, createWriteStream, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const run = (build, ...args) => ({ cmd: "./run.sh", args, env: { BDS_VERSION: build } });
const two = (build, chain) => ({ cmd: "node", args: ["two_versions.mjs", build, `--only=${chain}`], env: {} });
/** No server: `npm test` plays the first few of the same random worlds every time, this many more. */
const worlds = (n) => ({ cmd: "node", args: ["--test", "--test-reporter=spec", "../unit/kinds_life.test.mjs", "../unit/once.test.mjs", "../unit/same_as_released.test.mjs"], env: { WORLDS: String(n) } });

/** What every change needs. The longest first, here and below: then nothing is left running alone at the end. */
const RUNS = {
    "full-1.26.71.1": run("1.26.71.1"),
    "full-1.26.13.1": run("1.26.13.1"),
    "two-1.26.71.1-a": two("1.26.71.1", "A"),
    "two-1.26.71.1-b": two("1.26.71.1", "B"),
    "two-1.26.71.1-c": two("1.26.71.1", "C"),
    "two-1.26.71.1-d": two("1.26.71.1", "D"),
    "two-1.26.71.1-e": two("1.26.71.1", "E"),
    "two-1.26.71.1-f": two("1.26.71.1", "F"),
    "two-1.26.71.1-s": two("1.26.71.1", "S"),
    "bots-1.26.66.1": run("1.26.66.1", "--bots"), // the newest server the bots can join
    "bots-1.26.13.1": run("1.26.13.1", "--bots"),
    "bots-1.21.100.7": run("1.21.100.7", "--bots"), // the oldest game, only the chests that bite and shuffle
    "nocheats-1.26.71.1": run("1.26.71.1", "--nocheats"),
    "nocheats-1.26.66.1": run("1.26.66.1", "--nocheats"),
    "nocheats-1.26.13.1": run("1.26.13.1", "--nocheats"),
    "smoke-1.21.100.7": run("1.21.100.7", "--smoke"), // the oldest game: no simulated players there
};
/** What a release needs besides. */
const RELEASE = {
    "full-1.26.66.1": run("1.26.66.1"),
    "two-1.26.66.1-a": two("1.26.66.1", "A"),
    "two-1.26.13.1-a": two("1.26.13.1", "A"),
    "two-1.26.66.1-b": two("1.26.66.1", "B"),
    "two-1.26.13.1-b": two("1.26.13.1", "B"),
    "two-1.21.100.7-a": two("1.21.100.7", "A"),
    "two-1.21.100.7-b": two("1.21.100.7", "B"),
    "two-1.26.66.1-c": two("1.26.66.1", "C"),
    "two-1.26.13.1-c": two("1.26.13.1", "C"),
    "two-1.26.66.1-d": two("1.26.66.1", "D"),
    "two-1.26.13.1-d": two("1.26.13.1", "D"),
    "two-1.21.100.7-c": two("1.21.100.7", "C"),
    "two-1.21.100.7-d": two("1.21.100.7", "D"),
    "two-1.26.66.1-e": two("1.26.66.1", "E"),
    "two-1.26.13.1-e": two("1.26.13.1", "E"),
    "two-1.21.100.7-e": two("1.21.100.7", "E"),
    "two-1.26.66.1-f": two("1.26.66.1", "F"),
    "two-1.26.13.1-f": two("1.26.13.1", "F"),
    "two-1.21.100.7-f": two("1.21.100.7", "F"),
    "two-1.26.66.1-s": two("1.26.66.1", "S"),
    "two-1.26.13.1-s": two("1.26.13.1", "S"),
    "two-1.21.100.7-s": two("1.21.100.7", "S"),
    "worlds-400": worlds(400),
};
const ALL = { ...RELEASE, ...RUNS };

const stop = (why) => { console.error(why); process.exit(2); };
const words = process.argv.slice(2);
const names = Object.keys(words.length ? ALL : RUNS);
const todo = words.includes("release") ? names : names.filter((n) => !words.length || words.some((w) => n.includes(w)));
const wrong = words.filter((w) => w !== "release" && !names.some((n) => n.includes(w)));
if (wrong.length) stop(`no such run: ${wrong.join(", ")}; there are ${names.join(", ")}`);
const servers = Number(process.env.SERVERS || 4);
if (!Number.isInteger(servers) || servers < 1) stop(`SERVERS=${process.env.SERVERS}: how many at a time? 1 or more`);

// one at a time: the runs have the same names every time, and so have their servers
const LOCK = "/tmp/bedrock-locks/prankchest-all";
mkdirSync(dirname(LOCK), { recursive: true });
for (let i = 0; ; i++) {
    try {
        writeFileSync(LOCK, String(process.pid), { flag: "wx" });
        break;
    } catch (e) {
        if (e.code !== "EEXIST" || i) throw e;
        const pid = Number(readFileSync(LOCK, "utf8"));
        try {
            process.kill(pid, 0); // only asks whether it is there
        } catch {
            rmSync(LOCK); // left behind by one that was killed
            continue;
        }
        stop(`another all.mjs is going on (process ${pid})`);
    }
}
process.on("exit", () => rmSync(LOCK, { force: true }));

const SOURCE = join(HERE, ".build/all");
rmSync(SOURCE, { recursive: true, force: true });
mkdirSync(SOURCE, { recursive: true });
for (const d of ["src", "tests/e2e/scripts", "tests/e2e/structures"]) cpSync(join(HERE, "../..", d), join(SOURCE, d), { recursive: true });
let commit = "?";
try { commit = execFileSync("git", ["describe", "--always", "--dirty=, edited", "--exclude=*"], { cwd: HERE, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { /* no git here */ }
if (todo.some((n) => n.startsWith("bots"))) execFileSync("bot/setup.sh", { cwd: HERE, stdio: ["ignore", "ignore", "inherit"] }); // once, not in two runs at a time

const failed = [], going = new Set();
let passed = 0;
const started = Date.now();
const seconds = (t) => `${Math.round((Date.now() - t) / 1000)} s`;

async function play(name) {
    const { cmd, args, env } = ALL[name];
    const file = join(HERE, ".build", `run-${name}.txt`);
    const out = createWriteStream(file);
    const t = Date.now();
    const code = await new Promise((resolve) => {
        const p = spawn(cmd, args, { cwd: HERE, detached: true, env: { ...process.env, ...env, E2E_RUN: name, E2E_SOURCE: SOURCE }, stdio: ["ignore", "pipe", "pipe"] });
        going.add(p);
        p.stdout.pipe(out, { end: false });
        p.stderr.pipe(out, { end: false });
        p.on("error", (e) => { out.write(String(e)); going.delete(p); resolve(-1); });
        p.on("close", (c) => { going.delete(p); resolve(c); });
    });
    await new Promise((r) => out.end(r));
    const lines = readFileSync(file, "utf8").trimEnd().split("\n");
    const sum = lines.findLast((l) => /checks passed/.test(l)) ?? (lines.filter((l) => /^[✔✖] /.test(l)).slice(0, 2).join("; ") || lines.at(-1));
    const ok = code === 0 && !lines.some((l) => /^ℹ skipped [1-9]/.test(l)); // the random worlds need a new enough Node and the released tag
    console.log(`${ok ? "ok    " : "FAILED"} ${name.padEnd(20)} ${sum}  (${seconds(t)})`);
    if (ok) return void passed++;
    failed.push(name);
    for (const l of lines.filter((x) => /^\s*(FAIL|AssertionError)/.test(x)).slice(0, 12)) console.log(`         ${l.trim().slice(0, 300)}`);
}

const queue = [...todo];
// stopped from outside: no more runs, and those going on tidy up after themselves
for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(s, () => {
    queue.length = 0;
    for (const p of going) try { process.kill(-p.pid, "SIGTERM"); } catch { /* has just ended */ }
});
await Promise.all(Array.from({ length: servers }, async () => {
    for (let n = queue.shift(); n; n = queue.shift()) await play(n);
}));
console.log(`\n${passed} of ${todo.length} runs passed in ${seconds(started)} (source: ${commit})${failed.length ? `; FAILED: ${failed.join(", ")} (see .build/run-<name>.txt)` : ""}`);
process.exit(passed === todo.length ? 0 : 1);
