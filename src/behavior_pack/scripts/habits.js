// The rules of the chests that bite and shuffle: whom, when, how often, how far. Pure, no Minecraft imports. Times in ticks.

export const RULES = {
    // the eye of the biting chest
    near: 7, //            blocks: it looks out only when somebody is that close …
    seen: 40, //           degrees from the middle of the view: closer than this, somebody looks at the chest …
    unseen: 55, //         … further than this, nobody does (in between: whatever it was)
    unseenFor: 25, //      … and when none of those near has looked for this long
    out: [70, 160], //     how long it looks out
    pause: [160, 500], //  and how long it hides afterwards
    looks: [2, 4], //      how often in one visit; then it keeps still …
    away: 1200, //         … until somebody taps the chest or nobody has been near for this long

    // the bite
    snap: 8, //            from the tap to the snap of the jaws
    show: 22, //           from the tap until the chest is a chest again
    reach: 3.4, //         blocks from the chest's middle to the feet: from further away it snaps at the air
    damage: 1, //          the jolt of half a heart, given back in the same tick …
    safeHealth: 6, //      … and none for anybody with three hearts or less
    push: 0.45, //         speed for each free block behind the player: about 0.8 blocks
    calm: [6000, 24000], // no biting chest touches somebody for this long after a bite: 5 to 20 minutes
    heard: 16, //          blocks: so far the snap can be heard, and whoever hears it reads "Chomp!" too

    // the bone
    lick: 34, //           how long it licks
    friend: 24000, //      no biting chest touches them for this long: a Minecraft day
    enough: 200, //        with the bone still in the hand it opens for this long after the lick

    // the shuffle
    far: 16, //            blocks: whoever is closer than this must not be looking …
    unseenToShuffle: 30, // … and must not have looked for this long
    chew: 26, //           how long it rattles afterwards

    held: 10, //           a button that stays down is heard again within this time: still the same press
};

/** No biting chest leaves anybody alone for longer: a time further ahead comes from a world that was put back to an earlier day. */
const LONGEST_CALM = Math.max(RULES.calm[1], RULES.friend);

/** Nobody is pushed onto or into these: they hurt, make a push longer, give way, set something off or break. */
export const TRICKY = /lava|fire|magma|cactus|berry_bush|wither_rose|powder_snow|dripstone|dripleaf|:web$|portal|gateway|water|bubble_column|ice$|slime|honey_block|scaffolding|pressure_plate|trip_wire|sculk|farmland|turtle_egg/;

/**
 * With one of these in the hand (or with nothing) a chest opens for somebody who sneaks. With anything else the game opens nothing
 * (bots have tried every item that isn't a block or a spawn egg: tests/e2e/bot/research/sneak_all.mjs; run_kinds.mjs goes on trying
 * a few). A shovel opens it in 1.21.100 and no longer in 1.26.13; it stays here for all versions: a chest that is open and nobody
 * knows would be worse than one that counts as open until they look elsewhere.
 */
export const OPENS_SNEAKING = /^minecraft:(\w+_(axe|hoe|shovel)|shears|honeycomb)$/;

/** @param {number[]} range from, to */
export const between = (range, random = Math.random) => Math.round(range[0] + (range[1] - range[0]) * random());

/** Degrees between where somebody looks (a unit vector) and the target. */
export function angleTo(head, view, target) {
    const d = [target.x - head.x, target.y - head.y, target.z - head.z], len = Math.hypot(...d);
    if (len < 0.01) return 0;
    const cos = (d[0] * view.x + d[1] * view.y + d[2] * view.z) / len;
    return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI;
}

/**
 * How many blocks a ray enters on its way from one place to the other. That is what getBlockFromRay counts with `maxDistance`
 * (measured on four versions of the server): it is no distance, a slanting ray enters up to twice as many blocks as it is long.
 */
