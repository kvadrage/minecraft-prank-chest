// Drafts of 0.6: the biting chest and the shuffle chest, for a look in the real game. Not the add-on's code yet.
import { world, system, EntityDamageCause, GameMode } from "@minecraft/server";
import { Appetite, RULES, Shy, angleTo, room } from "./habits.js";
import { actOf, hide, show, tick as faceTick } from "./face.js";
import { rearrange } from "./pictures.js";

const CHEST = "minecraft:chest";
const PREFIX = "prankchest:trick|";
const HOT = /lava|fire|magma|cactus|berry_bush|wither_rose|powder_snow|dripstone|cobweb|portal|water/;
const THIN = /carpet|short_grass|tall_grass|fern|torch|rail$|pressure_plate|button|snow_layer|poppy|dandelion|tulip|sapling/; // no obstacle for a push
export const chests = new Map(); // key → { key, dim, x, y, z, kind, … }

const keyOf = (dim, l) => `${dim}|${l.x}|${l.y}|${l.z}`;
const middle = (c) => ({ x: c.x + 0.5, y: c.y + 0.5, z: c.z + 0.5 });
const people = () => world.getAllPlayers().filter((p) => p.getGameMode() !== GameMode.Spectator);

function blockOf(c) {
    try {
        const b = world.getDimension(c.dim).getBlock(c);
        return b;
    } catch { return undefined; } // the chunk isn't loaded
}

export function teach(block, kind) {
    const c = { key: keyOf(block.dimension.id, block), dim: block.dimension.id, x: block.x, y: block.y, z: block.z, kind };
    chests.set(c.key, newMood(c));
    world.setDynamicProperty(PREFIX + c.key, kind);
    return c;
}
export function forget(c) {
    hide(c.key);
    chests.delete(c.key);
    world.setDynamicProperty(PREFIX + c.key, undefined);
}
const newMood = (c) => Object.assign(c, { shy: new Shy(system.currentTick), appetite: new Appetite(), busy: 0, unseen: 0, left: undefined });

function load() {
    for (const id of world.getDynamicPropertyIds()) {
        if (!id.startsWith(PREFIX)) continue;
        const [dim, x, y, z] = id.slice(PREFIX.length).split("|");
        const c = { key: id.slice(PREFIX.length), dim, x: +x, y: +y, z: +z, kind: String(world.getDynamicProperty(id)) };
        chests.set(c.key, newMood(c));
    }
    console.warn(`[PrankChest] v0.6.0 loaded (drafts, ${chests.size} chests)`);
}

const sound = (c, id, volume, pitch) => world.getDimension(c.dim).playSound(id, middle(c), { volume, pitch });
const later = (ticks, f) => system.runTimeout(() => { try { f(); } catch (e) { console.warn(`[PrankChest] ${e} ${e?.stack}`); } }, ticks);

// ── the biting chest ──────────────────────────────────────────────────────────
function spot(dimension) {
    return (x, y, z) => {
        const b = dimension.getBlock({ x, y, z });
        if (!b || b.isLiquid || HOT.test(b.typeId)) return "no";
        return b.isAir || THIN.test(b.typeId) ? "free" : "floor";
    };
}
export function bite(c, player) {
    const block = blockOf(c);
    if (block?.typeId !== CHEST) return forget(c);
    c.busy = system.currentTick + RULES.show;
    c.appetite.bit(player.id, system.currentTick);
    c.shy.out = false;
    show(c.key, block, "bite", RULES.show);
    sound(c, "random.chestopen", 0.7, 1.7);
    later(RULES.snap, () => {
        sound(c, "mob.fox.bite", 1, 0.7);
        sound(c, "random.chestclosed", 0.8, 1.5);
        if (!player.isValid) return;
        const at = player.location, m = middle(c), dx = at.x - m.x, dz = at.z - m.z, away = Math.hypot(dx, dz);
        if (away > RULES.reach || Math.abs(at.y - c.y) > 1.6) return;
        player.onScreenDisplay.setActionBar({ translate: "prankchest.bite.chomp" });
        const health = player.getComponent("minecraft:health")?.currentValue ?? 0;
        if (health > RULES.safeHealth) player.applyDamage(RULES.damage, { cause: EntityDamageCause.contact });
        const dir = away > 0.1 ? { x: dx / away, z: dz / away } : { x: 0, z: 1 };
        const free = room(at, dir, spot(player.dimension));
        if (free) player.applyKnockback({ x: dir.x * 0.45 * free, z: dir.z * 0.45 * free }, 0.3);
        const chest = player.getHeadLocation();
        player.dimension.spawnParticle("minecraft:critical_hit_emitter", { x: chest.x - dir.x * 0.4, y: chest.y - 0.6, z: chest.z - dir.z * 0.4 });
    });
    later(RULES.snap + 5, () => sound(c, "random.eat", 0.6, 0.7));
    later(RULES.snap + 9, () => sound(c, "random.eat", 0.5, 0.8));
}

