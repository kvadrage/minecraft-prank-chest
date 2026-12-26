// Who is there, where do they look, and who has which chest open: what the chests that bite and shuffle know about people.
// Also what the world remembers about each of them (habits.js, readYou).
import { world, system, GameMode, PlayerPermissionLevel } from "@minecraft/server";
import { OPENS_SNEAKING, RULES, angleTo, readYou, writeYou } from "./habits.js";
import { CHEST, blockKey, halves } from "./blocks.js";
import { makeKey } from "./keys.js";

const PROP_YOU = "prankchest:you"; // a property of the player

// With a chest window open nobody can turn the head or walk. There is no event for closing it that works in every game version
// and also after a death or a lost connection, so: whoever turns or walks has closed it. The view is compared with the one
// they had a second after the tap, not with the way to the chest: on a phone a finger opens a chest at the edge of the screen.
const OPEN_AFTER = 20;
const TURNED = 0.9995; // the cosine of not quite two degrees
const WALKED = 0.3; //    blocks

/** Somebody who has opened a chest (main.js), and what is added here. @typedef {{ player: any, dimId: string, x: number, y: number, z: number, since: number, sneaks?: boolean, then?: any, over?: boolean, closed?: boolean, mess?: boolean }} Viewer */
/** @typedef {{ x: number, y: number, z: number }} Place */
/** @typedef {{ player: any, dimId: string, at: Place, head: Place, view: Place, invisible: boolean }} Person */

export const middleOf = ({ x, y, z }) => ({ x: x + 0.5, y: y + 0.5, z: z + 0.5 });

/**
 * @param {{ viewers: Map<string, Viewer>, hasLeft: (v: Viewer, now: number) => boolean, closed: (v: Viewer) => void }} ctx
 *   closed: is told once when somebody has closed the chest they had opened
 */
