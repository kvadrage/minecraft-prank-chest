// Sets scenes for the drafts and looks at them. Console: scriptevent prankdraft:do {"id":1,"op":"…",…} → log: DRAFT {"id":1,…}
// Only in the film build (scene.sh): simulated players need @minecraft/server-gametest.
import { world, system, BlockPermutation, HudVisibility, ItemStack } from "@minecraft/server";
import { spawnSimulatedPlayer } from "@minecraft/server-gametest";
import { FACE, show, hide } from "./face.js";
import { bite, chests, forget, shuffle, teach } from "./main.js";

const over = () => world.getDimension("overworld");
const at = (a) => ({ x: a.x, y: a.y ?? -60, z: a.z });
const blockAt = (a) => over().getBlock(at(a));
const keyAt = (a) => { const b = at(a); return `minecraft:overworld|${b.x}|${b.y}|${b.z}`; };
const who = (name) => world.getAllPlayers().filter((p) => !name || p.name === name);
const sims = new Map();
const boxOf = (a) => blockAt(a).getComponent("minecraft:inventory").container;

const OPS = {
    chest(a) {
        const b = blockAt(a);
        b.setPermutation(BlockPermutation.resolve("minecraft:chest", { "minecraft:cardinal_direction": a.facing ?? "north" }));
        const box = boxOf(a);
        for (const [slot, id, n] of a.items ?? []) box.setItem(slot, new ItemStack(id, n ?? 1));
        const c = chests.get(keyAt(a));
        if (c) forget(c);
        if (a.kind) teach(b, a.kind);
        return { size: box.size };
    },
    act(a) { show(keyAt(a), blockAt(a), a.act, a.ticks); },
    hide(a) { hide(keyAt(a)); },
    bite(a) { bite(chests.get(keyAt(a)), sims.get(a.name) ?? who(a.name)[0]); },
    shuffle(a) { shuffle(chests.get(keyAt(a))); },
    faces() {
        return { faces: over().getEntities({ type: FACE }).map((e) => ({ at: e.location, act: e.getProperty("prankchest:act"), facing: e.getProperty("prankchest:facing"), name: e.nameTag })) };
    },
    box(a) {
        const box = boxOf(a);
        return { items: Array.from({ length: box.size }, (_, i) => { const it = box.getItem(i); return it ? [i, it.typeId, it.amount] : null; }).filter(Boolean) };
    },
    player(a) {
        const p = who(a.name)[0];
        return p ? { name: p.name, at: p.location, view: p.getViewDirection(), rot: p.getRotation(), health: p.getComponent("minecraft:health")?.currentValue, mode: p.getGameMode(), sneaking: p.isSneaking } : { missing: true };
    },
    chestState(a) { const c = chests.get(keyAt(a)); return c ? { kind: c.kind, busy: c.busy - system.currentTick, out: c.shy.out, unseen: c.unseen } : { missing: true }; },
    calm(a) { const c = chests.get(keyAt(a)); c.appetite.met.clear(); c.busy = 0; c.left = undefined; },
    tp(a) { for (const p of who(a.name)) p.teleport(at(a), { rotation: { x: a.pitch ?? 0, y: a.yaw ?? 0 }, dimension: over() }); },
    mode(a) { for (const p of who(a.name)) p.setGameMode(a.mode); },
    sim(a) { sims.set(a.name, spawnSimulatedPlayer({ ...at(a), dimension: over() }, a.name, a.mode ?? "Survival")); },
    simDo(a) { const s = sims.get(a.name), f = s[a.method]; const r = f.apply(s, a.args ?? []); return { r: r === undefined ? null : String(r) }; },
    simBye(a) { for (const [n, s] of sims) if (!a.name || a.name === n) { s.disconnect(); sims.delete(n); } },
    cam(a) {
        for (const p of who(a.name)) {
            if (a.off) p.camera.clear();
            else p.camera.setCamera("minecraft:free", { location: a.from, facingLocation: a.to, ...(a.ease ? { easeOptions: { easeTime: a.ease, easeType: a.type ?? "InOutSine" } } : {}) });
        }
    },
    hud(a) { for (const p of who(a.name)) p.onScreenDisplay.setHudVisibility(a.on ? HudVisibility.Reset : HudVisibility.Hide); },
    cmd(a) { return { n: over().runCommand(a.run).successCount }; },
};

system.afterEvents.scriptEventReceive.subscribe((ev) => {
    if (ev.id !== "prankdraft:do") return;
    let a = {};
    try {
        a = JSON.parse(ev.message);
        console.warn("DRAFT " + JSON.stringify({ id: a.id, ...(OPS[a.op](a) ?? {}) }));
    } catch (e) {
        console.warn("DRAFT " + JSON.stringify({ id: a.id, error: String(e) }));
    }
});
// what the engine tells us, for the server checks
const saw = (what, o) => console.warn("SAW " + JSON.stringify({ t: system.currentTick, what, ...o }));
world.beforeEvents.playerInteractWithBlock.subscribe((ev) => saw("tap", { player: ev.player.name, first: ev.isFirstEvent, block: ev.block.typeId, at: ev.block.location, item: ev.itemStack?.typeId, sneaking: ev.player.isSneaking, cancel: ev.cancel }));
world.afterEvents.playerInteractWithBlock.subscribe((ev) => saw("tapped", { player: ev.player.name, block: ev.block.typeId }));
world.afterEvents.entityHurt.subscribe((ev) => saw("hurt", { who: ev.hurtEntity.typeId, damage: ev.damage, cause: ev.damageSource.cause }));
const soft = /** @type {any} */ (world.afterEvents);
for (const n of ["blockContainerOpened", "blockContainerClosed"]) {
    try {
        soft[n]?.subscribe((ev) => saw(n, { block: ev.block?.typeId, at: ev.block?.location, by: ev.source?.name ?? ev.openSource?.entity?.name ?? ev.closeSource?.entity?.name ?? Object.keys(ev) }));
        saw("has", { event: n, there: !!soft[n] });
    } catch (e) { saw("has", { event: n, error: String(e) }); }
}
