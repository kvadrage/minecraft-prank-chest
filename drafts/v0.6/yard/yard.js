// A yard to try the drafts in, on a real device: two biting chests, two shuffle chests, signs, a bone. Not the add-on's code.
// The shuffle chests follow the rule of the design (docs/v0.6-DESIGN.md §3): armed by a tap, own 27 slots, swap first, rattle
// afterwards. main.js leaves them alone, because it doesn't know the kind "yard".
import { world, system, BlockPermutation, ItemStack, PlatformType } from "@minecraft/server";
import { chests, forget, teach } from "./main.js";
import { actOf, hide, show } from "./face.js";
import { first } from "./first.js";
import { RULES, angleTo } from "./habits.js";
import { rearrange } from "./pictures.js";

RULES.calm = 300; // here they bite again after 15 s; in the game it will be minutes
RULES.again = 1;
const PEACE = 1200; // and a bone keeps them quiet for a minute, not for a day

const Y = -60, Z = 206; // the wall; players stand north of it and look south, so x grows to the left
const over = () => world.getDimension("overworld");
const put = (x, y, z, id, states) => over().getBlock({ x, y, z }).setPermutation(BlockPermutation.resolve(id, states));
const middle = (c) => ({ x: c.x + 0.5, y: c.y + 0.5, z: c.z + 0.5 });
const THINGS = [["diamond", 12], ["diamond", 5], ["iron_ingot", 31], ["gold_ingot", 9], ["emerald", 7], ["bread", 16], ["oak_log", 48], ["torch", 64], ["coal", 23]];
const STATIONS = [
    { x: 205, kind: "bite", text: "P-КУСАКА\nкоснись его,\nпотом ещё раз" },
    { x: 202, kind: "bite", wide: true, text: "P-КУСАКА\nв большом:\nего левая\nполовина" },
    { x: 197, kind: "yard", text: "P-ПУТАНИК\nпереложи вещь,\nзакрой\nи отвернись" },
    { x: 194, kind: "yard", wide: true, text: "P-ПУТАНИК\nв большом:\nего только\nверхние 3 ряда" },
];
const START = { x: 199.5, y: Y, z: 201.5 };

function sign(x, y, text) {
    put(x, y, Z - 1, "minecraft:birch_wall_sign", { facing_direction: 2 });
    /** @type {any} */ (over().getBlock({ x, y, z: Z - 1 }).getComponent("minecraft:sign")).setText(text);
}
function build() {
    for (const c of [...chests.values()]) forget(c);
    for (let x = 188; x <= 210; x++) for (let z = Z - 9; z <= Z; z++) {
        put(x, Y - 1, z, "minecraft:smooth_stone");
        for (let y = Y; y <= Y + 4; y++) put(x, y, z, z === Z && y < Y + 4 ? "minecraft:dark_oak_planks" : "minecraft:air");
    }
    for (const e of over().getEntities({ type: "minecraft:item" })) e.remove();
    for (const s of STATIONS) {
        const at = { x: s.x, y: Y, z: Z - 1 }, chest = { "minecraft:cardinal_direction": "north" };
        put(at.x, at.y, at.z, "minecraft:chest", chest); // the taught half is there first, so it has the upper three rows
        if (s.wide) over().runCommand(`setblock ${at.x - 1} ${at.y} ${at.z} chest ["minecraft:cardinal_direction"="north"]`);
        const box = over().getBlock(at).getComponent("minecraft:inventory").container;
        THINGS.forEach(([id, n], i) => box.setItem(i, new ItemStack(`minecraft:${id}`, n)));
        if (s.wide) THINGS.forEach(([id, n], i) => box.setItem(27 + i, new ItemStack(`minecraft:${id}`, n)));
        Object.assign(teach(over().getBlock(at), s.kind), { kind: s.kind, size: box.size });
        sign(s.x, Y + 2, s.text);
    }
    sign(207, Y + 1, "КОСТЬ\nугости ею\nкусаку");
    put(199, Y + 1, Z - 1, "minecraft:wooden_button", { facing_direction: 2 });
    sign(199, Y + 2, "Всё заново");
    for (const x of [190, 199, 208]) put(x, Y + 3, Z - 1, "minecraft:torch", { torch_facing_direction: "south" });
}