export function createEyes({ viewers, hasLeft, closed }) {
    // Newer games also report a real close. A quick turn before OPEN_AFTER
    // is otherwise absorbed by the first sample. Leave the other paths intact
    // for older games, missing events, player death and lost connections.
    try {
        const after = /** @type {any} */ (world.afterEvents);
        after.blockContainerClosed?.subscribe((event) => {
            try {
                const v = viewers.get(event.closeSource?.entity?.id), b = event.block;
                if (!v || v.closed || !b || b.dimension.id !== v.dimId) return;
                if (b.typeId !== CHEST) return;
                const key = makeKey(v.dimId, v.x, v.y, v.z);
                if (halves(b).some((half) => blockKey(half) === key)) v.over = true;
            } catch { /* the player left or the block went away */ }
        });
    } catch { /* unavailable on older engines */ }

    let readAt = -1;
    /** @type {Person[]} */
    let people = [];

    /** Everybody except spectators, read once per tick. */
    function everybody() {
        if (readAt === system.currentTick) return people;
        readAt = system.currentTick;
        people = world.getAllPlayers().flatMap((player) => {
            try {
                if (player.getGameMode() === GameMode.Spectator) return [];
                return [{
                    player, dimId: player.dimension.id, at: player.location, head: player.getHeadLocation(), view: player.getViewDirection(),
                    invisible: !!player.getEffect("minecraft:invisibility"),
                }];
            } catch {
                return []; // just leaving
            }
        });
        return people;
    }

    /** Is anybody near this chest? */
    function near(cell, range) {
        return everybody().some((p) => p.dimId === cell.dimId && Math.abs(p.at.x - cell.x) < range && Math.abs(p.at.z - cell.z) < range && Math.abs(p.at.y - cell.y) < range);
    }

    /** Whoever is less than `range` blocks from this chest, and how many degrees off it they look. */
    function around(cell, range) {
        const m = middleOf(cell);
        return everybody().flatMap((p) => {
            const dx = p.at.x - m.x, dz = p.at.z - m.z;
            if (p.dimId !== cell.dimId || Math.abs(dx) >= range || Math.abs(dz) >= range || Math.hypot(dx, p.at.y - cell.y, dz) >= range) return [];
            return [{ ...p, angle: angleTo(p.head, p.view, m) }];
        });
    }

    /** Could they see this chest if they turned round, or does something stand in between? @param {Person} p */
    function sees(p, cell) {
        const m = middleOf(cell), way = { x: m.x - p.head.x, y: m.y - p.head.y, z: m.z - p.head.z }, far = Math.hypot(way.x, way.y, way.z) || 1;
        try {
            const hit = p.player.dimension.getBlockFromRay(p.head, { x: way.x / far, y: way.y / far, z: way.z / far },
                { maxDistance: Math.ceil(far) + 1, includePassableBlocks: false, includeLiquidBlocks: false });
            const l = hit?.block.location;
            return !!l && hit.block.typeId === CHEST && l.y === cell.y && Math.abs(l.x - cell.x) + Math.abs(l.z - cell.z) <= 1; // or its other half
        } catch {
            return false;
        }
    }

    /** @param {Viewer} v */
    function hasClosed(v, now) {
        if (hasLeft(v, now)) return true;
        try {
            const p = v.player;
            if (p.getComponent("minecraft:health")?.currentValue <= 0) return true;
            if (now - v.since < OPEN_AFTER) return false;
            const at = p.location, view = p.getViewDirection();
            v.then ??= { at, view };
            const { at: a, view: b } = v.then;
            return view.x * b.x + view.y * b.y + view.z * b.z < TURNED || Math.hypot(at.x - a.x, at.z - a.z) > WALKED;
        } catch {
            return true;
        }
    }

    /** What the world remembers about this player. */
    const you = (player) => readYou(player.getDynamicProperty(PROP_YOU), system.currentTick);

    return {
        near,
        around,
        sees,

        /**
         * The script hears this tap, but the game opens nothing: spectators, visitors, and whoever sneaks with most things in the
         * hand.
         */
        opensNothing: ({ player, itemStack }) => player.getGameMode() === GameMode.Spectator || player.playerPermissionLevel === PlayerPermissionLevel.Visitor ||
            (player.isSneaking && !!itemStack && !OPENS_SNEAKING.test(itemStack.typeId)),

        /** Every second tick. */
        tick(now) {
            for (const [id, v] of viewers) {
                if (!v.closed && (v.over || hasClosed(v, now))) {
                    v.closed = true;
                    closed(v);
                }
                if (v.closed && hasLeft(v, now)) viewers.delete(id);
            }
        },

        /**
         * Whoever taps a block, any block and with anything in the hand, has closed the chest they had open, also if they haven't
         * moved since: on a phone or with a controller that is quite usual. But not in the first moments: the button may still
         * be down, or the window isn't there yet.
         */
        taps(player) {
            const v = viewers.get(player.id);
            if (v && system.currentTick - v.since >= RULES.held) v.over = true;
        },

        /** Has anybody this chest open, no matter which half they tapped? */
        open(block) {
            if (!viewers.size) return false;
            const keys = halves(block).map(blockKey);
            for (const v of viewers.values()) if (!v.closed && !v.over && keys.includes(makeKey(v.dimId, v.x, v.y, v.z))) return true;
            return false;
        },

        /** For how many more ticks a bite or a bone has earned them some peace; 0 = none. */
        calm: (player) => Math.max(0, you(player).calm - system.currentTick),

        /** No biting chest touches them for so long. */
        leaveAlone(player, ticks) {
            player.setDynamicProperty(PROP_YOU, writeYou({ ...you(player), calm: system.currentTick + ticks }));
        },

        /** Biting has been switched on again: everybody who is here can be bitten at once. */
        endPeace() {
            for (const player of world.getAllPlayers()) {
                const y = you(player);
                if (y.calm) player.setDynamicProperty(PROP_YOU, writeYou({ ...y, calm: 0 }));
            }
        },

        /** A hint that everybody reads once in this world. */
        tell(player, hint, text) {
            try {
                const y = you(player);
                if (y.told.includes(hint)) return;
                player.sendMessage(text);
                player.setDynamicProperty(PROP_YOU, writeYou({ ...y, told: [...y.told, hint] }));
            } catch { /* they have left: next time */ }
        },
    };
}
