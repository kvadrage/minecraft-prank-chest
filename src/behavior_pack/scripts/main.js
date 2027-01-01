// Prank Chest — main.js  v0.6.4
//
// Three chests (kinds.js), each a REAL vanilla `minecraft:chest` with a bad habit of its own: the P-Chest makes what is put
// in it worse, the P-Chomper bites, the P-Shuffler rearranges. This file has what they share (placing, breaking,
// explosions, pistons, the poll) and the P-Chest; what the other two do is in bite.js and shuffle.js, their records in
// tricks.js, their picture in face.js.
//
//  * Placement: the custom items (`prankchest:prank_chest` …) have `minecraft:block_placer`
//    → `minecraft:chest`, so the ENGINE places the chest (facing, double-chest pairing,
//    sound, item consumption, "right-click a chest opens it" all stay vanilla).
//    The script remembers "this player is using the prank item on this spot" in the
//    before-event and marks the chest that appears there in the same tick.
//  * Downgrade: every loaded prank chest is reconciled once per POLL ticks against its
//    recorded slot state (see prank_logic.js). Downgradable items get a deadline; when it
//    passes the stack becomes the next-lower tier (downgrades.js) — once per placement.
//  * Breaking / explosions: vanilla (contents, tool durability, creative all unchanged).
//    The single `minecraft:chest` item vanilla drops is swapped for the item of that kind.
//  * Persistence: one world dynamic property per chest.
//  * Two versions of the add-on in one world: only one copy works (versions.js).
//
// Script API: @minecraft/server 2.1.0 (stable). Bedrock 1.21.100+.

import { world, system, ItemStack, ItemTypes, GameMode, BlockTypes, PlayerPermissionLevel, CommandPermissionLevel, ScriptEventSource } from "@minecraft/server";
import { SETTLED, emptyState, cloneState, baseline, serialize, deserialize, reconcile, sameState, settle, pendingCount, kindKey, compact, cursorDeltas } from "./prank_logic.js";
import { buildTable, schemeSignature, targetsFor } from "./downgrades.js";
import { defaults as settingDefaults, parseStored, serializeSettings, delayFromAmount, COMMAND_UNITS, durationRaw, durationText, validValue, optionById } from "./settings.js";
import { tr, lines } from "./guide_content.js";
import { createBook } from "./book.js";
import { registerCommands } from "./commands.js";
import { KINDS, kindOfItem } from "./kinds.js";
import { makeKey, parseKey, phaseOf } from "./keys.js";
import { BESIDE, CHEST, besideSingle, blockKey, getBlockAt, getContainer, getDim, lateralNeighbourUnloaded, lateralNeighbours, otherHalf } from "./blocks.js";
import { createTricks, POLL_TICKS } from "./tricks.js";
import { whyQuiet } from "./quiet.js";
import { createEyes } from "./eyes.js";
import { RULES } from "./habits.js";
import { createFaces } from "./face.js";
import { createBite } from "./bite.js";
import { createShuffle } from "./shuffle.js";
import { createGuard, compareVersions, isProbe, EVENT_HELLO } from "./versions.js";

export const VERSION = "0.6.4";

// ── Configuration ──────────────────────────────────────────────────────────────
const CONFIG = {
    pollIntervalTicks: 20,          // every prank chest is checked once per this many ticks …
    viewerRange: 12,                // … and every tick while a player who opened it stays this close
    viewerMaxTicks: 12000,          //     (at most 10 min after opening it),
    nearRange: 6,                   //     or while any player is this close (a chest can't be used from further)
    awakeRange: 24,                 // chests that bite and shuffle do nothing at all while everybody is further away
    downgradeSound: "random.break", // the "item broke" sound (a pickaxe breaking); only when settings.sound is on
    downgradeSoundVolume: 0.8,      //   (off by default: anyone nearby would hear which chest it is)
    downgradeSoundPitch: 1.0,       //   once per chest and downgrade pass
    showParticlesOnDowngrade: false,
    downgradeParticle: "minecraft:redstone_ore_dust_particle",
};

const PRANK_ITEM = KINDS.worse.item;
const BOOK_ITEM = "prankchest:book";
const MOVING_BLOCK = "minecraft:moving_block";
const ITEM_ENTITY = "minecraft:item";
const LOG = "[PrankChest]";

// Dynamic-property ids (the engine already scopes them to this behavior pack).
const PROP_CHEST_PREFIX = "prankchest:chest|"; // + key → serialized slot state
const PROP_SETTINGS = "prankchest:settings";   // JSON, see settings.js
const PROP_LEGACY_REGISTRY = "prankchest:registry"; // v0.2.0 single-JSON registry
const PROP_BOOK_GIVEN = "prankchest:book_given";    // true once the P-Book was given out automatically
const PROP_BOOK_WAITS = "prankchest:book_waits";    // on a player: "the P-Book comes as soon as there is room", and it hasn't come yet
const PROP_VERSION = "prankchest:version"; // the version whose "is running" line an operator has read (from 0.5.2 on)
const OLD_WAS_HERE = "0";                  // its value after a load with a version before 0.5.2: they don't write it

// ── Downgrade table (scheme in downgrades.js) ──────────────────────────────────
/** @type {Map<string, string[]>} explicit part: typeId → possible downgraded typeIds */
let DOWNGRADES = new Map();
/** @type {Map<string, string[] | undefined>} targetsFor() results ([] = vanishes, undefined = never touched) */
const targetsCache = new Map();
/** @type {string[]} item ids of the scheme that don't exist in this game version */
let SKIPPED = [];
/** Signature of the downgradable set, stored with each chest (see prank_logic.js `d`). */
let SCHEME = "";

function itemExists(typeId) {
    try {
        // An item behind an experiment that is off (copper gear in 1.21.100) can be constructed
        // but not stored — it vanishes from the chest. ItemTypes only knows usable items.
        if (!ItemTypes.get(typeId)) return false;
        new ItemStack(typeId, 1);
        return true;
    } catch {
        return false;
    }
}

function isBlock(typeId) {
    try {
        return !!BlockTypes.get(typeId);
    } catch {
        return false;
    }
}

/** What an item becomes (see targetsFor in downgrades.js), cached per typeId. */
function targets(typeId) {
    if (!targetsCache.has(typeId)) targetsCache.set(typeId, targetsFor(typeId, DOWNGRADES, isBlock));
    return targetsCache.get(typeId);
}

const pick = (list) => list[Math.floor(Math.random() * list.length) % list.length];

function buildDowngrades() {
    const { table, skipped } = buildTable(itemExists);
    DOWNGRADES = table;
    targetsCache.clear();
    SKIPPED = skipped;
    SCHEME = schemeSignature(table);
    debug(`Downgrade table: ${table.size} entries; not in this game version: ${skipped.join(", ") || "none"}`);
}

const isDowngradable = (typeId) => targets(typeId) !== undefined;

// ── Settings (settings.js; changed in the P-Book, by /prankchest:… or /scriptevent) ──
/** Live values: { delay (ticks), sound, worse, bite, shuffle, debug } — read every time, so a change works at once. */
const settings = settingDefaults();
/** Keys of the stored JSON this version doesn't know (a newer version wrote them): kept. */
let settingsExtra = {};

function loadSettings() {
    let raw;
    try {
        raw = world.getDynamicProperty(PROP_SETTINGS);
    } catch (e) {
        console.warn(`${LOG} Could not read settings, using defaults: ${e}`);
    }
    const { values, extra, ok } = parseStored(raw);
    if (!ok) console.warn(`${LOG} Unreadable settings, using defaults: ${String(raw).slice(0, 80)}`);
    Object.assign(settings, values);
    settingsExtra = extra;
}

/** Settings changed while they must not be written: saved as soon as they may be. */
let saveWaits = false;

function saveSettings() {
    // only the copy that works writes, and not while the stored settings carry the mark of a check
    saveWaits = guard.role() !== "working" || guard.probing();
    if (saveWaits) return;
    try {
        world.setDynamicProperty(PROP_SETTINGS, serializeSettings(settings, settingsExtra));
    } catch (e) {
        console.warn(`${LOG} Could not save settings: ${e}`);
    }
}

/** Somebody switches the sound or one kind of chest on or off. @param {"sound" | import("./kinds.js").Kind} id */
function switchTo(id, on) {
    if (settings[id] === on) return; // somebody else has done it since that page was opened
    settings[id] = on;
    saveSettings();
    if (id !== "worse") return;
    // Off: no timer goes on, also not in an older version that doesn't know the switch. On again: what lies in a P-Chest by then stays
    // as it is, in every one of them, whether its chunk is loaded or not (no `d`: its next look protects what it doesn't know yet).
    for (const st of registry.values()) {
        settle(st);
        [st.d, st.lastSig, st.dirty] = [undefined, undefined, true];
    }
    flushDirty(); // together with the switch: the world may be closed in this very moment
}

function debug(msg) {
    if (settings.debug) console.warn(`${LOG} ${msg}`);
}

// ── Another version of the add-on in this world? (versions.js) ──────────────────
// Only a copy that is "working" changes what is in chests and writes the world's data. While it is still checking (the
// first three seconds after a load) it keeps everything in memory; if it falls asleep it forgets that: the other copy
// has seen the same.
const guard = createGuard({
    version: VERSION,
    id: Math.floor(Math.random() * 0x7fffffff).toString(36),
    after: (ticks, fn) => system.runTimeout(fn, ticks),
    send: (event, message) => system.sendScriptEvent(event, message),
    read: () => world.getDynamicProperty(PROP_SETTINGS),
    write: (raw) => world.setDynamicProperty(PROP_SETTINGS, raw),
    onRole: (role) => (role === "asleep" ? fallAsleep() : startWorking()),
    onProbeOver: () => {
        if (saveWaits) saveSettings();
    },
});

/** Chests that went away while this copy was checking. */
const goneKeys = new Set();

/** No other copy is in charge here. Write down what happened while this one was checking. */
function startWorking() {
    migrateLegacyRegistry();
    for (const key of goneKeys) if (!registry.has(key)) forgetSaved(key);
    goneKeys.clear();
    flushDirty();
    tricks.flush();
    if (saveWaits) saveSettings();
}

/**
 * Another copy works in this world: forget everything and do nothing until the next load. Its events, timers and saved
 * chests are its own from here on; what this copy still does is to answer a hello and to explain itself to operators.
 */
function fallAsleep() {
    ready = false;
    saveWaits = false;
    registry.clear();
    tricks.clear();
    awake.clear();
    faces.stopAll();
    pendingDrops.length = 0;
    for (const m of [goneKeys, prankUse, lastPrankHeld, viewers, pendingBooks]) m.clear();
    const why = guard.why();
    if (why?.kind === "newer") {
        console.log(`${LOG} ${newerVersionText(why.version)}`);
        return;
    }
    console.warn(`${LOG} ${oldVersionText()}`); // the players: welcome(), once they are really in the world
    try {
        // the window promises a line in the chat as soon as this version runs, also in a world where it has run before
        world.setDynamicProperty(PROP_VERSION, OLD_WAS_HERE);
    } catch (e) {
        debug(`Could not note the older version: ${e}`);
    }
}

