// A stand-in for @minecraft/server: as much of a world as main.js needs for its chests (single and double ones, items,
// players' hands and cursors, events, timers, saved properties). It writes down everything the scripts do to that world.
// A model, not the game: what it knows about the engine is what the end-to-end tests have shown. For comparing two versions of
// the scripts (life.mjs, same_as_released.test.mjs), for random worlds (kinds_life.mjs) and for short scenes (scenes.test.mjs).
export const log = [];
/** One line of the log. */
export const rec = (...a) => log.push(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "));

class Signal {
    constructor(name) { this.name = name; this.subs = []; }
    subscribe(fn, opts) { this.subs.push({ fn, opts }); return fn; }
    fire(ev) { for (const s of [...this.subs]) s.fn(ev); }
    clear() { this.subs.length = 0; }
}
const signals = (names) => Object.fromEntries(names.map((n) => [n, new Signal(n)]));

const TOOLS = /_(sword|pickaxe|axe|shovel|hoe|spear|helmet|chestplate|leggings|boots)$/;
export class ItemStack {
    constructor(typeId, amount = 1) {
        if (typeof typeId !== "string" || !/^[a-z_]+:[a-z0-9_]+$/.test(typeId)) throw new Error(`bad item ${typeId}`);
        this.typeId = typeId; this.amount = amount; this.nameTag = undefined; this.lore = []; this.damage = 0; this.keepOnDeath = false;
    }
    get maxAmount() { return TOOLS.test(this.typeId) || this.typeId === "prankchest:book" ? 1 : 64; }
    get localizationKey() { return `item.${this.typeId}`; }
    getLore() { return [...this.lore]; }
    setLore(l) { this.lore = [...(l ?? [])]; }
    clone() { return Object.assign(new ItemStack(this.typeId, this.amount), { nameTag: this.nameTag, lore: [...this.lore], damage: this.damage, keepOnDeath: this.keepOnDeath }); }
    isStackableWith(o) { return this.maxAmount > 1 && o.typeId === this.typeId && o.nameTag === this.nameTag && o.lore.join() === this.lore.join(); }
    getComponent(id) {
        if (id === "minecraft:durability" && TOOLS.test(this.typeId)) {
            const it = this;
            return { maxDurability: 100, get damage() { return it.damage; }, set damage(v) { it.damage = v; } };
        }
        return undefined;
    }
}
export const show = (it) => (it ? `${it.typeId}*${it.amount}${it.nameTag ? `"${it.nameTag}"` : ""}${it.damage ? `~${it.damage}` : ""}` : "-");

/** 27 slots of one block; a double chest is two of them, the block placed first in front. */
class Half { constructor() { this.slots = Array(27).fill(undefined); } }
class Container {
    constructor(halves, name) { this.halves = halves; this.name = name; }
    get size() { return 27 * this.halves.length; }
    get emptySlotsCount() { let n = 0; for (let i = 0; i < this.size; i++) if (!this.raw(i)) n++; return n; }
    firstItem() { for (let i = 0; i < this.size; i++) if (this.raw(i)) return i; return undefined; }
    raw(i) { return this.halves[Math.floor(i / 27)].slots[i % 27]; }
    getItem(i) { return this.raw(i)?.clone(); }
    setItem(i, it) {
        if (this.name && it?.typeId !== "minecraft:barrier" && this.raw(i)?.typeId !== "minecraft:barrier") rec("setItem", this.name, i, show(it));
        this.halves[Math.floor(i / 27)].slots[i % 27] = it?.clone();
    }
    /** From the first slot on: an empty one takes it all, a stack of the same what it has room for (seen on 1.21.100.7 and 1.26.71.1). @returns what there was no room for */
    addItem(it) {
        const left = it.clone();
        for (let i = 0; i < this.size; i++) {
            const there = this.getItem(i);
            if (!there) { this.setItem(i, left); return undefined; }
            const n = there.isStackableWith(left) ? Math.min(left.amount, there.maxAmount - there.amount) : 0;
            if (!n) continue;
            there.amount += n;
            this.setItem(i, there);
            if (n === left.amount) return undefined;
            left.amount -= n;
        }
        return left;
    }
    swapItems(i, j, other) {
        const a = this.halves[Math.floor(i / 27)].slots, b = other.halves[Math.floor(j / 27)].slots;
        [a[i % 27], b[j % 27]] = [b[j % 27], a[i % 27]];
        this.halves[Math.floor(i / 27)].swapped = true; // for kinds_life.mjs: nothing but a chest that shuffles does this
        if (this.name) rec("swapItems", this.name, i, other.name, j);
    }
}

let nextOrder = 1;
export const blocks = new Map(); // "dim|x|y|z" → { type, facing, order, half, mate, states }; anything else is air
const bk = (d, x, y, z) => `${d}|${x}|${y}|${z}`;
/** Chunks that aren't there: "dim|cx|cz". */
export const unloaded = new Set();
/** The same, and not kept in memory either; and since when the scripts see those that have come back. */
const onDisk = new Set(), backSince = new Map();
/** "dim|x|y|z" → its chunk */
export const chunkOf = (key) => { const [d, x, , z] = key.split("|"); return `${d}|${x >> 4}|${z >> 4}`; };
/** Everybody is far away. (A chunk that goes while others close to it stay comes back from memory: for that `unloaded` is enough.) */
export function goAway(chunks) { for (const c of chunks) { unloaded.add(c); onDisk.add(c); } }
/** Somebody comes back: the scripts see these chunks from the next tick on. */
export function comeBack(chunks) { for (const c of chunks) { unloaded.delete(c); if (onDisk.delete(c)) backSince.set(c, system.currentTick + 1); } }
/**
 * The game puts a double chest together when the chunk of its first half has come from the disk, and with any entity in that chunk the
 * scripts mostly see it a tick before. Here always. Until then each half reads as a single one (seen tick by tick on 1.21.100.7,
 * 1.26.13.1, 1.26.66.1 and 1.26.71.1).
 */
const stillApart = (first) => (onDisk.size > 0 || backSince.size > 0) && (onDisk.has(chunkOf(first)) || backSince.get(chunkOf(first)) >= system.currentTick);

export class Block {
    constructor(dimension, x, y, z) { this.dimension = dimension; this.location = { x, y, z }; }
    get key() { return bk(this.dimension.id, this.location.x, this.location.y, this.location.z); }
    get data() { return blocks.get(this.key); }
    get typeId() { return this.data?.type ?? "minecraft:air"; }
    get isAir() { return !this.data; }
    get permutation() { const d = this.data; return { type: { id: this.typeId }, getState: (s) => (s === "minecraft:cardinal_direction" ? d?.facing : d?.states?.[s]) }; }
    getComponent(id) {
        const d = this.data;
        if (id !== "minecraft:inventory" || d?.type !== "minecraft:chest") return undefined;
        const mate = d.mate ? blocks.get(d.mate) : undefined;
        if (!mate) return { container: new Container([d.half], this.key) };
        const [a, b, first] = d.order < mate.order ? [d, mate, this.key] : [mate, d, d.mate];
        return { container: stillApart(first) ? new Container([d.half], this.key) : new Container([a.half, b.half], first) };
    }
}
export function putChest(dimId, x, y, z, facing = "north") {
    const k = bk(dimId, x, y, z);
    removeBlock(dimId, x, y, z);
    const d = { type: "minecraft:chest", facing, order: nextOrder++, half: new Half(), mate: undefined };
    blocks.set(k, d);
    for (const [dx, dz] of facing === "north" || facing === "south" ? [[1, 0], [-1, 0]] : [[0, 1], [0, -1]]) {
        const nk = bk(dimId, x + dx, y, z + dz), n = blocks.get(nk);
        if (n?.type === "minecraft:chest" && n.facing === facing && !n.mate) { d.mate = nk; n.mate = k; break; }
    }
    return d;
}
/** @returns the items that were in this block's half */
export function removeBlock(dimId, x, y, z) {
    const k = bk(dimId, x, y, z), d = blocks.get(k);
    if (!d) return [];
    if (d.mate) { const m = blocks.get(d.mate); if (m) m.mate = undefined; }
    blocks.delete(k);
    return d.half ? d.half.slots.filter(Boolean) : [];
}
export function setBlock(dimId, x, y, z, type, states) { removeBlock(dimId, x, y, z); if (type !== "minecraft:air") blocks.set(bk(dimId, x, y, z), { type, states }); }
/**
 * Push chests: each keeps its own things and stands alone afterwards, also both halves of a double chest pushed together, also
 * beside another chest, also after a restart (measured on 1.21.100.7, 1.26.13.1, 1.26.66.1 and 1.26.71.1).
 */
export function moveChests(dimId, cells, v) {
    const ds = cells.map(([x, y, z]) => [[x, y, z], blocks.get(bk(dimId, x, y, z))]).filter(([, d]) => d);
    for (const [[x, y, z], d] of ds) { if (d.mate) { const m = blocks.get(d.mate); if (m) m.mate = undefined; d.mate = undefined; } blocks.delete(bk(dimId, x, y, z)); }
    for (const [[x, y, z], d] of ds) blocks.set(bk(dimId, x + v[0], y + v[1], z + v[2]), d);
}

export const entities = new Set();
class ItemEntity {
    constructor(dim, stack, loc) { this.typeId = "minecraft:item"; this.dimension = dim; this.stack = stack; this.location = loc; this.alive = true; }
    getComponent(id) { return id === "minecraft:item" && this.alive ? { itemStack: this.stack.clone() } : undefined; }
    remove() { if (!this.alive) throw new Error("already removed"); this.alive = false; entities.delete(this); rec("entity.remove", show(this.stack), this.location); }
}
/** Anything but an item: here only the picture over a chest. */
class Entity {
    constructor(dim, id, loc) { this.typeId = id; this.dimension = dim; this.location = loc; this.isValid = true; this.properties = {}; }
    setProperty(k, v) { this.properties[k] = v; }
    getComponent() { return undefined; }
    remove() { if (!this.isValid) throw new Error("already removed"); this.isValid = false; entities.delete(this); }
}
class Dimension {
    constructor(id) { this.id = id; }
    spawnEntity(id, loc) {
        const e = new Entity(this, id, { ...loc });
        entities.add(e);
        world.afterEvents.entitySpawn.fire({ entity: e });
        return e;
    }
    /** Which block comes first; nothing else is asked here. Like the game: maxDistance is the number of blocks the ray may enter, no distance. */
    getBlockFromRay(from, dir, { maxDistance }) {
        let at = { x: Math.floor(from.x), y: Math.floor(from.y), z: Math.floor(from.z) };
        for (let d = 0, entered = 0; d < 64; d += 0.01) {
            const to = { x: Math.floor(from.x + dir.x * d), y: Math.floor(from.y + dir.y * d), z: Math.floor(from.z + dir.z * d) };
            entered += Math.abs(to.x - at.x) + Math.abs(to.y - at.y) + Math.abs(to.z - at.z);
            if (entered > maxDistance) return undefined;
            at = to;
            const block = this.getBlock(at);
            if (block && !block.isAir) return { block, face: "Up", faceLocation: { x: 0.5, y: 1, z: 0.5 } };
        }
        return undefined;
    }
    getBlock({ x, y, z }) {
        if (unloaded.has(`${this.id}|${x >> 4}|${z >> 4}`)) return undefined;
        return new Block(this, x, y, z);
    }
    getEntities(q) {
        return [...entities].filter((e) => e.dimension === this && (!q.type || e.typeId === q.type) &&
            Math.hypot(e.location.x - q.location.x, e.location.y - q.location.y, e.location.z - q.location.z) <= q.maxDistance);
    }
    spawnItem(stack, loc) {
        rec("spawnItem", show(stack), loc);
        const e = new ItemEntity(this, stack.clone(), { ...loc });
        entities.add(e);
        world.afterEvents.entitySpawn.fire({ entity: e });
        return e;
    }
    playSound(id, loc, o) { rec("playSound", id, loc, o); }
    spawnParticle(id, loc) { rec("spawnParticle", id, loc); }
}
const dims = new Map(["minecraft:overworld", "minecraft:nether"].map((d) => [d, new Dimension(d)]));

export const GameMode = { Survival: "Survival", Creative: "Creative", Adventure: "Adventure", Spectator: "Spectator" };
export const PlayerPermissionLevel = { Visitor: 0, Member: 1, Operator: 2, Custom: 3 };
export const CommandPermissionLevel = { Any: 0, GameDirectors: 1, Admin: 2, Host: 3, Owner: 4 };
export const ScriptEventSource = { Block: "Block", Entity: "Entity", NPCDialogue: "NPCDialogue", Server: "Server" };
export const CustomCommandParamType = { PlayerSelector: "PlayerSelector", Float: "Float", Enum: "Enum", Integer: "Integer" };
export const CustomCommandStatus = { Success: 0, Failure: 1 };
export const EntityDamageCause = { magic: "magic" };
export const PlatformType = { Console: "Console", Desktop: "Desktop", Mobile: "Mobile" };
export const CustomCommandSource = { Block: "Block", Entity: "Entity", NPCDialogue: "NPCDialogue", Server: "Server" };

export class Player {
    constructor(id, dimId, loc) {
        this.id = id; this.name = id; this.typeId = "minecraft:player"; this.dimension = dims.get(dimId); this.location = loc; this.isValid = true;
        this.selectedSlotIndex = 0; this.mode = GameMode.Survival; this.playerPermissionLevel = 1; this.commandPermissionLevel = 0;
        this.half = [new Half(), new Half()]; this.cursor = undefined;
        this.view = { x: 0, y: 0, z: 1 }; this.isSneaking = false; this.isOnGround = true; this.clientSystemInfo = { platformType: PlatformType.Desktop };
        this.health = 20; this.props = new Map();
    }
    /** Whoever has left the game can't be asked or told anything: the game throws. (Except here: the fields; the scripts read them first.) */
    get here() { if (!this.isValid) throw new Error("InvalidEntityError"); return this; }
    getGameMode() { return this.here.mode; }
    getHeadLocation() { return { ...this.here.location, y: this.location.y + 1.62 }; }
    getViewDirection() { return this.here.view; }
    getEffect() { return void this.here; }
    getDynamicProperty(k) { return this.props.get(k); }
    setDynamicProperty(k, v) { if (v === undefined) this.props.delete(k); else this.props.set(k, v); }
    applyDamage(n) { rec("hurt", this.here.id, n); this.health -= n; return true; }
    applyKnockback(v) { rec("push", this.here.id, v); }
    get inv() { return new Container(this.half, undefined); }
    getComponent(id) {
        void this.here;
        if (id === "minecraft:inventory") return { container: this.inv };
        if (id === "minecraft:cursor_inventory") return { item: this.cursor?.clone() };
        if (id === "minecraft:health") {
            const p = this;
            return { get currentValue() { return p.health; }, setCurrentValue(v) { p.health = v; return true; } };
        }
        return undefined;
    }
    sendMessage(m) { rec("chat", this.here.id, m); }
    get onScreenDisplay() { return this.here && { setActionBar: (m) => rec("actionBar", this.here.id, m), setTitle: (m, how) => rec("title", this.here.id, m, how) }; }
    /** The only commands the scripts run for a player. */
    runCommand(line) {
        if (line === "title @s reset") rec("titleTimes", this.here.id);
        else if (/^camerashake add @s [\d.]+ [\d.]+ (rotational|positional)$/.test(line)) rec("shake", this.here.id, line);
        else throw new Error(`unknown command: ${line}`);
        return { successCount: 1 };
    }
    playSound(id, how) { rec("ownSound", this.here.id, id, how); }
}
export const players = [];

export const props = new Map();
export const world = {
    getDynamicProperty: (k) => props.get(k),
    setDynamicProperty: (k, v) => { rec("prop", k, v === undefined ? "undefined" : String(v)); if (v === undefined) props.delete(k); else props.set(k, v); },
    getDynamicPropertyIds: () => [...props.keys()],
    getDimension: (id) => { const d = dims.get(id); if (!d) throw new Error(`no dimension ${id}`); return d; },
    getAllPlayers: () => players.filter((p) => p.isValid),
    getPlayers: () => players.filter((p) => p.isValid),
    gameRules: { doTileDrops: true },
    beforeEvents: signals(["playerInteractWithBlock", "playerBreakBlock", "explosion"]),
    afterEvents: signals(["playerPlaceBlock", "entitySpawn", "playerBreakBlock", "blockExplode", "pistonActivate", "playerSpawn", "itemUse", "worldLoad", "blockContainerClosed"]), // the last one only in newer games
};
let timers = [];
export const system = {
    currentTick: 1000,
    runTimeout: (fn, t = 1) => { timers.push({ at: system.currentTick + Math.max(1, t), fn }); return timers.length; },
    run: (fn) => system.runTimeout(fn, 1),
    runInterval: (fn, t = 1) => { intervals.push({ fn, t }); return intervals.length; },
    sendScriptEvent: (id, message) => { rec("scriptEvent", id, message); system.runTimeout(() => system.afterEvents.scriptEventReceive.fire({ id, message, sourceType: "Server" }), 1); },
    afterEvents: signals(["scriptEventReceive"]),
    beforeEvents: signals(["startup"]),
};
const intervals = [];
export function step() {
    system.currentTick++;
    for (const [c, t] of backSince) if (t < system.currentTick) backSince.delete(c);
    const due = timers.filter((t) => t.at <= system.currentTick);
    timers = timers.filter((t) => t.at > system.currentTick);
    for (const t of due) t.fn();
    for (const i of intervals) if (system.currentTick % i.t === 0) i.fn();
}
/** The world closes: scripts are gone, and entities that aren't saved; blocks, items and properties stay. */
export function closeWorld() {
    for (const e of entities) if (!e.stack) entities.delete(e);
    timers = []; intervals.length = 0;
    for (const s of [...Object.values(world.beforeEvents), ...Object.values(world.afterEvents), ...Object.values(system.afterEvents), ...Object.values(system.beforeEvents)]) s.clear();
}
const known = /^(minecraft|prankchest):/;
// two things are missing, as copper gear is in the oldest game; and the woods and stones that came after 1.26.13
const missing = /copper_(sword|pickaxe)|poplar|cinnabar|sulfur|polished_calcite|calcite_pillar|soulshale/;
export const ItemTypes = { get: (id) => (known.test(id) && !missing.test(id) ? { id } : undefined), getAll: () => [] };
export const BlockTypes = { get: (id) => (/(_ore|_block|_log|stone|dirt|chest|planks|grass|glass|sand)$/.test(id) ? { id } : undefined) };
export const dimOf = (id) => dims.get(id);
