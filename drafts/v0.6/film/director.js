// Sets scenes for the drafts and looks at them. Console: scriptevent prankdraft:do {"id":1,"op":"…",…} → log: DRAFT {"id":1,…}
// Only in the film build (scene.sh): simulated players need @minecraft/server-gametest.
import { world, system, BlockPermutation, EntityDamageCause, HudVisibility, ItemStack } from "@minecraft/server";
import * as gametest from "@minecraft/server-gametest"; // no spawnSimulatedPlayer before 1.21.120
import { FACE, show, hide } from "./face.js";
import { bite, chests, forget, shuffle, teach } from "./main.js";
import { RULES } from "./habits.js";
import { rearrange } from "./pictures.js";
import { FOV, MAIN, SET, TIDY, after, build, camera, cancel, chest, lights } from "./set.js";

const over = () => world.getDimension("overworld");
const at = (a) => ({ x: a.x, y: a.y ?? -60, z: a.z });
const blockAt = (a) => over().getBlock(at(a));
const keyAt = (a) => { const b = at(a); return `minecraft:overworld|${b.x}|${b.y}|${b.z}`; };
const who = (name) => world.getAllPlayers().filter((p) => !name || p.name === name);
const sims = new Map();
const audience = () => world.getAllPlayers().filter((p) => !p.hasTag("actor")); // everybody real
const boxOf = (a) => blockAt(a).getComponent("minecraft:inventory").container;

/** Everything a script can see of an item, as one string. */
function print(it) {
    const e = it.getComponent("minecraft:enchantable")?.getEnchantments().map((x) => `${x.type.id}${x.level}`).sort() ?? [];
    return [it.typeId, it.amount, it.nameTag ?? "", it.getLore().join("/"), it.getComponent("minecraft:durability")?.damage ?? "", e.join("+"), it.lockMode, it.keepOnDeath,
        it.getDynamicPropertyIds().map((k) => `${k}=${JSON.stringify(it.getDynamicProperty(k))}`).join()].join("|");
}

/** The actor: a simulated player who stands `z` blocks in front of the chest. */
function actor(x, z, yaw) {
    const l = { x: MAIN.x + 0.5 + x, y: MAIN.y, z: MAIN.z + 0.5 - z };
    let s = sims.get("Steve");
    if (!s?.isValid) sims.set("Steve", (s = gametest.spawnSimulatedPlayer({ ...l, dimension: over() }, "Steve", "Survival")));
    s.addTag("actor");
    s.nameTag = "";
    s.selectedSlotIndex = 1; // empty hands: a simulated player shows what it holds only when the slot changes
    s.stopMoving();
    s.teleport(l, { dimension: over(), rotation: { x: 0, y: yaw } });
    after(0.1, () => s.setRotation({ x: 0, y: yaw }));
    return s;
}
const lookAt = (s, l) => s.lookAtLocation(l);
const CHEST_MIDDLE = { x: MAIN.x + 0.5, y: MAIN.y + 0.6, z: MAIN.z + 0.5 };
const AWAY = { x: MAIN.x - 2.5, y: MAIN.y + 1.2, z: MAIN.z - 8 };
const spotAt = (x, z) => ({ x: MAIN.x + 0.5 + x, y: MAIN.y, z: MAIN.z + 0.5 - z });
/** The camera goes slowly over to another place. */
function glide(name, seconds) {
    const c = camera(name);
    for (const p of audience()) p.camera.setCamera("minecraft:free", { location: c.from, facingLocation: c.to, easeOptions: { easeTime: seconds, easeType: "InOutSine" } });
}

