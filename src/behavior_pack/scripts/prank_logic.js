// Prank Chest — slot/timer state machine.
//
// Pure logic, no Minecraft imports: main.js feeds it container snapshots, and the Node
// unit tests in tests/unit feed it fake ones.
//
// A chest's state:
//   slots : Map<slot, Entry>   what we last saw in each tracked slot
//   limbo : LimboEntry[]       tracked items that recently left their slot (cursor moves,
//                              take-out-and-put-back); a reappearing stack reclaims its state
//   sz    : number             container size at the last reconcile (27 single / 54 double)
//   seen  : number             tick of the last reconcile (double chests: newest state wins)
//   d     : string|undefined   signature of the downgrade table this state was built with
//                              (undefined = saved by v0.3.1 or older). When it differs from the
//                              current one (addon update, or a game update that adds a tier),
//                              the next reconcile protects untracked items instead of pranking
//                              them: what was already in the chest is left alone.
//
// Entry: { id, n, due, f? }
//   id  typeId, n amount,
//   due tick when it gets downgraded, or SETTLED (-1) = already downgraded / protected:
//       it is left alone until the stack is replaced or grows with new items,
//   f   fingerprint (damage|name|enchantments) for non-stackable items such as tools,
//       so two swords swapped between slots keep their own states.
// Only items that can be downgraded are tracked at all.

export const SETTLED = -1;
export const LIMBO_TICKS = 200; // 10 s
const MAX_LIMBO = 64;

/** @typedef {{ id: string, n: number, due: number, f?: string }} Entry */
/** @typedef {Entry & { exp: number }} LimboEntry */
/** @typedef {{ slots: Map<number, Entry>, limbo: LimboEntry[], sz: number, seen: number, d?: string }} SlotState */
/** @typedef {{ typeId: string, amount: number }} ItemLike */

export function emptyState() {
    return { slots: new Map(), limbo: [], sz: 0, seen: 0, d: undefined };
}

/** Same slots/limbo/size (ignores `seen`). */
export function sameState(a, b) {
    return stripSeen(serialize(a)) === stripSeen(serialize(b));
}

export function cloneState(st) {
    return {
        slots: new Map([...st.slots].map(([s, e]) => [s, { ...e }])),
        limbo: st.limbo.map((l) => ({ ...l })),
        sz: st.sz,
        seen: st.seen,
        d: st.d,
    };
}

/**
 * Mark the downgradable items in slots [0, protectBelow) as SETTLED, i.e. protect them.
 * Used when a new prank chest joins a normal chest that already holds items (that chest
 * was placed first, so it owns slots 0–26): only items stored after that get pranked.
 * Everything else starts untracked and is picked up as new by the next reconcile().
 */
export function baseline(st, items, now, o, protectBelow = items.length) {
    st.slots = new Map();
    for (let s = 0; s < Math.min(protectBelow, items.length); s++) {
        const it = items[s];
        if (!it || !o.isDowngradable(it.typeId)) continue;
        st.slots.set(s, entryOf(it, SETTLED, o));
    }
    st.limbo = [];
    st.sz = items.length;
    st.seen = now;
}

// ── serialisation (world dynamic property) ────────────────────────────────────
export function serialize(st) {
    const s = [];
    for (const [slot, e] of st.slots) s.push(e.f === undefined ? [slot, e.id, e.n, e.due] : [slot, e.id, e.n, e.due, e.f]);
    const l = st.limbo.map((e) => (e.f === undefined ? [e.id, e.n, e.due, e.exp] : [e.id, e.n, e.due, e.exp, e.f]));
    // `t` must stay last (stripSeen); `d` is omitted when undefined.
    return JSON.stringify({ v: 2, s, l, z: st.sz, d: st.d, t: st.seen });
}

export function deserialize(raw) {
    const st = emptyState();
    const data = JSON.parse(raw);
    for (const row of data?.s ?? []) {
        const [slot, id, n, due, f] = row;
        if (!Number.isInteger(slot) || typeof id !== "string" || !Number.isFinite(n) || !Number.isFinite(due)) continue;
        const e = { id, n, due };
        if (typeof f === "string") e.f = f;
        st.slots.set(slot, e);
    }
    for (const row of data?.l ?? []) {
        const [id, n, due, exp, f] = row;
        if (typeof id !== "string" || !Number.isFinite(n) || !Number.isFinite(due) || !Number.isFinite(exp)) continue;
        const e = { id, n, due, exp };
        if (typeof f === "string") e.f = f;
        st.limbo.push(e);
    }
    if (Number.isInteger(data?.z)) st.sz = data.z;
    if (Number.isFinite(data?.t)) st.seen = data.t;
    if (typeof data?.d === "string") st.d = data.d;
    return st;
}

