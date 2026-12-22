// Prank Chest — slot/timer state machine.
//
// Pure logic, no Minecraft imports: main.js feeds it container snapshots, and the Node
// unit tests in tests/unit feed it fake ones.
//
// The rule (decided by the user, 2026-11-28): items that are PUT INTO a prank chest and stay
// there for `delay` ticks are downgraded once. Items that just lie there are not touched
// again; taken out and put back (same chest or another one) they are downgraded again after
// the delay. Rearranging items inside the chest is not a new placement.
//
// A chest's state:
//   slots   : Map<slot, Entry>  what we last saw in each tracked slot
//   transit : TransitEntry[]    tracked items that left their slot onto the cursor of a player
//                               who has this chest open (a mouse drag inside the chest UI):
//                               they keep their state if they come back from that cursor.
//                               Anything else that leaves the chest forgets its state — coming
//                               back is a new placement.
//   sz      : number            container size at the last reconcile (27 single / 54 double)
//   seen    : number            tick of the last reconcile (double chests: newest state wins)
//   d       : string|undefined  signature of the downgrade table this state was built with
//                               (undefined = saved by v0.3.1 or older). When it differs from the
//                               current one (addon update, or a game update that adds a tier),
//                               the next reconcile protects untracked items instead of pranking
//                               them: what was already in the chest is left alone.
//
// Entry: { id, f?, parts }
//   id     typeId,
//   parts  [{ n, due, c? }] — the stack's items grouped by when they were put in: `due` is the
//          tick they get downgraded, or SETTLED (-1) = already downgraded / protected; `c` is
//          when a pending part was started. sum(parts.n) is the stack's amount. Items added
//          to a stack get a part of their own (or join a pending part started at most
//          `gap` ticks ago, whose due then moves to now + delay — nobody is downgraded early),
//          so a downgrade only ever hits the items whose time has come.
//   f      fingerprint (damage|name|lore|enchantments) for tools, and name|lore for renamed
//          stackables, so two look-alike items swapped between slots keep their own states.
// Only items that can be downgraded are tracked at all.
// Items leaving a stack are taken newest first (pending parts with the latest due first,
// SETTLED last): put 5 on top of a stack and take 5 off → you took the 5 you added.

export const SETTLED = -1;
/** Transit is forgotten this long after the last poll a viewer's cursor still held it. */
export const TRANSIT_TICKS = 600;
/** Items added within this many ticks of a pending part join it (capped at delay / 2). */
const MERGE_GAP_MAX = 200;
/** At most this many pending parts per stack (the closest ones are merged, into the later due). */
export const MAX_PENDING_PARTS = 8;
const MAX_TRANSIT = 64;
const NO_CURSOR = { holding: 0, gained: 0, lost: 0 };

/** Key of an item kind for cursor bookkeeping: typeId, plus the fingerprint if it has one. */
export const kindKey = (id, f) => (f === undefined ? id : `${id}|${f}`);

/**
 * Cursor bookkeeping for one chest: `hold` = per watching player, how many items of each kind
 * their cursor holds now; `prev` = the same from the chest's previous reconcile. Returns what
 * reconcile() needs per kind. When two players' cursors hold (or held) the same kind, nobody
 * can tell whose items are whose, so that kind gets no transit at all: those items count as
 * having left the chest (a re-placement is pranked rather than wrongly protected).
 * @param {Map<string, Map<string, number>>} hold
 * @param {Map<string, Map<string, number>> | undefined} prev
 * @returns {{ info: CursorInfo, busy: boolean }}
 */