// ── a bone ────────────────────────────────────────────────────────────────────
first.tap = (ev) => {
    if (ev.itemStack?.typeId !== "minecraft:bone" || ev.player.isSneaking) return;
    const b = ev.block, c = chests.get(`${b.dimension.id}|${b.x}|${b.y}|${b.z}`), now = system.currentTick;
    if (c?.kind !== "bite") return;
    ev.cancel = true;
    for (const o of chests.values()) if (o.kind === "bite") o.appetite.met.set(ev.player.id, now + PEACE);
    if (now < c.busy || !ev.isFirstEvent) return;
    c.busy = now + 36;
    system.runTimeout(() => {
        const m = show(c.key, b, "lick", 34).location;
        for (const [t, id, v] of [[4, "mob.slime.small", 0.7], [9, "hit.honey_block", 0.6], [15, "mob.slime.small", 0.6]]) system.runTimeout(() => over().playSound(id, middle(c), { volume: v, pitch: 0.9 }), t);
        for (const [t, x, y] of [[12, 0.1, 1.1], [18, -0.25, 1.3], [24, 0.3, 1.2]]) system.runTimeout(() => over().spawnParticle("minecraft:heart_particle", { x: m.x + x, y: c.y + y, z: c.z - 0.1 }), t);
    }, 2); // after main.js, which puts every picture away when a tap is let through
};

// ── the shuffle chests ────────────────────────────────────────────────────────
const boxOf = (c) => over().getBlock(c)?.getComponent("minecraft:inventory")?.container;
const own = (box) => Array.from({ length: 27 }, (_, i) => box.getItem(i));
const looks = (box) => own(box).map((it) => (it ? `${it.typeId}*${it.amount}` : "")).join();
const told = new Set();

world.beforeEvents.playerInteractWithBlock.subscribe((ev) => {
    if (ev.cancel || ev.block.typeId !== "minecraft:chest") return;
    for (const c of chests.values()) {
        if (c.kind !== "yard" || c.y !== ev.block.y || Math.abs(c.x - ev.block.x) + Math.abs(c.z - ev.block.z) > 1) continue;
        const touch = ev.player.clientSystemInfo?.platformType === PlatformType.Mobile, box = boxOf(c);
        c.theatre = false;
        c.armed = ev.player.isSneaking || !box ? undefined : { by: ev.player.id, at: system.currentTick, was: c.armed?.was ?? looks(box), touch, unseen: 0 }; // opened again: the first memory counts
    }
});
/** With a window open nobody can turn the head: turned against the view of a second after the tap means closed. */
function closed(a, now) {
    const p = world.getAllPlayers().find((x) => x.id === a.by);
    if (!p) return true;
    const v = p.getViewDirection(), l = p.location;
    a.view ??= { v, l };
    return v.x * a.view.v.x + v.y * a.view.v.y + v.z * a.view.v.z < 0.9995 || Math.hypot(l.x - a.view.l.x, l.z - a.view.l.z) > 0.3 || now - a.at > 12000;
}
system.runInterval(() => {
    const now = system.currentTick;
    for (const c of chests.values()) {
        if (c.kind !== "yard" || !(c.armed || c.theatre)) continue;
        const near = world.getAllPlayers().map((p) => ({ p, a: angleTo(p.getHeadLocation(), p.getViewDirection(), middle(c)) }))
            .filter(({ p }) => Math.hypot(p.location.x - c.x, p.location.z - c.z) < 16);
        if (c.theatre && near.some(({ a }) => a < RULES.seen)) { c.theatre = false; hide(c.key); }
        const a = c.armed;
        if (!a || now - a.at < 20 || (!a.shut && !(a.shut = closed(a, now)))) continue;
        a.unseen = near.some((n) => n.a < RULES.unseen) ? 0 : a.unseen + 2;
        if (a.unseen < 30) continue;
        c.armed = undefined;
        const box = boxOf(c), block = over().getBlock(c);
        if (!box || looks(box) === a.was) continue; // nothing has changed: back to sleep
        for (const [x, y] of rearrange(own(box).map((it) => it?.typeId), Math.random, !a.touch)) box.swapItems(x, y, box);
        c.theatre = true;
        show(c.key, block, "chew", 26);
        for (const [t, id, v, pitch] of [[1, "random.chestclosed", 0.45, 1.7], [5, "random.chestopen", 0.4, 1.4], [9, "random.chestclosed", 0.45, 1.8],
            [13, "random.chestopen", 0.4, 1.5], [17, "random.chestclosed", 0.45, 1.9], [20, "random.wood_click", 0.5, 0.8], [22, "random.burp", 0.4, 1.3]]) {
            system.runTimeout(() => {
                if (!c.theatre) return;
                over().playSound(id, middle(c), { volume: v, pitch });
                over().spawnParticle("minecraft:dust_plume", { x: c.x + 0.25 + Math.random() * 0.5, y: c.y + 0.75, z: c.z + 0.25 + Math.random() * 0.5 });
            }, t);
        }
        system.runTimeout(() => { c.theatre = false; }, 27);
        if (!told.has("yard" + a.by)) system.runTimeout(() => world.getAllPlayers().find((p) => p.id === a.by)?.sendMessage("Этот сундук любит всё переставлять. Себе ничего не берёт."), 40);
        told.add("yard" + a.by);
    }
}, 2);