/** For the server console, in English: the newer one doesn't have to be running, a still older one may keep it asleep too. */
function newerVersionText(version) {
    return `v${VERSION} does nothing: a newer version (v${version}) is active in this world too. Remove v${VERSION} from the world's packs.`;
}

/** For the server console: English, with the files to edit. */
function oldVersionText() {
    return `An older version of Prank Chest is active in this world too, so v${VERSION} does nothing: together they would ruin what is in P-chests. ` +
        "Remove every older one from the world's packs (on a server: in worlds/<world>/world_behavior_packs.json and world_resource_packs.json) and load the world again.";
}

/** The window is for one person per load, the first operator there (in a local world its host): it gives the chests away. */
let told = false;
async function tellOldVersion(player) {
    if (told || guard.why()?.kind !== "old" || !isAdmin(player)) return;
    told = true;
    const seen = await book.openTwoVersions(player);
    if (seen) return;
    try {
        player.sendMessage(tr("prankchest.two.chat", VERSION)); // busy for a minute: at least a line in the chat
    } catch {
        told = false; // left before seeing it: the next one, then
    }
}

/** The first operator in a world reads once which version runs there: after an update this is how they know that it worked. */
function confirmVersion(player) {
    const last = world.getDynamicProperty(PROP_VERSION);
    if (!isAdmin(player) || last === VERSION) return;
    player.sendMessage(tr("prankchest.version.works", VERSION));
    if (typeof last !== "string" || compareVersions(last, "0.6.0") < 0) player.sendMessage(tr("prankchest.news.v06"));
    world.setDynamicProperty(PROP_VERSION, VERSION);
}

// ── Registry ───────────────────────────────────────────────────────────────────
/**
 * @typedef {import("./prank_logic.js").SlotState & {
 *   key: string, dimId: string, x: number, y: number, z: number,
 *   phase: number, dirty: boolean, half?: 0 | 1,
 *   partnerKey?: string | null, cursorPrev?: Map<string, Map<string, number>>,
 *   noRoomUntil?: number, saveWarned?: boolean, lastSig?: string, goneSince?: number, singleSince?: number,
 *   joined?: boolean, unsure?: boolean }} ChestState
 * half: which half of a double chest this block is — Bedrock gives the chest placed
 * first slots 0–26 and the one placed second 27–53 (0 = first/single, 1 = second,
 * undefined = nobody can say: paired by the game itself or by a command, or an older
 * version says "the first", see loadRegistry).
 * joined: somebody has placed its other half since we last looked at it.
 * unsure: at its last look nobody could tell which of the chests beside it is its other half (otherHalf).
 */

/** The P-Chests. @type {Map<string, ChestState>} */
const registry = new Map();
/** The chests that bite and shuffle. */
const tricks = createTricks({
    ids: () => world.getDynamicPropertyIds(),
    read: (id) => world.getDynamicProperty(id),
    write: (id, value) => world.setDynamicProperty(id, value),
    mayWrite: () => guard.role() === "working",
    warn: (text) => console.warn(`${LOG} ${text}`),
});
let ready = false;

/**
 * @param slotState saved state; a brand-new chest starts with the current scheme so the
 *   items stored in it before the first poll are pranked normally
 * @returns {ChestState | undefined}
 */
function newChestState(key, slotState = { ...emptyState(), d: SCHEME }) {
    const p = parseKey(key);
    if (!p) return undefined;
    return { key, ...p, ...slotState, phase: phaseOf(p, CONFIG.pollIntervalTicks), dirty: true };
}

const MAX_STATE_BYTES = 32000; // dynamic-property strings are limited to 32767 UTF-8 bytes
/** A chest block that is gone is unregistered only when it is still gone this many ticks later. */
const GONE_TICKS = 3;

function utf8Length(text) {
    let n = 0;
    for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        if (c < 0x80) n += 1;
        else if (c < 0x800) n += 2;
        else if (c >= 0xd800 && c < 0xdc00) {
            n += 4;
            i++;
        } else n += 3;
    }
    return n;
}

function saveState(st) {
    if (guard.role() !== "working") {
        st.dirty = true; // startWorking() saves it, if it comes to that
        return;
    }
    try {
        let raw = serialize(st);
        if (utf8Length(raw) > MAX_STATE_BYTES) {
            compact(st); // merge each stack's pending parts into one
            raw = serialize(st);
            if (utf8Length(raw) > MAX_STATE_BYTES) {
                if (!st.saveWarned) console.warn(`${LOG} State of ${st.key} is too big to save (${raw.length} chars)`);
                st.saveWarned = true;
                st.dirty = false; // don't retry every tick; saved again on the next change
                return;
            }
        }
        const data = JSON.parse(raw);
        if (st.half !== undefined) data.h = st.half;
        if (st.half === 0 && st.sz > 27) data.c = 1; // certain, see loadRegistry
        world.setDynamicProperty(PROP_CHEST_PREFIX + st.key, JSON.stringify(data));
        st.dirty = false;
    } catch (e) {
        console.warn(`${LOG} Could not save ${st.key}: ${e}`);
    }
}

function loadRegistry() {
    registry.clear();
    let ids = [];
    try {
        ids = world.getDynamicPropertyIds();
    } catch (e) {
        console.warn(`${LOG} getDynamicPropertyIds failed: ${e}`);
    }
    for (const id of ids) {
        if (!id.startsWith(PROP_CHEST_PREFIX)) continue;
        const key = id.slice(PROP_CHEST_PREFIX.length);
        let slotState = emptyState();
        let half;
        try {
            const raw = world.getDynamicProperty(id);
            if (typeof raw === "string" && raw.length) {
                slotState = deserialize(raw);
                const extra = JSON.parse(raw);
                // 0.6.2 and before wrote "the first half" of a double chest too easily (otherHalfGone): from them we don't believe it
                if (extra.h === 1 || (extra.h === 0 && (extra.c === 1 || !(extra.z > 27)))) half = extra.h;
            }
        } catch (e) {
            console.warn(`${LOG} Corrupt state for ${key}, resetting: ${e}`);
        }
        const st = newChestState(key, slotState);
        if (!st) continue;
        st.dirty = false;
        st.half = half;
        registry.set(key, st);
    }
    try {
        tricks.load();
    } catch (e) {
        console.warn(`${LOG} Could not read the chests that bite and shuffle: ${e}`);
    }
    // only a version that doesn't know the others can have placed a P-Chest over one of them
    for (const key of registry.keys()) if (tricks.all.get(key)?.kind) tricks.remove(key);
}

/** v0.2.0 stored all chests in one JSON map keyed "x,y,z,dimId". Convert once. */
function migrateLegacyRegistry() {
    let raw;
    try {
        raw = world.getDynamicProperty(PROP_LEGACY_REGISTRY);
    } catch {
        return;
    }
    if (typeof raw !== "string") return;
    let migrated = 0;
    try {
        const legacy = JSON.parse(raw);
        for (const oldKey of Object.keys(legacy)) {
            const m = /^(-?\d+),(-?\d+),(-?\d+),(.+)$/.exec(oldKey);
            if (!m) continue;
            const key = makeKey(m[4], Number(m[1]), Number(m[2]), Number(m[3]));
            if (registry.has(key)) continue;
            // no scheme signature: the first reconcile protects what is already in the chest
            const st = newChestState(key, emptyState());
            if (!st) continue;
            registry.set(key, st);
            saveState(st);
            migrated++;
        }
    } catch (e) {
        console.warn(`${LOG} Could not migrate v0.2 registry: ${e}`);
    }
    try {
        world.setDynamicProperty(PROP_LEGACY_REGISTRY, undefined);
    } catch { /* ignore */ }
    console.log(`${LOG} Migrated ${migrated} prank chest(s) from v0.2 registry`);
}

function flushDirty() {
    for (const st of registry.values()) if (st.dirty) saveState(st);
}

/**
 * Mark the chest at `block` (just placed) as a prank chest. The engine pairs a new chest
 * synchronously (verified: the container is already 54 slots in playerPlaceBlock), so
 * we know right away whether it joined an existing chest — which then owns slots 0–26.
 */
function registerChest(block) {
    const key = blockKey(block);
    const st = newChestState(key);
    if (!st) return undefined;
    const now = system.currentTick;
    const container = getContainer(block);
    registry.set(key, st);
    let uncertain = false;
    if (container && container.size > 27) {
        st.half = 1;
        const partner = findPrankPartner(block, container);
        uncertain = partner === null;
        if (partner) adoptState(st, partner); // joined a prank chest: continue its state
        else baseline(st, snapshot(container), now, { isDowngradable, fingerprint }, 27); // joined a normal chest: leave its items alone
    } else {
        st.half = 0;
        st.sz = container?.size ?? 27;
    }
    // not known yet which one it has joined: once it is, a P-Chest that was there first knows better (processChest)
    st.seen = uncertain ? -1 : now;
    saveState(st);
    debug(`Registered ${key} (half ${st.half})`);
    return st;
}

/** singleSince of a chest whose other half we have seen going: nothing to wait for (otherHalfGone). */
const LONG_SINGLE = -Infinity;

/**
 * What stood here is gone: let our chests beside it notice right away.
 * @param {boolean} [chest] it was a chest for sure. A piston doesn't say what it has moved, so there it only counts if nothing is
 *   left that could be the other half: when a chunk comes back, the two read as single ones for a moment (otherHalfGone)
 */
function touchNeighbours(dimId, x, y, z, chest = true) {
    for (const [dx, dz] of BESIDE) {
        const key = makeKey(dimId, x + dx, y, z + dz);
        const nb = registry.get(key), trick = tricks.all.get(key);
        if (!nb && !trick) continue;
        const seen = () => { // a single chest now: if it had an other half, that was the one that went
            const block = getBlockAt(dimId, x + dx, y, z + dz);
            if (!block || getContainer(block)?.size !== 27 || lateralNeighbourUnloaded(nb ?? trick) || (!chest && besideSingle(block))) return;
            if (!lateralNeighbours(block).some(([a, b]) => a === -dx && b === -dz)) return; // it stood behind it or in front of it
            for (const t of [nb, trick]) if (t) t.singleSince = LONG_SINGLE;
        };
        seen();
        system.runTimeout(() => {
            try {
                const now = system.currentTick;
                seen();
                if (nb && registry.get(key) === nb) processChest(nb, now, { regular: true, watchers: watchedChests(now).get(key) });
                if (trick && tricks.all.get(key) === trick) checkTrick(trick, now);
            } catch (e) {
                console.warn(`${LOG} Error processing ${key}: ${e}`);
            }
        }, 1);
    }
}

function unregisterChest(key, reason) {
    if (!registry.delete(key)) return;
    if (guard.role() === "working") forgetSaved(key);
    else goneKeys.add(key);
    debug(`Unregistered ${key} (${reason})`);
}

