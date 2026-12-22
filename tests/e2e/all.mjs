#!/usr/bin/env node
// Every end-to-end test, side by side: each run has a server of its own (run.sh with E2E_RUN), so they can't disturb
// each other. Needs the server files of every build (.data-<build>, made by one ordinary run.sh each).
//
//   node tests/e2e/all.mjs                  # everything
//   node tests/e2e/all.mjs full bots-1.26.66  # only the runs whose name contains one of these words
//   SERVERS=2 node tests/e2e/all.mjs        # servers at a time (4 if not said; each takes up to a gigabyte)
//
// All of them test the source as it is now, whatever is edited meanwhile (a copy, .build/all); only the test programs
// themselves (run.sh, bot/ …) are read when a run starts. The output of each run is in .build/run-<name>.txt.
// Exit code 0 = everything passed.
import { spawn } from "node:child_process";
import { cpSync, mkdirSync, createWriteStream, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const run = (build, ...args) => ({ cmd: "./run.sh", args, env: { BDS_VERSION: build } });
const two = (build, chain) => ({ cmd: "node", args: ["two_versions.mjs", build, `--only=${chain}`], env: {} });

/** The longest first: then nothing is left running alone at the end. */
const RUNS = {
    "full-1.26.71.1": run("1.26.71.1"),
    "full-1.26.13.1": run("1.26.13.1"),
    "two-1.26.71.1-a": two("1.26.71.1", "A"),
    "two-1.26.71.1-b": two("1.26.71.1", "B"),
    "two-1.26.71.1-c": two("1.26.71.1", "C"),
    "two-1.26.71.1-d": two("1.26.71.1", "D"),
    "bots-1.26.66.1": run("1.26.66.1", "--bots"), // the newest server the bots can join
    "bots-1.26.13.1": run("1.26.13.1", "--bots"),
    "nocheats-1.26.71.1": run("1.26.71.1", "--nocheats"),
    "nocheats-1.26.66.1": run("1.26.66.1", "--nocheats"),
    "nocheats-1.26.13.1": run("1.26.13.1", "--nocheats"),
    "smoke-1.21.100.7": run("1.21.100.7", "--smoke"), // the oldest game: no simulated players there
};

const words = process.argv.slice(2);
const todo = Object.keys(RUNS).filter((n) => !words.length || words.some((w) => n.includes(w)));
const wrong = words.filter((w) => !Object.keys(RUNS).some((n) => n.includes(w)));
if (wrong.length) {
    console.error(`no such run: ${wrong.join(", ")}; there are ${Object.keys(RUNS).join(", ")}`);
    process.exit(2);
}

const SOURCE = join(HERE, ".build/all");
rmSync(SOURCE, { recursive: true, force: true });
mkdirSync(SOURCE, { recursive: true });
for (const d of ["src", "tests/e2e/scripts"]) cpSync(join(HERE, "../..", d), join(SOURCE, d), { recursive: true });
const failed = [];
const started = Date.now();
const seconds = (t) => `${Math.round((Date.now() - t) / 1000)} s`;

async function play(name) {
    const { cmd, args, env } = RUNS[name];
    const file = join(HERE, ".build", `run-${name}.txt`);
    const out = createWriteStream(file);
    const t = Date.now();
    const code = await new Promise((resolve) => {
        const p = spawn(cmd, args, { cwd: HERE, env: { ...process.env, ...env, E2E_RUN: name, E2E_SOURCE: SOURCE }, stdio: ["ignore", "pipe", "pipe"] });
        p.stdout.pipe(out, { end: false });
        p.stderr.pipe(out, { end: false });
        p.on("error", (e) => { out.write(String(e)); resolve(-1); });
        p.on("close", resolve);
    });
    await new Promise((r) => out.end(r));
    const lines = readFileSync(file, "utf8").trimEnd().split("\n");
    const sum = lines.findLast((l) => /checks passed/.test(l)) ?? lines.at(-1);
    console.log(`${code === 0 ? "ok    " : "FAILED"} ${name.padEnd(20)} ${sum}  (${seconds(t)})`);
    if (code !== 0) {
        failed.push(name);
        for (const l of lines.filter((x) => /^\s*FAIL/.test(x)).slice(0, 12)) console.log(`         ${l.trim().slice(0, 300)}`);
    }
}

const queue = [...todo];
await Promise.all(Array.from({ length: Number(process.env.SERVERS ?? 4) }, async () => {
    for (let n = queue.shift(); n; n = queue.shift()) await play(n);
}));
console.log(`\n${todo.length - failed.length} of ${todo.length} runs passed in ${seconds(started)}${failed.length ? `; FAILED: ${failed.join(", ")} (see .build/run-<name>.txt)` : ""}`);
process.exit(failed.length ? 1 : 0);