export function cursorDeltas(hold, prev) {
    const info = new Map();
    const owners = new Map();
    let busy = false;
    for (const m of [hold, prev ?? new Map()]) {
        for (const [pid, kinds] of m) {
            for (const [k, n] of kinds) {
                if (n <= 0) continue;
                if (!owners.has(k)) owners.set(k, new Set());
                owners.get(k).add(pid);
            }
        }
    }
    for (const kinds of hold.values()) for (const n of kinds.values()) if (n > 0) busy = true;
    for (const [k, who] of owners) {
        if (who.size > 1) {
            info.set(k, { holding: 0, gained: 0, lost: 0 });
            continue;
        }
        const pid = [...who][0];
        const a = hold.get(pid)?.get(k) ?? 0, b = prev?.get(pid)?.get(k) ?? 0;
        info.set(k, { holding: a, gained: Math.max(0, a - b), lost: Math.max(0, b - a) });
    }
    return { info, busy };
}

/** @typedef {{ n: number, due: number, c?: number }} Part */
/** @typedef {{ id: string, f?: string, parts: Part[] }} Entry */
/** @typedef {Entry & { exp: number, s?: number }} TransitEntry */
/** @typedef {Map<string, { holding: number, gained: number, lost: number }>} CursorInfo */
/** @typedef {{ slots: Map<number, Entry>, transit: TransitEntry[], sz: number, seen: number, d?: string }} SlotState */
/** @typedef {{ typeId: string, amount: number, maxAmount?: number }} ItemLike */

export function emptyState() {
    return { slots: new Map(), transit: [], sz: 0, seen: 0, d: undefined };
}

/** Number of items an entry tracks. */
export function total(e) {
    let n = 0;
    for (const p of e.parts) n += p.n;
    return n;
}

/** Number of items with a running timer. */
export function pendingCount(e) {
    let n = 0;
    for (const p of e.parts) if (p.due !== SETTLED) n += p.n;
    return n;
}

/** Same slots/transit/size/scheme (ignores `seen`). */
export function sameState(a, b) {
    return stripSeen(serialize(a)) === stripSeen(serialize(b));
}

const cloneParts = (parts) => parts.map((p) => (p.c === undefined ? { n: p.n, due: p.due } : { n: p.n, due: p.due, c: p.c }));

function cloneEntry(e) {
    const c = { id: e.id, parts: cloneParts(e.parts) };
    if (e.f !== undefined) c.f = e.f;
    return c;
}

function cloneTransit(t) {
    const c = /** @type {TransitEntry} */ ({ ...cloneEntry(t), exp: t.exp });
    if (t.s !== undefined) c.s = t.s;
    return c;
}

export function cloneState(st) {
    return {
        slots: new Map([...st.slots].map(([s, e]) => [s, cloneEntry(e)])),
        transit: st.transit.map((t) => cloneTransit(t)),
        sz: st.sz,
        seen: st.seen,
        d: st.d,
    };
}

/** Merge parts with the same due (keeping the earliest start), drop empty ones, sort by due. */
function normParts(parts) {
    const byDue = new Map();
    for (const p of parts) {
        if (!(p.n > 0)) continue;
        const q = byDue.get(p.due);
        if (!q) byDue.set(p.due, cloneParts([p])[0]);
        else {
            q.n += p.n;
            if (p.c !== undefined && (q.c === undefined || p.c < q.c)) q.c = p.c;
        }
    }
    const out = [...byDue.values()].sort((a, b) => a.due - b.due);
    for (const p of out) if (p.due === SETTLED) delete p.c;
    return out;
}

/**
 * Take `k` items out of `parts`: newest first (largest due first, SETTLED last), or with
 * `oldestFirst` SETTLED first, then the earliest due.
 * @returns {{ taken: Part[], left: Part[] }}
 */
function takeItems(parts, k, oldestFirst = false) {
    const left = cloneParts(parts).sort((a, b) => (oldestFirst ? a.due - b.due : b.due - a.due));
    const taken = [];
    for (const p of left) {
        if (k <= 0) break;
        const t = Math.min(p.n, k);
        p.n -= t;
        k -= t;
        const q = { n: t, due: p.due };
        if (p.c !== undefined) q.c = p.c;
        taken.push(q);
    }
    return { taken: normParts(taken), left: normParts(left) };
}
const takeNewest = (parts, k) => takeItems(parts, k, false);