const SHOTS = {
    peek(block) { // he turns his back, the lid goes up; he turns round, nothing happened
        const s = actor(1.15, 1.6, 180), c = teach(block, "bite");
        lookAt(s, AWAY);
        c.shy.next = system.currentTick + 45;
        c.shy.random = () => 0.9; // it looks out for long
        after(3.2, () => glide("peekNear", 3));
        after(7.6, () => lookAt(s, CHEST_MIDDLE));
        after(8.4, () => glide("peek", 1.6));
        after(10.2, () => { lookAt(s, AWAY); c.shy.next = system.currentTick + 30; });
    },
    bite(block) { // he opens it: snap; the second time it is a chest like any other
        const s = actor(1.2, 2.6, 0), c = teach(block, "bite");
        c.shy.next = Infinity;
        lookAt(s, CHEST_MIDDLE);
        after(0.8, () => s.moveToLocation(spotAt(0.6, 1.25), { speed: 0.6 }));
        after(2.4, () => { lookAt(s, CHEST_MIDDLE); s.attack?.(); bite(c, s); });
        after(5.0, () => s.moveToLocation(spotAt(0.6, 1.25), { speed: 0.6 }));
        after(6.6, () => { lookAt(s, CHEST_MIDDLE); s.interactWithBlock(MAIN, "North"); });
    },
    shuffle(block) { // he shuts it and goes; behind his back somebody rummages in it
        const s = actor(0.1, 1.3, 0);
        lookAt(s, CHEST_MIDDLE);
        const c = teach(block, "shuffle");
        c.unseen = -26;
        after(1.0, () => { lookAt(s, AWAY); s.moveToLocation(spotAt(1.25, 1.5), { speed: 0.55 }); });
        after(2.6, () => lookAt(s, AWAY));
        after(1.8, () => glide("shuffleNear", 2.2));
    },
    dark(block) { // night, nobody there, and still …
        lights(false);
        sims.get("Steve")?.teleport({ x: SET.x - 2.5, y: SET.y, z: SET.z - 14 });
        after(0.5, () => glide("darkNear", 6));
        after(2.0, () => show(keyAt(MAIN), block, "peek"));
        after(7.5, () => show(keyAt(MAIN), block, "shut", 8));
    },
    lick(block) { // only an idea: he gives it a bone, it is a friend now
        const s = actor(0.6, 1.25, 0);
        s.setItem(new ItemStack("minecraft:bone", 1), 0, true);
        lookAt(s, CHEST_MIDDLE);
        after(1.6, () => {
            s.attack?.();
            show(keyAt(MAIN), block, "lick", 34);
            for (const [t, id, v] of [[4, "mob.slime.small", 0.7], [9, "hit.honey_block", 0.6], [15, "mob.slime.small", 0.6]]) system.runTimeout(() => over().playSound(id, MAIN, { volume: v, pitch: 0.9 }), t);
        });
        after(1.75, () => { s.selectedSlotIndex = 1; });
        for (const [t, x, y] of [[2.2, 0.1, 1.1], [2.5, -0.25, 1.3], [2.8, 0.3, 1.2]]) after(t, () => over().spawnParticle("minecraft:heart_particle", { x: MAIN.x + 0.5 + x, y: MAIN.y + y, z: MAIN.z + 0.4 }));
    },
};

