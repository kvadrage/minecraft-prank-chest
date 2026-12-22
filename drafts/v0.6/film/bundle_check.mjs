// Does a filled bundle in a chest survive looking, reading, swapping, shuffling and a restart of the server? A bot looks into it.
//   E2E_BOT_PORT=… BDS_CONTAINER=… BOT_PROTOCOL=… node drafts/v0.6/film/bundle_check.mjs   (restarts the container)
import { execFileSync } from "node:child_process";
import { sleep, serverLog, consoleCmd, SERVER } from "../../../tests/e2e/bot/lib.mjs";
import { Hands, direct, finish, check } from "./hands.mjs";
serverLog.start();
await sleep(400);
let bot = new Hands("DraftBot");
await bot.connect();
await sleep(1200);
const inNbt = (it) => (it.extra?.nbt?.nbt?.value?.storage_item_component_content?.value?.value ?? []).filter((x) => x.Count.value).map((x) => `${x.Name.value.replace("minecraft:", "")}*${x.Count.value}`).join("+");
const idOf = (it) => it.extra?.nbt?.nbt?.value?.bundle_id?.value;
const flip = (n) => ((n & 255) << 24 | (n >> 8 & 255) << 16 | (n >> 16 & 255) << 8 | n >>> 24) >>> 0;
/** slot → what is in the bundle there, from its own data or from the window the server opens for it. */
const look = async (B) => {
    await direct("tp", { name: bot.name, x: B.x + 0.5, y: -60, z: B.z - 1.8, yaw: 0, pitch: 30 });
    await sleep(300);
    const t = Date.now();
    await bot.tap(B);
    await sleep(500);
    const pk = bot.since(t), w = pk.find((l) => l.n === "container_open")?.p.window_id;
    const main = pk.filter((l) => l.n === "inventory_content" && String(l.p.window_id) === String(w)).at(-1);
    const dyn = new Map(pk.filter((l) => l.n === "inventory_content" && l.p.container?.dynamic_container_id != null).map((l) => [flip(l.p.container.dynamic_container_id), l.p.input.filter((i) => i.network_id).map((i) => `${bot.nameOf(i).replace("minecraft:", "")}*${i.count}`).join("+")]));
    bot.closeWindows(t);
    await sleep(200);
    const seen = (main?.p.input ?? []).flatMap((it, i) => (/bundle/.test(bot.nameOf(it) ?? "") ? [{ slot: i, id: idOf(it), nbt: inNbt(it), dyn: idOf(it) === undefined ? undefined : dyn.get(idOf(it)) }] : []));
    return { list: seen, all: [...dyn].map(([k, v]) => `${k}[${v}]`).join(" ") };
};
const text = (l) => l.list.map((s) => `@${s.slot} id ${s.id ?? "-"} own data [${s.nbt}] window [${s.dyn ?? "-"}]`).join(" | ") + `   all windows: ${l.all}`;
const FULL = "diamond*5+torch*30";
const good = (l) => l.list.length === 1 && [l.list[0].nbt, l.list[0].dyn, ...l.all.match(/(?<=\[).*?(?=\])/g) ?? []].includes(FULL);
const cases = { "looked at twice": async (b) => { await look(b); },
    "read by a script": async (b) => { for (let i = 0; i < 3; i++) await direct("read", b); },
    "swapped with a stack": (b) => direct("swap", { ...b, a: 0, b: 5 }),
    "swapped into empty slots": async (b) => { await direct("swap", { ...b, a: 0, b: 9 }); await direct("swap", { ...b, a: 9, b: 12 }); },
    "looked at, then swapped": async (b) => { await look(b); await direct("swap", { ...b, a: 0, b: 5 }); },
    "five shuffles": async (b) => { for (let i = 0; i < 5; i++) await direct("rearrange", b); },
    "looked at, then five shuffles": async (b) => { await look(b); for (let i = 0; i < 5; i++) await direct("rearrange", b); } };
const at = {};
let i = 0;
for (const [name, doIt] of Object.entries(cases)) {
    const b = (at[name] = { x: 20 + i++ * 4, y: -60, z: 30 });
    await direct("chest", { ...b, items: [[5, "minecraft:stone", 3]] });
    if (!(await direct("bag", { ...b, slot: 0, items: [["minecraft:diamond", 5], ["minecraft:torch", 30]] })).made) { await direct("box12", b); await direct("cmd", { run: `replaceitem block ${b.x} ${b.y} ${b.z} slot.container 1 air` }); }
    await doIt(b);
    const l = await look(b);
    check(name, good(l), text(l));
}
bot.close();
execFileSync("docker", ["exec", SERVER.container, "rm", "/tmp/con"]);
consoleCmd("stop");
for (let k = 0; k < 40 && execFileSync("docker", ["inspect", "-f", "{{.State.Running}}", SERVER.container]).toString().trim() === "true"; k++) await sleep(300);
serverLog.stop();
execFileSync("docker", ["start", SERVER.container]);
await sleep(1000);
serverLog.start();
await serverLog.waitFor((l) => /Server started/.test(l), 40000);
await sleep(1500);
bot = new Hands("DraftBot");
await bot.connect();
await sleep(1200);
for (const [name, b] of Object.entries(at)) { const l = await look(b); check(`after a restart: ${name}`, good(l), text(l)); }
bot.close();
finish();