function forgetSaved(key) {
    try {
        world.setDynamicProperty(PROP_CHEST_PREFIX + key, undefined);
    } catch (e) {
        console.warn(`${LOG} Could not delete state for ${key}: ${e}`);
    }
}

// ── One base for all kinds (kinds.js) ──────────────────────────────────────────
// Placing, breaking, explosions and pistons go through these, whatever habit the chest has.

/** @returns {import("./kinds.js").Kind | undefined} which of our chests stands here, undefined = none */
function kindAt(key) {
    return registry.has(key) ? "worse" : tricks.all.get(key)?.kind;
}

/** Is there any of our chests in this world? (Breaking and blowing up blocks costs nothing otherwise.) */
const anyChests = () => registry.size > 0 || tricks.all.size > 0;

/** One of our chest items has just placed the chest at `block`. */
function place(block, kind) {
    const key = blockKey(block);
    if (kind === "worse") {
        tricks.remove(key); // of a chest that went away unnoticed
        registerChest(block);
        return;
    }
    unregisterChest(key, "replaced by another chest");
    // more than 27 slots right after placing: it was placed second, so its own are the other 27 (see registerChest)
    const second = (getContainer(block)?.size ?? 27) > 27;
    tricks.put(key, kind, second ? 1 : 0);
    debug(`Placed ${kind} at ${key}${second ? " (second half)" : ""}`);
}

/** Some chest has just been placed at `block`. One of ours that is its other half now was there first, whatever it was before. */
function joined(block) {
    const l = block.location;
    const beside = BESIDE.map(([dx, dz]) => registry.get(makeKey(block.dimension.id, l.x + dx, l.y, l.z + dz)));
    const other = tricks.all.size || beside.some(Boolean) ? otherHalf(block) : undefined, key = other ? blockKey(other) : "";
    for (const st of beside) if (st && (other === null || st.key === key)) st.joined = true; // null: any of them may be the one
    if (!other) return;
    const t = tricks.all.get(key);
    if (t) tricks.first(t);
    faces.stop(key); // drawn for a single chest
}

/** The chest at `key` is gone, or a normal one stands there now. @returns {boolean} was it one of ours? */
function forget(key, reason) {
    const kind = kindAt(key);
    faces.stop(key);
    unregisterChest(key, reason);
    if (tricks.remove(key)) debug(`Forgot ${kind ?? "a later version's chest"} at ${key} (${reason})`);
    return kind !== undefined;
}

/** A piston has pushed our chests at `keys` by `v`: each takes along what it knows. */
function move(keys, v) {
    // Collect first, then delete every old key, then write every new key — a chest may
    // land on the cell another moved chest just left.
    const states = keys.flatMap((k) => registry.get(k) ?? []);
    for (const st of states) unregisterChest(st.key, "moved by piston");
    for (const key of keys) faces.stop(key);
    const moved = tricks.move(keys, v);
    // what is still known about a cell that one of them has landed on belongs to a chest that went away unnoticed
    for (const t of moved) unregisterChest(t.key, "another chest was pushed here");
    for (const st of states) {
        const nst = newChestState(makeKey(st.dimId, st.x + v[0], st.y + v[1], st.z + v[2]), cloneState(st));
        if (!nst) continue;
        nst.half = st.half;
        nst.singleSince = LONG_SINGLE; // whatever has been pushed is a single chest from now on
        tricks.remove(nst.key);
        registry.set(nst.key, nst);
        saveState(nst);
        stats.pistonMoves++;
    }
    stats.pistonMoves += moved.length;
    debug(`Piston moved ${states.length + moved.length} chest(s) by ${v.join(",")}`);
}

/**
 * The block of one of our chests; undefined = nothing to do with it now. One that is gone without an event (/setblock,
 * /fill, …) is forgotten.
 * @param {{ key: string, dimId: string, x: number, y: number, z: number, goneSince?: number, singleSince?: number }} st
 */
function chestBlock(st, now) {
    const block = getBlockAt(st.dimId, st.x, st.y, st.z);
    if (!block) { // chunk not loaded — try again later
        if (st.singleSince !== LONG_SINGLE) st.singleSince = undefined;
        return undefined;
    }
    const type = block.typeId;
    // being pushed by a piston: the arm or a moving block takes its place before
    // afterEvents.pistonActivate (which moves the entry) is dispatched
    if (type === MOVING_BLOCK || type.endsWith("piston_arm_collision")) return undefined;
    if (type === CHEST) {
        st.goneSince = undefined;
        return block;
    }
    // gone — unless a piston event is about to re-key it: confirm on a later check, at least GONE_TICKS later
    if (st.goneSince === undefined || now < st.goneSince) st.goneSince = now;
    else if (now - st.goneSince >= GONE_TICKS) forget(st.key, `block is now ${type}`);
    return undefined;
}

/**
 * It was half of a double chest and reads as a single one: is the other half really gone? When a chunk with an animal, an armor
 * stand or a dropped item in it comes back from the disk, every double chest in it mostly reads as two single ones for a tick; and
 * a second half over the border of the chunk does as long as the other chunk isn't loaded (measured on 1.21.100.7 to 1.26.71.1).
 * Taking that for "gone" would move what we know by 27 slots, and what has had its turn would get worse again. So: only if we have
 * seen the chest beside it go, or if it is still like that a second later.
 * @param {{ dimId: string, x: number, y: number, z: number, singleSince?: number }} t
 */
function otherHalfGone(t, now) {
    t.singleSince = lateralNeighbourUnloaded(t) ? undefined : t.singleSince ?? now;
    return t.singleSince !== undefined && now - t.singleSince >= CONFIG.pollIntervalTicks;
}

/** Once a second for every chest that bites or shuffles: is it still there, is it still half of a double chest? */
function checkTrick(t, now) {
    if (guard.role() !== "working" || !t.kind) return; // a record we can't read is none of our business
    const block = chestBlock(t, now), size = block && t.half ? getContainer(block)?.size : undefined;
    if (size === 54) t.singleSince = undefined;
    // The other half may still stand there, a single chest now: the game can pair them again as they were (see processChest).
    else if (size === 27 && otherHalfGone(t, now) && (t.singleSince === LONG_SINGLE || !besideSingle(block))) tricks.first(t);
    if (block && (t.mood?.armed || eyes.near(t, CONFIG.awakeRange))) awake.add(t);
    else awake.delete(t);
}

/** All of our chests look alike, in the hand too: whoever places one reads which it was, and why it will keep still if it will. */
function sayPlaced(player, block, kind) {
    try {
        const why = whyQuiet(kind, block, settings);
        player.onScreenDisplay.setActionBar(lines(tr(KINDS[kind].name), why && tr(`prankchest.quiet.${why}`)));
    } catch { /* player left */ }
}

// ── Small helpers ──────────────────────────────────────────────────────────────
function snapshot(container) {
    const size = container.size, items = new Array(size);
    for (let s = 0; s < size; s++) items[s] = container.getItem(s);
    return items;
}

/** Short FNV-1a hash (lore can be long — it must not bloat the saved state). */
function shortHash(text) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
    return h.toString(36);
}

function fingerprintParts(item) {
    const name = item.nameTag ?? "";
    let lore = "";
    try {
        lore = item.getLore().join("\n");
    } catch { /* no lore */ }
    let dmg = 0, ench = "";
    if (item.maxAmount === 1) {
        dmg = /** @type {any} */ (item.getComponent("minecraft:durability"))?.damage ?? 0;
        try {
            const en = /** @type {any} */ (item.getComponent("minecraft:enchantable"));
            if (en) ench = en.getEnchantments().map((e) => `${e.type.id}:${e.level}`).sort().join(",");
        } catch { /* not enchantable */ }
    }
    return { name, lore, dmg, ench };
}

/**
 * Tell look-alike items of the same type apart: tools/armor by wear, name, enchantments (and a
 * hash of the lore); renamed stackables by name and lore hash. Plain stackables: undefined.
 */
function fingerprint(item) {
    try {
        if (!isDowngradable(item.typeId)) return undefined;
        const { name, lore, dmg, ench } = fingerprintParts(item);
        const lh = lore ? `|#${shortHash(lore)}` : "";
        if (item.maxAmount !== 1) return name || lore ? `n:${name}${lh}` : undefined;
        return `${dmg}|${name}|${ench}${lh}`;
    } catch {
        return undefined;
    }
}

/** What v0.3.2 recorded: tools without the lore part, stackables nothing. */
function legacyFingerprint(item) {
    try {
        if (!isDowngradable(item.typeId) || item.maxAmount !== 1) return undefined;
        const { name, dmg, ench } = fingerprintParts(item);
        return `${dmg}|${name}|${ench}`;
    } catch {
        return undefined;
    }
}

const FACE_OFFSETS = {
    Up: [0, 1, 0], Down: [0, -1, 0], North: [0, 0, -1], South: [0, 0, 1], East: [1, 0, 0], West: [-1, 0, 0],
};

// Event counters — shown by /scriptevent prankchest:status and used by the tests.
export const stats = {
    interact: 0, placed: 0, placedByHeldItem: 0, placedByLastItem: 0, broken: 0, exploded: 0,
    dropsConverted: 0, downgrades: 0, vanished: 0, pistonMoves: 0,
    booksGiven: 0, bookOpens: 0, inspects: 0, formsShown: 0, sounds: 0,
    peeks: 0, bites: 0, licks: 0, shuffles: 0,
};

// ── Placement ──────────────────────────────────────────────────────────────────
// playerId → recent uses of our chest items: [{ tick, cells: [key, key], kind }]
/** @type {Map<string, { tick: number, cells: string[], kind: import("./kinds.js").Kind }[]>} */
const prankUse = new Map();

function notePrankUse(player, block, face, kind) {
    if (!ready || !player || !block) return;
    const l = block.location;
    const off = FACE_OFFSETS[face] ?? [0, 1, 0];
    const dimId = block.dimension.id;
    // The chest lands next to the clicked face, or on the clicked block itself when that
    // block is replaceable (tall grass, snow layer…).
    const cells = [makeKey(dimId, l.x + off[0], l.y + off[1], l.z + off[2]), makeKey(dimId, l.x, l.y, l.z)];
    const list = (prankUse.get(player.id) ?? []).filter((u) => system.currentTick - u.tick <= 1);
    list.push({ tick: system.currentTick, cells, kind });
    prankUse.set(player.id, list);
}

function prunePrankUse() {
    const now = system.currentTick;
    for (const [id, list] of prankUse) {
        const keep = list.filter((u) => now - u.tick <= 1);
        if (keep.length) prankUse.set(id, keep);
        else prankUse.delete(id);
    }
}

/** typeId of the item in the player's selected hotbar slot. */
function heldTypeId(player) {
    try {
        const inv = /** @type {any} */ (player.getComponent("minecraft:inventory"));
        return inv?.container?.getItem(player.selectedSlotIndex)?.typeId;
    } catch {
        return undefined;
    }
}

const fmtLoc = (l) => `${l.x},${l.y},${l.z}`;