// ── helpers ───────────────────────────────────────────────────────────────────
function entryOf(it, due, o) {
    const e = { id: it.typeId, n: it.amount, due };
    const f = o.fingerprint ? o.fingerprint(it) : undefined;
    if (f !== undefined) e.f = f;
    return e;
}

function sameKind(e, id, f) {
    return e.id === id && (e.f === undefined || f === undefined || e.f === f);
}

function itemMatchesEntry(it, e, o) {
    if (!it || it.typeId !== e.id || it.amount !== e.n) return false;
    const f = o.fingerprint ? o.fingerprint(it) : undefined;
    return e.f === undefined || f === undefined || e.f === f;
}

/**
 * When a chest pairs (27 → 54) or a double chest loses a half (54 → 27) the slot indices
 * of the remaining items may shift by 27. In Bedrock the half that was placed FIRST owns
 * slots 0–26 and the second one 27–53 (verified on BDS 1.26.13 for every direction), so
 * the caller usually knows the shift (o.sizeShift). Otherwise pick the shift that makes
 * most recorded entries line up with what is in the container now (ties: no shift).
 */
function remapForSize(slots, oldSize, newSize, items, o) {
    const delta = newSize - oldSize;
    if (typeof o.sizeShift === "number") {
        return o.sizeShift === 0 ? slots : new Map([...slots].map(([s, e]) => [s + o.sizeShift, e]));
    }
    const candidates = delta === 0 ? [0] : [0, delta];
    let best = 0, bestScore = -1;
    for (const off of candidates) {
        let score = 0;
        for (const [s, e] of slots) {
            const t = s + off;
            if (t >= 0 && t < newSize && itemMatchesEntry(items[t], e, o)) score++;
        }
        if (score > bestScore) {
            best = off;
            bestScore = score;
        }
    }
    if (best === 0) return slots;
    return new Map([...slots].map(([s, e]) => [s + best, e]));
}

/** Take a budget piece of exactly `want` items of kind (id, f), if there is one. */
function claimExact(pools, id, f, want) {
    for (const pool of pools) {
        const i = pool.findIndex((b) => b.n === want && sameKind(b, id, f));
        if (i >= 0) {
            const b = pool[i];
            pool.splice(i, 1);
            return { covered: want, due: b.due };
        }
    }
    return undefined;
}

/**
 * Take up to `want` items of kind (id, f) out of the budget pools, biggest pieces first.
 * @returns {{ covered: number, due: number } | undefined} due = state of the largest piece used
 */
function claimPieces(pools, id, f, want) {
    const pieces = [];
    for (const pool of pools) for (const b of pool) if (b.n > 0 && sameKind(b, id, f)) pieces.push({ pool, b });
    if (!pieces.length) return undefined;
    pieces.sort((a, b) => b.b.n - a.b.n);
    let need = want, best, bestTake = 0;
    for (const { pool, b } of pieces) {
        if (need <= 0) break;
        const take = Math.min(b.n, need);
        b.n -= take;
        need -= take;
        if (take > bestTake) {
            best = b;
            bestTake = take;
        }
        if (b.n <= 0) pool.splice(pool.indexOf(b), 1);
    }
    return { covered: want - need, due: best.due };
}

/**
 * Compare the recorded state with the current container contents, advance timers and
 * downgrade what is due.
 *
 * @param {SlotState} st
 * @param {(ItemLike|undefined)[]} items  snapshot, index = slot
 * @param {number} now                    system.currentTick
 * @param {{
 *   delay: number,
 *   isDowngradable: (typeId: string) => boolean,
 *   fingerprint?: (item: ItemLike) => string | undefined,
 *   downgrade: (slot: number, item: ItemLike) => (ItemLike | undefined),
 *   sizeShift?: number,
 *   scheme?: string,
 * }} o  downgrade() replaces the item in the container and returns the new item;
 *       sizeShift = how recorded slots move if the container size changed (see remapForSize);
 *       scheme = signature of the current downgrade table (see SlotState.d)
 * @returns {{ changed: boolean, downgraded: number }}
 */
