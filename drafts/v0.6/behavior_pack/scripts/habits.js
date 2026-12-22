// When the one who lives in the chest looks out, bites or leaves you alone. Pure: no Minecraft imports. Times in ticks.

export const RULES = {
    seen: 40, // degrees from the middle of the view: closer than this, somebody looks at the chest …
    unseen: 55, // … further than this, nobody does (in between: whatever it was)
    near: 7, // blocks: it looks out only when somebody is that close
    unseenFor: 25, // nobody has looked for this long
    out: [70, 160], // how long it looks out
    pause: [160, 500], // and how long it hides afterwards
    snap: 8, // from the tap to the snap of the jaws
    show: 22, // from the tap until the chest is a chest again
    reach: 3.4, // blocks from the chest's middle to the feet: further away it snaps at the air
    damage: 1, // half a heart …
    safeHealth: 6, // … and none for anybody with three hearts or less
    calm: 3600, // it lets you be for this long after a bite
    again: 0.5, // later on: the chance that a tap ends in a bite
};

const between = (range, random) => Math.round(range[0] + (range[1] - range[0]) * random());

/** Degrees between where somebody looks (a unit vector) and the target. */
export function angleTo(head, view, target) {
    const d = [target.x - head.x, target.y - head.y, target.z - head.z], len = Math.hypot(...d);
    if (len < 0.01) return 0;
    const cos = (d[0] * view.x + d[1] * view.y + d[2] * view.z) / len;
    return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI;
}

/** Somebody shy: looks out while nobody looks, hides at once when somebody does. */
export class Shy {
    constructor(now = 0, random = Math.random) {
        this.random = random;
        this.out = false;
        this.unseenSince = undefined;
        this.next = now + between(RULES.pause, random) / 4; // the first time comes soon
        this.until = 0;
    }
    /** angles = degrees for everybody around, near = somebody is close enough. Returns "peek", "shut" or undefined. */
    step(now, angles, near) {
        const watched = angles.some((a) => a < (this.out ? RULES.seen : RULES.unseen));
        if (watched) this.unseenSince = undefined;
        else this.unseenSince ??= now;
        if (this.out) {
            if (!watched && near && now < this.until) return undefined;
            this.out = false;
            this.next = now + between(RULES.pause, this.random);
            return "shut";
        }
        if (watched || !near || now < this.next || now - this.unseenSince < RULES.unseenFor) return undefined;
        this.out = true;
        this.until = now + between(RULES.out, this.random);
        return "peek";
    }
}

/** Whom it bites: everybody once, then it leaves them alone for a while, then now and again. */
export class Appetite {
    constructor(random = Math.random) {
        this.random = random;
        this.met = new Map(); // player id → the tick until which it doesn't bite them
    }
    wants(id, now) {
        const calm = this.met.get(id);
        return calm === undefined || (now >= calm && this.random() < RULES.again);
    }
    bit(id, now) {
        this.met.set(id, now + RULES.calm);
    }
}

/**
 * How far a bitten player can be pushed without landing in trouble: 0, 1 or 2 blocks. `spot(x, y, z)` names a cell:
 * "free" (nothing in the way), "floor" (can be stood on) or anything else (a wall, a liquid, fire, …).
 */
export function room(from, dir, spot) {
    let free = 0;
    for (const d of [1, 2]) {
        const x = Math.floor(from.x + dir.x * d), y = Math.floor(from.y + 0.01), z = Math.floor(from.z + dir.z * d);
        if (spot(x, y, z) !== "free" || spot(x, y + 1, z) !== "free" || spot(x, y - 1, z) !== "floor") break;
        free = d;
    }
    return free;
}