// ── visitors ──────────────────────────────────────────────────────────────────
world.afterEvents.entityHurt.subscribe((ev) => {
    const p = ev.hurtEntity;
    if (told.has("bite" + p.id)) return;
    told.add("bite" + p.id);
    system.runTimeout(() => p.isValid && p.sendMessage("Этот сундук кусается. Коснись ещё раз, и он откроется."), 25);
}, { entityTypes: ["minecraft:player"] });
world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
    if (!initialSpawn) return;
    player.teleport(START, { dimension: over(), rotation: { x: 10, y: 0 } });
    const bag = player.getComponent("minecraft:inventory").container;
    if (bag.emptySlotsCount === bag.size) for (const [i, [id, n]] of [["bone", 1], ["iron_ingot", 20], ["apple", 5], ["cobblestone", 40]].entries()) bag.setItem(i + 1, new ItemStack(`minecraft:${id}`, n));
    system.runTimeout(() => player.isValid && player.sendMessage("Пробный дворик: два сундука кусаются, два наводят беспорядок. Здесь кусака кусает раз в 15 секунд, в игре будет намного реже."), 60);
});
world.afterEvents.buttonPush.subscribe((ev) => { if (ev.block.x === 199 && ev.block.z === Z - 1) build(); });
system.afterEvents.scriptEventReceive.subscribe((ev) => { // for the check with a bot
    if (ev.id !== "yard:look") return;
    const out = [...chests.values()].map((c) => {
        const box = boxOf(c);
        return { x: c.x, kind: c.kind, act: actOf(c.key) ?? "", armed: !!c.armed, slots: Array.from({ length: box?.size ?? 0 }, (_, i) => { const it = box.getItem(i); return it ? [i, it.typeId.slice(10), it.amount] : 0; }).filter(Boolean) };
    });
    console.warn("YARD " + JSON.stringify({ id: ev.message, out, players: world.getAllPlayers().map((p) => ({ name: p.name, at: p.location, health: /** @type {any} */ (p.getComponent("minecraft:health"))?.currentValue })) }));
});

world.afterEvents.worldLoad.subscribe(() => {
    const o = over();
    o.runCommand("tickingarea add 184 -64 192 214 0 212 yard true");
    for (const r of ["dodaylightcycle false", "domobspawning false", "doweathercycle false", "commandblockoutput false", "sendcommandfeedback false"]) o.runCommand(`gamerule ${r}`);
    o.runCommand("time set 6000");
    world.setDefaultSpawnLocation({ x: 199, y: Y, z: 200 });
    const wait = system.runInterval(() => {
        if ([188, 210].some((x) => [Z - 9, Z].some((z) => !o.getBlock({ x, y: Y, z })))) return;
        system.clearRun(wait);
        try { build(); console.warn("YARD ready"); } catch (e) { console.warn(`YARD ${e} ${e?.stack}`); }
    }, 5);
});