export const blocksEntered = (from, to) => Math.abs(Math.floor(to.x) - Math.floor(from.x)) + Math.abs(Math.floor(to.y) - Math.floor(from.y)) + Math.abs(Math.floor(to.z) - Math.floor(from.z));

/** Whoever lives in the biting chest is shy: looks out while nobody looks, hides at once when somebody does. */
export class Shy {
    constructor(now, random = Math.random) {
        this.random = random;
        this.out = false;
        this.until = 0;
        /** @type {number | undefined} */
        this.unseenSince = undefined;
        this.lastNear = now;
        this.newVisit(now);
    }

    /** Somebody comes along, or has just tapped the chest: a few looks again, the first one soon. */
    newVisit(now) {
        this.looks = between(RULES.looks, this.random);
        this.next = now + Math.round(between(RULES.pause, this.random) / 4);
    }

    /** It has been tapped: whoever looked out is gone, and curious again. */
    tapped(now) {
        this.out = false;
        this.newVisit(now);
        this.next = now + between(RULES.pause, this.random);
    }

    /**
     * @param {number} now
     * @param {number[]} angles how many degrees off the chest everybody near looks; [] = nobody is near
     * @param {() => boolean} may nothing holds it back, and one of them could see it. Asked only while it is out or about to be
     * @returns {"peek" | "shut" | undefined} what is to be seen from now on; undefined = nothing changes
     */
    step(now, angles, may) {
        const watched = angles.some((a) => a < (this.out ? RULES.seen : RULES.unseen));
        if (angles.length) {
            if (now - this.lastNear >= RULES.away) this.newVisit(now);
            this.lastNear = now;
        }
        if (watched || !angles.length) this.unseenSince = undefined;
        else this.unseenSince ??= now;
        if (this.out) {
            if (this.unseenSince !== undefined && now < this.until && may()) return undefined;
            this.out = false;
            this.next = now + between(RULES.pause, this.random);
            return "shut";
        }
        if (this.unseenSince === undefined || this.looks <= 0 || now < this.next || now - this.unseenSince < RULES.unseenFor) return undefined;
        if (!may()) {
            this.next = now + RULES.unseenFor; // no need to ask every time
            return undefined;
        }
        this.out = true;
        this.looks--;
        this.until = now + between(RULES.out, this.random);
        return "peek";
    }
}

/**
 * How far a bitten player can be pushed without landing in trouble: 0, 1 or 2 blocks.
 * @param {number} way how far it is to the nearest wall behind them
 * @param {(blocks: number) => boolean} ground is there a floor so far behind them that is safe to stand on?
 */
export function room(way, ground) {
    if (!ground(0)) return 0; // on ice every push goes on and on
    let free = 0;
    for (const d of [1, 2]) {
        if (way < d + 0.2 || !ground(d - 0.5) || !ground(d)) break;
        free = d;
    }
    return free;
}

// ── What the world remembers about a player ─────────────────────────────────────
//   {"v":1,"calm":<tick>,"told":["bite"]}
//   calm = until then no biting chest touches them; told = the hints they have read. Whatever a later version adds is kept.

/** @typedef {{ calm: number, told: string[], more: Record<string, any> }} You */

/** @returns {You} calm 0 = none */
export function readYou(raw, now) {
    let o;
    try {
        o = JSON.parse(raw);
    } catch { /* nothing there yet, or nothing we can read */ }
    if (typeof o !== "object" || o === null || Array.isArray(o)) o = {};
    const { calm, told, ...more } = o;
    return {
        calm: Number.isFinite(calm) && calm > now && calm - now <= LONGEST_CALM ? calm : 0,
        told: Array.isArray(told) ? told.filter((t) => typeof t === "string") : [],
        more,
    };
}

/** @param {You} you */
export function writeYou(you) {
    const { calm, told, more } = you;
    return JSON.stringify({ v: 1, ...more, ...(calm ? { calm } : {}), ...(told.length ? { told } : {}) });
}