// Safety net for the marker (beforeEvents.playerInteractWithBlock, below): the last tick each
// player held exactly one of our chest items in the selected slot. If a chest appears and that
// slot is empty now, the item was just used up placing it. (Script API 1.x also had
// beforeEvents.itemUseOn as a second marker source; 2.x removed it.)
/** @type {Map<string, { tick: number, slot: number, kind: import("./kinds.js").Kind }>} */
const lastPrankHeld = new Map();
let markersEnabled = true; // E2E only: test the safety net on its own

function trackHeldPrankItems(now) {
    let players = [];
    try {
        players = world.getAllPlayers();
    } catch { /* keep the tick going */ }
    for (const p of players) {
        try {
            const slot = p.selectedSlotIndex;
            const it = /** @type {any} */ (p.getComponent("minecraft:inventory"))?.container?.getItem(slot);
            const kind = kindOfItem(it?.typeId);
            if (kind && it.amount === 1) lastPrankHeld.set(p.id, { tick: now, slot, kind });
            else if (it) lastPrankHeld.delete(p.id); // something else in hand now (swapped, not used up)
        } catch { /* player left */ }
    }
    for (const [id, h] of lastPrankHeld) if (now - h.tick > 2) lastPrankHeld.delete(id);
}

/** The kind of the single chest item this player has just used up, undefined if they haven't. */
function usedUpLastPrankItem(player) {
    const h = lastPrankHeld.get(player.id);
    if (!h || system.currentTick - h.tick > 2) return undefined;
    try {
        if (player.selectedSlotIndex !== h.slot) return undefined;
        const inv = /** @type {any} */ (player.getComponent("minecraft:inventory"));
        return inv?.container?.getItem(h.slot) ? undefined : h.kind;
    } catch {
        return undefined;
    }
}

// ── Viewers: players who opened a chest, or stand next to it ───────────────────
// While a player who opened a prank chest (or the other half of it) stays next to it, or any
// player is within reach of it, the chest is checked every tick — so "take it out and put it
// back" can't hide between two polls — and only those players' cursors count for mouse drags
// inside the chest UI. (The optional close event is handled in eyes.js. Opening fires
// beforeEvents.playerInteractWithBlock for real clients, not for GameTest simulated players,
// and a player can only have one chest open, so the last one they opened wins.)
/** @type {Map<string, import("./eyes.js").Viewer>} */
const viewers = new Map();

function noteViewer(player, block) {
    const l = block.location, now = system.currentTick, had = viewers.get(player.id);
    /** @type {import("./eyes.js").Viewer} */
    const v = {
        player, dimId: block.dimension.id, x: l.x, y: l.y, z: l.z, since: now,
        // the sneak button may come up before the other one does, or they tap twice before the window is there
        sneaks: player.isSneaking || (!!had?.sneaks && now - had.since < RULES.held),
        ...(had && !had.closed ? { mess: had.mess, reads: had.reads } : {}), // what they saw before they'll be told after this one
    };
    viewers.set(player.id, v);
    return v;
}

/** Whoever has opened a chest is gone, far away, or it was long ago. */
function hasLeft(v, now) {
    const r = CONFIG.viewerRange;
    try {
        const p = v.player, l = p.location;
        return !(p.isValid && now - v.since <= CONFIG.viewerMaxTicks && p.dimension.id === v.dimId &&
            Math.abs(l.x - v.x - 0.5) <= r && Math.abs(l.y - v.y - 0.5) <= r && Math.abs(l.z - v.z - 0.5) <= r);
    } catch {
        return true; // player left
    }
}

/** chest key → players who have it (or its other half) open and are still close, or are near it. */
function watchedChests(now) {
    const out = new Map();
    const add = (k, p) => {
        let list = out.get(k);
        if (!list) out.set(k, (list = []));
        if (!list.includes(p)) list.push(p);
    };
    const near = CONFIG.nearRange;
    let players = [];
    try {
        players = world.getAllPlayers();
    } catch { /* keep the tick going */ }
    for (const p of players) {
        let l, dimId;
        try {
            l = p.location;
            dimId = p.dimension.id;
        } catch {
            continue;
        }
        for (const st of registry.values()) {
            if (st.dimId === dimId && Math.abs(st.x + 0.5 - l.x) <= near && Math.abs(st.y + 0.5 - l.y) <= near &&
                Math.abs(st.z + 0.5 - l.z) <= near) add(st.key, p);
        }
    }
    for (const v of viewers.values()) {
        if (v.gone ||= hasLeft(v, now)) continue; // eyes.tick() strikes them off, and tells them what they still have to read
        for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const k = makeKey(v.dimId, v.x + dx, v.y, v.z + dz);
            if (registry.has(k)) add(k, v.player);
        }
    }
    return out;
}

// ── What the chests that bite and shuffle do ───────────────────────────────────
const eyes = createEyes({
    viewers, hasLeft,
    closed: (v) => {
        if (v.mess && settings.shuffle) eyes.tell(v.player, "shuffle", tr("prankchest.hint.shuffle"));
    },
});
const faces = createFaces({ warn: (text) => console.warn(`${LOG} ${text}`) });
const bite = createBite({ tricks, settings, eyes, faces, stats, debug });
const shuffle = createShuffle({ tricks, settings, eyes, faces, stats, debug });
/** Those with somebody around, or with something left to do. @type {Set<import("./tricks.js").Trick>} */
const awake = new Set();

/** Every second tick: does an eye look out, is it time to shuffle? */
function playTricks(now) {
    let shuffled = false; // one chest at a time, so that a storage room full of them doesn't stutter
    for (const t of awake) {
        try {
            if (tricks.all.get(t.key) !== t) awake.delete(t);
            else if (t.kind === "bite") bite.look(t, now);
            else if (shuffle.look(t, now, !shuffled)) shuffled = true;
        } catch (e) {
            console.warn(`${LOG} Error processing ${t.key}: ${e}`);
        }
    }
}

/** Somebody taps a chest (before-event). @returns {boolean} true: it bites and stays shut */
function tapChest(ev) {
    const habits = tricks.all.size > 0 && guard.role() === "working";
    try {
        if (eyes.opensNothing(ev)) { // they disturb nobody
            bite.elsewhere(ev);
            return false;
        }
        if (habits && bite.tapped(ev)) return true;
    } catch (e) {
        console.warn(`${LOG} Tap on ${blockKey(ev.block)}: ${e}`);
    }
    const viewer = noteViewer(ev.player, ev.block);
    if (!habits) return false;
    try {
        faces.stop(blockKey(ev.block)); // no picture over an open chest
        shuffle.tapped(ev, viewer);
    } catch (e) {
        console.warn(`${LOG} Tap on ${blockKey(ev.block)}: ${e}`);
    }
    return false;
}

/** @type {Map<string, number>} player id → tick of the last placement that was called off */
const lastRefused = new Map();

/**
 * The version that works here doesn't know the newer chests: the game would place a plain chest and use up the item. So it
 * isn't placed, and whoever tries reads why.
 */
function refuseNewChest(ev) {
    const kind = kindOfItem(ev.itemStack?.typeId);
    if (!kind || kind === "worse" || guard.why()?.kind !== "old") return; // a newer version knows them
    ev.cancel = true;
    const player = ev.player, now = system.currentTick, last = lastRefused.get(player.id);
    lastRefused.set(player.id, now);
    if (!ev.isFirstEvent && last !== undefined && now - last <= 10) return; // the button is still down
    system.run(() => {
        try {
            player.sendMessage(tr("prankchest.two.chat", VERSION));
        } catch { /* player left */ }
    });
}

world.beforeEvents.playerInteractWithBlock.subscribe((ev) => {
    if (guard.role() === "asleep") {
        refuseNewChest(ev);
        return;
    }
    if (settings.debug) debug(`interact ${ev.block.typeId} ${fmtLoc(ev.block.location)} by ${ev.player?.id} item ${ev.itemStack?.typeId}`);
    eyes.taps(ev.player);
    if (ev.block.typeId !== CHEST) bite.elsewhere(ev);
    if (ev.itemStack?.typeId === BOOK_ITEM && ready) {
        bookOnBlock(ev);
        if (ev.cancel) return;
    }
    if (ready && ev.block.typeId === CHEST && tapChest(ev)) return;
    const kind = kindOfItem(ev.itemStack?.typeId);
    if (!kind) return;
    stats.interact++;
    if (settings.debug) debug(`playerInteractWithBlock tick ${system.currentTick} block ${fmtLoc(ev.block.location)} face ${ev.blockFace}`);
    if (markersEnabled) notePrankUse(ev.player, ev.block, ev.blockFace, kind);
});

world.afterEvents.playerPlaceBlock.subscribe(
    (ev) => {
        if (!ready) return;
        const block = ev.block;
        if (block.typeId !== CHEST) return;
        const key = blockKey(block);
        const playerId = ev.player?.id;
        if (ev.player) bite.placed(ev.player);
        const list = playerId === undefined ? undefined : prankUse.get(playerId);
        const i = list ? list.findIndex((u) => system.currentTick - u.tick <= 1 && u.cells.includes(key)) : -1;
        // Fallbacks: the chest was placed from the hand, so if the player still holds one of our
        // chest items (creative, or more left in the stack) it was that one; or they held
        // exactly one a moment ago and that slot is empty now (used up).
        const held = ev.player ? heldTypeId(ev.player) : undefined;
        const marked = i >= 0 ? list?.[i].kind : undefined, inHand = kindOfItem(held);
        const lastOne = !marked && !inHand && ev.player ? usedUpLastPrankItem(ev.player) : undefined;
        if (settings.debug) {
            debug(`playerPlaceBlock chest ${key} tick ${system.currentTick} held ${held} marker ${i} last ${lastOne ?? "no"} ` +
                `uses ${JSON.stringify(list ?? [])}`);
        }
        const kind = marked ?? inHand ?? lastOne;
        joined(block);
        if (kind) {
            if (marked) list?.splice(i, 1); // one use → one chest
            else if (inHand) stats.placedByHeldItem++;
            else stats.placedByLastItem++;
            if (ev.player) lastPrankHeld.delete(ev.player.id);
            stats.placed++;
            place(block, kind);
            if (ev.player) sayPlaced(ev.player, block, kind);
            return;
        }
        // A normal chest placed where a (stale) entry still exists → normal chest.
        forget(key, "replaced by normal chest");
    },
    { blockTypes: [CHEST] },
);

// ── Break / explosion: swap the dropped chest item ─────────────────────────────
// A pending drop = "one of our chests just disappeared here; one minecraft:chest item that
// spawns right there is its drop". An explosion that destroys several chests, ours and others, puts them on one pile, after
// everything that was in them, where one of them stood (measured on 1.21.100.7, 1.26.13.1 and 1.26.71.1): `blast` = the
// places of all of them, the same array for each of ours.
/** @typedef {{ x: number, y: number, z: number }} Cell */
/** @typedef {Cell & { dimId: string, radius: number, expires: number, left: number, kind: import("./kinds.js").Kind, blast?: Cell[] }} PendingDrop */
/** @type {PendingDrop[]} */
const pendingDrops = [];
/** The chest items that have spawned while a drop is waited for, in this order, and where. */
const spawnedChests = [];