export function reconcile(st, items, now, o) {
    const size = items.length;
    const before = serialize(st);
    const delay = o.delay;
    // The downgrade table changed since this state was saved: items we don't track yet were
    // put in under the old rules (e.g. blocks that only became downgradable now) — protect
    // them once instead of pranking them.
    const rescheme = o.scheme !== undefined && st.d !== o.scheme;

    let old = st.slots;
    if (st.sz && st.sz !== size) old = remapForSize(old, st.sz, size, items, o);

    const next = new Map();
    /** @type {Entry[]} */
    const released = []; // tracked items that left (or shrank out of) their slot this poll
    const fresh = [];
    const grown = [];

    for (const [s, e] of old) if (s < 0 || s >= size) released.push({ ...e });

    for (let s = 0; s < size; s++) {
        const it = items[s];
        const e = old.get(s);
        const f = it && o.fingerprint ? o.fingerprint(it) : undefined;
        if (e && it && sameKind(e, it.typeId, f)) {
            const ne = { id: it.typeId, n: it.amount, due: e.due };
            if (f !== undefined) ne.f = f;
            else if (e.f !== undefined) ne.f = e.f;
            next.set(s, ne);
            if (it.amount < e.n) released.push({ ...e, n: e.n - it.amount });
            else if (it.amount > e.n) grown.push([s, it.amount - e.n]);
        } else {
            if (e) released.push({ ...e });
            if (it && o.isDowngradable(it.typeId)) fresh.push(s);
        }
    }

    const limbo = st.limbo.filter((l) => l.exp > now);
    const pools = [released, limbo];

    // A stack that appeared in a slot: moved/split from elsewhere in the chest (or put
    // back within LIMBO_TICKS) keeps its state; anything else is new → timer starts.
    // Exact-size matches are handed out first (for every slot), so a partial claim can't
    // steal the piece that exactly matches a moved stack.
    const unresolved = [];
    for (const s of fresh) {
        const it = items[s];
        const f = o.fingerprint ? o.fingerprint(it) : undefined;
        const c = claimExact(pools, it.typeId, f, it.amount);
        if (c) next.set(s, entryOf(it, c.due, o));
        else unresolved.push([s, f]);
    }
    const grownLeft = [];
    for (const [s, g] of grown) {
        const e = next.get(s);
        if (!claimExact(pools, e.id, e.f, g)) grownLeft.push([s, g]);
    }
    for (const [s, f] of unresolved) {
        const it = items[s];
        const c = f === undefined ? claimPieces(pools, it.typeId, f, it.amount) : undefined; // tools must match exactly
        next.set(s, entryOf(it, c && c.covered === it.amount ? c.due : rescheme ? SETTLED : now + delay, o));
    }
    // A stack that grew: if the extra items came from elsewhere in the chest, nothing
    // new entered. Otherwise new items arrived: a protected/downgraded (SETTLED) stack
    // gets a fresh timer so the new items are pranked too; a running timer keeps going.
    for (const [s, g] of grownLeft) {
        const e = next.get(s);
        const c = claimPieces(pools, e.id, e.f, g);
        if ((!c || c.covered < g) && e.due === SETTLED && !rescheme && o.isDowngradable(e.id)) e.due = now + delay;
    }

    for (const r of released) {
        if (r.n > 0 && o.isDowngradable(r.id)) limbo.push({ ...r, exp: now + LIMBO_TICKS });
    }
    while (limbo.length > MAX_LIMBO) limbo.shift();

    let downgraded = 0;
    for (const [s, e] of [...next]) {
        if (e.due === SETTLED) {
            if (!o.isDowngradable(e.id)) next.delete(s);
            continue;
        }
        if (e.due - now > delay) e.due = now + delay; // delay lowered / clock jumped back
        if (now < e.due) continue;
        const out = o.downgrade(s, items[s]);
        if (!out) {
            next.delete(s); // could not replace it; it will be picked up as new next time
            continue;
        }
        downgraded++;
        if (o.isDowngradable(out.typeId)) next.set(s, entryOf(out, SETTLED, o));
        else next.delete(s); // end of the chain (brick, stone, stick, …): nothing left to protect
    }

    st.slots = next;
    st.limbo = limbo;
    st.sz = size;
    st.seen = now;
    if (o.scheme !== undefined) st.d = o.scheme;
    // `seen` changes every call; only report a change when something else did.
    const changed = serializeWithoutSeen(st) !== stripSeen(before);
    return { changed, downgraded };
}

function serializeWithoutSeen(st) {
    return stripSeen(serialize(st));
}

function stripSeen(json) {
    return json.replace(/,"t":-?\d+(\.\d+)?\}$/, "}");
}