world.beforeEvents.playerInteractWithBlock.subscribe((ev) => {
    if (ev.block.typeId !== CHEST) return;
    const c = chests.get(keyOf(ev.block.dimension.id, ev.block)), player = ev.player;
    if (!c) return;
    const now = system.currentTick;
    if (c.kind === "bite" && !player.isSneaking) {
        if (now < c.busy) { ev.cancel = true; return; }
        if (c.appetite.wants(player.id, now) && blockOf({ ...c, y: c.y + 1 })?.isAir) {
            ev.cancel = true;
            c.busy = now + RULES.show;
            system.run(() => bite(c, player));
            return;
        }
    }
    system.run(() => hide(c.key)); // it opens like any chest
});

// ── the shuffle chest ─────────────────────────────────────────────────────────
const containerOf = (block) => block.getComponent("minecraft:inventory")?.container;
function kindsIn(box) {
    return Array.from({ length: box.size }, (_, i) => box.getItem(i)?.typeId);
}
const looksOf = (box) => Array.from({ length: box.size }, (_, i) => { const it = box.getItem(i); return it ? `${it.typeId}*${it.amount}` : ""; }).join();

export function shuffle(c) {
    const block = blockOf(c);
    if (block?.typeId !== CHEST) return forget(c);
    c.busy = system.currentTick + 28;
    show(c.key, block, "chew", 26);
    for (const [t, p] of [[1, 1.7], [5, 1.4], [9, 1.8], [13, 1.5], [17, 1.9], [20, 1.6]]) {
        later(t, () => {
            sound(c, t % 2 ? "random.chestclosed" : "random.chestopen", 0.45, p);
            world.getDimension(c.dim).spawnParticle("minecraft:basic_smoke_particle", { x: c.x + 0.2 + Math.random() * 0.6, y: c.y + 0.95, z: c.z + 0.2 + Math.random() * 0.6 });
        });
    }
    later(22, () => {
        const box = containerOf(block);
        if (!box) return;
        for (const [a, b] of rearrange(kindsIn(box))) box.swapItems(a, b, box);
        c.left = looksOf(box);
        sound(c, "random.burp", 0.4, 1.3);
    });
}

// ── every second tick: who looks where ────────────────────────────────────────
function look() {
    const all = people(), now = system.currentTick;
    for (const c of chests.values()) {
        const m = middle(c), around = all.filter((p) => p.dimension.id === c.dim && Math.hypot(p.location.x - m.x, p.location.y - m.y, p.location.z - m.z) < 16);
        if (!around.length) { if (actOf(c.key) === "peek") hide(c.key); continue; }
        if (now < c.busy) continue;
        const block = blockOf(c);
        if (!block) continue;
        if (block.typeId !== CHEST) { forget(c); continue; }
        const angles = around.map((p) => angleTo(p.getHeadLocation(), p.getViewDirection(), m));
        const near = around.some((p) => Math.hypot(p.location.x - m.x, p.location.z - m.z) < RULES.near);
        if (c.kind === "bite") {
            const what = blockOf({ ...c, y: c.y + 1 })?.isAir ? c.shy.step(now, angles, near) : c.shy.out ? "shut" : undefined;
            if (what === "peek") {
                show(c.key, block, "peek");
                sound(c, "random.chestopen", 0.25, 1.5);
            } else if (what === "shut") {
                show(c.key, block, "shut", 6);
                sound(c, "random.chestclosed", 0.4, 1.8);
            }
        } else if (c.kind === "shuffle") {
            c.unseen = angles.some((a) => a < RULES.unseen) ? 0 : c.unseen + 2;
            if (c.unseen < 30) continue;
            const box = containerOf(block);
            if (box && box.emptySlotsCount < box.size && looksOf(box) !== c.left) shuffle(c);
        }
    }
}

world.afterEvents.worldLoad.subscribe(() => {
    load();
    system.runInterval(faceTick, 1);
    system.runInterval(() => { try { look(); } catch (e) { console.warn(`[PrankChest] ${e} ${e?.stack}`); } }, 2);
});
world.afterEvents.playerBreakBlock.subscribe((ev) => {
    const c = chests.get(keyOf(ev.dimension.id, ev.block));
    if (c) forget(c);
});
