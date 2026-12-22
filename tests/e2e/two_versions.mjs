#!/usr/bin/env node
// Two versions of Prank Chest active in one world. The game lets that happen when somebody updates (it keeps the old
// pack switched on), so every new version has to cope with every version that is out.
//
//   node tests/e2e/two_versions.mjs                       # BDS 1.26.71.1, every case (about 8 minutes)
//   node tests/e2e/two_versions.mjs 1.21.100.7 1.26.13.1  # other builds
//   node tests/e2e/two_versions.mjs --only=B              # one chain of cases
//
// Real releases, taken from their git tags, next to the test build of this source, on real servers. A chain is one
// world that is loaded again and again with other packs (the first one named is the upper one in the game's list):
//   "now"  this source with the test hooks (tests/e2e/scripts)     "next" this source as version 0.9.9, without hooks
//   "0.5.1", "0.4.0" the releases
// Needs the server files of that build (tests/e2e/.data-<build>, made by run.sh). Exit code 0 = everything passed.
import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "../..");
const WORK = join(HERE, ".build/two");
const IMAGE = "itzg/minecraft-bedrock-server:latest";
const NOW = JSON.parse(readFileSync(join(ROOT, "src/behavior_pack/manifest.json"), "utf8")).header.version.join(".");
const NEXT = "0.9.9";
const DELAY = 40; // ticks until an item gets worse
const WATCH = 200; // ticks to look at it: long enough for four wrong changes more

const args = process.argv.slice(2);
const only = args.find((a) => a.startsWith("--only="))?.slice(7);
const builds = args.filter((a) => /^\d+\.\d+\.\d+/.test(a));
if (!builds.length) builds.push("1.26.71.1");

/** [packs from top to bottom, what must come out] */
const OLD = "an old copy works", NEWER = "a newer copy works", ALONE = "works", BOTH = "two old copies", NONE = "no Prank Chest";
const CHAINS = {
    A: [[["now"], ALONE], [["now", "0.5.1"], OLD], [["now"], ALONE], [["0.4.0", "now"], OLD], [["now"], ALONE], [["now", "next"], NEWER], [["now"], ALONE]],
    B: [[["now"], ALONE], [["0.5.1", "now"], OLD], [["now"], ALONE], [["now", "0.4.0"], OLD], [["now"], ALONE], [["next", "now"], NEWER], [["now"], ALONE]],
    // three at once, and the proof that this test sees the defect: two releases that know nothing of each other
    C: [[["now"], ALONE], [["now", "next", "0.4.0"], "old, and next talks"], [["now", "0.5.1", "0.4.0"], BOTH], [["now"], ALONE], [[], NONE], [["now"], ALONE]],
};
/** This chain runs in a world without cheats and with the debug log on. */
const NO_CHEATS = "B";