const OPS = {
    /** A chest full of awkward things: loot with enchantments and maps, a full shulker box, named and worn gear, odd amounts. */
    awkward(a) {
        const box = boxOf(a), o = over(), put = (slot, id, n, f) => { const it = new ItemStack(id, n); f?.(it); box.setItem(slot, it); };
        put(0, "minecraft:diamond_sword", 1, (it) => { it.nameTag = "Exc §aalibur"; it.setLore(["one", "two"]); it.getComponent("minecraft:durability").damage = 100; it.keepOnDeath = true; it.setDynamicProperty("test:n", 7); });
        put(1, "minecraft:cobblestone", 64);
        put(2, "minecraft:cobblestone", 13);
        put(3, "minecraft:ender_pearl", 16);
        put(4, "minecraft:writable_book", 1);
        put(5, "minecraft:bundle", 1);
        put(6, "minecraft:milk_bucket", 1);
        // a shulker box with things in it, the way the game makes one: broken
        const s = { x: a.x, y: (a.y ?? -60) + 6, z: a.z };
        o.setBlockType(s, "minecraft:red_shulker_box");
        const inner = o.getBlock(s).getComponent("minecraft:inventory").container;
        inner.setItem(0, new ItemStack("minecraft:diamond", 5));
        inner.setItem(26, new ItemStack("minecraft:netherite_ingot", 2));
        o.runCommand(`setblock ${s.x} ${s.y} ${s.z} air destroy`);
        system.runTimeout(() => {
            const drop = o.getEntities({ type: "minecraft:item", location: s, maxDistance: 8 }).find((e) => e.getComponent("minecraft:item").itemStack.typeId === "minecraft:red_shulker_box");
            if (drop) { box.setItem(box.firstEmptySlot(), drop.getComponent("minecraft:item").itemStack); drop.remove(); }
            for (const l of ["chests/shipwreck", "chests/end_city_treasure", "chests/shipwreckmap"]) o.runCommand(`loot insert ${a.x} ${a.y ?? -60} ${a.z} loot "${l}"`);
            console.warn("DRAFT " + JSON.stringify({ id: a.id + 0.5, shulker: !!drop, stacks: box.size - box.emptySlotsCount }));
        }, 4);
    },
    prints(a) { const box = boxOf(a); return { slots: Array.from({ length: box.size }, (_, i) => { const it = box.getItem(i); return it ? print(it) : ""; }) }; },
    /** Take the shulker box out, let a dispenser place it and read what is in it. */
    shulker(a) {
        const box = boxOf(a), o = over(), at = { x: a.x + 3, y: a.y ?? -60, z: a.z };
        const slot = Array.from({ length: box.size }, (_, i) => i).find((i) => box.getItem(i)?.typeId === "minecraft:red_shulker_box");
        o.setBlockPermutation(at, BlockPermutation.resolve("minecraft:dispenser", { facing_direction: 1 }));
        o.getBlock(at).getComponent("minecraft:inventory").container.setItem(0, box.getItem(slot));
        o.setBlockType({ ...at, x: at.x + 1 }, "minecraft:redstone_block");
        system.runTimeout(() => {
            const b = o.getBlock({ ...at, y: at.y + 1 }), inner = b.getComponent("minecraft:inventory")?.container;
            console.warn("DRAFT " + JSON.stringify({ id: a.id + 0.5, block: b.typeId, items: inner ? Array.from({ length: inner.size }, (_, i) => { const it = inner.getItem(i); return it ? [i, it.typeId, it.amount] : null; }).filter(Boolean) : [] }));
        }, 20);
    },
    double(a) { // two halves side by side, the second one placed by the game's own rules
        const o = over(), y = a.y ?? -60, facing = a.facing ?? "north", [dx, dz] = /east|west/.test(facing) ? [0, 1] : [1, 0];
        for (const i of [0, 1]) o.runCommand(`setblock ${a.x + dx * i} ${y} ${a.z + dz * i} chest ["minecraft:cardinal_direction"="${facing}"]`);
        if (a.kind) teach(blockAt(a), a.kind);
        return { size: boxOf(a).size, other: boxOf({ ...a, x: a.x + dx, z: a.z + dz }).size };
    },
    /** The chest of make_box.mjs: a filled bundle, signed books, maps, locked and worn things. */
    box12(a) {
        over().runCommand(`structure load draft:box ${a.x} ${a.y ?? -60} ${a.z}`);
        const box = boxOf(a), soft = (it, id) => { try { return it.getComponent(id); } catch { return undefined; } };
        if (a.kind) teach(blockAt(a), a.kind);
        return { items: Array.from({ length: box.size }, (_, i) => { const it = box.getItem(i); return it ? [i, it.typeId, it.amount, it.lockMode, !!soft(it, "minecraft:inventory"), !!soft(it, "minecraft:book")] : null; }).filter(Boolean) };
    },
    swap(a) { const box = boxOf(a); box.swapItems(a.a, a.b, box); },
    /** Empties the chest and lays things into the slots given: {"items":[[slot,id,n],…]}. */
    put(a) { const box = boxOf(a); box.clearAll(); for (const [slot, id, n] of a.items) box.setItem(slot, new ItemStack(id, n ?? 1)); return { size: box.size }; },
    rule(a) { RULES[a.rule] = a.value; },
    /** One line in the chat, one on the action bar. */
    say(a) { for (const p of who(a.name)) { p.sendMessage(a.chat); p.onScreenDisplay.setActionBar(a.bar); } },
    /** Half a heart off and back on again after a.after ticks (0 = at once). a.health and a.effect set the scene. */
    sting(a) {
        const p = sims.get(a.name) ?? who(a.name)[0], h = p.getComponent("minecraft:health"), full = h.effectiveMax;
        if (a.effect) p.addEffect(a.effect, 400, { amplifier: 1, showParticles: false });
        h.setCurrentValue(a.health ?? full);
        const before = h.currentValue, hit = p.applyDamage(1, { cause: EntityDamageCause.magic }), low = h.currentValue, back = () => h.setCurrentValue(before);
        a.after ? system.runTimeout(back, a.after) : back();
        system.runTimeout(() => console.warn("DRAFT " + JSON.stringify({ id: a.id + 0.5, before, hit, low, now: h.currentValue })), (a.after ?? 0) + 5);
    },
    /** Full iron armour, five hits of half a heart with this cause, a second apart: what do they cost the player and the armour? */
    armour(a) {
        const s = sims.get(a.name) ?? who(a.name)[0], eq = s.getComponent("minecraft:equippable"), health = s.getComponent("minecraft:health");
        const worn = { Head: "helmet", Chest: "chestplate", Legs: "leggings", Feet: "boots" }, hit = [];
        for (const [slot, id] of Object.entries(worn)) eq.setEquipment(/** @type {any} */ (slot), a.bare ? undefined : new ItemStack(`minecraft:iron_${id}`));
        health.resetToMaxValue();
        for (let i = 0; i < 5; i++) system.runTimeout(() => hit.push(s.applyDamage(1, { cause: a.cause })), i * 20);
        system.runTimeout(() => console.warn("DRAFT " + JSON.stringify({ id: a.id + 0.5, cause: a.cause, hit, health: health.currentValue,
            wear: Object.keys(worn).map((slot) => { const it = eq.getEquipment(/** @type {any} */ (slot)); return it ? it.getComponent("minecraft:durability").damage : null; }) })), 100);
    },
    /**
     * A bundle filled through the script API (there at run time from 1.26.13 on): slot a.slot gets it. Never read one that way:
     * `.container` of a bundle that a player has seen in a chest crashes BDS 1.26.13.1 and 1.26.66.1. A bot can look (cell_check.mjs).
     */
    bag(a) {
        const it = new ItemStack("minecraft:bundle", 1), inner = /** @type {any} */ (it.getComponent("minecraft:inventory"))?.container;
        for (const [id, n] of a.items) inner?.addItem(new ItemStack(id, n));
        boxOf(a).setItem(a.slot, it);
        return { made: !!inner };
    },
    /** Rearranges the chest every tick for a while: what if somebody clicks in the window at that very moment? */
    storm(a) {
        const box = boxOf(a);
        for (let t = 0; t < a.ticks; t++) system.runTimeout(() => { for (const [x, y] of rearrange(Array.from({ length: box.size }, (_, i) => box.getItem(i)?.typeId), Math.random, t % 2)) box.swapItems(x, y, box); }, t);
    },
    /** Every item in the chest, in the players' bags and cursors and on the ground. */
    total(a) {
        const n = {}, add = (it) => { if (it) n[it.typeId] = (n[it.typeId] ?? 0) + it.amount; }, all = (box) => { for (let i = 0; i < box.size; i++) add(box.getItem(i)); };
        all(boxOf(a));
        for (const p of who(a.name)) { all(p.getComponent("minecraft:inventory").container); add(p.getComponent("minecraft:cursor_inventory")?.item); }
        for (const e of over().getEntities({ type: "minecraft:item", location: at(a), maxDistance: 12 })) add(e.getComponent("minecraft:item").itemStack);
        return { n: Object.fromEntries(Object.entries(n).sort()) };
    },
    read(a) { const box = boxOf(a); let n = 0; for (let i = 0; i < box.size; i++) if (box.getItem(i)) n++; return { n }; },
    ray(a) {
        const hit = over().getBlockFromRay(a.from, a.dir, { maxDistance: a.max, includePassableBlocks: false, includeLiquidBlocks: true });
        return { hit: hit ? { type: hit.block.typeId, at: hit.block.location, face: hit.face, on: hit.faceLocation } : null };
    },
    block(a) { const b = blockAt(a); return { type: b.typeId, states: b.permutation.getAllStates() }; },
    chest(a) {
        const b = blockAt(a);
        b.getComponent("minecraft:inventory")?.container.clearAll();
        b.setType("minecraft:air"); // whoever had it open has it open no more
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
    teach(a) { teach(blockAt(a), a.kind); },
    rearrange(a) { // the change alone, without the show
        const box = boxOf(a), kinds = Array.from({ length: box.size }, (_, i) => box.getItem(i)?.typeId);
        const swaps = rearrange(kinds, Math.random, !a.fallen);
        for (const [x, y] of swaps) box.swapItems(x, y, box);
        return { swaps: swaps.length };
    },
    faces() {
        return { faces: over().getEntities({ type: FACE }).map((e) => ({ at: e.location, act: e.getProperty("prankchest:act"), facing: e.getProperty("prankchest:facing"), wide: e.getProperty("prankchest:wide"), name: e.nameTag })) };
    },
    box(a) {
        const box = boxOf(a);
        return { items: Array.from({ length: box.size }, (_, i) => { const it = box.getItem(i); return it ? [i, it.typeId, it.amount] : null; }).filter(Boolean) };
    },
    player(a) {
        const p = who(a.name)[0];
        return p ? { name: p.name, at: p.location, view: p.getViewDirection(), rot: p.getRotation(), health: p.getComponent("minecraft:health")?.currentValue, mode: p.getGameMode(), level: p.playerPermissionLevel, sneaking: p.isSneaking, device: p.clientSystemInfo?.platformType, input: p.inputInfo?.lastInputModeUsed } : { missing: true };
    },
    chestState(a) { const c = chests.get(keyAt(a)); return c ? { kind: c.kind, busy: c.busy - system.currentTick, out: c.shy.out, unseen: c.unseen } : { missing: true }; },
    calm(a) { const c = chests.get(keyAt(a)); c.appetite.met.clear(); c.busy = 0; c.left = undefined; c.rest = 0; },
    tp(a) { for (const p of who(a.name)) p.teleport(at(a), { rotation: { x: a.pitch ?? 0, y: a.yaw ?? 0 }, dimension: over() }); },
    mode(a) { for (const p of who(a.name)) p.setGameMode(a.mode); },
    sim(a) { // a simulated player can't be sent away for good (neither disconnect() nor kick): one per name
        const s = sims.get(a.name);
        if (s?.isValid) s.teleport(at(a), { dimension: over() });
        else sims.set(a.name, gametest.spawnSimulatedPlayer({ ...at(a), dimension: over() }, a.name, a.mode ?? "Survival"));
    },
    simDo(a) { const s = sims.get(a.name), f = s[a.method]; const r = f.apply(s, a.args ?? []); return { r: r === undefined ? null : String(r) }; },
    cam(a) {
        for (const p of who(a.name)) {
            if (a.off) p.camera.clear();
            else p.camera.setCamera("minecraft:free", { location: a.from, facingLocation: a.to, ...(a.ease ? { easeOptions: { easeTime: a.ease, easeType: a.type ?? "InOutSine" } } : {}) });
        }
    },
    build() { build(); },
    lights(a) { lights(!!a.on); },
    /** {"op":"shot","name":"peek"|"bite"|"shuffle"|"lick","cam":"room"} — plays one scene; everybody real sees it through the camera. */
    shot(a) {
        cancel();
        lights(true);
        const real = audience();
        for (const p of real) {
            p.setGameMode("Spectator");
            p.teleport({ x: SET.x + 0.5, y: SET.y + 6, z: SET.z - 9 }, { rotation: { x: 30, y: 0 } });
            p.onScreenDisplay.setHudVisibility(HudVisibility.Hide);
            p.camera.setCamera("minecraft:free", ((c) => ({ location: c.from, facingLocation: c.to }))(camera(a.cam ?? a.name)));
            over().runCommand(`camera "${p.name}" fov_set ${a.fov ?? FOV}`);
        }
        const c = chests.get(keyAt(MAIN));
        if (c) forget(c);
        SHOTS[a.name](chest(a.items ?? TIDY), a);
        return { real: real.map((p) => p.name) };
    },
    cut(a) { for (const p of audience()) { p.camera.clear(); over().runCommand(`camera "${p.name}" fov_clear`); p.onScreenDisplay.setHudVisibility(HudVisibility.Reset); p.setGameMode(a.mode ?? "Survival"); } },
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