/** Merge the two closest pending parts (into the later due) until at most `max` are left. */
function capPending(e, max = MAX_PENDING_PARTS) {
    let pend = e.parts.filter((p) => p.due !== SETTLED);
    if (pend.length <= max) return;
    const settledParts = e.parts.filter((p) => p.due === SETTLED);
    while (pend.length > max) {
        let bi = 0;
        for (let i = 1; i + 1 < pend.length; i++) if (pend[i + 1].due - pend[i].due < pend[bi + 1].due - pend[bi].due) bi = i;
        const a = pend[bi], b = pend[bi + 1];
        const m = { n: a.n + b.n, due: b.due };
        const c = [a.c, b.c].filter((x) => x !== undefined);
        if (c.length) m.c = Math.min(...c);
        pend.splice(bi, 2, m);
    }
    e.parts = normParts([...settledParts, ...pend]);
}

/** Merge every stack's pending parts into one (latest due) — keeps a too-big state saveable. */
export function compact(st) {
    for (const e of st.slots.values()) capPending(e, 1);
    st.transit = [];
}

function entryOf(it, parts, o) {
    const e = { id: it.typeId, parts: normParts(parts) };
    const f = o.fingerprint ? o.fingerprint(it) : undefined;
    if (f !== undefined) e.f = f;
    return e;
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
        st.slots.set(s, entryOf(it, [{ n: it.amount, due: SETTLED }], o));
    }
    st.transit = [];
    st.sz = items.length;
    st.seen = now;
}

// ── serialisation (world dynamic property) ────────────────────────────────────
// v3: { v:3, s:[[slot, id, [[n,due,c?],…], f?]…], x:[[id, [[n,due,c?],…], exp, f|null, slot?]…], z, d, t }
// v1/v2 (≤ v0.3.2): s rows [slot, id, n, due, f?]; their limbo `l` is dropped on load.
const packParts = (parts) => parts.map((p) => (p.c === undefined ? [p.n, p.due] : [p.n, p.due, p.c]));

function unpackParts(raw) {
    if (!Array.isArray(raw)) return undefined;
    const parts = [];
    for (const r of raw) {
        if (!Array.isArray(r) || !Number.isFinite(r[0]) || !Number.isFinite(r[1]) || r[0] <= 0) return undefined;
        const p = { n: r[0], due: r[1] };
        if (Number.isFinite(r[2]) && r[1] !== SETTLED) p.c = r[2];
        parts.push(p);
    }
    return parts.length ? normParts(parts) : undefined;
}

export function serialize(st) {
    const s = [];
    for (const [slot, e] of [...st.slots].sort((a, b) => a[0] - b[0])) {
        const row = [slot, e.id, packParts(e.parts)];
        if (e.f !== undefined) row.push(e.f);
        s.push(row);
    }
    const x = st.transit.map((e) => {
        const row = [e.id, packParts(e.parts), e.exp, e.f ?? null];
        if (e.s !== undefined) row.push(e.s);
        return row;
    });
    // `t` must stay last (stripSeen); `d` is omitted when undefined.
    return JSON.stringify({ v: 3, s, x, z: st.sz, d: st.d, t: st.seen });
}

