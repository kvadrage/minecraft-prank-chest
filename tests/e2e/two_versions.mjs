#!/usr/bin/env node
// Two versions of Prank Chest active in one world. The game lets that happen when somebody updates (it keeps the old
// pack switched on), so every new version has to cope with every version that is out.
//
//   node tests/e2e/two_versions.mjs                       # BDS 1.26.71.1, every case (20 minutes; all.mjs: 7)
//   node tests/e2e/two_versions.mjs 1.21.100.7 1.26.13.1  # other builds
//   node tests/e2e/two_versions.mjs --only=B              # one chain of cases
//   node tests/e2e/two_versions.mjs --trial=v0.6.2-beta  # instead of these: a world of that build, which somebody
//                                                     # has had on trial, taken over by this source (4 minutes)
//
// Real releases, taken from their git tags, next to the test build of this source, on real servers. A chain is one
// world that is loaded again and again with other packs (the first one named is the upper one in the game's list):
//   "now"  this source with the test hooks (tests/e2e/scripts)     "next" this source as version 0.9.9, without hooks
//   "0.6.3", "0.5.2", "0.5.1", "0.4.0" the releases; 0.5.2 is the first one that says hello and can go to sleep
// Needs the server files of that build (tests/e2e/.data-<build>, made by run.sh). Exit code 0 = everything passed.
import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "../..");
const SOURCE = process.env.E2E_SOURCE ?? ROOT;
const RUN = process.env.E2E_RUN; // a name lets it run beside other runs (all.mjs)
const WORK = join(HERE, RUN ? `.build/run-${RUN}` : ".build/two");
const BUILD = join(HERE, RUN ? `.build/run-${RUN}/prank_chest_bp` : ".build/prank_chest_bp");
const NAME = RUN ? `prankchest-bds-${RUN}` : "prankchest-two"; // of its servers; build and chain come after it
const IMAGE = "itzg/minecraft-bedrock-server:latest";
const NOW = JSON.parse(readFileSync(join(SOURCE, "src/behavior_pack/manifest.json"), "utf8")).header.version.join(".");
const NEXT = "0.9.9";
const DELAY = 40; // ticks until an item gets worse
const WATCH = 200; // ticks to look at it: long enough for four wrong changes more

const args = process.argv.slice(2);
const only = args.find((a) => a.startsWith("--only="))?.slice(7).toUpperCase();
const TRIAL = args.find((a) => a.startsWith("--trial="))?.slice(8).replace(/^v/, ""); // its tag; it goes to sleep and knows all three chests
const builds = args.filter((a) => !/^--(only|trial)=/.test(a));
if (!builds.length) builds.push("1.26.71.1");
/** A world with the experiment simulated players need; run.sh has made it. */
const level = (build) => join(HERE, `.data-${build}`, "worlds/prank-e2e/level.dat");