function tileDropsEnabled() {
    try {
        return world.gameRules.doTileDrops !== false;
    } catch {
        return true;
    }
}

/** @param {Cell[]} [blast] */
function addPendingDrop(block, radius, kind, blast) {
    if (!tileDropsEnabled()) return; // no block drops at all
    const l = block.location;
    pendingDrops.push({
        dimId: block.dimension.id, x: l.x, y: l.y, z: l.z, radius,
        expires: system.currentTick + 8,
        left: 1,
        kind,
        blast,
    });
}

function prunePendingDrops() {
    const now = system.currentTick;
    for (let i = pendingDrops.length - 1; i >= 0; i--) {
        if (pendingDrops[i].left <= 0 || pendingDrops[i].expires < now) pendingDrops.splice(i, 1);
    }
    if (!pendingDrops.length) spawnedChests.length = 0;
}

/** From the middle of a cell, squared. */
function distance2(cell, loc) {
    return (loc.x - cell.x - 0.5) ** 2 + (loc.y - cell.y - 0.5) ** 2 + (loc.z - cell.z - 0.5) ** 2;
}

/** Is the chest really gone? (A break or an explosion can be called off.) */
function isGone(pd) {
    return getBlockAt(pd.dimId, pd.x, pd.y, pd.z)?.typeId !== CHEST;
}

/** Whose drop is a chest item that lies at `loc`? */
function findPendingDropFor(dimId, loc) {
    const now = system.currentTick;
    let best, bestD = Infinity;
    for (const pd of pendingDrops) {
        if (pd.blast || pd.left <= 0 || pd.expires < now || pd.dimId !== dimId) continue;
        const d = distance2(pd, loc);
        if (d > pd.radius * pd.radius || d >= bestD || !isGone(pd)) continue;
        best = pd;
        bestD = d;
    }
    return best;
}

/** Read a dropped item entity: { stack, loc, dim } if it is a minecraft:chest drop. */
function chestDropInfo(entity) {
    try {
        if (entity.typeId !== ITEM_ENTITY) return undefined;
        const stack = /** @type {any} */ (entity.getComponent("minecraft:item"))?.itemStack;
        if (!stack || stack.typeId !== CHEST) return undefined;
        return { stack, loc: entity.location, dim: entity.dimension };
    } catch {
        return undefined;
    }
}

/**
 * Swap chests of the stack `entity` for the items of our chests that were there, one for each.
 * @param {PendingDrop[]} drops not more than there are in the stack
 */
function convertDrops(entity, info, drops) {
    const { stack, loc, dim } = info;
    /** @type {Map<import("./kinds.js").Kind, number>} */
    const counts = new Map();
    for (const pd of drops) {
        pd.left--; // before spawning, so our own spawns are never matched again
        counts.set(pd.kind, (counts.get(pd.kind) ?? 0) + 1);
    }
    try {
        const replacements = [...counts].map(([kind, n]) => new ItemStack(KINDS[kind].item, n));
        entity.remove();
        for (const replacement of replacements) {
            if (stack.nameTag) replacement.nameTag = stack.nameTag;
            dim.spawnItem(replacement, loc);
        }
        if (stack.amount > drops.length) {
            const rest = stack.clone();
            rest.amount = stack.amount - drops.length;
            dim.spawnItem(rest, loc);
        }
        stats.dropsConverted += drops.length;
        debug(`Converted ${drops.length} of ${stack.amount} dropped chest(s) at ${Math.floor(loc.x)} ${Math.floor(loc.y)} ${Math.floor(loc.z)}`);
        return true;
    } catch (e) {
        console.warn(`${LOG} Could not convert dropped chest: ${e}`);
        return false;
    }
}

// The chest's own drop is a single chest item; stacks of chests that were stored in
// the chest are left for the fallback scan (which only uses them if nothing else fits).
world.afterEvents.entitySpawn.subscribe((ev) => {
    if (!pendingDrops.length) return;
    const info = chestDropInfo(ev.entity);
    if (!info) return;
    spawnedChests.push({ entity: ev.entity, dimId: info.dim.id, loc: info.loc });
    if (info.stack.amount !== 1) return;
    const pd = findPendingDropFor(info.dim.id, info.loc);
    if (pd) convertDrops(ev.entity, info, [pd]);
});

/** Our chests of one explosion that destroyed several: their items are on its pile. */
function takeFromPile(blast) {
    const waiting = pendingDrops.filter((pd) => pd.blast === blast && pd.left > 0 && isGone(pd));
    for (let i = spawnedChests.length - 1; i >= 0 && waiting.length; i--) { // the last one: what was in the chests came before it
        const { entity, dimId, loc } = spawnedChests[i];
        if (dimId !== waiting[0].dimId || !blast.some((c) => distance2(c, loc) <= 1)) continue;
        const info = chestDropInfo(entity);
        if (info) convertDrops(entity, info, waiting.splice(0, info.stack.amount));
    }
}

/** 2 ticks after a break or an explosion: whatever hasn't found its drop yet. */
function scanPendingDrops() {
    prunePendingDrops();
    for (const blast of new Set(pendingDrops.map((pd) => pd.blast))) if (blast) takeFromPile(blast);
    // the best chest item lying around
    for (const pd of [...pendingDrops]) {
        if (pd.left <= 0 || pd.blast) continue;
        const dim = getDim(pd.dimId);
        if (!dim) continue;
        let candidates = [];
        try {
            candidates = dim
                .getEntities({ type: ITEM_ENTITY, location: { x: pd.x + 0.5, y: pd.y + 0.5, z: pd.z + 0.5 }, maxDistance: pd.radius })
                .map((e) => ({ e, info: chestDropInfo(e) }))
                .filter((c) => c.info);
        } catch {
            continue;
        }
        candidates.sort((a, b) => (a.info.stack.amount === 1 ? 0 : 1) - (b.info.stack.amount === 1 ? 0 : 1));
        const c = candidates[0];
        if (c && findPendingDropFor(pd.dimId, c.info.loc) === pd) convertDrops(c.e, c.info, [pd]);
    }
    prunePendingDrops();
}

world.beforeEvents.playerBreakBlock.subscribe((ev) => {
    if (!ready || !anyChests()) return;
    const block = ev.block;
    const kind = kindAt(blockKey(block));
    if (!kind) return;
    let creative = false;
    try {
        creative = ev.player.getGameMode() === GameMode.Creative;
    } catch { /* ignore */ }
    // Creative breaks drop the contents but not the chest itself — nothing to swap.
    if (!creative) addPendingDrop(block, 1.5, kind);
});

world.afterEvents.playerBreakBlock.subscribe((ev) => {
    if (!ready) return;
    const l = ev.block.location;
    try {
        if (anyChests() && ev.brokenBlockPermutation.type.id === CHEST) touchNeighbours(ev.dimension.id, l.x, l.y, l.z);
    } catch { /* ignore */ }
    if (!forget(blockKey(ev.block), "broken by player")) return;
    stats.broken++;
    system.runTimeout(scanPendingDrops, 2);
});

world.beforeEvents.explosion.subscribe((ev) => {
    if (!ready || !anyChests()) return;
    try {
        const blocks = ev.getImpactedBlocks();
        const ours = blocks.flatMap((block) => {
            const kind = kindAt(blockKey(block));
            return kind ? [{ block, kind }] : [];
        });
        if (!ours.length) return;
        const all = blocks.filter((b) => b.typeId === CHEST).map((b) => b.location);
        for (const { block, kind } of ours) addPendingDrop(block, 2.5, kind, all.length > 1 ? all : undefined);
    } catch (e) {
        console.warn(`${LOG} explosion handler: ${e}`);
    }
});

world.afterEvents.blockExplode.subscribe((ev) => {
    if (!ready || !anyChests()) return;
    const l = ev.block.location;
    try {
        if (ev.explodedBlockPermutation.type.id === CHEST) touchNeighbours(ev.dimension.id, l.x, l.y, l.z);
    } catch { /* ignore */ }
    if (!forget(blockKey(ev.block), "exploded")) return;
    stats.exploded++;
    system.runTimeout(scanPendingDrops, 2);
});

// ── Pistons (Bedrock pistons can push chests) ──────────────────────────────────
// The entry is moved to the destination immediately (and saved), so restarts or a
// quick push-and-pull never lose it; the poll ignores the chest while it is a moving block.
// Piston facing_direction → head direction (verified for 2..5 on BDS 1.26.13).
const PISTON_DIRS = { 2: [0, 0, 1], 3: [0, 0, -1], 4: [1, 0, 0], 5: [-1, 0, 0] };
const ALL_DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

/** By how much this piston has just moved what sticks to it. */
function pushOf(ev, locs) {
    const p = ev.block.location;
    let dir;
    try {
        dir = PISTON_DIRS[ev.block.permutation.getState("facing_direction")];
    } catch { /* ignore */ }
    if (!dir) {
        // vertical pistons: the attached block touching the head tells the direction
        const set = new Set(locs.map((l) => `${l.x},${l.y},${l.z}`));
        const k = ev.isExpanding ? 1 : 2;
        dir = ALL_DIRS.find((d) => set.has(`${p.x + d[0] * k},${p.y + d[1] * k},${p.z + d[2] * k}`));
    }
    return dir && !ev.isExpanding ? dir.map((c) => -c) : dir;
}

world.afterEvents.pistonActivate.subscribe((ev) => {
    if (!ready || !anyChests()) return;
    let locs;
    try {
        locs = ev.piston.getAttachedBlocksLocations();
    } catch {
        return;
    }
    if (!locs?.length) return;
    const dimId = ev.dimension.id;
    // also those of a later version, which have no kind here
    const keys = locs.map((l) => makeKey(dimId, l.x, l.y, l.z)), ours = keys.filter((k) => registry.has(k) || tricks.all.has(k));
    if (ours.length) {
        const push = pushOf(ev, locs);
        if (!push) {
            debug(`Piston at ${blockKey(ev.block)}: could not work out the push direction`);
            return;
        }
        move(ours, push);
    }
    // also a normal chest may have been the other half of one of ours that stays where it is
    for (const [i, l] of locs.entries()) touchNeighbours(dimId, l.x, l.y, l.z, ours.includes(keys[i]));
});