export function deserialize(raw) {
    const st = emptyState();
    const data = JSON.parse(raw);
    // Written by a later version, in a format we don't know: read nothing, not even the scheme `d`. Then the first
    // reconcile protects what lies in the chest instead of making all of it worse once more.
    if (data?.v > 3) return st;
    const v3 = data?.v === 3;
    for (const row of data?.s ?? []) {
        if (!Array.isArray(row)) continue;
        const slot = row[0], id = row[1];
        if (!Number.isInteger(slot) || typeof id !== "string") continue;
        let parts, f;
        if (v3) {
            parts = unpackParts(row[2]);
            f = row[3];
        } else {
            const n = row[2], due = row[3];
            if (Number.isFinite(n) && n > 0 && Number.isFinite(due)) parts = [{ n, due }];
            f = row[4];
        }
        if (!parts) continue;
        const e = { id, parts };
        if (typeof f === "string") e.f = f;
        st.slots.set(slot, e);
    }
    if (v3) {
        for (const row of data?.x ?? []) {
            if (!Array.isArray(row) || typeof row[0] !== "string" || !Number.isFinite(row[2])) continue;
            const parts = unpackParts(row[1]);
            if (!parts) continue;
            const e = { id: row[0], parts, exp: row[2] };
            if (typeof row[3] === "string") e.f = row[3];
            if (Number.isInteger(row[4])) e.s = row[4];
            st.transit.push(e);
        }
    }
    if (Number.isInteger(data?.z)) st.sz = data.z;
    if (Number.isFinite(data?.t)) st.seen = data.t;
    if (typeof data?.d === "string") st.d = data.d;
    return st;
}

// ── helpers ───────────────────────────────────────────────────────────────────
/** Same type and same fingerprint (both undefined for plain stackables). */
function sameKind(e, id, f) {
    return e.id === id && e.f === f;
}