/** [packs from top to bottom, what must come out, does an operator join while this version is still checking?] */
const OLD = "an old copy works", NEWER = "a newer copy works", ALONE = "works", BOTH = "two old copies", NONE = "no Prank Chest", BEFORE = "the release alone";
const EARLY = true;
const RELEASES = TRIAL ? [TRIAL] : ["0.6.3", "0.5.2", "0.5.1", "0.4.0"];
/** Those that go to sleep beside a newer one, and those that know all three chests. */
const SLEEPERS = ["0.6.3", "0.5.2", TRIAL], KNOW_ALL = ["now", "next", "0.6.3", TRIAL];
const CHAINS = TRIAL ? {
    // as its sheet says it, never opened with both; then with both on, either one on top; back to it, and this one again
    T: [[[TRIAL], BEFORE], [["now"], ALONE], [["now", TRIAL], ALONE], [[TRIAL, "now"], ALONE], [[TRIAL], BEFORE], [["now"], ALONE]],
} : {
    A: [[["now"], ALONE], [["now", "0.5.1"], OLD], [["now"], ALONE], [["0.4.0", "now"], OLD], [["now"], ALONE], [["now", "next"], NEWER], [["now"], ALONE]],
    B: [[["now"], ALONE], [["0.5.1", "now"], OLD], [["now"], ALONE], [["now", "0.4.0"], OLD], [["now"], ALONE], [["next", "now"], NEWER], [["now"], ALONE]],
    // three at once, and the proof that this test sees the defect: two releases that know nothing of each other
    C: [[["now"], ALONE], [["now", "next", "0.4.0"], "old, and next talks"], [["now", "0.5.1", "0.4.0"], BOTH], [["now"], ALONE], [[], NONE], [["now"], ALONE]],
    // as the README says it, the world is never opened with both: this version comes after 0.4.0 (which leaves nothing
    // behind here: nobody has placed a P-chest); then back to 0.5.1 and again to this one, without a second line
    D: [[["0.4.0"], BEFORE], [["now"], ALONE], [["0.5.1"], BEFORE], [["now"], ALONE], [["0.5.1", "now"], OLD, EARLY], [["now"], ALONE, EARLY]],
    // 0.5.2 sleeps beside this version, wherever it stands in the list; alone it leaves the chests it doesn't know as they are
    E: [[["now"], ALONE], [["now", "0.5.2"], ALONE], [["0.5.2", "now"], ALONE], [["0.5.2"], BEFORE], [["now"], ALONE]],
    // …and so does 0.6.3, which knows them all: what most people update from
    F: [[["now"], ALONE], [["now", "0.6.3"], ALONE], [["0.6.3", "now"], ALONE], [["0.6.3"], BEFORE], [["now"], ALONE]],
    S: switchedOff,
};
/** What the first operator reads: which version runs, and what is new for a world that last ran one before 0.6. */
const LINES = ["prankchest.version.works", "prankchest.news.v06"];
/** This chain runs in a world without cheats and with the debug log on. */
const NO_CHEATS = "B";

const wrong = [...builds.filter((b) => !existsSync(level(b))).map((b) => `no server files for "${b}": run BDS_VERSION=${b} tests/e2e/run.sh first`),
    ...(TRIAL === undefined || execFileSync("git", ["-C", ROOT, "tag", "-l", `v${TRIAL}`], { encoding: "utf8" }).trim() ? [] : [`no tag "v${TRIAL}"`]),
    ...(only === undefined ? [] : [...(only || "-")].filter((c) => !(c in CHAINS)).map((c) => `no chain "${c}": there are ${Object.keys(CHAINS).join(", ")}`))];
if (wrong.length) {
    console.error(wrong.join("\n"));
    process.exit(2);
}
const going = execFileSync("docker", ["ps", "--format", "{{.Names}}"], { encoding: "utf8" }).split("\n").filter((n) => n.startsWith(`${NAME}-`));
if (going.length) {
    console.error(`the same test is going on: ${going.join(", ")}`);
    process.exit(2);
}