// ── Downgrade ──────────────────────────────────────────────────────────────────
function makeDowngraded(item, targetId) {
    const out = new ItemStack(targetId, 1);
    out.amount = Math.min(item.amount, out.maxAmount);
    try {
        if (item.nameTag) out.nameTag = item.nameTag;
    } catch { /* ignore */ }
    try {
        const lore = item.getLore();
        if (lore?.length) out.setLore(lore);
    } catch { /* ignore */ }
    // Keep enchantments valid on the new item (Sharpness V netherite → Sharpness V diamond).
    try {
        const src = /** @type {any} */ (item.getComponent("minecraft:enchantable"));
        const dst = /** @type {any} */ (out.getComponent("minecraft:enchantable"));
        if (src && dst) {
            for (const ench of src.getEnchantments()) {
                try {
                    if (dst.canAddEnchantment(ench)) dst.addEnchantment(ench);
                } catch { /* incompatible — drop it */ }
            }
        }
    } catch { /* ignore */ }
    // Keep the same wear ratio, but never more uses left than the original had
    // (a fresh golden pickaxe, 32 uses, becomes a wooden one with 32 uses left, not 59).
    try {
        const src = /** @type {any} */ (item.getComponent("minecraft:durability"));
        const dst = /** @type {any} */ (out.getComponent("minecraft:durability"));
        if (src && dst && src.maxDurability > 0) {
            const byRatio = Math.round((src.damage / src.maxDurability) * dst.maxDurability);
            const usesLeft = src.maxDurability - src.damage;
            const damage = Math.max(byRatio, dst.maxDurability - usesLeft);
            if (damage > 0) dst.damage = Math.min(dst.maxDurability - 1, damage);
        }
    } catch { /* ignore */ }
    return out;
}

/**
 * What the cursors of the chest's watchers hold now (per player and item kind), and what they
 * gained / lost since this chest's last reconcile (see cursorDeltas). Mouse/keyboard UI drags
 * use the cursor; touch controls don't. info undefined = nobody watches the chest.
 */
/** player id → (item kind → amount) on the cursor of each watcher; undefined = no watchers. */
function cursorHolds(watchers) {
    if (!watchers?.length) return undefined;
    const hold = new Map();
    for (const p of watchers) {
        const kinds = new Map();
        try {
            const it = /** @type {any} */ (p.getComponent("minecraft:cursor_inventory"))?.item;
            if (it) kinds.set(kindKey(it.typeId, fingerprint(it)), it.amount);
        } catch { /* no cursor component */ }
        hold.set(p.id, kinds);
    }
    return hold;
}

function cursorInfo(st, hold) {
    if (!hold) {
        st.cursorPrev = undefined;
        return { info: undefined, busy: false };
    }
    const r = cursorDeltas(hold, st.cursorPrev);
    st.cursorPrev = hold;
    return r;
}

/** Cheap fingerprint of what the chest and the watchers' cursors hold (type + amount only). */
function quickSignature(items, hold) {
    let sig = "";
    for (const it of items) sig += it ? `${it.typeId}*${it.amount},` : ",";
    if (hold) for (const [pid, kinds] of hold) for (const [k, n] of kinds) sig += `|${pid}:${k}*${n}`;
    return sig;
}

/**
 * Take `count` items off the stack in `slot` and put them, downgraded, onto stacks in the
 * same container they can join, then into the empty slots nearest to `slot` (not in
 * `avoid`) — all or nothing. undefined = no room (or failure).
 */
function downgradePart(st, container, slot, item, count, avoid = new Set()) {
    const tg = targets(item.typeId);
    if (!tg || count <= 0 || count >= item.amount) return undefined;
    if (!tg.length) { // these items vanish
        try {
            const src = item.clone();
            src.amount = item.amount - count;
            container.setItem(slot, src);
            stats.downgrades++;
            stats.vanished += count;
            debug(`${count} of ${item.typeId} x${item.amount} vanished (${st.key} slot ${slot})`);
            return { src, writes: [] };
        } catch (e) {
            console.warn(`${LOG} Partial vanish failed in ${st.key} slot ${slot}: ${e}`);
            return undefined;
        }
    }
    const targetId = pick(tg);
    try {
        const piece = item.clone();
        piece.amount = count;
        const out = makeDowngraded(piece, targetId);
        if (out.amount !== count) return undefined;
        const size = container.size;
        /** @type {[number, number, any][]} */
        const plan = [];
        let need = count;
        for (let i = 0; i < size && need > 0; i++) {
            if (i === slot) continue;
            const ex = container.getItem(i);
            if (!ex || !ex.isStackableWith(out)) continue;
            const n = Math.min(need, ex.maxAmount - ex.amount);
            if (n > 0) {
                plan.push([i, n, ex]);
                need -= n;
            }
        }
        for (let d = 1; d < size && need > 0; d++) {
            for (const i of [slot + d, slot - d]) {
                if (need <= 0 || i < 0 || i >= size || avoid.has(i) || container.getItem(i)) continue;
                const n = Math.min(need, out.maxAmount);
                plan.push([i, n, undefined]);
                need -= n;
            }
        }
        if (need > 0) {
            // no room: don't rescan the whole chest on every poll while it stays full
            if (container.emptySlotsCount === 0) st.noRoomUntil = system.currentTick + 200;
            return undefined;
        }
        const src = item.clone();
        src.amount = item.amount - count;
        container.setItem(slot, src);
        const writes = [];
        for (const [i, n, ex] of plan) {
            let it = ex;
            if (it) it.amount += n;
            else {
                it = out.clone();
                it.amount = n;
            }
            container.setItem(i, it);
            writes.push({ slot: i, item: it, added: n });
        }
        stats.downgrades++;
        debug(`Downgraded ${count} of ${item.typeId} x${item.amount} → ${targetId} (${st.key} slot ${slot} → ${writes.map((w) => w.slot).join(",")})`);
        return { src, writes };
    } catch (e) {
        console.warn(`${LOG} Partial downgrade failed in ${st.key} slot ${slot}: ${e}`);
        return undefined;
    }
}

function logicOptions(st, container, sizeShift, cursor, partialOk) {
    return {
        delay: settings.delay,
        off: !settings.worse,
        sizeShift,
        scheme: SCHEME,
        cursor,
        partialOk,
        isDowngradable,
        fingerprint,
        legacyFingerprint,
        downgradePart: (slot, item, count, avoid) => downgradePart(st, container, slot, item, count, avoid),
        downgrade: (slot, item) => {
            const tg = targets(item.typeId);
            if (!tg) return undefined;
            if (!tg.length) { // the stack vanishes
                try {
                    container.setItem(slot, undefined);
                    stats.downgrades++;
                    stats.vanished += item.amount;
                    debug(`${item.typeId} x${item.amount} vanished (${st.key} slot ${slot})`);
                    return null;
                } catch (e) {
                    console.warn(`${LOG} Vanish failed in ${st.key} slot ${slot}: ${e}`);
                    return undefined;
                }
            }
            const targetId = pick(tg);
            try {
                const out = makeDowngraded(item, targetId);
                container.setItem(slot, out);
                stats.downgrades++;
                debug(`Downgraded ${item.typeId} x${item.amount} → ${targetId} (${st.key} slot ${slot})`);
                return out;
            } catch (e) {
                console.warn(`${LOG} Downgrade failed in ${st.key} slot ${slot}: ${e}`);
                return undefined;
            }
        },
    };
}

/** The last downgrade sound played (for the tests). */
let lastSound;

function downgradeEffects(block) {
    try {
        const c = { x: block.location.x + 0.5, y: block.location.y + 0.5, z: block.location.z + 0.5 };
        if (settings.sound) {
            block.dimension.playSound(CONFIG.downgradeSound, c, {
                volume: CONFIG.downgradeSoundVolume,
                pitch: CONFIG.downgradeSoundPitch,
            });
            stats.sounds++; // after playSound returned (it throws on a bad volume/pitch/id)
            lastSound = { id: CONFIG.downgradeSound, at: c, tick: system.currentTick };
        }
        if (CONFIG.showParticlesOnDowngrade) block.dimension.spawnParticle(CONFIG.downgradeParticle, c);
    } catch { /* cosmetic only */ }
}

// ── Double chests ──────────────────────────────────────────────────────────────
// Both halves expose the same 54-slot container (same slot order, verified). The whole
// double chest is pranked if either half is a prank chest. If both halves are prank
// chests, the one with the smaller key runs the timers, starting from whichever state is
// newer, and mirrors the result to the other half.
/** @returns {ChestState | undefined | null} the P-Chest that is the other half; undefined = there is none; null = see otherHalf() */
function findPrankPartner(block, container) {
    if (!besideOurs(block, (key) => registry.has(key))) return undefined; // whichever of them the other half is
    const other = otherHalf(block, container);
    return other ? registry.get(blockKey(other)) : other;
}

function adoptState(st, from) {
    const c = cloneState(from);
    st.slots = c.slots;
    st.transit = c.transit;
    st.sz = c.sz;
    st.seen = c.seen;
    st.d = c.d;
    st.dirty = true;
}

// ── Poll ───────────────────────────────────────────────────────────────────────
/**
 * @param {{ regular?: boolean, watchers?: any[] }} [ctx] regular = this chest's normal
 *   20-tick poll (or an event) rather than an extra tick while someone has it open;
 *   watchers = players who have it open
 */
function processChest(st, now, ctx = { regular: true }) {
    if (guard.role() !== "working") return; // another version may be at work on it (the first seconds after a load)
    const block = chestBlock(st, now);
    const container = block && getContainer(block);
    if (!container) return;
    const size = container.size;
    if (!st.sz || size >= st.sz) st.singleSince = undefined;
    else if (!otherHalfGone(st, now)) return;

    // Looking for the other half can mean going through a whole row of chests, so the extra ticks while somebody has it open
    // take the last answer (null: it has none), as long as that P-Chest is still there.
    const sizeChanged = !!st.sz && st.sz !== size;
    if (st.unsure && !ctx.regular && !sizeChanged) return;
    let partner = st.partnerKey ? registry.get(st.partnerKey) : undefined;
    if (size <= 27) partner = undefined;
    else if (ctx.regular || sizeChanged || (!partner && st.partnerKey !== null)) partner = findPrankPartner(block, container);
    st.unsure = partner === null;
    if (partner === null) { // not known now: leave everything as it is
        st.partnerKey = undefined;
        return;
    }
    st.partnerKey = partner?.key ?? null;
    const ours = partner ? [st, partner] : [st];
    const placed = ours.some((t) => t.joined || (t.half === 1 && (t.sz !== size || t.seen < 0))); // the one or the other, just now (registerChest)
    if (!placed) for (const t of ours) if (t.sz && t.sz < size) t.half = undefined; // paired by itself: which half is it? Nobody can say

    if (partner) {
        if (partner.key < st.key) return; // the partner runs this double chest
        if (partner.seen > st.seen) adoptState(st, partner); // its state is newer (e.g. our chunk was unloaded)
    }

    // Another size: what we know moves with our slots. The half that was placed first has slots 0–26, the other one 27–53.
    const items = snapshot(container);
    let sizeShift = 0;
    if (sizeChanged) st.dirty = true;
    if (st.sz && size !== st.sz) {
        const known = size > st.sz ? placed : st.half !== undefined;
        if (size < st.sz) {
            if (st.half === 1) sizeShift = size - st.sz;
            st.half = 0; // single again
        }
        if (!known) {
            // Nobody can say which half is ours. A command has put a chest beside it, or the game itself did it: now and then it takes
            // a double chest over the border of a chunk apart and pairs it again later (mojira MCPE-176891). So we begin anew, and
            // what lies there now stays as it is (reconcile, as after a change of the rules).
            st.slots = new Map();
            st.transit = [];
            [st.sz, st.d] = [size, undefined];
        }
    }
    const hold = cursorHolds(ctx.watchers);
    // Extra ticks while someone watches: skip the full reconcile when nothing visibly changed
    // (a same-slot change of name/lore/wear is picked up by the next regular poll).
    const sig = quickSignature(items, hold);
    if (!ctx.regular && !sizeChanged && sig === st.lastSig) return;
    for (const t of ours) t.joined = false; // that was about this look
    const { info, busy } = cursorInfo(st, hold);
    // Partial downgrades put items into other slots: only on regular polls, and not while a
    // viewer is dragging something (it could land in the slot they are about to click).
    const partialOk = !!ctx.regular && !busy && !(st.noRoomUntil > now && container.emptySlotsCount === 0);
    const { changed, downgraded } = reconcile(st, items, now, logicOptions(st, container, sizeShift, info, partialOk));
    if (changed) st.dirty = true;
    st.lastSig = quickSignature(items, hold); // items[] now reflects this reconcile's downgrades
    if (downgraded) downgradeEffects(block);
    if (partner) mirror(st, partner);
}

