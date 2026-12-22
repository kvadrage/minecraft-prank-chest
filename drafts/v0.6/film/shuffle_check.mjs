// What the chests do by themselves on a live server. The shuffle chest: nothing is lost, the picture is right, it stops when
// somebody turns round. The biting chest: whom its eye hides from.
//   E2E_BOT_PORT=… BDS_CONTAINER=prankchest-draft-bots node drafts/v0.6/film/shuffle_check.mjs
import { serverLog, consoleCmd, sleep } from "../../../tests/e2e/bot/lib.mjs";
import { picture } from "../behavior_pack/scripts/pictures.js";

let seq = Math.floor(Math.random() * 1e6) * 10;
async function direct(op, args = {}, half = false) {
    const id = ++seq, want = half ? `DRAFT {"id":${id}.5` : `DRAFT {"id":${id}`;
    const got = serverLog.waitFor((l) => l.includes(want + ",") || l.includes(want + "}"), 15000);
    consoleCmd(`scriptevent prankdraft:do ${JSON.stringify({ id, op, ...args })}`);
    const line = await got, r = JSON.parse(line.slice(line.indexOf("DRAFT ") + 6));
    if (r.error) throw new Error(`${op}: ${r.error}`);
    return r;
}
const results = [];
const check = (name, ok, detail) => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : "  " + JSON.stringify(detail).slice(0, 700)}`); };
const drawn = (slots) => { const s = slots.map((x) => (x ? "#" : ".")).join(""); return s.match(/.{9}/g); };

serverLog.start();
await sleep(400);
consoleCmd("tickingarea add 30 -64 30 60 0 60 draft true");
for (let i = 0; i < 40; i++) { try { await direct("box", { x: 40, y: -60, z: 40 }); break; } catch (e) { if (!/undefined/.test(e) || /container/.test(e)) break; await sleep(250); } }
await direct("sim", { name: "Watcher", x: 40, z: 34 });
await sleep(500);
const jobs = [
    { name: "a chest", op: "chest", at: { x: 40, y: -60, z: 40 } },
    { name: "a double chest", op: "double", at: { x: 50, y: -60, z: 40 } },
];
await Promise.all([jobs[0]].map(async (j) => { const r = await direct(j.op, j.at); check(`${j.name}: 27 slots`, r.size === 27, r); }));
{ const r = await direct("double", jobs[1].at); check("a double chest: 54 slots from both halves", r.size === 54 && r.other === 54, r); }
for (const j of jobs) {
    const made = await direct("awkward", j.at, true);
    check(`${j.name}: the full shulker box is in`, made.shulker, made);
    await direct("teach", { ...j.at, kind: "quiet" });
    const before = (await direct("prints", j.at)).slots;
    for (let round = 0; round < 3; round++) await direct("rearrange", j.at);
    const after = (await direct("prints", j.at)).slots, n = before.filter(Boolean).length;
    check(`${j.name}: the same ${n} stacks, only elsewhere`, JSON.stringify([...before].sort()) === JSON.stringify([...after].sort()) && JSON.stringify(before) !== JSON.stringify(after), { before, after });
    const p = picture(n, before.length), cells = after.flatMap((x, i) => (x ? [i] : []));
    check(`${j.name}: they make the picture for ${n}`, !p || JSON.stringify(cells) === JSON.stringify([...p.eyes, ...p.rest].sort((a, b) => a - b)), drawn(after));
    console.log(drawn(after).join("\n"));
    const inner = await direct("shulker", j.at, true);
    check(`${j.name}: what was in the shulker box still is`, JSON.stringify(inner.items) === '[[0,"minecraft:diamond",5],[26,"minecraft:netherite_ingot",2]]', inner);
}
{ // by itself: closed, somebody around, nobody looks
    const c = { x: 40, y: -60, z: 46 };
    const turn = async (yaw, name = "Watcher") => {
        for (let i = 0; i < 20; i++) {
            await direct("simDo", { name, method: "setRotation", args: [{ x: 0, y: yaw }] });
            await sleep(150);
            if (Math.sign((await direct("player", { name })).view.z) === (yaw ? -1 : 1)) return true;
        }
        return false;
    };
    const chewing = async (ms) => { // looks every 150 ms whether the show has begun
        for (let i = 0; i < ms / 150; i++) { if ((await direct("faces")).faces.some((f) => f.act === "chew")) return true; await sleep(100); }
        return false;
    };
    await turn(0); // looks at the place
    await direct("chest", { ...c, kind: "shuffle", items: [[0, "minecraft:diamond", 1], [1, "minecraft:diamond", 2], [2, "minecraft:bread", 3], [3, "minecraft:torch", 9], [4, "minecraft:oak_log", 5], [5, "minecraft:iron_ingot", 6], [6, "minecraft:stone", 7], [7, "minecraft:coal", 8], [8, "minecraft:apple", 4]] });
    check("by itself: not while somebody looks at it", !(await chewing(3000)));
    check("(the watcher turns round)", await turn(180));
    const began = await chewing(4000);
    await sleep(1500);
    const box = (await direct("box", c)).items;
    check("by itself: it chews behind their back, then the things are a smile", began && box.map((x) => x[0]).join() === "2,6,10,16,20,21,22,23,24", { began, box });
    check("the smile's eyes are the two diamonds", box.filter((x) => x[1] === "minecraft:diamond").map((x) => x[0]).join() === "2,6", box);
    check("once is enough: it leaves them alone until somebody changes something", !(await chewing(3000)));
    check("the face is gone", (await direct("faces")).faces.length === 0);
    // caught in the act: whoever turns round sees a chest like any other, and nothing has moved
    const tidy = [[0, "minecraft:diamond", 1], [1, "minecraft:diamond", 2], [2, "minecraft:bread", 3], [3, "minecraft:torch", 9], [4, "minecraft:oak_log", 5]];
    await direct("chest", { ...c, kind: "shuffle", items: tidy });
    const again = await chewing(4000), turned = await turn(0), caught = (await direct("faces")).faces.length;
    await sleep(1400);
    const still = (await direct("box", c)).items;
    check("caught in the act: it stops at once, nothing has moved", again && turned && !caught && JSON.stringify(still) === JSON.stringify(tidy), { again, turned, caught, still });
    check("(the watcher turns away again)", await turn(180));
    const later = await chewing(9000);
    await sleep(1500);
    check("it tries again when nobody looks", later && JSON.stringify((await direct("box", c)).items) !== JSON.stringify(tidy), { later });

    // the biting chest hides from those close by only: a friend further away sees the eye behind your back
    const b = { x: 40, y: -60, z: 60 }, eye = async () => (await direct("faces")).faces.filter((f) => Math.floor(f.at.x) === b.x && Math.floor(f.at.z) === b.z).map((f) => f.act)[0];
    await direct("sim", { name: "Friend", x: 40.5, y: -60, z: 49 });
    await direct("tp", { name: "Watcher", x: 40.5, y: -60, z: 57 });
    await sleep(400);
    const placed = await turn(180) && await turn(0, "Friend");
    await direct("chest", { ...b, kind: "bite" });
    let act;
    for (let i = 0; i < 60 && act !== "peek"; i++) { await sleep(120); act = await eye(); }
    const friend = await direct("player", { name: "Friend" });
    check("the eye looks out behind a back, though a friend 11 blocks away looks at it", placed && act === "peek" && friend.view.z > 0.9, { placed, act, friend });
    await turn(0);
    await sleep(500);
    check("it shuts when the one close by turns round", (await eye()) === undefined, await eye());
}
console.log(`${results.filter(Boolean).length}/${results.length}`);
serverLog.stop();
process.exit(results.every(Boolean) ? 0 : 1);
