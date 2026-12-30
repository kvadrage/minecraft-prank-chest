// What the shuffle chest draws with the things in it: a picture for every number of stacks. Pure, no Minecraft imports.
//
// Nothing is merged, split, added or taken: the same stacks only change places. A chest with up to half of its slots
// taken shows the picture in things, a fuller one shows it in holes.

/** So many slots belong to one block: 9 x 3. */
export const SLOTS = 27;

// E = an eye (the two eyes get the same kind of thing if there is one), X = the rest of the picture.
const DRAWN = {
    2: ["..E...E..", ".........", "........."],
    3: ["..E...E..", ".........", "....X...."],
    4: ["..E...E..", "....X....", "....X...."],
    5: ["...E.E...", ".........", "...XXX..."],
    6: ["...E.E...", "..X...X..", "...X.X..."],
    7: ["...E.E...", "..X...X..", "...XXX..."],
    8: ["..E...E..", ".X.....X.", "..XX.XX.."],
    9: ["..E...E..", ".X.....X.", "..XXXXX.."],
    10: ["..E...E..", ".X..X..X.", "..XXXXX.."],
    11: [".EE...EE.", ".X.....X.", "..XXXXX.."],
    12: [".EE...EE.", ".X..X..X.", "..XXXXX.."],
    13: [".X.X..X..", ".XXX.XXX.", ".X.X.X.X."], // HA
};

const cellsOf = (rows, mark) => [...rows.join("")].flatMap((c, i) => (mark(c) ? [i] : []));

/** n slots: every other one from the top, or all but every other one. */
function stripes(n) {
    if (n <= SLOTS / 2) return Array.from({ length: n }, (_, i) => i * 2);
    const holes = new Set(Array.from({ length: SLOTS - n }, (_, i) => i * 2 + 1));
    return Array.from({ length: SLOTS }, (_, i) => i).filter((i) => !holes.has(i));
}

/**
 * Where `n` stacks go: { eyes: slots that want the same kind, rest: the other slots }. undefined = no picture for this
 * number (almost empty or almost full): any order will do.
 */
export function picture(n) {
    if (n === Math.ceil(SLOTS / 2)) return { eyes: [], rest: stripes(n) }; // every other slot
    const holes = n > SLOTS / 2, rows = DRAWN[holes ? SLOTS - n : n];
    if (!rows) return undefined;
    if (holes) return { eyes: [], rest: cellsOf(rows, (c) => c === ".") };
    return { eyes: cellsOf(rows, (c) => c === "E"), rest: cellsOf(rows, (c) => c === "X") };
}

function shuffled(list, random) {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

/**
 * The swaps that turn the chest into its picture. kinds[slot] = what lies there (any string) or undefined for an empty
 * slot, 27 of them. Returns [[slot, slot], …] to be done in this order; [] = the chest is empty. Whoever opens it again finds
 * something changed, even if the things lie in the picture already.
 *
 * `drawn` = false for somebody whose chest window isn't nine slots wide: the touch layout ("Pocket") has as many
 * columns as fit (six on a 2400x1080 phone, retail 26.71), and no picture survives that. There every second slot from the
 * top is taken (or free, in a chest more than half full): stripes in six or eight columns, a chessboard in nine. Never
 * "all at the bottom": of a double chest a phone shows the first 36 slots only, so it would look empty (seen in the game).
 */
export function rearrange(kinds, random = Math.random, drawn = true) {
    const full = kinds.flatMap((k, i) => (k === undefined ? [] : [i]));
    if (!full.length) return [];
    if (full.length === 1) { // no picture for one stack alone: it lies somewhere else, on a phone where everybody sees it
        const free = (drawn ? kinds.map((_, i) => i) : [0, 2, 4, 6, 8]).filter((i) => i !== full[0]);
        return [[full[0], free[Math.floor(random() * free.length)]]];
    }
    const target = new Array(SLOTS).fill(undefined); // target[slot] = the slot whose stack ends up here
    const pic = drawn ? picture(full.length) : { eyes: [], rest: stripes(full.length) };
    let left = shuffled(full, random);
    if (pic) {
        if (pic.eyes.length) {
            const byKind = new Map();
            for (const s of left) byKind.set(kinds[s], [...(byKind.get(kinds[s]) ?? []), s]);
            const pairs = shuffled([...byKind.values()].filter((l) => l.length >= pic.eyes.length), random);
            const eyes = (pairs[0] ?? left).slice(0, pic.eyes.length);
            pic.eyes.forEach((cell, i) => { target[cell] = eyes[i]; });
            left = left.filter((s) => !eyes.includes(s));
        }
        pic.rest.forEach((cell, i) => { target[cell] = left[i]; });
    } else {
        shuffled(kinds.map((_, i) => i), random).slice(0, full.length).forEach((cell, i) => { target[cell] = left[i]; });
    }
    // by chance it would look as it does now, which with two stacks happens every other time: then each moves on by one
    if (full.every((s) => target[s] !== undefined && kinds[target[s]] === kinds[s])) full.forEach((s, i) => { target[s] = full[(i + 1) % full.length]; });
    const at = kinds.map((_, i) => i), where = kinds.map((_, i) => i); // at[slot] = whose stack lies there now, and back
    const swaps = [];
    for (let slot = 0; slot < SLOTS; slot++) {
        const want = target[slot];
        if (want === undefined || at[slot] === want) continue;
        const from = where[want], other = at[slot];
        swaps.push([from, slot]);
        [at[slot], at[from]] = [want, other];
        [where[want], where[other]] = [slot, from];
    }
    return swaps;
}