function mirror(st, partner) {
    if (sameState(st, partner)) partner.seen = st.seen; // nothing to write
    else adoptState(partner, st);
}

function tick() {
    if (!ready) {
        init();
        if (!ready) return;
    }
    const now = system.currentTick;
    const phase = now % CONFIG.pollIntervalTicks;
    const watched = registry.size ? watchedChests(now) : undefined;
    for (const st of [...registry.values()]) {
        const regular = st.phase === phase;
        const watchers = watched?.get(st.key);
        if ((!regular && !watchers) || !registry.has(st.key)) continue;
        try {
            processChest(st, now, { regular, watchers });
        } catch (e) {
            console.warn(`${LOG} Error processing ${st.key}: ${e}`);
        }
    }
    flushDirty();
    if (now % 2 === 0) eyes.tick(now); // also when the last of the chests below has just gone
    if (tricks.all.size) {
        const turn = now % POLL_TICKS;
        for (const t of [...tricks.all.values()]) {
            if (t.phase !== turn) continue;
            try {
                checkTrick(t, now);
            } catch (e) {
                console.warn(`${LOG} Error processing ${t.key}: ${e}`);
            }
        }
        if (now % 2 === 0) playTricks(now);
        if (now % 20 === 0) bite.tidy(now);
    }
    faces.tick(now);
    if (pendingDrops.length) prunePendingDrops();
    if (prankUse.size) prunePrankUse();
    trackHeldPrankItems(now);
    if (pendingBooks.size && now % 40 === 0) retryPendingBooks();
}

// ── Admin commands: /scriptevent prankchest:<cmd> [args] ───────────────────────
//   prankchest:delay <ticks>   set downgrade delay (default 1000)
//   prankchest:status          show counts
//   prankchest:debug off       ends the verbose log that 0.6.2 and older could switch on
//   prankchest:scan [radius]   list the chests around the player (prank or not) and the held item
function reply(ev, msg) {
    const src = ev.sourceEntity;
    try {
        if (src && src.typeId === "minecraft:player") {
            src.sendMessage(`§7${LOG} ${msg}`);
            return;
        }
    } catch { /* fall through */ }
    console.warn(`${LOG} ${msg}`);
}

system.afterEvents.scriptEventReceive.subscribe((ev) => {
    if (!ev.id.startsWith("prankchest:")) return;
    if (ev.id === EVENT_HELLO) {
        if (ev.sourceType === ScriptEventSource.Server) guard.heard(ev.message); // from a script, not typed by a player
        return;
    }
    // like the /prankchest: commands: what a script runs "as" a player is not held to that player's rights
    if (ev.sourceEntity?.typeId === "minecraft:player" && !isAdmin(ev.sourceEntity)) return;
    if (!ready) init();
    if (!ready) return;
    const cmd = ev.id.slice("prankchest:".length);
    const arg = (ev.message ?? "").trim();
    if (cmd === "delay") {
        const n = Number(arg);
        if (!Number.isInteger(n) || n < 1) {
            reply(ev, `delay = ${settings.delay} ticks. Usage: /scriptevent prankchest:delay <ticks>`);
            return;
        }
        settings.delay = Number(validValue(optionById("delay"), n) ?? settings.delay); // ≤ 24 h, like what gets saved
        saveSettings();
        reply(ev, `delay set to ${settings.delay} ticks (${durationText(settings.delay)})`);
    } else if (cmd === "debug") {
        if (arg !== "off" || !settings.debug || isProbe(ev.message)) return; // a probe is meant for copies before 0.5.2
        settings.debug = false;
        saveSettings();
        reply(ev, "debug off");
    } else if (cmd === "sound") {
        const a = arg.toLowerCase();
        if (!["on", "off", "true", "false", "1", "0"].includes(a)) {
            reply(ev, `downgrade sound ${settings.sound ? "on" : "off"}. Usage: /scriptevent prankchest:sound on|off`);
            return;
        }
        settings.sound = a === "on" || a === "true" || a === "1";
        saveSettings();
        reply(ev, `downgrade sound ${settings.sound ? "on" : "off"}`);
    } else if (cmd === "status") {
        reply(ev, statusText());
    } else if (cmd === "scan") {
        const r = Math.min(16, Math.max(1, Number.parseInt(arg, 10) || 8));
        const src = ev.sourceEntity;
        const players = src && src.typeId === "minecraft:player" ? [src] : world.getAllPlayers();
        for (const p of players) reply(ev, scanText(p, r));
    }
});

/** How many chests there are, by kind; the newer kinds only if there are any. */
function countText() {
    const n = { bite: 0, shuffle: 0, later: 0 };
    for (const t of tricks.all.values()) n[t.kind ?? "later"]++;
    return `${registry.size} prank chest(s)${n.bite ? `, ${n.bite} biting` : ""}${n.shuffle ? `, ${n.shuffle} shuffling` : ""}` +
        `${n.later ? `, ${n.later} of a later version` : ""}`;
}

function statusText() {
    // stacks counted like the P-Book (summary): both halves of a double P-chest hold the same state. While P-Chests are off nothing
    // waits, whatever the record of a chest says that nobody has been at since the world was played with 0.6.3
    const { waiting, bite, shuffle } = summary();
    return `v${VERSION}: ${countText()}, ${settings.worse ? `${waiting} stack(s) waiting` : "prank chests switched off"}, delay ${settings.delay} ticks ` +
        `(${durationText(settings.delay)}), sound ${settings.sound ? "on" : "off"}, ` +
        `downgrades ${stats.downgrades}, drops swapped ${stats.dropsConverted}; ` +
        (bite ? `biting ${settings.bite ? "on" : "off"}: bites ${stats.bites}, licks ${stats.licks}, eyes shown ${stats.peeks}; ` : "") +
        (shuffle ? `shuffling ${settings.shuffle ? "on" : "off"}: shuffles ${stats.shuffles}; ` : "") +
        `prank item uses ${stats.interact}, placed ${stats.placed} (${stats.placedByHeldItem} by held item, ` +
        `${stats.placedByLastItem} by last item); books given ${stats.booksGiven}, opened ${stats.bookOpens}, ` +
        `chest checks ${stats.inspects}; watched now: ${watchedChests(system.currentTick).size}`;
}

const SCAN_WORDS = { worse: " PRANK", bite: " BITING", shuffle: " SHUFFLING" };

/** Chests within r blocks (y ± 3) of the player; ours are marked. */
function scanText(p, r) {
    const c = p.location;
    const found = [];
    for (let dx = -r; dx <= r; dx++) {
        for (let dy = -3; dy <= 3; dy++) {
            for (let dz = -r; dz <= r; dz++) {
                let b;
                try {
                    b = p.dimension.getBlock({ x: Math.floor(c.x) + dx, y: Math.floor(c.y) + dy, z: Math.floor(c.z) + dz });
                } catch { continue; }
                if (!b || !/chest$/.test(b.typeId)) continue;
                const cont = getContainer(b);
                let stacks = 0;
                if (cont) for (let i = 0; i < cont.size; i++) if (cont.getItem(i)) stacks++;
                found.push(`${b.typeId.replace("minecraft:", "")} ${fmtLoc(b.location)}${SCAN_WORDS[kindAt(blockKey(b)) ?? ""] ?? ""} ` +
                    `(${cont?.size ?? "?"} slots, ${stacks} stacks)`);
            }
        }
    }
    return `held ${heldTypeId(p)}; ${found.length} chest(s) within ${r}: ${found.join("; ") || "none"}`;
}

// ── P-Book and rights ──────────────────────────────────────────────────────────
// Operators (the host of a local world, a Realm's owner, ops on a server) get the book once
// automatically and can give it to anyone; everyone holding it can read the rules; only
// operators see the delay/settings, the counters and the chest check.
function isAdmin(player) {
    try {
        if (player.playerPermissionLevel === PlayerPermissionLevel.Operator) return true;
    } catch { /* not a player */ }
    try {
        return player.commandPermissionLevel >= CommandPermissionLevel.GameDirectors;
    } catch {
        return false;
    }
}

/** How many chests of each kind, and stacks waiting for a downgrade, each double chest counted once. */
function summary() {
    let waiting = 0, bite = 0, shuffle = 0;
    for (const t of tricks.all.values()) {
        if (t.kind === "bite") bite++;
        else if (t.kind === "shuffle") shuffle++;
    }
    for (const st of registry.values()) {
        if (st.partnerKey && st.partnerKey < st.key) continue; // the partner runs (and counts) it
        for (const e of st.slots.values()) if (pendingCount(e)) waiting++;
    }
    return { chests: registry.size, waiting, bite, shuffle };
}

const nameCache = new Map();
/** Item id → RawMessage of its name in the reader's language. */
function nameOf(id) {
    let n = nameCache.get(id);
    if (!n) {
        try {
            n = { translate: new ItemStack(id, 1).localizationKey };
        } catch {
            n = { text: id.replace(/^minecraft:/, "") };
        }
        nameCache.set(id, n);
    }
    return n;
}

const book = createBook({
    settings, saveSettings, switchTo, isAdmin, summary, nameOf,
    working: () => guard.role() === "working",
    version: VERSION,
    asleep: () => guard.role() === "asleep",
    table: () => DOWNGRADES,
    targets,
    log: (m) => debug(m),
    onShow: (page) => {
        stats.formsShown++;
        debug(`form ${page}`);
    },
});

/** Players whose P-Book didn't fit into the inventory: retried every 40 ticks. The player keeps the promise too (PROP_BOOK_WAITS):
 *  the world may be closed before there is room. */
const pendingBooks = new Set(); // player ids
let bookErrorWarned = false;