function itemMatchesEntry(it, e, o) {
    if (!it || it.typeId !== e.id || it.amount !== total(e)) return false;
    return sameKind(e, it.typeId, o.fingerprint ? o.fingerprint(it) : undefined);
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

/**
 * Budget pools: `released` (items that left a slot this poll — free to claim: moves inside
 * the chest) and `transit` (items on a viewer's cursor — claimable only as far as that
 * cursor lost such items this poll, i.e. they were put down).
 * @typedef {{ list: Entry[], budget?: Map<string, number> }} Pool
 */
const poolRoom = (pool, b) => (pool.budget ? pool.budget.get(kindKey(b.id, b.f)) ?? 0 : Infinity);
const spend = (pool, b, n) => {
    if (pool.budget) pool.budget.set(kindKey(b.id, b.f), poolRoom(pool, b) - n);
};

/** Take a budget piece of exactly `want` items of kind (id, f), if there is one. */
function claimExact(pools, id, f, want) {
    for (const pool of pools) {
        const i = pool.list.findIndex((b) => sameKind(b, id, f) && total(b) === want && poolRoom(pool, b) >= want);
        if (i >= 0) {
            const b = pool.list[i];
            pool.list.splice(i, 1);
            spend(pool, b, want);
            return cloneParts(b.parts);
        }
    }
    return undefined;
}

/**
 * Take up to `want` stackable items of kind (id, f) out of the budget pools, biggest pieces
 * first (newest items first inside a piece).
 * @returns {{ covered: number, parts: Part[] }}
 */
function claimPieces(pools, id, f, want) {
    const pieces = [];
    for (const pool of pools) for (const b of pool.list) if (b.id === id && b.f === f && total(b) > 0) pieces.push({ pool, b });
    pieces.sort((a, b) => total(b.b) - total(a.b));
    let need = want;
    const parts = [];
    for (const { pool, b } of pieces) {
        if (need <= 0) break;
        const n = Math.min(total(b), need, poolRoom(pool, b));
        if (n <= 0) continue;
        const { taken, left } = takeNewest(b.parts, n);
        b.parts = left;
        spend(pool, b, n);
        for (const p of taken) {
            parts.push(p);
            need -= p.n;
        }
        if (!left.length) pool.list.splice(pool.list.indexOf(b), 1);
    }
    return { covered: want - need, parts };
}

/**
 * Compare the recorded state with the current container contents, advance timers and
 * downgrade what is due.
 *
 * @param {SlotState} st
 * @param {(ItemLike|undefined)[]} items  snapshot, index = slot (updated in place when items are downgraded)
 * @param {number} now                    system.currentTick
 * @param {{
 *   delay: number,
 *   isDowngradable: (typeId: string) => boolean,
 *   fingerprint?: (item: ItemLike) => string | undefined,
 *   downgrade: (slot: number, item: ItemLike) => (ItemLike | null | undefined),
 *   downgradePart?: (slot: number, item: ItemLike, count: number, avoid: Set<number>) =>
 *       ({ src: ItemLike, writes: { slot: number, item: ItemLike, added: number }[] } | undefined),
 *   partialOk?: boolean,
 *   cursor?: CursorInfo,
 *   sizeShift?: number,
 *   scheme?: string,
 *   legacyFingerprint?: (item: ItemLike) => string | undefined,
 * }} o
 *   downgrade()     replaces the whole stack in the container and returns the new item
 *                   (null = the stack vanished, undefined = it could not be replaced);
 *   downgradePart() takes `count` items off the stack in `slot` and puts them, downgraded,
 *                   into other slots (stacks they fit on, else empty slots not in `avoid`),
 *                   all or nothing; returns the remaining source stack and what each written
 *                   slot holds now (+ how many downgraded items it got; no writes = they
 *                   vanished) — undefined if there is no room (the timer stays due and is
 *                   retried later);
 *   partialOk       false = don't try partial downgrades this time (a viewer is dragging
 *                   something, or a hot tick between regular polls);
 *   cursor          per item kind, what the cursors of the players who have this chest open
 *                   hold now and gained / lost since the last reconcile (undefined = nobody
 *                   has it open: nothing can be in transit);
 *   sizeShift       how recorded slots move if the container size changed (see remapForSize);
 *   scheme          signature of the current downgrade table (see SlotState.d);
 *   legacyFingerprint  the fingerprint an older version would have recorded: on the first
 *                   reconcile after a scheme change an entry recorded that way still matches
 * @returns {{ changed: boolean, downgraded: number }}
 */
export function reconcile(st, items, now, o) {
    const size = items.length;
    const before = serializeWithoutSeen(st);
    const delay = o.delay;
    // The downgrade table changed since this state was saved: items we don't track yet were
    // put in under the old rules (e.g. blocks that only became downgradable now) — protect
    // them once instead of pranking them.
    const rescheme = o.scheme !== undefined && st.d !== o.scheme;
    const gap = Math.min(MERGE_GAP_MAX, Math.floor(delay / 2));
    const fp = (it) => (o.fingerprint ? o.fingerprint(it) : undefined);
    const cursor = o.cursor;
    const stackable = (it) => (it.maxAmount === undefined ? fp(it) === undefined : it.maxAmount > 1);

    /** Items that came from outside the chest: a new placement. */
    const addNew = (e, n) => {
        if (n <= 0) return;
        if (rescheme) {
            e.parts = normParts([...e.parts, { n, due: SETTLED }]);
            return;
        }
        const due = now + delay;
        // join a pending part started a moment ago (a hopper, several clicks): it then waits
        // the full delay from now, but a part never waits longer than 2 × delay in total
        const near = e.parts.find((p) => p.due !== SETTLED && p.due >= due - gap && now - (p.c ?? p.due - delay) <= delay);
        if (near) {
            near.n += n;
            if (near.c === undefined) near.c = near.due - delay;
            near.due = due;
            e.parts = normParts(e.parts);
        } else {
            e.parts = normParts([...e.parts, { n, due, c: now }]);
        }
    };

    let old = st.slots;
    if (st.sz && st.sz !== size) old = remapForSize(old, st.sz, size, items, o);

    const next = new Map();
    /** @type {(Entry & { s?: number })[]} */
    const released = []; // tracked items that left (or were taken off) their slot this poll
    const fresh = [];
    const grown = [];

    for (const [s, e] of old) if (s < 0 || s >= size) released.push(cloneEntry(e));

    for (let s = 0; s < size; s++) {
        const it = items[s];
        const e = old.get(s);
        const f = it ? fp(it) : undefined;
        const same = e && it && (sameKind(e, it.typeId, f) ||
            (rescheme && o.legacyFingerprint && sameKind(e, it.typeId, o.legacyFingerprint(it))));
        if (same) {
            const ne = { id: it.typeId, parts: cloneParts(e.parts) };
            if (f !== undefined) ne.f = f;
            else if (e.f !== undefined) ne.f = e.f;
            const t = total(e);
            if (it.amount < t) {
                const { taken, left } = takeNewest(ne.parts, t - it.amount);
                ne.parts = left;
                const piece = { id: e.id, parts: taken, s };
                if (ne.f !== undefined) piece.f = ne.f;
                released.push(piece);
            } else if (it.amount > t) {
                grown.push([s, it.amount - t]);
            }
            next.set(s, ne);
        } else {
            if (e) released.push({ ...cloneEntry(e), s });
            if (it && o.isDowngradable(it.typeId)) fresh.push(s);
        }
    }

    // Nobody has the chest open → nothing can be on a cursor of theirs → no transit.
    const transit = cursor ? st.transit.filter((t) => t.exp > now) : [];
    const lost = new Map();
    if (cursor) for (const [k, c] of cursor) lost.set(k, c.lost);
    /** @type {Pool[]} */
    const pools = [{ list: released }, { list: transit, budget: lost }];

    // A stack that appeared in a slot: moved/split from elsewhere in the chest in this poll
    // (or put down from a viewer's cursor) keeps its state; anything else is new → timer.
    // Exact-size matches are handed out first (for every slot), so a partial claim can't
    // steal the piece that exactly matches a moved stack.
    const unresolved = [];
    for (const s of fresh) {
        const it = items[s];
        const f = fp(it);
        const parts = claimExact(pools, it.typeId, f, it.amount);
        if (parts) next.set(s, entryOf(it, parts, o));
        else unresolved.push([s, f]);
    }
    const grownLeft = [];
    for (const [s, g] of grown) {
        const e = next.get(s);
        const parts = claimExact(pools, e.id, e.f, g);
        if (parts) e.parts = normParts([...e.parts, ...parts]);
        else grownLeft.push([s, g]);
    }
    for (const [s, f] of unresolved) {
        const it = items[s];
        const c = stackable(it) ? claimPieces(pools, it.typeId, f, it.amount) : { covered: 0, parts: [] }; // tools must match exactly
        const e = entryOf(it, c.parts, o);
        addNew(e, it.amount - c.covered);
        next.set(s, e);
    }
    // A stack that grew: items that came from elsewhere in the chest keep their state, the
    // rest came from outside and get a timer of their own (the old items are not affected).
    for (const [s, g] of grownLeft) {
        const e = next.get(s);
        const c = claimPieces(pools, e.id, e.f, g);
        e.parts = normParts([...e.parts, ...c.parts]);
        addNew(e, g - c.covered);
    }
    for (const e of next.values()) capPending(e);

    // Tracked items that left and weren't claimed: as far as a viewer's cursor picked up such
    // items this poll they are being dragged inside the chest UI (transit, trimmed to what the
    // cursors still hold — SETTLED items dropped first, so unknown ones come back pranked);
    // everything else left the chest: forgotten, so coming back is a new placement.
    const nextTransit = [];
    if (cursor) {
        const byKind = new Map();
        const add = (t) => {
            const k = kindKey(t.id, t.f);
            if (!byKind.has(k)) byKind.set(k, []);
            byKind.get(k).push(t);
        };
        for (const t of transit) if (total(t) > 0) add(t);
        const gained = new Map([...cursor].map(([k, c]) => [k, c.gained]));
        for (const r of released) {
            const n0 = total(r);
            if (!n0 || !o.isDowngradable(r.id)) continue;
            const k = kindKey(r.id, r.f);
            const n = Math.min(n0, gained.get(k) ?? 0);
            if (n <= 0) continue;
            gained.set(k, (gained.get(k) ?? 0) - n);
            const t = { id: r.id, parts: n === n0 ? r.parts : takeNewest(r.parts, n).taken, exp: now + TRANSIT_TICKS };
            if (r.f !== undefined) t.f = r.f;
            if (r.s !== undefined) t.s = r.s;
            add(t);
        }
        for (const [k, list] of byKind) {
            let cap = (cursor.get(k) ?? NO_CURSOR).holding;
            for (const t of list) {
                if (cap <= 0) break;
                const n = total(t);
                if (n > cap) t.parts = takeItems(t.parts, n - cap, true).left;
                cap -= total(t);
                // counted from (about) the last time a cursor still held it; refreshed only every
                // half TRANSIT_TICKS so a held drag doesn't change the saved state every tick
                if (t.exp - now < TRANSIT_TICKS / 2) t.exp = now + TRANSIT_TICKS;
                nextTransit.push(t);
            }
        }
        while (nextTransit.length > MAX_TRANSIT) nextTransit.shift();
    }

    // Downgrade. Whole stacks first (replaced in place), then stacks of which only some items
    // are due (those leave the stack, downgraded).
    let downgraded = 0;
    const partial = [];
    for (const [s, e] of [...next]) {
        if (!o.isDowngradable(e.id)) {
            next.delete(s);
            continue;
        }
        let dueN = 0;
        for (const p of e.parts) {
            if (p.due === SETTLED) continue;
            if (p.due - now > delay) p.due = now + delay; // delay lowered / clock jumped back
            if (p.due <= now) dueN += p.n;
        }
        if (!dueN) continue;
        if (dueN < total(e)) {
            partial.push(s);
            continue;
        }
        const out = o.downgrade(s, items[s]);
        if (out === null) { // vanished
            downgraded++;
            items[s] = undefined;
            next.delete(s);
            continue;
        }
        if (!out) {
            next.delete(s); // could not replace it; it will be picked up as new next time
            continue;
        }
        downgraded++;
        items[s] = out;
        if (o.isDowngradable(out.typeId)) next.set(s, entryOf(out, [{ n: out.amount, due: SETTLED }], o));
        else next.delete(s); // end of the chain (brick, stone, stick, …): nothing left to protect
    }
    if (partial.length && o.downgradePart && o.partialOk !== false) {
        const avoid = new Set(nextTransit.map((t) => t.s).filter((x) => x !== undefined));
        for (const s of partial) {
            const e = next.get(s);
            if (!e || !items[s]) continue;
            let dueN = 0;
            for (const p of e.parts) if (p.due !== SETTLED && p.due <= now) dueN += p.n;
            if (!dueN || dueN >= total(e)) continue;
            const r = o.downgradePart(s, items[s], dueN, avoid);
            if (!r) continue; // no room right now: stays due, retried later
            downgraded++;
            e.parts = e.parts.filter((p) => p.due === SETTLED || p.due > now);
            items[s] = r.src;
            for (const w of r.writes) {
                items[w.slot] = w.item;
                if (!o.isDowngradable(w.item.typeId)) {
                    next.delete(w.slot);
                    continue;
                }
                const de = next.get(w.slot);
                if (de && sameKind(de, w.item.typeId, fp(w.item)) && total(de) + w.added === w.item.amount) {
                    de.parts = normParts([...de.parts, { n: w.added, due: SETTLED }]);
                } else {
                    next.set(w.slot, entryOf(w.item, [{ n: w.item.amount, due: SETTLED }], o));
                }
            }
        }
    }

    st.slots = next;
    st.transit = nextTransit;
    st.sz = size;
    st.seen = now;
    if (o.scheme !== undefined) st.d = o.scheme;
    // `seen` changes every call; only report a change when something else did.
    const changed = serializeWithoutSeen(st) !== before;
    return { changed, downgraded };
}

function serializeWithoutSeen(st) {
    return stripSeen(serialize(st));
}

function stripSeen(json) {
    return json.replace(/,"t":-?\d+(\.\d+)?\}$/, "}");
}