// ── packs ──────────────────────────────────────────────────────────────────────
function pack(name) {
    const dir = join(WORK, "packs", name);
    if (existsSync(dir)) return dir;
    mkdirSync(dir, { recursive: true });
    if (name === "now") {
        execFileSync("python3", [join(HERE, "build_test_pack.py")]);
        cpSync(join(HERE, ".build/prank_chest_bp"), dir, { recursive: true });
    } else if (name === "next") {
        cpSync(join(ROOT, "src/behavior_pack"), dir, { recursive: true });
        const js = join(dir, "scripts/main.js");
        writeFileSync(js, readFileSync(js, "utf8").replace(/export const VERSION = "[^"]+"/, `export const VERSION = "${NEXT}"`));
    } else {
        const tar = execFileSync("git", ["-C", ROOT, "archive", `v${name}`, "src/behavior_pack"], { maxBuffer: 1 << 28 });
        execFileSync("tar", ["-x", "-C", dir, "--strip-components=2"], { input: tar });
    }
    // Two changes, neither in what the add-on does: the resource pack isn't needed on a server without players, and on
    // some builds (1.26.13) a script without the test module gets `undefined` for a simulated player
    const file = join(dir, "manifest.json");
    const m = JSON.parse(readFileSync(file, "utf8"));
    m.dependencies = m.dependencies.filter((d) => !d.uuid);
    if (name !== "now") {
        const js = join(dir, "scripts/main.js");
        writeFileSync(js, `import "@minecraft/server-gametest";\n${readFileSync(js, "utf8")}`);
        m.dependencies.push({ module_name: "@minecraft/server-gametest", version: "1.0.0-beta" });
    }
    // like a real release: with the same version of the script module the game runs only one of the two
    if (name === "next") for (const x of [m.header, ...m.modules]) x.version = NEXT.split(".").map(Number);
    writeFileSync(file, JSON.stringify(m));
    return dir;
}
const header = (name) => JSON.parse(readFileSync(join(pack(name), "manifest.json"), "utf8")).header;

// ── a server ───────────────────────────────────────────────────────────────────
class Server {
    constructor(build, chain) {
        this.build = build;
        this.name = `prankchest-two-${build}-${chain}`;
        this.dir = join(WORK, `${build}-${chain}`);
        const cache = join(HERE, `.data-${build}`);
        const level = join(cache, "worlds/prank-e2e/level.dat"); // has the experiment simulated players need
        if (!existsSync(level)) throw new Error(`no server files: run BDS_VERSION=${build} tests/e2e/run.sh first`);
        rmSync(this.dir, { recursive: true, force: true });
        mkdirSync(join(this.dir, "worlds/two"), { recursive: true });
        mkdirSync(join(this.dir, "config"), { recursive: true });
        for (const f of [`bedrock_server-${build}`, "behavior_packs", "resource_packs", "definitions", "data", "config/default", "packetlimitconfig.json", "profanity_filter.wlist"]) {
            if (existsSync(join(cache, f))) execFileSync("cp", ["-cR", join(cache, f), join(this.dir, f)]);
        }
        cpSync(level, join(this.dir, "worlds/two/level.dat"));
        for (const p of ["now", "next", "0.5.1", "0.4.0"]) cpSync(pack(p), join(this.dir, "behavior_packs", `pc_${p}`), { recursive: true });
        writeFileSync(join(this.dir, "server.properties"), ["server-name=two versions", "level-name=two", "level-type=FLAT", "gamemode=survival",
            "difficulty=peaceful", `allow-cheats=${chain !== NO_CHEATS}`, "online-mode=false", "default-player-permission-level=member", "enable-lan-visibility=false",
            "content-log-console-output-enabled=true", "content-log-level=verbose", ""].join("\n"));
        writeFileSync(join(this.dir, "allowlist.json"), "[]");
        writeFileSync(join(this.dir, "permissions.json"), "[]");
        this.n = 0;
    }

    async start(packs) {
        writeFileSync(join(this.dir, "worlds/two/world_behavior_packs.json"), JSON.stringify(packs.map((p) => ({ pack_id: header(p).uuid, version: header(p).version }))));
        this.log = [];
        this.waiting = new Set();
        this.proc = spawn("docker", ["run", "--rm", "-i", "--no-healthcheck", "--platform", "linux/amd64", "--pull=never", "--name", this.name, "--workdir", "/data",
            "-v", `${this.dir}:/data`, "--env", "LD_LIBRARY_PATH=.", "--entrypoint", `./bedrock_server-${this.build}`, IMAGE], { stdio: ["pipe", "pipe", "pipe"] });
        let rest = "";
        const read = (d) => {
            const parts = (rest + d).split("\n");
            rest = parts.pop();
            for (const line of parts) {
                this.log.push(line);
                for (const w of this.waiting) w(line);
            }
        };
        this.proc.stdout.on("data", read);
        this.proc.stderr.on("data", read);
        this.exited = new Promise((r) => this.proc.on("exit", r));
        if (packs.includes("now")) await this.line(/PRANK_E2E_LOADED/, 60);
        await this.line(/Server started/, 60);
    }

    line(re, seconds) {
        const have = this.log.find((l) => re.test(l));
        if (have) return Promise.resolve(have);
        return new Promise((resolve, reject) => {
            const w = (l) => {
                if (!re.test(l)) return;
                clearTimeout(t);
                this.waiting.delete(w);
                resolve(l);
            };
            const t = setTimeout(() => {
                this.waiting.delete(w);
                reject(new Error(`${this.name}: no ${re} in ${seconds} s; last lines:\n${this.log.slice(-8).join("\n")}`));
            }, seconds * 1000);
            this.waiting.add(w);
        });
    }

    async ask(op, more = {}) {
        const id = ++this.n;
        const re = new RegExp(`PRANK_TWO (\\{"id":${id},.*\\})\\s*$`);
        const answer = this.line(re, 60);
        this.proc.stdin.write(`scriptevent prankchest_test:two ${JSON.stringify({ id, op, ...more })}\n`);
        const r = JSON.parse((await answer).match(re)[1]);
        if (r.error) throw new Error(`${this.name} ${op}: ${r.error} ${r.stack ?? ""}`);
        return r;
    }

    async stop() {
        if (!this.proc) return;
        this.proc.stdin.write("stop\n");
        const t = setTimeout(() => execFileSync("docker", ["rm", "-f", this.name], { stdio: "ignore" }), 20000);
        await this.exited;
        clearTimeout(t);
        this.proc = undefined;
    }

    remove() {
        try { execFileSync("docker", ["rm", "-f", this.name], { stdio: "ignore" }); } catch { /* gone */ }
        rmSync(this.dir, { recursive: true, force: true });
    }
}

// ── the cases ──────────────────────────────────────────────────────────────────
const failed = [];
let passed = 0;

async function runChain(build, chain) {
    const server = new Server(build, chain);
    const sims = !build.startsWith("1.21.100"); // no simulated players outside a structure before 1.21.120
    let stored, chests;
    try {
        for (const [i, [packs, expect]] of CHAINS[chain].entries()) {
            const t0 = Date.now();
            const where = `${build} ${chain}${i + 1} [${packs.join(", ")}]`;
            const check = (what, ok, detail) => {
                if (ok) passed++;
                else {
                    failed.push(`${where}: ${what}`);
                    console.log(`FAIL ${where}: ${what}  ${JSON.stringify(detail)}`);
                }
            };
            await server.start(packs);
            if (expect === NONE) { // somebody plays for a moment between removing the old version and adding the new one
                await sleep(8000);
                await server.stop();
                console.log(`${where}: ${expect}`);
                continue;
            }
            if (i === 0) {
                await sleep(1500);
                const s = await server.ask("setup", { delay: DELAY, debug: chain === NO_CHEATS });
                stored = s.settings;
                chests = s.chests;
                check("one P-chest and changed settings to begin with", chests.length === 1 && JSON.parse(stored).delay === DELAY && JSON.parse(stored).sound === true, s);
            }
            const alone = expect === ALONE, old = expect === OLD || expect === BOTH;
            const loaded = () => server.log.filter((l) => /\[PrankChest\] v[\d.]+ loaded/.test(l)).length;
            for (let t = 0; t < 40 && loaded() < packs.length; t++) await sleep(250);
            check("every pack runs", loaded() === packs.length, server.log.filter((l) => /Pack Stack|loaded|rror/.test(l)));
            const role = await settled(server);
            check(alone ? "this version works" : "this version sleeps", role.role === (alone ? "working" : "asleep") && role.ready === alone && (alone ? role.known === chests.length : role.known === 0), role);
            if (!alone) check("…and knows why", role.why.kind === (old ? "old" : "newer") && (old || role.why.version === NEXT), role.why);
            check("the P-chests are all there", JSON.stringify(role.chests) === JSON.stringify(chests), role.chests);
            check("the settings are as they were", role.settings === stored, { now: role.settings, before: stored });

            const { seen } = await server.ask("put", { ticks: WATCH });
            if (expect === BOTH) check("CONTROL: two old versions together do ruin the item (the test can see it)", seen.length > 2, seen);
            else check("a diamond sword gets worse exactly once", seen.length === 2 && seen[1].startsWith("iron_sword@"), seen);

            const updated = alone && i === 2; // the first load in which this version works after an old one
            if (sims && (!alone || i <= 2)) await players(server, check, packs, expect, updated);

            const { items } = await server.ask("keepsake");
            console.log(`${where}: our items in a normal chest: ${items.join(", ")}`);
            const end = await server.ask("state");
            const wrote = Object.keys(end.writes).filter((k) => !k.startsWith("working "));
            check("only a working copy writes, apart from the mark in the settings", wrote.every((k) => k === "checking prankchest:settings"), end.writes);
            if (alone) check("…and it does write what happened in the first second", end.writes[`working ${chests[0]}`] > 0, end.writes);
            check("…and nothing has changed at the end", end.role === role.role && end.settings === stored && JSON.stringify(end.chests) === JSON.stringify(chests), end);
            const log = server.log.filter((l) => /\[PrankChest\]|rror/.test(l) && !/bootstrap|PRANK_|content\.log/i.test(l)).map((l) => l.replace(/^\[[^\]]*\]\s*/, ""));
            writeFileSync(join(WORK, `${build}-${chain}${i + 1}.log`), server.log.join("\n"));
            if (old) check("the console says which pack to remove, and where", log.some((l) => /An older version of Prank Chest is active/.test(l) && /world_behavior_packs\.json/.test(l)), log);
            check("no script errors", !log.some((l) => /TypeError|ReferenceError|Unhandled|Error processing/.test(l)), log);
            if (alone && i === 2) { // a setting changed in the middle of the next check must be saved after it
                await server.ask("during", { delay: DELAY + 1 });
                await server.stop();
                await server.start(packs);
                const s = await settled(server);
                check("a setting changed during the check waits for its end", s.during && s.during.before === s.during.after && /"probe"/.test(s.during.before), s.during);
                check("…and is saved then", JSON.parse(s.settings).delay === DELAY + 1 && !/"probe"/.test(s.settings), s.settings);
                stored = s.settings;
            }
            await server.stop();
            if (process.env.SHOW) console.log(JSON.stringify(end.signals));
            console.log(`${where}: ${expect}; sword ${seen.join(" → ")}  (${Math.round((Date.now() - t0) / 1000)} s)`);
        }
    } catch (e) {
        failed.push(`${build} ${chain}: ${e.message}`);
        console.log(`FAIL ${build} ${chain}: ${e.stack}`);
    } finally {
        server.remove();
    }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function settled(server) {
    for (let i = 0; i < 40; i++) {
        const s = await server.ask("state");
        if (s.role !== "checking") return s;
        await sleep(250);
    }
    throw new Error("still checking after 10 s");
}

/** What players see and what their P-chests do. */
async function players(server, check, packs, expect, updated) {
    const alone = expect === ALONE, silent = expect === NEWER || expect === "old, and next talks";
    const m = await server.ask("member");
    check("a player who isn't an operator gets nothing", m.chat.length === 0 && m.forms === 0, m);
    const op = await server.ask("operator", { name: "two_op" });
    const chat = op.chat.filter((k) => !/probe|book/.test(k)); // the test's own line; the P-Book on the first join
    check("the chat can be read by this test", op.chatWorks, op);
    if (updated) check("after the update the first operator reads that this version works", op.forms.length === 0 && JSON.stringify(chat) === '["prankchest.version.works"]', op);
    else if (alone || silent) check("this version has nothing to tell an operator", chat.length === 0 && op.forms.length === 0, op);
    else check("the first operator who joins gets one window", chat.length === 0 && op.forms.length === 1 && op.forms[0] === "prankchest.two.title" && op.buttons[0] === 1 && op.errors.length === 0, op);
    const op2 = await server.ask("operator", { name: "two_op2" });
    check("the next operator gets nothing", op2.chat.filter((k) => !/probe|book/.test(k)).length === 0 && op2.forms.length === 0, op2);
    const p = await server.ask("place");
    check("a P-chest placed by a player is saved once, and gone after it is broken", p.added.length === 1 && p.left.length === 0 && (alone ? p.known === 2 : p.known === 0), p);
    check("…and drops exactly one P-Chest", p.drops === 1 && p.normal === 0, p);
    const c = await server.ask("command", { command: "prankchest:status" });
    if (alone) check("/prankchest:status answers", c.n === 1 && c.forms.length === 0, c);
    else if (packs[0] === "now") {
        // the upper pack has the commands: they must explain instead of working
        const key = silent ? "prankchest.two.newer" : "prankchest.two.chat";
        check("its commands explain why they do nothing", JSON.stringify(c.chat) === JSON.stringify([key]) && c.forms.length === 0, c);
    }
    if (alone) {
        // anybody with cheats can type this; only a script (or the server's owner in the console) is believed
        await server.ask("command", { command: 'scriptevent prankchest:hello {"v":"99.0.0","id":"x"}' });
        const s = await server.ask("state");
        check("a hello typed by a player is ignored", s.role === "working" && s.signals.some(([, type, text]) => type === "Entity" && /99\.0\.0/.test(text)), s.signals);
    }
    await server.ask("leave");
}

rmSync(join(WORK, "packs"), { recursive: true, force: true });
for (const p of ["now", "next", "0.5.1", "0.4.0"]) pack(p);
const jobs = builds.flatMap((b) => Object.keys(CHAINS).filter((c) => !only || only.includes(c)).map((c) => [b, c]));
// two servers at a time: each takes about a gigabyte
await Promise.all([0, 1].map(async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) await runChain(...job);
}));
console.log(`\ntwo versions (this source is ${NOW}) on ${builds.join(", ")}: ${passed} checks passed, ${failed.length} failed`);
for (const f of failed) console.log(`  FAILED ${f}`);
process.exit(failed.length ? 1 : 0);