/**
 * As long as the automatic book is due (the first operator's, once per world), the next one that reaches an operator is that
 * one, whoever hands it over: or it would come once more. Whoever was promised it when another operator was quicker gets one
 * all the same: they have read that it comes.
 */
function giveBook(player, by) {
    const automatic = !bookGiven() && guard.role() === "working" && isAdmin(player);
    let left = true;
    try {
        const inv = /** @type {any} */ (player.getComponent("minecraft:inventory"))?.container;
        const item = new ItemStack(BOOK_ITEM, 1);
        item.keepOnDeath = true;
        left = !inv || !!inv.addItem(item);
    } catch (e) {
        // not a full inventory: the item couldn't be made or added (a game without it?) — retrying won't help, and
        // "your inventory is full" would be wrong; warn once per session
        if (!bookErrorWarned) console.warn(`${LOG} Could not give the P-Book: ${e}`);
        bookErrorWarned = true;
        pendingBooks.delete(player.id);
        return false;
    }
    try {
        if (left) {
            const first = !pendingBooks.has(player.id);
            pendingBooks.add(player.id);
            if (first) {
                player.setDynamicProperty(PROP_BOOK_WAITS, true);
                player.sendMessage(tr("prankchest.book.full"));
            }
        } else {
            pendingBooks.delete(player.id);
            player.setDynamicProperty(PROP_BOOK_WAITS, undefined);
            stats.booksGiven++;
            // the automatic book counts as given only once it is really in the inventory
            if (automatic) world.setDynamicProperty(PROP_BOOK_GIVEN, true);
            player.sendMessage(tr(automatic ? "prankchest.book.welcome" : "prankchest.book.got"));
        }
        if (by && by.id !== player.id) by.sendMessage(tr(left ? "prankchest.book.pending_for" : "prankchest.book.given_to", player.name));
    } catch { /* player left */ }
    return !left;
}

function retryPendingBooks() {
    for (const p of world.getAllPlayers()) if (pendingBooks.has(p.id)) giveBook(p);
}

function bookGiven() {
    try {
        return world.getDynamicProperty(PROP_BOOK_GIVEN) === true;
    } catch {
        return true; // can't tell: don't hand out books
    }
}

/**
 * The first operator to join gets the book, once per world. With a full inventory it stays
 * pending (and is offered again on the next join) until it really arrives.
 */
function autoGiveBook(player) {
    if (bookGiven() || !isAdmin(player)) return false;
    giveBook(player);
    return true;
}

/** Two seconds after a player joined (later if this copy doesn't know yet whether it works). */
function welcome(player) {
    if (!ready) init();
    try {
        if (!player.isValid) return;
        if (guard.role() === "checking") system.runTimeout(() => welcome(player), 10);
        else if (guard.role() === "asleep") tellOldVersion(player);
        else if (ready) {
            if (!autoGiveBook(player) && player.getDynamicProperty(PROP_BOOK_WAITS)) giveBook(player); // still owed to them
            confirmVersion(player);
        }
    } catch { /* player left */ }
}

world.afterEvents.playerSpawn.subscribe((ev) => {
    if (!ev.initialSpawn) return;
    system.runTimeout(() => welcome(ev.player), 40);
});

/** The book was used in the air (touch: the "Read" button). */
world.afterEvents.itemUse.subscribe((ev) => {
    if (ev.itemStack?.typeId !== BOOK_ITEM || !ready) return;
    if (bookDebounced(ev.source)) return;
    stats.bookOpens++;
    book.openMain(ev.source);
});

const lastBookUse = new Map(); // player id → tick the book was last opened
const lastBookTap = new Map(); // player id → tick of the last book-on-block event (held-button repeats too)
function bookDebounced(player) {
    const t = lastBookUse.get(player.id);
    const now = system.currentTick;
    if (t !== undefined && now - t < 10) return true;
    lastBookUse.set(player.id, now);
    return false;
}

/**
 * The book used on a block (before-event, read-only): an operator tapping a chest gets the
 * chest check instead of opening it; anyone tapping another block gets the book (touch
 * screens have no "use in the air" for many players). A non-operator's tap on a chest opens
 * the chest as usual — the book never tells them anything about chests.
 */
function bookOnBlock(ev) {
    const p = ev.player;
    const isChest = ev.block.typeId === CHEST;
    if (isChest && !isAdmin(p)) return;
    ev.cancel = true;
    // One open per press: isFirstEvent is false for held-button repeats (and always false for
    // GameTest simulated players), so a tap also counts when the last one was > 10 ticks ago.
    const now = system.currentTick;
    const last = lastBookTap.get(p.id);
    lastBookTap.set(p.id, now);
    const fresh = ev.isFirstEvent || last === undefined || now - last > 10;
    if (!fresh || bookDebounced(p)) return;
    const block = ev.block;
    system.run(() => {
        try {
            if (isChest) {
                stats.inspects++;
                book.openInspect(p, inspectInfo(block, p));
            } else {
                stats.bookOpens++;
                book.openMain(p);
            }
        } catch (e) {
            console.warn(`${LOG} P-Book: ${e}`);
        }
    });
}

/**
 * Does one of our chests stand beside it? The other half is one of the four, also of a chest that a command has turned.
 * @param {(key: string) => unknown} [ours]
 */
function besideOurs(block, ours = kindAt) {
    const { x, y, z } = block.location;
    return BESIDE.some(([dx, dz]) => !!ours(makeKey(block.dimension.id, x + dx, y, z + dz)));
}

/** What the chest check shows this player for the chest at `block`. @returns {import("./book.js").ChestInfo} */
function inspectInfo(block, player) {
    const key = blockKey(block);
    const self = registry.get(key);
    const container = getContainer(block);
    const double = !!container && container.size > 27;
    const other = double ? otherHalf(block, container) : undefined;
    const partner = other ? registry.get(blockKey(other)) : undefined;
    const runner = self && partner ? (partner.key < self.key ? partner : self) : (self ?? partner);
    const here = kindAt(key), there = other ? kindAt(blockKey(other)) : undefined;
    /** @type {import("./book.js").ChestInfo} */
    const info = {
        prank: !!runner, double, unsure: other === null && (here === "shuffle" || besideOurs(block)), both: !!self && !!partner, loaded: !!runner?.slots, waiting: 0, settled: 0, nextIn: undefined,
        here, there, quietHere: here && whyQuiet(here, block, settings), quietThere: there && whyQuiet(there, other, settings),
    };
    if (!runner?.slots) return info;
    const now = system.currentTick;
    let next = Infinity;
    for (const e of runner.slots.values()) {
        if (pendingCount(e)) info.waiting++;
        else info.settled++;
        for (const part of e.parts ?? []) if (part.due !== SETTLED && part.due < next) next = part.due;
    }
    // what no rule touches isn't tracked, but it lies there too: grass blocks (what most blocks become), shulker boxes, spawn eggs
    if (container) for (const it of snapshot(container)) if (it && !isDowngradable(it.typeId)) info.settled++;
    if (next !== Infinity) info.nextIn = Math.max(0, Math.min(next - now, settings.delay));
    return info;
}

system.beforeEvents.startup.subscribe((ev) => {
    try {
        const failed = registerCommands(ev.customCommandRegistry, {
            asleep: () => guard.role() === "asleep",
            asleepText: () => {
                const why = guard.why();
                return why?.kind === "newer" ? newerVersionText(why.version) : oldVersionText();
            },
            tellAsleep: (p) => {
                const why = guard.why();
                p.sendMessage(why?.kind === "newer" ? tr("prankchest.two.newer", VERSION, why.version) : tr("prankchest.two.chat", VERSION));
            },
            giveBook: (p, by) => giveBook(p, by),
            openSettings: (p) => {
                stats.bookOpens++;
                book.openSettings(p, undefined);
            },
            setDelay: (ticks, p) => {
                settings.delay = ticks;
                saveSettings();
                p?.sendMessage(tr("prankchest.delay.set", durationRaw(ticks)));
            },
            setSound: (on, p) => {
                settings.sound = on;
                saveSettings();
                p?.sendMessage(tr(on ? "prankchest.settings.sound.on" : "prankchest.settings.sound.off"));
            },
            delayUsage: (p) => p.sendMessage(tr("prankchest.delay.usage", durationRaw(settings.delay))),
            soundState: (p) => p.sendMessage(tr(settings.sound ? "prankchest.settings.sound.on" : "prankchest.settings.sound.off")),
            status: () => statusText(),
            scan: (p, r) => scanText(p, r),
            delayFromAmount,
            units: Object.keys(COMMAND_UNITS),
            delayText: durationText,
            currentDelay: () => settings.delay,
            currentSound: () => settings.sound,
            errorMessage: (p, k) => p.sendMessage(tr(k)),
            isAdmin,
        });
        // with two versions in a world the upper one in the list has them
        if (failed.length) console.warn(`${LOG} v${VERSION} doesn't have the /prankchest: commands, another version of Prank Chest in this world does (${failed[0]})`);
    } catch (e) {
        console.warn(`${LOG} Could not register the /prankchest: commands: ${e}`);
    }
});

// ── Init ───────────────────────────────────────────────────────────────────────
function init() {
    if (ready || guard.role() === "asleep") return;
    // Fail closed: in Script API 2.x early execution (before worldLoad) world reads throw; never
    // start with an empty registry or default settings that would later overwrite saved ones.
    try {
        world.getDynamicPropertyIds();
    } catch {
        return;
    }
    loadSettings();
    buildDowngrades();
    loadRegistry();
    ready = true;
    // console.log = info level: not shown as a warning in the player's content log.
    console.log(`${LOG} v${VERSION} loaded — ${countText()}, delay ${settings.delay} ticks`);
    guard.start(); // no chest changes before it says so
}

// Script API 2.x runs this module before the world exists ("early execution"): subscribing and
// system.runInterval are allowed then, world reads are not — so everything starts on worldLoad.
world.afterEvents.worldLoad.subscribe(() => init());
system.runInterval(tick, 1);

// Exposed for the end-to-end test build (tests/e2e). Not used by the game itself.
export const __internals = {
    registry, tricks, kindAt, place, settings, stats, pendingDrops, init, saveSettings, switchTo, loadSettings, migrateLegacyRegistry, registerChest,
    isReady: () => ready,
    guard, eyes, faces, bite, shuffle, awake,
    whyQuiet: (kind, block) => whyQuiet(kind, block, settings),
    setMarkersEnabled: (on) => { markersEnabled = on; },
    isAdmin, giveBook, autoGiveBook, welcome, confirmVersion, inspectInfo, summary, nameOf, book, statusText, scanText,
    lastSound: () => lastSound,
    BOOK_ITEM, PROP_BOOK_GIVEN,
    pendingBooks: () => pendingBooks,
    downgrades: () => DOWNGRADES,
    targets,
    isBlock,
    downgradeSkipped: () => SKIPPED,
    watched: () => watchedChests(system.currentTick),
    viewers,
    noteViewer,
    scheme: () => SCHEME,
    makeKey,
    PRANK_ITEM,
    SETTLED,
};