// ── packs ──────────────────────────────────────────────────────────────────────
function pack(name) {
    const dir = join(WORK, "packs", name);
    if (existsSync(dir)) return dir;
    mkdirSync(dir, { recursive: true });
    if (name === "now") {
        execFileSync("python3", [join(HERE, "build_test_pack.py")], { env: { ...process.env, E2E_BUILD: BUILD } });
        cpSync(BUILD, dir, { recursive: true });
    } else if (name === "next") {
        cpSync(join(SOURCE, "src/behavior_pack"), dir, { recursive: true });
        const js = join(dir, "scripts/main.js");
        writeFileSync(js, readFileSync(js, "utf8").replace(/export const VERSION = "[^"]+"/, `export const VERSION = "${NEXT}"`));
    } else {
        const tar = `${dir}.tar`; // not through a pipe: tar stops reading at the end mark, and now and then the pipe breaks
        execFileSync("git", ["-C", ROOT, "archive", "-o", tar, `v${name}`, "src/behavior_pack"]);
        execFileSync("tar", ["-xf", tar, "-C", dir, "--strip-components=2"]);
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
const servers = new Set();
for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(s, () => { // stopped from outside: leave no server behind
    for (const x of servers) x.remove();
    process.exit(1);
});

class Server {
    constructor(build, chain) {
        servers.add(this);
        this.build = build;
        this.name = `${NAME}-${build}-${chain}`;
        this.dir = join(WORK, `${build}-${chain}`);
        const cache = join(HERE, `.data-${build}`);
        rmSync(this.dir, { recursive: true, force: true });
        mkdirSync(join(this.dir, "worlds/two"), { recursive: true });
        mkdirSync(join(this.dir, "config"), { recursive: true });
        for (const f of [`bedrock_server-${build}`, "behavior_packs", "resource_packs", "definitions", "data", "config/default", "packetlimitconfig.json", "profanity_filter.wlist"]) {
            if (existsSync(join(cache, f))) execFileSync("cp", ["-cR", join(cache, f), join(this.dir, f)]);
        }
        cpSync(level(build), join(this.dir, "worlds/two/level.dat"));
        for (const p of ["now", "next", ...RELEASES]) cpSync(pack(p), join(this.dir, "behavior_packs", `pc_${p}`), { recursive: true });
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
        this.closed = new Promise((r) => this.proc.on("close", r)); // its last lines have been read too
        const START = 300; // seconds: a few on a quiet computer, over a minute on a busy one
        if (packs.includes("now")) await this.line(/PRANK_E2E_LOADED/, START);
        await this.line(/Server started/, START);
    }

    line(re, seconds) {
        const have = this.log.find((l) => re.test(l));
        if (have) return Promise.resolve(have);
        return new Promise((resolve, reject) => {
            const done = (settle, x) => {
                clearTimeout(t);
                this.waiting.delete(w);
                settle(x);
            };
            const fail = (why) => done(reject, new Error(`${this.name}: no ${re} ${why}; last lines:\n${this.log.slice(-8).join("\n")}`));
            const w = (l) => { if (re.test(l)) done(resolve, l); };
            const t = setTimeout(() => fail(`in ${seconds} s`), seconds * 1000);
            this.waiting.add(w);
            this.closed.then(() => fail("before the server ended"));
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
        servers.delete(this);
    }
}

// ── the cases ──────────────────────────────────────────────────────────────────
const failed = [];
let passed = 0, unplayed = 0;

async function runChain(build, chain) {
    if (typeof CHAINS[chain] === "function") return CHAINS[chain](build, chain);
    let server;
    const sims = !build.startsWith("1.21.100"); // no simulated players outside a structure before 1.21.120
    let stored, chests, tricks, firstLoad;
    try {
        server = new Server(build, chain);
        for (const [i, [packs, expect, greeted]] of CHAINS[chain].entries()) {
            const t0 = Date.now();
            const first = !chests; // the first load with this version
            const where = `${build} ${chain}${i + 1} [${packs.join(", ")}]`;
            const check = (what, ok, detail) => {
                if (ok) passed++;
                else {
                    failed.push(`${where}: ${what}`);
                    console.log(`FAIL ${where}: ${what}  ${JSON.stringify(detail)}`);
                }
            };
            await server.start(packs);
            const loaded = () => server.log.filter((l) => /\[PrankChest\] v[\d.]+ loaded/.test(l)).length;
            if (expect === NONE || expect === BEFORE) { // somebody plays without this version for a moment
                await sleep(8000);
                check("every pack runs", loaded() === packs.length, server.log.filter((l) => /Pack Stack|loaded|rror/.test(l)));
                await server.stop();
                console.log(`${where}: ${expect}`);
                continue;
            }
            if (first) {
                await sleep(1500);
                const s = await server.ask("setup", { delay: DELAY, debug: chain === NO_CHEATS });
                stored = s.settings;
                chests = s.chests;
                tricks = JSON.stringify(s.tricks);
                firstLoad = i;
                check("a P-Chomper and two P-Shufflers besides", Object.keys(s.tricks).length === 3 && tricks.includes('\\"h\\":1'), s.tricks);
                check("one P-chest and changed settings to begin with", chests.length === 1 && JSON.parse(stored).delay === DELAY && JSON.parse(stored).sound === true, s);
            }
            const alone = expect === ALONE, old = expect === OLD || expect === BOTH;
            for (let t = 0; t < 40 && loaded() < packs.length; t++) await sleep(250);
            check("every pack runs", loaded() === packs.length, server.log.filter((l) => /Pack Stack|loaded|rror/.test(l)));
            await settled(server);
            const early = first ? undefined : await server.ask("early");
            let role = await server.ask("state");
            // a newer copy may still be looking for an old one: the settings are as before when it is through
            for (let t = 0; t < 20 && !alone && role.settings !== stored; t++, role = await server.ask("state")) await sleep(250);
            check(alone ? "this version works" : "this version sleeps", role.role === (alone ? "working" : "asleep") && role.ready === alone && (alone ? role.known === chests.length : role.known === 0), role);
            if (!alone) check("…and knows why", role.why.kind === (old ? "old" : "newer") && (old || role.why.version === NEXT), role.why);
            check("the P-chests are all there", JSON.stringify(role.chests) === JSON.stringify(chests), role.chests);
            check("the P-Chomper and the P-Shufflers too, word for word, and only a working copy looks after them", JSON.stringify(role.tricks) === tricks && role.knownNew === (alone ? 3 : 0), [role.tricks, role.knownNew]);
            check("the settings are as they were", role.settings === stored, { now: role.settings, before: stored });

            if (early) {
                check("a P-chest placed while this version is checking isn't saved yet", early.role === (alone || old ? "checking" : early.role) && early.then === false, early);
                check(alone ? "…but as soon as it works" : "…and never, because it sleeps", early.saved === alone && early.left === false, early);
            }
            const before = CHAINS[chain][i - 1]?.[1];
            const carried = first || expect === BOTH ? undefined : (await server.ask("carried")).seen;
            if (before === BEFORE && carried) check("a sword that got worse in the release alone stays as it is", carried.length === 1 && carried[0].startsWith("iron_sword@"), carried);
            else if (carried !== undefined) check("a sword from before the load, its time over in the first ticks, gets worse exactly once", carried?.length === 2 && carried[1].startsWith("iron_sword@"), carried);

            const { seen } = await server.ask("put", { ticks: WATCH });
            if (expect === BOTH) check("CONTROL: two old versions together do ruin the item (the test can see it)", seen.length > 2, seen);
            else check("a diamond sword gets worse exactly once", seen.length === 2 && seen[1].startsWith("iron_sword@"), seen);

            const news = alone && (first || ![ALONE, NONE, BEFORE].includes(before)); // another version was in charge: which one is it now?
            if (!sims) unplayed++;
            else if (greeted) {
                const j = await server.ask("joined");
                check("(the operator was there before this version knew its part)", j.roles?.[0] === "checking" && (old || j.roles[1] === "checking") && j.chatWorks, j);
                check(old ? "an operator who joins during the check gets the window, once" : "an operator who joins during the check reads once that this version is running, and what is new",
                    JSON.stringify([j.forms, j.chat?.filter((k) => !/probe|book/.test(k))]) === JSON.stringify(old ? [["prankchest.two.title"], []] : [[], news ? LINES : []]), j);
                await versionLine(server, check, false);
            } else if (!alone || i <= 2) await players(server, check, packs, expect, news, chain !== "B");
            else await versionLine(server, check, news);

            const { items } = await server.ask("keepsake");
            const lost = CHAINS[chain].slice(0, i).some(([p]) => !p.length); // this world was once loaded without the add-on
            // …or with a release alone, which doesn't have the newer items
            const lostNew = CHAINS[chain].slice(firstLoad, i).some(([p]) => !KNOW_ALL.some((x) => p.includes(x)));
            check(lost || lostNew ? "our items are gone from a normal chest (the README warns of this), others aren't" : "our items in a normal chest are still there",
                JSON.stringify(items) === JSON.stringify([...(lost ? [null, null] : ["prankchest:prank_chest", "prankchest:book"]), "minecraft:diamond", lostNew ? null : "prankchest:biting_chest"]), items);
            const end = await server.ask("state");
            // the two exceptions: the mark in the settings, and "an old version was here" for the line after the update
            const allowed = ["checking prankchest:settings", ...(old ? ["asleep prankchest:version"] : [])];
            const wrote = Object.keys(end.writes).filter((k) => !k.startsWith("working "));
            check("apart from two notes only a working copy writes", wrote.every((k) => allowed.includes(k)), end.writes);
            check("…and nothing has changed at the end", end.role === role.role && end.settings === stored && JSON.stringify(end.chests) === JSON.stringify(chests) && JSON.stringify(end.tricks) === tricks, end);
            const log = server.log.filter((l) => /\[PrankChest\]|rror/.test(l) && !/bootstrap|PRANK_(E2E|TWO)|content\.log/i.test(l)).map((l) => l.replace(/^\[[^\]]*\]\s*/, ""));
            writeFileSync(join(WORK, `${build}-${chain}${i + 1}.log`), server.log.join("\n"));
            if (old) check("the console says which pack to remove, and where", log.some((l) => /An older version of Prank Chest is active/.test(l) && /world_behavior_packs\.json/.test(l)), log);
            check("no script errors", !log.some((l) => /TypeError|ReferenceError|Unhandled|Error processing/.test(l)), log);
            if (chain === "A" && (i === 1 || i === 2)) { // /reload starts all scripts again, inside a running world
                const starts = () => server.log.filter((l) => /PRANK_E2E_LOADED/.test(l)).length;
                const n = starts();
                server.proc.stdin.write("reload\n");
                for (let t = 0; t < 80 && starts() === n; t++) await sleep(250);
                await settled(server);
                await server.ask("early"); // it has been placed again
                const again = await server.ask("state");
                check("/reload: the same version works as before", starts() === n + 1 && again.role === role.role && again.settings === stored && JSON.stringify(again.chests) === JSON.stringify(chests), again);
                const sword = (await server.ask("put", { ticks: WATCH })).seen;
                check("…and a diamond sword gets worse exactly once", sword.length === 2 && sword[1].startsWith("iron_sword@"), sword);
            }
            if (alone && i === 2) { // a setting changed in the middle of the next check must be saved after it
                await server.ask("during", { delay: DELAY + 1 });
                await server.stop();
                await server.start(packs);
                const s = await settled(server);
                check("a setting changed during the check waits for its end", s.during && s.during.before === s.during.after && /"probe"/.test(s.during.before), s.during);
                check("…and is saved then", JSON.parse(s.settings).delay === DELAY + 1 && !/"probe"/.test(s.settings), s.settings);
                stored = s.settings;
                await server.ask("early");
                if (sims) await versionLine(server, check, false);
            }
            if (sims && CHAINS[chain][i + 1]?.[2]) await server.ask("join");
            const { item } = await server.ask("carry");
            check("(a fresh diamond sword lies in the chest when the server stops)", item === "minecraft:diamond_sword", item);
            await server.stop();
            if (process.env.SHOW) console.log(JSON.stringify(end.signals));
            console.log(`${where}: ${expect}; sword ${seen.join(" → ")}; from before the load: ${carried?.join(" → ") ?? "-"}  (${Math.round((Date.now() - t0) / 1000)} s)`);
        }
    } catch (e) {
        failed.push(`${build} ${chain}: ${e.message}`);
        console.log(`FAIL ${build} ${chain}: ${e.stack}`);
    } finally {
        server?.remove();
    }
}

/**
 * S: P-Chests are switched off in this version and stay so when the world is loaded again, also after a game with 0.6.3, which knows no
 * such switch and works as ever, and after a while without any Prank Chest; and what lies there when they are switched on again is safe.
 * One and the same sword all the time; one more is put in beside it while 0.6.3 runs, and one while no Prank Chest does.
 */
async function switchedOff(build, chain) {
    const t0 = Date.now();
    let server;
    const check = (what, ok, detail) => {
        if (ok) return void passed++;
        failed.push(`${build} ${chain}: ${what}`);
        console.log(`FAIL ${build} ${chain}: ${what}  ${JSON.stringify(detail)}`);
    };
    const still = (seen) => seen.length === 1 && seen[0].startsWith("diamond_sword@");
    const type = (command) => server.proc.stdin.write(`${command}\n`); // in the console: there is nobody to ask while another version runs
    const swordInto = (slot) => type(`replaceitem block 8 -60 28 slot.container ${slot} diamond_sword`);
    const now = async () => {
        await server.start(["now"]);
        await settled(server);
        return server.ask("state");
    };
    try {
        server = new Server(build, chain);
        await now();
        await sleep(1500);
        await server.ask("setup", { delay: DELAY });
        const off = await server.ask("switch", { on: false });
        check("switched off, and that is saved", off.worse === false && JSON.parse(off.settings).worse === false, off);
        let { seen } = await server.ask("put", { ticks: WATCH });
        check("a sword put in now stays as it is", still(seen), seen);
        await server.stop();
        let s = await now();
        ({ seen } = await server.ask("watch", { ticks: WATCH }));
        check("the world is loaded again: they are still switched off, and it still is as it was", s.worse === false && s.known === 2 && still(seen), { worse: s.worse, known: s.known, seen });
        await server.stop();
        await server.start(["0.6.3"]);
        await sleep(4000); // it makes sure that it is alone
        swordInto(1);
        type(`scriptevent prankchest:delay ${DELAY + 5}`);
        await sleep(8000); // longer than anything needs to get worse there
        check("0.6.3 runs alone", server.log.some((l) => /\[PrankChest\] v0\.6\.3 loaded — 2 /.test(l)), server.log.filter((l) => /PrankChest|rror/.test(l)));
        await server.stop();
        await server.start([]);
        await sleep(3000);
        swordInto(2);
        await sleep(5000);
        check("no Prank Chest runs", !server.log.some((l) => /\[PrankChest\]/.test(l)), server.log.filter((l) => /PrankChest/.test(l)));
        await server.stop();
        s = await now();
        const lay = '["diamond_sword","iron_sword","diamond_sword"]'; // …and what was put in with 0.6.3 has had its turn there
        let lies;
        ({ seen, lies } = await server.ask("watch", { ticks: WATCH }));
        check("after a game with 0.6.3 and one without any Prank Chest they are still switched off", s.worse === false && JSON.parse(s.settings).worse === false, s.settings);
        check("…0.6.3 has worked as if they were on, has kept the switch it doesn't know, and has left the first sword alone", JSON.parse(s.settings).delay === DELAY + 5 && still(seen) && lies[1] === "iron_sword", { settings: s.settings, seen, lies });
        check("…and what was put in while no Prank Chest ran stays as it is", JSON.stringify(lies) === lay, lies);
        const on = await server.ask("switch", { on: true });
        ({ seen, lies } = await server.ask("watch", { ticks: WATCH }));
        check("switched on again: everything that lay there stays as it is", on.worse === true && !("worse" in JSON.parse(on.settings)) && still(seen) && JSON.stringify(lies) === lay, { on, seen, lies });
        ({ seen } = await server.ask("put", { ticks: WATCH }));
        check("…and one that is put in now gets worse exactly once", seen.length === 2 && seen[1].startsWith("iron_sword@"), seen);
        const log = server.log.filter((l) => /TypeError|ReferenceError|Unhandled|Error processing/.test(l));
        check("no script errors", !log.length, log);
        writeFileSync(join(WORK, `${build}-${chain}.log`), server.log.join("\n"));
        await server.stop();
        console.log(`${build} ${chain}: P-Chests switched off, loaded again, with 0.6.3, without any, and on again  (${Math.round((Date.now() - t0) / 1000)} s)`);
    } catch (e) {
        failed.push(`${build} ${chain}: ${e.message}`);
        console.log(`FAIL ${build} ${chain}: ${e.stack}`);
    } finally {
        server?.remove();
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

/** What players see and what their P-chests do. `news`: nobody has read yet that this version is running. */
async function players(server, check, packs, expect, news, press) {
    // silent: a later version is there too and tells the players what they have to know (what it says can't be read here)
    const alone = expect === ALONE, silent = expect === NEWER || expect === "old, and next talks", refused = !alone && expect !== NEWER;
    const m = await server.ask("member");
    check("a player who isn't an operator gets nothing", m.chat.length === 0 && m.forms === 0, m);
    const op = await server.ask("operator", { name: "two_op", press: press && !alone && !silent });
    const chat = op.chat.filter((k) => !/probe|book/.test(k)); // the test's own line; the P-Book on the first join
    check("the chat can be read by this test", op.chatWorks, op);
    if (news) check("the first operator reads that this version is running, and what is new", op.forms.length === 0 && JSON.stringify(chat) === JSON.stringify(LINES), op);
    else if (alone || silent) check("this version has nothing to tell an operator", chat.length === 0 && op.forms.length === 0, op);
    else {
        check("the first operator who joins gets one window", op.forms.length === 1 && op.forms[0] === "prankchest.two.title" && op.buttons[0] === 1 && op.errors.length === 0, op);
        check(press ? "…and nothing in the chat after pressing OK" : "…and a line in the chat, because the game closed the window at once", JSON.stringify(chat) === (press ? "[]" : '["prankchest.two.chat"]'), op);
    }
    const op2 = await server.ask("operator", { name: "two_op2" });
    check("the next operator gets nothing", op2.chat.filter((k) => !/probe|book/.test(k)).length === 0 && op2.forms.length === 0, op2);
    const p = await server.ask("place");
    check("a P-chest placed by a player is saved once, and gone after it is broken", p.added.length === 1 && p.left.length === 0 && (alone ? p.known === 2 : p.known === 0), p);
    check("…and drops exactly one P-Chest", p.drops === 1 && p.normal === 0, p);
    const n = await server.ask("placeNew"), BITE = '{"v":1,"k":"bite"}';
    if (!refused) {
        check("a P-Chomper placed by a player is one", n.block === "minecraft:chest" && n.left === 1 && n.saved === BITE && n.known === (alone ? "bite" : undefined) && n.chat.length === 0, n);
        check("…drops itself, and is forgotten", n.drops === 1 && n.normal === 0 && n.after === undefined, n);
    } else check(`a P-Chomper can't be placed while a version works that doesn't know it: nothing is used up${silent ? "" : ", and one line says why"}`,
        n.block === "minecraft:air" && n.left === 2 && n.saved === undefined && JSON.stringify(n.chat) === (silent ? "[]" : '["prankchest.two.chat"]'), n);
    const c = await server.ask("command", { command: "prankchest:status" });
    // the upper pack has the commands: if it isn't the one that works, they must explain instead of working
    if (SLEEPERS.includes(packs[0]) && alone) check(`the commands belong to ${packs[0]}, which sleeps: they do nothing (what it says can't be read here)`, c.n === 0 && c.forms.length === 0, c);
    else if (alone) check("/prankchest:status answers", c.n === 1 && c.forms.length === 0, c);
    else if (packs[0] === "now") {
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

/** The window and the update steps promise a line in the chat: every time an old version is gone, but only once. */
async function versionLine(server, check, expected) {
    const op = await server.ask("operator", { name: "two_op" });
    check(expected ? "the first operator reads that this version is running, also where it has run before" : "nobody reads or sees it a second time",
        op.chatWorks && op.forms.length === 0 && op.chat.filter((k) => /version/.test(k)).length === (expected ? 1 : 0), op);
    await server.ask("leave");
}

rmSync(join(WORK, "packs"), { recursive: true, force: true });
for (const p of ["now", "next", ...RELEASES]) pack(p);
const jobs = builds.flatMap((b) => Object.keys(CHAINS).filter((c) => !only || only.includes(c)).map((c) => [b, c]));
// two servers at a time: each takes about a gigabyte
await Promise.all([0, 1].map(async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) await runChain(...job);
}));
console.log(`\ntwo versions (this source is ${NOW}) on ${builds.join(", ")}: ${passed} checks passed, ${failed.length} failed` +
    (unplayed ? `; ${unplayed} loads WITHOUT players (1.21.100 has no simulated ones): no window, chat, commands, placing or breaking checked there` : ""));
for (const f of failed) console.log(`  FAILED ${f}`);
process.exit(failed.length ? 1 : 0);
